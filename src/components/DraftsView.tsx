import MarkdownIt from 'markdown-it'
import footnote from 'markdown-it-footnote'
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { backend, MOD_KEY, type ProjectInfo } from '../backend'
import { authorsLabel, canonicalText, yearLabel, type CiteOptions } from '../citations'
import { bibliographyHeading, canonicalRef, defaultFichero, lookupRef, resolveDraft, setFrontMatter, tokenText, type DraftContext, type RenderedToken, type Token } from '../draft'
import { getSettings, listFichas, listFicheros, listSources, setSettings } from '../store'
import { byManualOrder } from '../fichero-io'
import { addCounts, countIn, readAllDrafts, setLiveDraft, usageOf } from '../usage'
import type { Ficha, Fichero, Source } from '../types'
import { MarkdownEditor, type EditorMode, type Format, type MarkdownEditorHandle, type PeekItem, type TokenInfo } from './MarkdownEditor'
import { ExportMenu, type ExportKind } from './ExportMenu'
import { SidePanel } from './SidePanel'
import { TopNav, type Section } from './TopNav'
import { useCommandKey } from '../useCommandKey'
import { useCommand } from '../commands'
import { locate } from '../search'

interface Props {
  project: ProjectInfo
  cite: CiteOptions
  onSection: (s: Section) => void
  onSwitchProject: () => void
  /** Abre la ficha en el Fichero. */
  onOpenFicha: (fichaId: string) => void
}

const md = new MarkdownIt({ html: false, linkify: true, typographer: false }).use(footnote)
// Una línea sangrada es parte de un esquema, no un bloque de código (para código, ```).
md.disable('code')
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** HTML compuesto (vista final, impresión). Aparte, para que React no lo revise en cada cambio de la pantalla. */
const Html = memo(function Html({ html, className, testId }: { html: string; className: string; testId?: string }) {
  return <article className={className} data-testid={testId} dangerouslySetInnerHTML={{ __html: html }} />
})

const SHOWN_PROBLEMS = 50
/** Las referencias con problemas, cada una con un enlace a su sitio en el texto. */
const Problems = memo(function Problems({ problems, goTo }: { problems: { message: string; from: number }[]; goTo: (pos: number) => void }) {
  if (!problems.length) return null
  return (
    <ul className="problems" data-testid="problems">
      {problems.slice(0, SHOWN_PROBLEMS).map((p, i) => (
        <li key={i}><button className="link" onClick={() => goTo(p.from)}>{p.message}</button></li>
      ))}
      {problems.length > SHOWN_PROBLEMS && <li className="muted">… y {problems.length - SHOWN_PROBLEMS} más.</li>}
    </ul>
  )
})

type SaveState = 'saved' | 'dirty' | 'saving' | 'conflict' | 'error'

