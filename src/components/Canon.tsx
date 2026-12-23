// Cita canónica en el Lector: el mapa canónico de la fuente (acd), el panel para detectarlo y
// marcarlo, y el globo de cada ancla o propuesta.
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  acceptCandidates, addAnchor, anchorsOf, clearDetected, formatRef, refAt, removeAnchor, updateAnchor,
  detectWithReport, suggestAt,
  type Anchor as CanonAnchor, type Candidate, type DetectReport, type Position, type PreparedText,
} from 'acd'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { newCanon, PLACEHOLDERS, preparedText, readPdfText, readRef, SCHEMES, schemeOf, withScheme, type CanonEntry } from '../canon'
import { getCanon, saveCanon } from '../store'
import { useEscape } from '../useEscape'

/** Confianza a partir de la cual «Aceptar las seguras» acepta una propuesta sin revisarla. */
const SAFE = 0.8
const DEFAULT_SCHEME = 'ordinatio'

export interface Canon {
  entry: CanonEntry | null
  /** Esquema elegido (el del mapa, o el que se usará al crearlo). */
  schemeId: string
  candidates: Candidate[]
  report: DetectReport | null
  /** Texto del PDF ya analizado (para la columna de cada punto), o null si aún no se leyó. */
  text: PreparedText | null
  /** «Leyendo 12/55…» mientras se lee el PDF. */
  reading: string
  error: string
  /** El mapa se hizo con otro PDF (otra huella): lo marcado puede no caer en su sitio. */
  otherPdf: boolean
  setError: (e: string) => void
  /** Cambia el mapa y lo guarda. Lanza si el cambio no vale (un valor que el esquema no admite). */
  change: (fn: (e: CanonEntry) => CanonEntry) => void
  setScheme: (id: string) => void
  detect: (schemeId?: string) => Promise<void>
  accept: (c: Candidate, set?: Record<string, string>) => void
  acceptSafe: () => void
  discard: (c: Candidate) => void
  discardAll: () => void
}

