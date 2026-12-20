// El buscador (⌘O): una barra en medio de la ventana que encuentra fichas, textos y fuentes, y
// ejecuta las acciones comunes de Organon.
import { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { authorsLabel, canonicalText, yearLabel } from '../citations'
import { canonicalRef, splitFrontMatter } from '../draft'
import { listFichas, listFicheros, listSources } from '../store'
import { Doc, foldText, highlightRanges, numberQuery, plainMarkdown, prepareQuery, score, snippet, toPlain, type Query } from '../search'
import type { Ficha, Fichero, Source } from '../types'
import { readAllDrafts } from '../usage'
import { useEscape } from '../useEscape'
import { hasUnsaved } from '../unsaved'

export interface PaletteAction {
  id: string
  label: string
  /** Otras palabras con que se puede buscar («crear», «preferencias»…). */
  keywords: string
  shortcut?: string
  /** No cierra la ficha que se esté editando (p. ej. los Ajustes); lo demás sí, y se avisa antes. */
  keepsForms?: boolean
  run: () => void
}

interface Props {
  actions: PaletteAction[]
  onClose: () => void
  /** `inPdf`: abrirla en su pasaje del PDF (⌘↵) en vez de en el Fichero. */
  onOpenFicha: (f: Ficha, inPdf: boolean) => void
  /** `edit`: abrir la ficha de la fuente (⌘↵) en vez de su PDF. */
  onOpenSource: (s: Source, edit: boolean) => void
  onOpenDraft: (name: string, match?: { from: number; to: number; needle: string }) => void
}

type Group = 'acciones' | 'fichas' | 'textos' | 'fuentes'
/** Qué es cada resultado, en la etiqueta de su fila. */
const KIND: Record<Group, string> = { acciones: 'Acción', fichas: 'Ficha', textos: 'Texto', fuentes: 'Fuente' }
/** Con empates, este orden. */
const BASE: Group[] = ['acciones', 'fichas', 'textos', 'fuentes']
/** Cuántos resultados se ven antes de «Ver más», y cuántos más cada vez. */
const LIMIT = 12
const MORE = 40

interface DraftItem { name: string; text: string; offset: number }

type Row =
  | { kind: 'item'; group: Group; key: string; doc: Doc<unknown>; hits: ReturnType<typeof score> }
  | { kind: 'more'; hidden: number }

/** Un texto con las palabras de la búsqueda resaltadas. */
function Marked({ text, words, ranges }: { text: string; words: string[]; ranges?: [number, number][] }) {
  const rs = ranges ?? (words.length ? highlightRanges(text, words) : [])
  if (!rs.length) return <>{text}</>
  const out: ReactNode[] = []
  let last = 0
  rs.forEach(([a, b], i) => {
    if (a > last) out.push(text.slice(last, a))
    out.push(<mark key={i}>{text.slice(a, b)}</mark>)
    last = b
  })
  out.push(text.slice(last))
  return <>{out}</>
}

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()
/** Cuántas veces aparecen las palabras (sin contar dos veces lo que se solapa), sin guardar dónde. */
const countMatches = (folded: string, words: string[]) => {
  const spans: [number, number][] = []
  for (const w of words) for (let at = folded.indexOf(w); at >= 0; at = folded.indexOf(w, at + w.length)) spans.push([at, at + w.length])
  spans.sort((a, b) => a[0] - b[0])
  let n = 0
  let end = -1
  for (const [a, b] of spans) {
    if (a > end) n++
    end = Math.max(end, b)
  }
  return n
}
/** Cuántas veces aparece la frase entera (con más de una palabra). */
const phraseCount = (folded: string, q: Query) => {
  if (q.words.length < 2 || !q.phrase) return 0
  let n = 0
  for (let at = folded.indexOf(q.phrase); at >= 0; at = folded.indexOf(q.phrase, at + q.phrase.length)) n++
  return n
}
/**
 * Los textos ya preparados para buscar (plegados y sin Markdown), de una vez a otra que se abre el
 * buscador: con una tesis larga, prepararlos es lo que más tarda. Se rehacen solo si el texto cambió.
 */
const draftCache = new Map<string, { item: DraftItem; doc: Doc<DraftItem>; plain?: ReturnType<typeof plainMarkdown> }>()
const draftDoc = (d: { name: string; text: string }) => {
  const hit = draftCache.get(d.name)
  if (hit && hit.item.text === d.text) return hit
  const item: DraftItem = { name: d.name, text: d.text, offset: splitFrontMatter(d.text).offset }
  const entry = { item, doc: new Doc(item, [{ text: d.name, weight: 3 }, { text: d.text, weight: 1 }]) }
  draftCache.set(d.name, entry)
  return entry
}
const plainOf = (d: DraftItem) => {
  const entry = draftCache.get(d.name)
  if (entry && entry.item === d) return (entry.plain ??= plainMarkdown(d.text))
  return plainMarkdown(d.text)
}

export function Palette({ actions, onClose, onOpenFicha, onOpenSource, onOpenDraft }: Props) {
  const [query, setQuery] = useState('')
  const deferred = useDeferredValue(query)
  const [data, setData] = useState<{ fichas: Ficha[]; ficheros: Fichero[]; sources: Source[]; drafts: DraftItem[]; complete: boolean } | null>(null)
  const [selected, setSelected] = useState(0)
  const [shown, setShown] = useState(LIMIT)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  // El ratón solo elige cuando de verdad se mueve (no cuando la lista se desplaza bajo él).
  const mouseMoved = useRef(false)

  useEscape(onClose)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const [fichas, ficheros, sources] = await Promise.all([listFichas(), listFicheros(), listSources()])
      // Los textos se leen del disco; mientras, ya se puede buscar en lo demás.
      if (!cancelled) setData({ fichas, ficheros, sources, drafts: [], complete: false })
      const all = await readAllDrafts().catch(() => [])
      for (const name of [...draftCache.keys()]) if (!all.some((d) => d.name === name)) draftCache.delete(name)
      const drafts = all.map((d) => draftDoc(d).item)
      if (!cancelled) setData({ fichas, ficheros, sources, drafts, complete: true })
    })()
    return () => { cancelled = true }
  }, [])

  // ---- Documentos: cada cosa con sus campos y su peso -------------------------------------
  const sourceById = useMemo(() => new Map((data?.sources ?? []).map((s) => [s.id, s])), [data])
  const ficheroById = useMemo(() => new Map((data?.ficheros ?? []).map((f) => [f.id, f])), [data])
  const sourceLabel = (f: Ficha) => {
    const s = f.sourceId ? sourceById.get(f.sourceId) : undefined
    if (!s) return ''
    const where = canonicalText(canonicalRef(s, f)) || (f.pageLabel ? `p. ${f.pageLabel}` : '')
    return `${[authorsLabel(s.csl), yearLabel(s.csl)].filter(Boolean).join(' ')}${where ? `, ${where}` : ''}`
  }

  const actionDocs = useMemo(() => actions.map((a) => new Doc(a, [{ text: a.label, weight: 3 }, { text: a.keywords, weight: 1.5 }])), [actions])
  const dataDocs = useMemo(() => {
    if (!data) return { fichas: [], textos: [], fuentes: [] }
    const fichas = data.fichas.map((f) => new Doc(f, [
      { text: f.notaPermanente, weight: 3 },
      { text: f.cita, weight: 2 },
      { text: f.tags.join(' · '), weight: 2.5 },
      { text: f.referencia, weight: 1.5 },
      { text: sourceLabel(f), weight: 1.2 },
      { text: f.notas, weight: 1 },
      { text: Object.values(f.extra ?? {}).join(' · '), weight: 0.8 },
    ]))
    const textos = data.drafts.map((d) => draftDoc(d).doc)
    const fuentes = data.sources.map((s) => new Doc(s, [
      { text: s.csl.title ?? '', weight: 3 },
      { text: authorsLabel(s.csl), weight: 3 },
      { text: s.citekey, weight: 2.5 },
      { text: yearLabel(s.csl), weight: 2 },
      { text: s.csl['container-title'] ?? '', weight: 1.5 },
      { text: [s.csl.publisher, (s.csl.editor ?? []).map((p: { family?: string }) => p.family).join(' ')].filter(Boolean).join(' '), weight: 1 },
    ]))
    return { fichas, textos, fuentes }
    // sourceLabel depende solo de `data`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])
  const docs = useMemo(() => ({ acciones: actionDocs, ...dataDocs }), [actionDocs, dataDocs])

  // ---- Resultados ------------------------------------------------------------------------
  const q: Query = useMemo(() => prepareQuery(deferred), [deferred])
  const results = useMemo(() => {
    const empty = !q.words.length
    const out: Record<Group, { doc: Doc<unknown>; hits: ReturnType<typeof score> }[]> = { acciones: [], fichas: [], textos: [], fuentes: [] }
    if (empty) {
      out.acciones = docs.acciones.map((doc) => ({ doc, hits: null }))
      return { out }
    }
    for (const g of ['acciones', 'fichas', 'textos', 'fuentes'] as Group[]) {
      const scored: { doc: Doc<unknown>; hits: ReturnType<typeof score> }[] = []
      for (const doc of docs[g] as Doc<unknown>[]) {
        const s = score(doc, q)
        if (s) scored.push({ doc, hits: s })
      }
      scored.sort((a, b) => b.hits!.score - a.hits!.score)
      out[g] = scored
    }
    // «12» o «f. 12»: la ficha con ese número va primero.
    const n = numberQuery(deferred)
    if (n) {
      const exact = docs.fichas.filter(({ item: f }) => f.num === n.num && (!n.prefix || foldText(ficheroById.get(f.ficheroId)?.marker ?? '').replace(/\.$/, '').startsWith(n.prefix)))
      if (exact.length) {
        const ids = new Set(exact.map((d) => d.item.id))
        out.fichas = [...exact.map((doc) => ({ doc: doc as Doc<unknown>, hits: { score: Infinity, hits: [] } })), ...out.fichas.filter((r) => !ids.has((r.doc.item as Ficha).id))]
      }
    }
    return { out }
  }, [docs, q, deferred, ficheroById])

  // Una sola lista, de la mejor coincidencia a la peor, sea ficha, texto, fuente o acción.
  const ranked = useMemo(() => {
    const all = BASE.flatMap((group) => results.out[group].map((r, i) => ({ ...r, group, key: `${group}:${i}` })))
    const s = (r: (typeof all)[number]) => r.hits?.score ?? 0
    return all.sort((a, b) => (s(a) === s(b) ? BASE.indexOf(a.group) - BASE.indexOf(b.group) : s(b) > s(a) ? 1 : -1))
  }, [results])
  const limit = q.words.length ? shown : ranked.length
  const rows: Row[] = ranked.slice(0, limit).map((r) => ({ kind: 'item', group: r.group, key: r.key, doc: r.doc, hits: r.hits }))
  if (ranked.length > limit) rows.push({ kind: 'more', hidden: ranked.length - limit })
  const selectable = rows.map((_, i) => i)
  const current = Math.min(selected, selectable.length - 1)
  const currentRow = current >= 0 ? rows[selectable[current]] : undefined

  // Al cambiar la búsqueda, se vuelve al primer resultado y se recorta la lista.
  useEffect(() => { setSelected(0); setShown(LIMIT) }, [deferred])

  // Hay una ficha a medio editar: abrir otra cosa la cerraría. El primer Intro avisa; el segundo, sobre
  // el mismo resultado, la descarta y abre.
  const [discarding, setDiscarding] = useState<string | null>(null)
  useEffect(() => setDiscarding(null), [deferred, selected])

  // Intro pulsado antes de que llegaran los resultados: se abre el primero en cuanto llegan.
  const enterPending = useRef<boolean | null>(null)
  useEffect(() => {
    if (enterPending.current === null || deferred !== query || !data?.complete) return
    const alt = enterPending.current
    enterPending.current = null
    activate(selectable.length ? rows[selectable[0]] : undefined, alt)
  })

  useLayoutEffect(() => {
    list.current?.querySelector('.pal-row.selected')?.scrollIntoView({ block: 'nearest' })
  }, [current, rows.length])

  // ---- Abrir ---------------------------------------------------------------------------
  const canOpenInPdf = (f: Ficha) => !!f.sourceId && !!sourceById.get(f.sourceId)?.pdfFile

  const activate = (row: Row | undefined, alt: boolean) => {
    if (!row) return
    if (row.kind === 'more') {
      setShown((n) => n + MORE)
      return
    }
    const item = row.doc.item
    const closesForms = row.group !== 'acciones' || !(item as PaletteAction).keepsForms
    if (closesForms && hasUnsaved() && discarding !== row.key) {
      setDiscarding(row.key)
      return
    }
    if (row.group === 'acciones') {
      onClose()
      ;(item as PaletteAction).run()
    } else if (row.group === 'fichas') {
      const f = item as Ficha
      onClose()
      onOpenFicha(f, alt && canOpenInPdf(f))
    } else if (row.group === 'fuentes') {
      onClose()
      onOpenSource(item as Source, alt)
    } else {
      const d = item as DraftItem
      const hit = row.hits?.hits.find((h) => h.field === 1)
      onClose()
      onOpenDraft(d.name, hit ? { from: hit.start, to: hit.end, needle: d.text.slice(hit.start, hit.end) } : undefined)
    }
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return
    const move = (delta: number) => {
      e.preventDefault()
      mouseMoved.current = false
      if (!selectable.length) return
      setSelected((current + delta + selectable.length) % selectable.length)
    }
    if (e.key === 'ArrowDown') move(1)
    else if (e.key === 'ArrowUp') move(-1)
    else if (e.key === 'PageDown') move(Math.min(8, selectable.length - 1 - current) || 0)
    else if (e.key === 'PageUp') move(-Math.min(8, current) || 0)
    else if (e.key === 'Enter') {
      e.preventDefault()
      const alt = e.metaKey || e.ctrlKey
      // Si los resultados aún no siguen a lo escrito (se escribió deprisa), se espera a que lo hagan:
      // Intro abre el primero de lo que de verdad se buscó.
      if (deferred !== query || !data?.complete) enterPending.current = alt
      else activate(currentRow, alt)
    }
  }

  // ---- Pintar --------------------------------------------------------------------------
  const words = q.words
  // El fragmento y el recuento de un texto recorren el texto entero: una vez por búsqueda, no en cada
  // flecha.
  const draftRows = useMemo(() => new Map<Doc<unknown>, { body: ReturnType<typeof snippet>; count: number }>(), [results])
  const draftRow = (doc: Doc<DraftItem>, hits: { field: number; start: number }[]) => {
    let info = draftRows.get(doc)
    if (!info) {
      const hit = hits.find((h) => h.field === 1)
      // El fragmento se toma del texto sin las marcas de Markdown, para que se lea como en la página.
      const plain = plainOf(doc.item)
      const body = snippet(plain.text, hit ? toPlain(plain.map, hit.start) : 0, words, 170)
      const count = !hit ? 0 : phraseCount(doc.foldedField(1).text, q) || countMatches(doc.foldedField(1).text, words)
      draftRows.set(doc, (info = { body, count }))
    }
    return info
  }
  const renderItem = (row: Extract<Row, { kind: 'item' }>) => {
    const hits = row.hits?.hits ?? []
    if (row.group === 'acciones') {
      const a = row.doc.item as PaletteAction
      return (
        <>
          <span className="pal-main"><span className="pal-title"><Marked text={a.label} words={words} /></span></span>
          {a.shortcut && <kbd>{a.shortcut}</kbd>}
        </>
      )
    }
    if (row.group === 'fichas') {
      const f = row.doc.item as Ficha
      const doc = row.doc as Doc<Ficha>
      const marker = ficheroById.get(f.ficheroId)?.marker ?? ''
      // El fragmento: la mejor coincidencia fuera de la nota permanente; si no la hay, el comienzo de la cita.
      const hit = hits.find((h) => h.field > 0 && h.field !== 4)
      const body = hit ? snippet(doc.fields[hit.field].text, hit.start, words, 150) : f.cita ? snippet(f.cita, 0, words, 150) : null
      const label = hit ? ({ 2: 'Tags: ', 3: 'Ref.: ', 5: 'Notas: ' } as Record<number, string>)[hit.field] ?? '' : ''
      const quoted = !hit || hit.field === 1
      return (
        <>
          <span className="pal-main">
            <span className="pal-title">
              <span className="pal-num">{marker} {f.num}</span>
              {f.notaPermanente ? <Marked text={oneLine(f.notaPermanente)} words={words} /> : <em className="muted">Sin nota permanente</em>}
            </span>
            {body && body.text && <span className="pal-snippet">{label}{quoted && '«'}<Marked text={body.text} words={words} ranges={body.ranges} />{quoted && '»'}</span>}
          </span>
          <span className="pal-meta"><Marked text={sourceLabel(f) || 'sin fuente'} words={words} /></span>
        </>
      )
    }
    if (row.group === 'fuentes') {
      const s = row.doc.item as Source
      const who = [authorsLabel(s.csl), yearLabel(s.csl)].filter(Boolean).join(' · ')
      const where = [s.csl['container-title'], s.citekey].filter(Boolean).join(' · ')
      return (
        <>
          <span className="pal-main">
            <span className="pal-title"><Marked text={oneLine(s.csl.title ?? s.citekey)} words={words} /></span>
            <span className="pal-snippet">{who && <><Marked text={who} words={words} />{where && ' — '}</>}<Marked text={where} words={words} /></span>
          </span>
          <span className="pal-meta">{s.pdfFile ? 'PDF' : 'sin PDF'}</span>
        </>
      )
    }
    const d = row.doc.item as DraftItem
    const { body, count } = draftRow(row.doc as Doc<DraftItem>, hits)
    return (
      <>
        <span className="pal-main">
          <span className="pal-title"><Marked text={d.name} words={words} /></span>
          {body.text && <span className="pal-snippet"><Marked text={body.text} words={words} ranges={body.ranges} /></span>}
        </span>
        {count > 0 && <span className="pal-meta">{count === 1 ? '1 coincidencia' : `${count} coincidencias`}</span>}
      </>
    )
  }

  const hint = (() => {
    if (!currentRow) return null
    if (discarding && currentRow.kind === 'item' && currentRow.key === discarding) {
      return <span className="pal-warn" data-testid="palette-discard">La ficha que estás editando tiene cambios sin guardar. <kbd>↵</kbd> otra vez para descartarlos y abrir esto</span>
    }
    if (currentRow.kind === 'more') return <><kbd>↵</kbd> Ver más</>
    switch (currentRow.group) {
      case 'acciones': return <><kbd>↵</kbd> Hacerlo</>
      case 'textos': return <><kbd>↵</kbd> Abrir el texto{currentRow.hits?.hits.some((h) => h.field === 1) ? ' en la coincidencia' : ''}</>
      case 'fuentes': {
        const s = currentRow.doc.item as Source
        return s.pdfFile ? <><kbd>↵</kbd> Abrir el PDF <span className="pal-sep">·</span> <kbd>⌘↵</kbd> Editar la fuente</> : <><kbd>↵</kbd> Editar la fuente</>
      }
      case 'fichas': {
        const f = currentRow.doc.item as Ficha
        return canOpenInPdf(f)
          ? <><kbd>↵</kbd> Abrir en el Fichero <span className="pal-sep">·</span> <kbd>⌘↵</kbd> {f.anchor ? 'Abrir en su pasaje del PDF' : 'Abrir en el PDF para marcar su pasaje'}</>
          : <><kbd>↵</kbd> Abrir en el Fichero</>
      }
    }
  })()

  const total = data ? `${data.fichas.length} fichas, ${data.drafts.length} textos y ${data.sources.length} fuentes` : ''

  return (
    <div className="palette-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-label="Buscar en Organon" data-testid="palette">
        <div className="pal-input">
          <span className="pal-icon" aria-hidden>⌕</span>
          <input
            ref={input} autoFocus value={query} spellCheck={false} autoComplete="off"
            placeholder="Busca fichas, textos y fuentes, o una acción…"
            onChange={(e) => setQuery(e.target.value)} onKeyDown={onKeyDown}
            role="combobox" aria-expanded aria-controls="pal-list" aria-activedescendant={currentRow ? `pal-${selectable[current]}` : undefined}
            data-testid="palette-input"
          />
          {q.words.length > 0 && <span className="pal-total" data-testid="palette-total">{ranked.length === 1 ? '1 resultado' : `${ranked.length} resultados`}</span>}
          {query && <button className="pal-clear" onClick={() => { setQuery(''); input.current?.focus() }} aria-label="Borrar la búsqueda" tabIndex={-1}>✕</button>}
        </div>
        <div className="pal-list" id="pal-list" role="listbox" ref={list} onMouseMove={() => { mouseMoved.current = true }}>
          {rows.map((row, i) => {
            const idx = selectable.indexOf(i)
            const isSel = idx === current
            const common = {
              id: `pal-${i}`, role: 'option', 'aria-selected': isSel,
              className: `pal-row ${row.kind === 'more' ? 'more' : row.group}${isSel ? ' selected' : ''}`,
              onMouseEnter: () => { if (mouseMoved.current) setSelected(idx) },
              onMouseDown: (e: React.MouseEvent) => e.preventDefault(),
              onClick: (e: React.MouseEvent) => activate(row, e.metaKey || e.ctrlKey),
            }
            if (row.kind === 'more') return <div key="more" {...common} data-testid="palette-more">Ver {Math.min(MORE, row.hidden)} más… <span className="muted">(quedan {row.hidden})</span></div>
            return <div key={row.key} {...common} data-testid="palette-row"><span className="pal-kind">{KIND[row.group]}</span>{renderItem(row)}</div>
          })}
          {q.words.length > 0 && selectable.length === 0 && (
            <div className="pal-empty">Nada coincide con «{deferred.trim()}».{data && !data.complete && ' (Aún se están leyendo los textos.)'}</div>
          )}
          {!q.words.length && <div className="pal-empty small">Escribe para buscar en {total || 'el proyecto'}. Sin acentos ni mayúsculas; las palabras, en cualquier orden.</div>}
        </div>
        <div className="pal-foot">
          <span>{hint}</span>
          <span className="pal-keys"><kbd>↑</kbd><kbd>↓</kbd> elegir <span className="pal-sep">·</span> <kbd>esc</kbd> cerrar</span>
        </div>
      </div>
    </div>
  )
}