export function DraftsView({ project, cite, onSection, onSwitchProject, onOpenFicha }: Props) {
  const [drafts, setDrafts] = useState<string[]>([])
  const [current, setCurrent] = useState<string | null>(null)
  // Lo que se cargó del disco; `version` cambia en cada carga para montar un editor nuevo.
  const [loaded, setLoaded] = useState<{ name: string; text: string; version: number } | null>(null)
  const loads = useRef(0)
  const [text, setText] = useState('')
  const [save, setSave] = useState<SaveState>('saved')
  const [error, setError] = useState('')
  const [fichas, setFichas] = useState<Ficha[]>([])
  const [ficheros, setFicheros] = useState<Fichero[]>([])
  const [sources, setSources] = useState<Source[]>([])
  const [panel, setPanel] = useState<'preview' | 'fichas'>('preview')
  const [naming, setNaming] = useState<{ mode: 'new' | 'rename'; value: string } | null>(null)
  // ⌘N: texto nuevo.
  useCommandKey('KeyN', () => setNaming({ mode: 'new', value: '' }), naming?.mode !== 'new')
  const [confirmTrash, setConfirmTrash] = useState(false)
  const [preview, setPreview] = useState({ html: '', tokens: [] as RenderedToken[], problems: [] as { message: string; from: number }[], citations: 0, sources: 0 })
  const [pickFichero, setPickFichero] = useState('')
  const [query, setQuery] = useState('')
  const [fullInNote, setFullInNote] = useState(false)
  // Filtro por uso: todas, las que ningún texto cita aún, o las que este texto no cita.
  const [useFilter, setUseFilter] = useState<'todas' | 'nunca' | 'aqui'>('todas')
  // Citas de cada ficha en los demás textos (leídos del disco); las de este se cuentan en vivo.
  const [otherUsage, setOtherUsage] = useState<Map<string, number>>(new Map())
  // Texto enriquecido o Markdown tal cual: es el mismo archivo, cambia solo cómo se ve.
  const [mode, setModeState] = useState<EditorMode>(() => { try { return localStorage.getItem('organon.modoEditor') === 'markdown' ? 'markdown' : 'rich' } catch { return 'rich' } })
  const setMode = (m: EditorMode) => { setModeState(m); try { localStorage.setItem('organon.modoEditor', m) } catch { /* preferencia no guardada */ } }
  const format = (f: Format) => editor.current?.format(f)
  // Asomar en el editor todas las fichas nombradas (se ven, pero no se añaden al texto).
  const [peekAll, setPeekAllState] = useState(() => { try { return localStorage.getItem('organon.asomarFichas') === '1' } catch { return false } })
  const setPeekAll = (on: boolean) => { setPeekAllState(on); try { localStorage.setItem('organon.asomarFichas', on ? '1' : '0') } catch { /* preferencia no guardada */ } }
  // Fichas desplegadas en el selector: se ven enteras, con sus notas.
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const toggle = (id: string) => setExpanded((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else next.add(id); return next })

  const editor = useRef<MarkdownEditorHandle>(null)
  const goTo = useCallback((pos: number) => editor.current?.goTo(pos), [])
  // Estado del guardado, fuera de React para que los temporizadores vean lo último.
  const disk = useRef<{ name: string; stamp: string | null; text: string; timer: number | null }>({ name: '', stamp: null, text: '', timer: null })

  const ctx: DraftContext = useMemo(() => ({ fichas, ficheros, sources, cite }), [fichas, ficheros, sources, cite])

  // ---- Guardado automático --------------------------------------------------------
  const flush = useCallback(async (force = false) => {
    const d = disk.current
    if (d.timer) { clearTimeout(d.timer); d.timer = null }
    if (!d.name) return
    const { name, text: content } = d
    setSave('saving')
    try {
      const stamp = await backend.writeDraft(name, content, d.stamp, force)
      if (disk.current.name !== name) return
      disk.current.stamp = stamp
      setSave(disk.current.text === content ? 'saved' : 'dirty')
    } catch (e) {
      const message = String(e instanceof Error ? e.message : e)
      setSave(message.includes('CONFLICT') ? 'conflict' : 'error')
      if (!message.includes('CONFLICT')) setError(message)
    }
  }, [])

  // El resto de la pantalla (vista final, recuento, fichero por defecto) se pone al día
  // cuando se deja de teclear un momento: redibujarla en cada tecla hacía lento escribir.
  const textTimer = useRef<number | null>(null)
  useEffect(() => () => { if (textTimer.current) clearTimeout(textTimer.current) }, [])
  const onChange = useCallback((next: string) => {
    if (textTimer.current) clearTimeout(textTimer.current)
    textTimer.current = window.setTimeout(() => { textTimer.current = null; setText(disk.current.text) }, 300)
    const d = disk.current
    d.text = next
    setLiveDraft(d.name, next)
    setSave((s) => (s === 'conflict' ? s : 'dirty'))
    if (d.timer) clearTimeout(d.timer)
    d.timer = window.setTimeout(() => { d.timer = null; if (disk.current === d) void flush() }, 700)
  }, [flush])

  // Al salir de la pantalla o cerrar la ventana se guarda lo pendiente.
  useEffect(() => {
    const onHide = () => { if (disk.current.timer) void flush() }
    window.addEventListener('blur', onHide)
    return () => { window.removeEventListener('blur', onHide); onHide(); setLiveDraft(null) }
  }, [flush])

  // ---- Carga -----------------------------------------------------------------------
  const open = useCallback(async (name: string | null) => {
    if (disk.current.timer) await flush()
    setConfirmTrash(false)
    setError('')
    if (!name) {
      disk.current = { name: '', stamp: null, text: '', timer: null }
      setLiveDraft(null)
      setCurrent(null)
      setLoaded(null)
      return
    }
    try {
      const { content, stamp } = await backend.readDraft(name)
      disk.current = { name, stamp, text: content, timer: null }
      setLiveDraft(name, content)
      setCurrent(name)
      setText(content)
      setLoaded({ name, text: content, version: ++loads.current })
      setSave('saved')
      void setSettings({ lastDraft: name })
    } catch (e) {
      setError(`No se pudo abrir «${name}»: ${e instanceof Error ? e.message : e}`)
    }
  }, [flush])

  useEffect(() => {
    void (async () => {
      setFichas(await listFichas())
      setFicheros(await listFicheros())
      setSources(await listSources())
      const names = (await backend.listDrafts()).map((d) => d.name)
      setDrafts(names)
      const last = (await getSettings()).lastDraft
      if (names.length) await open(names.includes(last) ? last : names[0])
      setReady(true)
    })()
    // Solo al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Desde el buscador (⌘O): un texto nuevo, o abrir uno con lo encontrado seleccionado.
  const [ready, setReady] = useState(false)
  const pendingSelect = useRef<{ draft: string; from: number; to: number; needle: string } | null>(null)
  const selectMatch = useCallback((text: string, s: { from: number; to: number; needle: string }) => {
    // El texto pudo cambiar desde que se buscó (lo que se escribe se guarda con retraso): se busca lo
    // encontrado cerca de donde estaba.
    const at = s.needle ? locate(text, s.needle, s.from) : null
    const [from, to] = at ?? [Math.min(s.from, text.length), Math.min(s.to, text.length)]
    requestAnimationFrame(() => editor.current?.select(from, to))
  }, [])
  useCommand('drafts', 'new', () => setNaming({ mode: 'new', value: '' }), ready)
  useCommand('drafts', 'openDraft', ({ draft, from, to, needle }) => {
    const sel = from === undefined ? null : { from, to: to ?? from, needle: needle ?? '' }
    if (draft === current) {
      // Lo que tiene el editor ahora (el estado `text` va un poco por detrás de lo que se escribe).
      if (sel) selectMatch(disk.current.text, sel)
      else editor.current?.focus()
      return
    }
    pendingSelect.current = sel && { draft, ...sel }
    void open(draft)
  }, ready)
  useEffect(() => {
    const sel = pendingSelect.current
    if (!sel || !loaded) return
    pendingSelect.current = null
    // Si no se pudo abrir el texto pedido, la selección no es para el que se abra después.
    if (loaded.name === sel.draft) selectMatch(loaded.text, sel)
  }, [loaded, selectMatch])

  const reloadFromDisk = async () => {
    if (!current) return
    const { content, stamp } = await backend.readDraft(current)
    disk.current = { name: current, stamp, text: content, timer: null }
    setLiveDraft(current, content)
    setText(content)
    setLoaded({ name: current, text: content, version: ++loads.current }) // vuelve a montar el editor con lo del disco
    setSave('saved')
  }

  // ---- Lista de borradores ----------------------------------------------------------
  const submitName = async () => {
    const name = naming?.value.trim()
    if (!naming || !name) return setNaming(null)
    setError('')
    try {
      if (naming.mode === 'new') {
        if (drafts.some((d) => d.toLowerCase() === name.toLowerCase())) throw new Error(`Ya existe un texto llamado «${name}».`)
        await backend.writeDraft(name, `# ${name}\n\n`, null)
        setDrafts((await backend.listDrafts()).map((d) => d.name))
        await open(name)
      } else if (current && name !== current) {
        await flush()
        await backend.renameDraft(current, name)
        setDrafts((await backend.listDrafts()).map((d) => d.name))
        await open(name)
      }
      setNaming(null)
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e))
    }
  }

  const trash = async () => {
    if (!current) return
    await flush()
    await backend.trashDraft(current)
    const names = (await backend.listDrafts()).map((d) => d.name)
    setDrafts(names)
    await open(names[0] ?? null)
  }

  // ---- Referencias a fichas ------------------------------------------------------------
  const fallback = useMemo(() => defaultFichero(text, ficheros), [text, ficheros])
  const ficheroById = useMemo(() => new Map(ficheros.map((f) => [f.id, f])), [ficheros])
  const sourceById = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources])
  const sourceLabel = useCallback((f: Ficha) => {
    const s = f.sourceId ? sourceById.get(f.sourceId) : undefined
    if (!s) return 'sin fuente'
    // En una obra canónica, la referencia canónica ocupa el lugar de la página.
    const canonical = canonicalText(canonicalRef(s, f))
    const where = canonical || (f.pageLabel ? `p. ${f.pageLabel}` : '')
    return `${[authorsLabel(s.csl), yearLabel(s.csl)].filter(Boolean).join(' ')}${where ? `, ${where}` : ''}`
  }, [sourceById])

  const describe = useCallback((token: Token): TokenInfo => {
    const found = token.refs.map((r) => lookupRef(r, fallback, ctx))
    const bad = found.find((f) => 'error' in f)
    if (bad && 'error' in bad) return { ok: false, title: 'Referencia sin resolver', detail: bad.error }
    const first = found[0]
    if (!('ficha' in first)) return { ok: false, title: 'Referencia sin resolver', detail: '' }
    const missing = found.some((f) => 'ficha' in f && !f.source)
    return {
      ok: !missing,
      title: `${token.kind === 'insert' ? (token.refs[0].fragment ? 'Pedazo de la cita' : 'Cita') : 'Referencia'}: ${ficheroById.get(first.ficha.ficheroId)?.name ?? ''} ${first.ficha.num} · ${sourceLabel(first.ficha)}${found.length > 1 ? ` (+${found.length - 1})` : ''}${token.refs.some((r) => r.fullInNote) ? ' · cita completa en la nota' : ''}`,
      detail: missing ? 'Esta ficha no tiene fuente: no se puede citar.' : clip(first.ficha.notaPermanente || first.ficha.cita, 220),
    }
  }, [fallback, ctx, sourceLabel])

  const peek = useCallback((token: Token): PeekItem[] => token.refs.map((ref) => {
    const found = lookupRef(ref, fallback, ctx)
    const label = `${ref.marker} ${ref.num}`
    if ('error' in found) return { label, title: '', quote: '', meta: '', error: found.error }
    return { label, title: found.ficha.notaPermanente, quote: found.ficha.cita, meta: sourceLabel(found.ficha) }
  }), [fallback, ctx, sourceLabel])

  // Si hay un pedazo de la cita seleccionado en la tarjeta, se cita solo ese pedazo.
  const insertFicha = (kind: Token['kind'], f: Ficha, card: HTMLElement | null) => {
    const sel = window.getSelection()
    const quote = card?.querySelector('blockquote')
    const fragment = sel && !sel.isCollapsed && quote && quote.contains(sel.anchorNode) && quote.contains(sel.focusNode) ? sel.toString() : ''
    editor.current?.insert(tokenText(kind, f, ctx, fallback, { fragment, fullInNote }))
    sel?.removeAllRanges()
  }

  const setDefaultFichero = (name: string) => {
    const next = setFrontMatter(disk.current.text, 'fichero', name)
    editor.current?.setText(next)
  }

  // ---- Vista final --------------------------------------------------------------------
  // En vivo, la vista sigue al texto mientras se escribe. Apagada, solo se compone al abrir
  // un texto o al pulsar «Actualizar»: escribir no espera por ella.
  const [livePreview, setLivePreviewState] = useState(() => { try { return localStorage.getItem('organon.vistaEnVivo') !== '0' } catch { return true } })
  const setLivePreview = (on: boolean) => { setLivePreviewState(on); try { localStorage.setItem('organon.vistaEnVivo', on ? '1' : '0') } catch { /* preferencia no guardada */ } }
  const [previewText, setPreviewText] = useState('')
  useEffect(() => { if (livePreview) setPreviewText(text) }, [text, livePreview])
  useEffect(() => { if (loaded) setPreviewText(loaded.text) }, [loaded])
  const updatePreview = () => setPreviewText(disk.current.text)
  const previewStale = !livePreview && previewText !== text

  useEffect(() => {
    if (!current) return
    const timer = setTimeout(() => {
      try {
        const r = resolveDraft(previewText, ctx)
        // Con la pestaña Fichas abierta, la vista final no se ve: no se compone su HTML.
        setPreview({ html: panel === 'preview' ? md.render(r.markdown) : '', tokens: r.tokens, problems: r.problems, citations: r.citations, sources: r.sources })
      } catch (e) {
        setPreview({ html: '', tokens: [], problems: [{ message: `No se pudo componer la vista: ${e instanceof Error ? e.message : e}`, from: 0 }], citations: 0, sources: 0 })
      }
    }, 250)
    return () => clearTimeout(timer)
  }, [previewText, ctx, current, panel])

  // ---- Exportar ---------------------------------------------------------------------
  const [exporting, setExporting] = useState<ExportKind | ''>('')
  // Lo que se manda a imprimir: el texto compuesto, fuera de la interfaz.
  const [printHtml, setPrintHtml] = useState('')

  const exportAs = async (kind: ExportKind) => {
    if (!current) return
    setError('')
    setExporting(kind)
    try {
      if (disk.current.timer) await flush()
      const resolved = resolveDraft(disk.current.text, ctx)
      if (kind === 'md') await backend.saveTextFile(`${current}.md`, resolved.markdown)
      else if (kind === 'docx') {
        // La librería de Word es grande: se carga solo cuando hace falta.
        const { markdownToDocx } = await import('../export-docx')
        const bytes = await markdownToDocx(resolved.markdown, { title: current, bibliographyHeading: bibliographyHeading(cite.locale) })
        await backend.saveBinaryFile(`${current}.docx`, bytes, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
      } else {
        if (kind === 'fichas') {
          const { composeWithFichas } = await import('../export-fichas')
          setPrintHtml(composeWithFichas(disk.current.text, md, fallback, ctx))
        } else setPrintHtml(md.render(resolved.markdown))
        // Garamond solo se descarga al usarse: se carga antes para que el PDF no salga con otra.
        await Promise.all(['12pt', 'italic 12pt', 'bold 12pt'].map((f) => document.fonts.load(`${f} "Organon Garamond"`))).catch(() => {})
        // Se espera a que el texto esté en la página antes de abrir el diálogo.
        await new Promise((r) => setTimeout(r, 80))
        await backend.print()
      }
    } catch (e) {
      setError(`No se pudo exportar: ${e instanceof Error ? e.message : e}`)
    } finally {
      setExporting('')
    }
  }

  // ---- Fichas usadas ----
  // Los demás textos se releen al cambiar de texto o al abrir el panel de fichas (solo los que
  // cambiaron en disco); el que se está escribiendo se cuenta tal como está, guardado o no.
  useEffect(() => {
    if (panel !== 'fichas' || !fichas.length) return
    let alive = true
    void readAllDrafts().then((all) => {
      if (!alive) return
      const { byDraft } = usageOf(all.filter((d) => d.name !== current), { fichas, ficheros, sources })
      setOtherUsage(addCounts(...byDraft.values()))
    }).catch(() => {})
    return () => { alive = false }
  }, [panel, current, fichas, ficheros, sources])
  const liveText = useDeferredValue(text)
  const hereUsage = useMemo(() => (panel === 'fichas' ? countIn(liveText, { fichas, ficheros, sources }) : new Map<string, number>()), [panel, liveText, fichas, ficheros, sources])

  const pickId = pickFichero || fallback?.id || ''
  const picked = useMemo(() => {
    const q = fold(query.trim())
    return fichas
      .filter((f) => (!pickId || f.ficheroId === pickId) && (!q || fold(`${f.num} ${f.notaPermanente} ${f.cita} ${f.tags.join(' ')} ${sourceLabel(f)} ${Object.values(f.extra).join(' ')}`).includes(q)))
      .filter((f) => useFilter === 'todas'
        || (useFilter === 'aqui' ? !hereUsage.get(f.id) : !hereUsage.get(f.id) && !otherUsage.get(f.id)))
      // Por fichero y, dentro de cada uno, en su orden manual (el de la tabla del Fichero).
      .sort((a, b) => a.ficheroId.localeCompare(b.ficheroId) || byManualOrder(a, b))
  }, [fichas, pickId, query, sourceLabel, useFilter, hereUsage, otherUsage])

  const words = useMemo(() => (text.replace(/^---[\s\S]*?---/, '').match(/[\p{L}\p{N}]+/gu) ?? []).length, [text])

  return (
    <div className="drafts">
      <TopNav project={project} section="drafts" onSection={onSection} onSwitchProject={onSwitchProject}>
        <ExportMenu disabled={!current} busy={exporting} onExport={(k) => void exportAs(k)} />
      </TopNav>

      <div className="drafts-body">
        <aside className="draft-list">
          <h3>Textos</h3>
          <ul>
            {drafts.map((name) => (
              <li key={name}>
                <button className={name === current ? 'draft current' : 'draft'} onClick={() => void open(name)} data-testid="draft-item">{name}</button>
              </li>
            ))}
          </ul>
          {naming?.mode === 'new' ? (
            <form onSubmit={(e) => { e.preventDefault(); void submitName() }}>
              <input autoFocus value={naming.value} placeholder="Nombre del texto" onChange={(e) => setNaming({ ...naming, value: e.target.value })} onKeyDown={(e) => e.key === 'Escape' && setNaming(null)} data-testid="draft-name" />
              <div className="page-row">
                <button type="submit" className="primary" data-testid="draft-create">Crear</button>
                <button type="button" onClick={() => setNaming(null)}>Cancelar</button>
              </div>
            </form>
          ) : (
            <button className="link" onClick={() => setNaming({ mode: 'new', value: '' })} title="Nuevo texto (⌘N)" data-testid="draft-new">+ Nuevo texto</button>
          )}
          <p className="muted small">Cada texto es un archivo Markdown en la carpeta <code>escritura/</code> del proyecto.</p>
        </aside>

        {!current || !loaded ? (
          <main className="draft-empty">
            <div className="empty">
              <h2>Escribe con tus fichas</h2>
              <p>
                Cada texto se escribe en Markdown. Escribe <code>{'{f. 51}'}</code> para insertar la cita de la ficha 51 con su nota, o <code>[f. 51]</code> para
                dejar solo la referencia. Con <code>{'{f. 51 «un pedazo»}'}</code> citas solo ese pedazo, y un <code>+</code> pone la cita completa en la nota.
                Organon numera las notas y compone la bibliografía.
              </p>
              <button className="primary" onClick={() => setNaming({ mode: 'new', value: '' })}>+ Nuevo texto</button>
              {error && <div className="banner error">{error}</div>}
            </div>
          </main>
        ) : (
          <>
            <main className="draft-main">
              <div className="draft-toolbar">
                {naming?.mode === 'rename' ? (
                  <form className="page-row" onSubmit={(e) => { e.preventDefault(); void submitName() }}>
                    <input autoFocus value={naming.value} onChange={(e) => setNaming({ ...naming, value: e.target.value })} onKeyDown={(e) => e.key === 'Escape' && setNaming(null)} />
                    <button type="submit" className="primary">Renombrar</button>
                    <button type="button" onClick={() => setNaming(null)}>Cancelar</button>
                  </form>
                ) : (
                  <>
                    <strong className="draft-title">{current}</strong>
                    <button className="link subtle" onClick={() => setNaming({ mode: 'rename', value: current })}>Renombrar</button>
                    {confirmTrash ? (
                      <>
                        <span className="muted">¿Mover a la papelera del proyecto?</span>
                        <button className="danger" onClick={() => void trash()}>Sí</button>
                        <button onClick={() => setConfirmTrash(false)}>No</button>
                      </>
                    ) : (
                      <button className="link subtle" onClick={() => setConfirmTrash(true)}>Eliminar</button>
                    )}
                  </>
                )}
                <div className="spacer" />
                <label className="check" title="Muestra cada ficha debajo de la línea que la nombra. Solo se ve en el editor: no se añade al texto.">
                  <input type="checkbox" checked={peekAll} onChange={(e) => setPeekAll(e.target.checked)} data-testid="peek-all" />
                  Ver las fichas en el texto
                </label>
                <label className="inline-field" title="Fichero al que se refieren {f. N} y [f. N] cuando no se nombra otro.">
                  Fichero por defecto
                  <select value={fallback?.name ?? ''} onChange={(e) => setDefaultFichero(e.target.value)} data-testid="draft-fichero">
                    <option value="">— Ninguno —</option>
                    {ficheros.map((f) => <option key={f.id} value={f.name}>{f.name}</option>)}
                  </select>
                </label>
                <span className={`save-state ${save}`} data-testid="save-state">
                  {{ saved: 'Guardado', dirty: 'Sin guardar…', saving: 'Guardando…', conflict: 'Conflicto', error: 'No se pudo guardar' }[save]}
                </span>
              </div>

              <div className="format-bar">
                <div className="segmented" role="group" aria-label="Modo del editor">
                  <button className={mode === 'rich' ? 'current' : ''} onClick={() => setMode('rich')} data-testid="mode-rich" title="Escribe viendo el resultado: títulos, cursivas, citas y números de nota.">Texto</button>
                  <button className={mode === 'markdown' ? 'current' : ''} onClick={() => setMode('markdown')} data-testid="mode-markdown" title="Ve el texto tal como se guarda, con su sintaxis.">Markdown</button>
                </div>
                <span className="bar-sep" />
                {([['bold', 'N', `Negrita (${MOD_KEY}B)`], ['italic', 'C', `Cursiva (${MOD_KEY}I)`], ['h1', 'T1', 'Título'], ['h2', 'T2', 'Apartado'], ['h3', 'T3', 'Subapartado'], ['list', '•', 'Lista (Tab anida un punto)'], ['numbered', '1.', 'Lista numerada'], ['quote', '”', 'Cita en bloque']] as [Format, string, string][]).map(([f, label, title]) => (
                  <button key={f} className={`fmt fmt-${f}`} title={title} aria-label={title} onMouseDown={(e) => e.preventDefault()} onClick={() => format(f)} data-testid={`fmt-${f}`}>{label}</button>
                ))}
              </div>

              {save === 'conflict' && (
                <div className="banner warn">
                  <span>Este texto cambió fuera de Organon desde que lo abriste.</span>
                  <button onClick={() => void reloadFromDisk()}>Cargar la versión del disco</button>
                  <button onClick={() => void flush(true)}>Guardar la mía encima</button>
                </div>
              )}
              {error && <div className="banner error">{error}<button className="link" onClick={() => setError('')}>Cerrar</button></div>}

              <MarkdownEditor
                key={loaded.version} ref={editor} initial={loaded.text}
                ficheros={ficheros} onChange={onChange} describe={describe} peek={peek} peekAll={peekAll} mode={mode} rendered={preview.tokens} quotes={cite.locale === 'es-ES' ? ['«', '»'] : ['“', '”']} revision={ctx}
              />
              <div className="draft-status">
                {words} palabras · {preview.citations} cita(s) · {preview.sources} fuente(s)
                {preview.problems.length > 0 && <button className="link bad" onClick={() => setPanel('preview')}>{preview.problems.length} referencia(s) con problemas</button>}
              </div>
            </main>

            <SidePanel reserve={560}>
              <div className="panel-tabs">
                <button className={panel === 'preview' ? 'current' : ''} onClick={() => setPanel('preview')}>Vista final</button>
                <button className={panel === 'fichas' ? 'current' : ''} onClick={() => setPanel('fichas')} data-testid="tab-fichas">Fichas</button>
              </div>

              {panel === 'preview' ? (
                <>
                  <div className="preview-bar">
                    <label className="check" title="Encendida, la vista final se pone al día mientras escribes. Apagada, solo al pulsar «Actualizar» (más rápido en textos largos).">
                      <input type="checkbox" checked={livePreview} onChange={(e) => setLivePreview(e.target.checked)} data-testid="live-preview" />
                      En vivo
                    </label>
                    {!livePreview && (
                      <>
                        <button onClick={updatePreview} disabled={!previewStale} data-testid="update-preview">Actualizar</button>
                        {previewStale && <span className="muted small">El texto cambió desde la última vista.</span>}
                      </>
                    )}
                  </div>
                  <Problems problems={preview.problems} goTo={goTo} />
                  <Html className="draft-preview" testId="draft-preview" html={preview.html} />
                </>
              ) : (
                // Mientras el editor tiene el foco, deshace cualquier selección que no sea suya: al pulsar
                // en el texto de una ficha se le quita, para poder seleccionarlo y copiarlo.
                <div className="ficha-picker" onMouseDown={(e) => {
                  const active = document.activeElement
                  if (active instanceof HTMLElement && active.closest('.cm-editor') && !(e.target as HTMLElement).closest('button, input, select, textarea, label')) active.blur()
                }}>
                  <div className="page-row">
                    <select value={pickId} onChange={(e) => setPickFichero(e.target.value)}>
                      <option value="">Todos los ficheros</option>
                      {ficheros.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                    </select>
                    <input className="search" placeholder="Buscar fichas…" value={query} onChange={(e) => setQuery(e.target.value)} data-testid="picker-search" />
                  </div>
                  <div className="page-row">
                    <select value={useFilter} onChange={(e) => setUseFilter(e.target.value as typeof useFilter)} data-testid="pick-use-filter" title="Las fichas que ya citas con {f. N} o [f. N]">
                      <option value="todas">Usadas y sin usar</option>
                      <option value="nunca">Sin usar en ningún texto</option>
                      <option value="aqui">Sin usar en este texto</option>
                    </select>
                  </div>
                  <label className="check">
                    <input type="checkbox" checked={fullInNote} onChange={(e) => setFullInNote(e.target.checked)} data-testid="pick-full-in-note" />
                    Poner la cita completa de la ficha en la nota (<code>+</code>)
                  </label>
                  <p className="muted small">
                    {picked.length} ficha(s). «Insertar» pone la cita en el texto, con su nota; «Referenciar», solo la nota. Para citar solo un pedazo, selecciónalo
                    en la tarjeta antes de pulsar.
                  </p>
                  {picked.slice(0, 200).map((f) => (
                    <article key={f.id} className={expanded.has(f.id) ? 'ficha-card pick open' : 'ficha-card pick'} data-testid="picker-card">
                      <header>
                        <span className="ficha-num">{ficheroById.get(f.ficheroId)?.marker} {f.num}</span>
                        <h3>
                          <button className="link ficha-open" onClick={() => onOpenFicha(f.id)} title="Abrir esta ficha en el Fichero" data-testid="pick-open">
                            {f.notaPermanente || <em className="muted">Sin nota permanente</em>}
                          </button>
                        </h3>
                      </header>
                      {f.cita && <blockquote>{f.cita}</blockquote>}
                      {expanded.has(f.id) && (
                        <dl className="ficha-more">
                          {f.tags.length > 0 && <><dt>Tags</dt><dd><div className="tags">{f.tags.map((t) => <span key={t} className="tag">{t}</span>)}</div></dd></>}
                          {f.referencia && <><dt>Obra canónica / referencias</dt><dd>{f.referencia}</dd></>}
                          {f.notas && <><dt>Notas</dt><dd>{f.notas}</dd></>}
                        </dl>
                      )}
                      <button className="link small" onClick={() => toggle(f.id)} data-testid="pick-toggle">{expanded.has(f.id) ? 'Plegar' : 'Ver la ficha completa'}</button>
                      <div className="pick-row">
                        <span className="ficha-citation">{sourceLabel(f)}</span>
                        <UseBadge here={hereUsage.get(f.id) ?? 0} elsewhere={otherUsage.get(f.id) ?? 0} />
                        <div className="spacer" />
                        <button onMouseDown={(e) => e.preventDefault()} onClick={(e) => insertFicha('insert', f, e.currentTarget.closest('article'))} disabled={!f.cita.trim()} data-testid="pick-insert">Insertar</button>
                        <button onMouseDown={(e) => e.preventDefault()} onClick={(e) => insertFicha('cite', f, e.currentTarget.closest('article'))} data-testid="pick-cite">Referenciar</button>
                      </div>
                    </article>
                  ))}
                  {picked.length > 200 && <p className="muted small">Se muestran las 200 primeras: afina la búsqueda.</p>}
                </div>
              )}
            </SidePanel>
          </>
        )}
      </div>
      {createPortal(<Html className="print-doc draft-preview" html={printHtml} />, document.body)}
    </div>
  )
}

/** Cuántas veces citan la ficha este texto y los demás. */
function UseBadge({ here, elsewhere }: { here: number; elsewhere: number }) {
  if (!here && !elsewhere) return <span className="use-badge none" data-testid="use-badge">sin usar</span>
  const parts = [here && `${here} aquí`, elsewhere && `${elsewhere} en otros textos`].filter(Boolean)
  return <span className="use-badge" title={`Citada ${here + elsewhere} ${here + elsewhere === 1 ? 'vez' : 'veces'}`} data-testid="use-badge">{parts.join(' · ')}</span>
}