export function useCanon(sourceId: string, doc: PDFDocumentProxy | null, enabled: boolean): Canon {
  const [entry, setEntry] = useState<CanonEntry | null>(null)
  const [schemeId, setSchemeId] = useState(DEFAULT_SCHEME)
  const [candidates, setCandidates] = useState<Candidate[]>([])
  const [report, setReport] = useState<DetectReport | null>(null)
  const [text, setText] = useState<PreparedText | null>(null)
  const [reading, setReading] = useState('')
  const [error, setError] = useState('')
  const entryRef = useRef<CanonEntry | null>(null)
  entryRef.current = entry

  useEffect(() => {
    setEntry(null)
    setCandidates([])
    setReport(null)
    setError('')
    if (!enabled) return
    let alive = true
    void getCanon(sourceId).then(({ entry: e, error: err }) => {
      if (!alive) return
      setEntry(e)
      if (e) setSchemeId(e.scheme)
      if (err) setError(err)
    })
    return () => { alive = false }
  }, [sourceId, enabled])

  useEffect(() => { setText(doc ? preparedText(doc) : null) }, [doc])

  const pdfInfo = useCallback(() => (doc ? { fingerprint: doc.fingerprints[0] ?? undefined, pages: doc.numPages } : undefined), [doc])

  const save = useCallback((next: CanonEntry) => {
    entryRef.current = next
    setEntry(next)
    saveCanon(sourceId, next).catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [sourceId])

  const change = useCallback((fn: (e: CanonEntry) => CanonEntry) => {
    const base = entryRef.current ?? newCanon(schemeId, pdfInfo())
    save(fn(base))
  }, [save, schemeId, pdfInfo])

  const setScheme = useCallback((id: string) => {
    setSchemeId(id)
    setCandidates([])
    setReport(null)
    if (entryRef.current) save(withScheme(entryRef.current, id))
  }, [save])

  const detect = useCallback(async (id?: string) => {
    if (!doc) return
    const scheme = id ?? schemeId
    if (id) setScheme(id)
    setError('')
    try {
      const t = text ?? await readPdfText(doc, (n, total) => setReading(`Leyendo ${n}/${total}…`))
      setText(t)
      setReading('Buscando…')
      // Deja pintar el «Buscando…» antes de la detección, que es síncrona.
      await new Promise((r) => setTimeout(r, 0))
      const base = entryRef.current ? withScheme(entryRef.current, scheme) : newCanon(scheme, pdfInfo())
      // Se detecta con todos los esquemas incluidos a la vista, para que el informe pueda decir «con
      // «X» encuentro tantas» si no hay marcas del elegido. El mapa guardado sigue con el suyo.
      const known = base.map.schemes.map((s) => s.id)
      const r = detectWithReport({ ...base.map, schemes: [...base.map.schemes, ...SCHEMES.filter((s) => !known.includes(s.id))] }, scheme, t)
      setCandidates(r.candidates)
      setReport(r.report)
    } catch (e) {
      setCandidates([])
      setReport(null)
      setError(`La detección falló: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setReading('')
    }
  }, [doc, schemeId, text, setScheme, pdfInfo])

  const accept = useCallback((c: Candidate, set?: Record<string, string>) => {
    change((e) => ({ ...e, map: acceptCandidates(e.map, [set ? { ...c, set } : c]) }))
    setCandidates((cs) => cs.filter((x) => x !== c))
  }, [change])

  const acceptSafe = useCallback(() => {
    const safe = candidates.filter((c) => c.status === 'ok' && c.confidence >= SAFE)
    if (!safe.length) return
    change((e) => ({ ...e, map: acceptCandidates(e.map, safe) }))
    setCandidates((cs) => cs.filter((c) => !safe.includes(c)))
  }, [candidates, change])

  const discard = useCallback((c: Candidate) => setCandidates((cs) => cs.filter((x) => x !== c)), [])
  const discardAll = useCallback(() => { setCandidates([]); setReport(null) }, [])

  const fingerprint = entry?.map.pdf?.fingerprint
  const otherPdf = !!(fingerprint && doc && doc.fingerprints[0] && doc.fingerprints[0] !== fingerprint)

  return { entry, schemeId, candidates, report, text, reading, error, otherPdf, setError, change, setScheme, detect, accept, acceptSafe, discard, discardAll }
}

/** Texto de una propuesta: su valor o, si es sospechosa, lo leído y la corrección. */
export function candidateLabel(entry: CanonEntry | null, schemeId: string, c: Candidate): string {
  const scheme = entry?.map.schemes.find((s) => s.id === schemeId) ?? SCHEMES.find((s) => s.id === schemeId)!
  if (c.status === 'ok') return formatRef(scheme, c.set)
  return `${c.found}${c.correction ? ` → ${formatRef(scheme, c.correction.set)}` : ' ?'}`
}

const PLACE: Record<Candidate['where'], string> = { margin: 'en el margen', inline: 'dentro del texto', lineStart: 'al principio de línea', heading: 'en un encabezado' }

/** Lo que se dibuja sobre las hojas mientras el panel está abierto: anclas y propuestas. */
export interface CanonPin {
  key: string
  page: number
  y: number
  column?: number
  label: string
  cls: string
}

export function canonPins(canon: Canon): CanonPin[] {
  const pins: CanonPin[] = []
  const { entry } = canon
  if (entry) {
    const scheme = schemeOf(entry)
    for (const a of anchorsOf(entry.map, entry.scheme)) {
      pins.push({ key: `a:${a.id}`, page: a.page, y: a.y, column: a.column, label: a.stop ? 'fin del texto' : formatRef(scheme, a.set), cls: `anchor ${a.origin}${a.stop ? ' stop' : ''}` })
    }
  }
  canon.candidates.forEach((c, i) => {
    pins.push({ key: `c:${i}`, page: c.page, y: c.y, column: c.column, label: candidateLabel(entry, canon.schemeId, c), cls: c.status === 'ok' ? 'cand' : 'sus' })
  })
  return pins
}

// ---- Panel ----------------------------------------------------------------------------

interface PanelProps {
  canon: Canon
  marking: boolean
  onMarking: () => void
  /** Lleva a una propuesta y abre su globo. */
  onCandidate: (index: number) => void
  /** Fichas con pasaje y sin referencia que el mapa sabe citar. */
  fillable: number
  onFill: () => void
  onClose: () => void
}

export function CanonPanel({ canon, marking, onMarking, onCandidate, fillable, onFill, onClose }: PanelProps) {
  const { entry, schemeId, candidates, report, reading, error } = canon
  const scheme = entry?.map.schemes.find((s) => s.id === schemeId) ?? SCHEMES.find((s) => s.id === schemeId)!
  const anchors = entry ? anchorsOf(entry.map, schemeId) : []
  const manual = anchors.filter((a) => a.origin === 'manual').length
  const ok = candidates.filter((c) => c.status === 'ok')
  const sus = candidates.filter((c) => c.status === 'suspicious')
  const safe = ok.filter((c) => c.confidence >= SAFE).length
  // Para revisar una a una: las sospechosas y las seguras con poca confianza.
  const review = candidates.map((c, i) => ({ c, i })).filter(({ c }) => c.status === 'suspicious' || c.confidence < SAFE)
  const other = report?.otherSchemes?.[0]
  // Quitar lo detectado pide confirmación en el propio panel (window.confirm no siempre se ve en la app).
  const [confirming, setConfirming] = useState(false)
  const clearAll = () => {
    setConfirming(false)
    canon.change((e) => ({ ...e, map: clearDetected(e.map, e.scheme) }))
  }

  return (
    <div className="canon-panel" data-testid="canon-panel">
      <header className="canon-head">
        <h2>Cita canónica</h2>
        <button className="link" onClick={onClose}>Cerrar</button>
      </header>
      <label className="canon-scheme">
        <span>Esquema</span>
        <select value={schemeId} onChange={(e) => canon.setScheme(e.target.value)} data-testid="canon-scheme">
          {SCHEMES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          {entry?.map.schemes.filter((s) => !SCHEMES.some((b) => b.id === s.id)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </label>
      {scheme.description && <p className="muted small">{scheme.description}</p>}

      {canon.otherPdf && <div className="banner warn">Este mapa se hizo con otro PDF de la fuente: revisa que las anclas caigan en su sitio.</div>}
      {error && <div className="banner error"><span>{error}</span><button className="link" onClick={() => canon.setError('')}>Cerrar</button></div>}

      <p className="canon-summary" data-testid="canon-summary">
        {anchors.length === 0
          ? <>Sin anclas. Marca primero dónde empieza el texto (p. ej. «{PLACEHOLDERS[schemeId] ?? 'n. 1'}»): la detección busca desde la primera ancla, y así se salta el estudio introductorio.</>
          : <>{anchors.length} {anchors.length === 1 ? 'ancla' : 'anclas'} ({manual} a mano, {anchors.length - manual} detectadas).</>}
      </p>

      <div className="canon-actions">
        <button className={marking ? 'on' : ''} aria-pressed={marking} onClick={onMarking} title="Pulsa en la hoja a la altura donde empieza un lugar (tecla M)" data-testid="canon-mark">
          ⌖ Marcar
        </button>
        <button className="primary" onClick={() => void canon.detect()} disabled={!!reading} data-testid="canon-detect">{reading || 'Detectar'}</button>
      </div>

      {report?.message && (
        <div className="banner warn" data-testid="canon-why">
          <span>{report.message}</span>
          {other && <button onClick={() => void canon.detect(other.id)}>Usar «{other.name}»</button>}
        </div>
      )}

      {candidates.length > 0 && (
        <section className="canon-candidates">
          <p>
            <strong>{candidates.length} {candidates.length === 1 ? 'propuesta' : 'propuestas'}</strong>: {ok.length} {ok.length === 1 ? 'segura' : 'seguras'}, {sus.length} {sus.length === 1 ? 'sospechosa' : 'sospechosas'}. Ninguna entra al mapa hasta que la aceptas.
          </p>
          <div className="canon-actions">
            {safe > 0 && <button className="primary" onClick={canon.acceptSafe} data-testid="canon-accept-safe">Aceptar las seguras ({safe})</button>}
            <button className="link" onClick={canon.discardAll}>Descartarlas</button>
          </div>
          {review.length > 0 && (
            <>
              <p className="muted small">Por revisar (pulsa una para ir a ella):</p>
              <ul className="canon-review">
                {review.map(({ c, i }) => (
                  <li key={i} className={c.status === 'ok' ? 'cand' : 'sus'} onClick={() => onCandidate(i)}>
                    <span>{candidateLabel(entry, schemeId, c)}</span>
                    <span className="muted small">hoja {c.page} · {Math.round(c.confidence * 100)} %</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      {fillable > 0 && (
        <section className="canon-fill">
          <p>{fillable === 1 ? 'Una ficha' : `${fillable} fichas`} de esta fuente {fillable === 1 ? 'tiene' : 'tienen'} el pasaje marcado pero no su referencia canónica.</p>
          <button onClick={onFill} data-testid="canon-fill">Ponérsela{fillable === 1 ? '' : 's'}</button>
        </section>
      )}

      <details className="canon-help">
        <summary>Cómo funciona</summary>
        <p>Un <strong>ancla</strong> dice «desde aquí rige esta referencia». Basta marcar lo que cambia: lo demás se hereda del ancla anterior.</p>
        <p><strong>Detectar</strong> busca las marcas impresas del esquema (números del margen, «[29]», «(29)», encabezados como «Quaestio II»). Las verdes son seguras; las naranjas rompen la secuencia y hay que revisarlas.</p>
        <p><strong>Marcar</strong>: pulsa en la hoja a la altura donde empieza un lugar. Propone el valor siguiente; también puedes marcar dónde termina el texto (notas, índices).</p>
        <p>Al hacer una ficha de un pasaje, su referencia canónica se rellena sola y se cita en lugar de la página.</p>
      </details>

      {anchors.some((a) => a.origin === 'detected') && (
        confirming ? (
          <div className="banner warn" data-testid="canon-clear-confirm">
            <span>¿Quitar todas las anclas detectadas? Lo marcado a mano se queda.</span>
            <button onClick={clearAll} data-testid="canon-clear-yes">Quitarlas</button>
            <button className="link" onClick={() => setConfirming(false)}>Cancelar</button>
          </div>
        ) : (
          <button className="link subtle canon-clear" onClick={() => setConfirming(true)} data-testid="canon-clear">Quitar lo detectado</button>
        )
      )}

      {/* Lo marcado se guarda al momento: «Confirmar citación canónica» solo cierra el panel. */}
      <div className="form-actions column">
        <button className="primary" onClick={onClose} data-testid="canon-done">Confirmar citación canónica</button>
      </div>
    </div>
  )
}

// ---- Globo ----------------------------------------------------------------------------

export type CanonPop =
  | { kind: 'new'; at: { x: number; y: number }; pos: Position }
  | { kind: 'anchor'; at: { x: number; y: number }; id: string }
  | { kind: 'cand'; at: { x: number; y: number }; index: number }

interface PopoverProps {
  pop: CanonPop
  canon: Canon
  onClose: () => void
}

/** Globo de un ancla, de una propuesta o de un ancla nueva (con el campo para escribirla). */
export function CanonPopover({ pop, canon, onClose }: PopoverProps) {
  const { entry, schemeId } = canon
  const scheme = entry?.map.schemes.find((s) => s.id === schemeId) ?? SCHEMES.find((s) => s.id === schemeId)!
  const anchor: CanonAnchor | undefined = pop.kind === 'anchor' ? entry?.map.anchors.find((a) => a.id === pop.id) : undefined
  const cand: Candidate | undefined = pop.kind === 'cand' ? canon.candidates[pop.index] : undefined
  // Editar: el ancla nueva empieza en modo edición; las demás, al pulsar «Corregir».
  const [editing, setEditing] = useState(pop.kind === 'new')
  const suggestions = pop.kind === 'new' && entry ? suggestAt(entry.map, schemeId, pop.pos) : []
  const initial = pop.kind === 'new' ? (suggestions[0] ? formatRef(scheme, suggestions[0].set) : '')
    : anchor ? formatRef(scheme, anchor.set)
    : cand ? formatRef(scheme, (cand.correction ?? cand).set) : ''
  const [value, setValue] = useState(initial)
  const [err, setErr] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)

  useEscape(onClose)
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) onClose() }
    const t = setTimeout(() => window.addEventListener('mousedown', onDown), 0)
    return () => { clearTimeout(t); window.removeEventListener('mousedown', onDown) }
  })
  useEffect(() => { if (editing) input.current?.select() }, [editing])

  // Un ancla o propuesta que ya no existe (se borró o aceptó): nada que mostrar.
  if ((pop.kind === 'anchor' && !anchor) || (pop.kind === 'cand' && !cand)) return null

  const run = (fn: () => void) => {
    try { fn(); onClose() } catch (e) { setErr(e instanceof Error ? e.message : String(e)) }
  }
  const commit = (text: string) => {
    const set = readRef(scheme, text)
    if (!set) return setErr(`No entiendo «${text}» en «${scheme.name}». Escríbelo como se cita: ${PLACEHOLDERS[scheme.id] ?? '…'}.`)
    run(() => {
      if (pop.kind === 'new') canon.change((e) => ({ ...e, map: addAnchor(e.map, { scheme: e.scheme, ...pop.pos, set, origin: 'manual' }) }))
      else if (anchor) canon.change((e) => ({ ...e, map: updateAnchor(e.map, anchor.id!, { set, origin: 'manual' }) }))
      else if (cand) {
        // Corregir una propuesta: entra como ancla a mano, que manda sobre lo detectado.
        canon.change((e) => ({ ...e, map: addAnchor(e.map, { scheme: e.scheme, page: cand.page, y: cand.y, column: cand.column, set, origin: 'manual' }) }))
        canon.discard(cand)
      }
    })
  }
  const remove = () => run(() => canon.change((e) => ({ ...e, map: removeAnchor(e.map, anchor!.id!) })))
  const stopHere = () => run(() => {
    if (pop.kind === 'new') canon.change((e) => ({ ...e, map: addAnchor(e.map, { scheme: e.scheme, ...pop.pos, set: {}, origin: 'manual', stop: true }) }))
  })

  const left = Math.max(8, Math.min(pop.at.x + 8, window.innerWidth - 330))
  const top = Math.max(8, Math.min(pop.at.y + 10, window.innerHeight - 280))
  const title = pop.kind === 'new' ? `Ancla nueva · hoja ${pop.pos.page}`
    : anchor ? (anchor.stop ? 'Fin del texto' : formatRef(scheme, anchor.set))
    : cand!.status === 'ok' ? 'Propuesta' : 'Propuesta sospechosa'

  return (
    <div className="mark-popover canon-popover" ref={box} style={{ left, top }} role="dialog" aria-label={title} data-testid="canon-popover">
      <strong>{title}</strong>
      {anchor && !anchor.stop && entry && (
        <p className="muted small">
          Desde aquí rige {formatRef(scheme, refAt(entry.map, schemeId, anchor)) || '—'}. {anchor.origin === 'manual' ? 'Marcada a mano' : `Detectada (${Math.round((anchor.confidence ?? 0) * 100)} %)`} · hoja {anchor.page}.
        </p>
      )}
      {anchor?.stop && <p className="muted small">Desde aquí no rige ninguna referencia, ni se detecta nada, hasta el ancla siguiente.</p>}
      {cand && (
        <p className="muted small">
          En el PDF: «{cand.found}» ({PLACE[cand.where]}). Regiría {cand.text}. Confianza: {Math.round(cand.confidence * 100)} %.
        </p>
      )}
      {editing && (
        <>
          <input
            ref={input} value={value} placeholder={PLACEHOLDERS[scheme.id] ?? '…'} spellCheck={false} data-testid="canon-input"
            onChange={(e) => { setValue(e.target.value); setErr('') }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(value) } }}
          />
          {suggestions.length > 1 && (
            <div className="canon-suggestions">
              {suggestions.map((s) => (
                <button key={s.kind} type="button" className="link" onClick={() => commit(formatRef(scheme, s.set))} title={`Regiría ${s.text}`}>
                  {formatRef(scheme, s.set)} <span className="muted">→ {s.text}</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {err && <p className="error small" role="alert">{err}</p>}
      <div className="mark-popover-row">
        {editing ? (
          <>
            <button type="button" className="primary" onClick={() => commit(value)} data-testid="canon-save">Guardar</button>
            {pop.kind === 'new' && <button type="button" onClick={stopHere} title="Notas, índices, apéndices: desde aquí no rige nada hasta el ancla siguiente">Aquí termina el texto</button>}
          </>
        ) : cand ? (
          <>
            {cand.correction && <button type="button" className="primary" onClick={() => run(() => canon.accept(cand, cand.correction!.set))}>Aceptar como {formatRef(scheme, cand.correction.set)}</button>}
            <button type="button" className={cand.correction ? '' : 'primary'} onClick={() => run(() => canon.accept(cand))} data-testid="canon-accept">{cand.status === 'ok' ? 'Aceptar' : 'Aceptar tal cual'}</button>
            <button type="button" onClick={() => setEditing(true)}>Corregir…</button>
          </>
        ) : (
          !anchor!.stop && <button type="button" onClick={() => setEditing(true)}>Corregir…</button>
        )}
        <div className="spacer" />
        {anchor && <button type="button" className="link subtle" onClick={remove} data-testid="canon-delete">Borrar</button>}
        {cand && <button type="button" className="link subtle" onClick={() => run(() => canon.discard(cand))}>Descartar</button>}
      </div>
    </div>
  )
}
