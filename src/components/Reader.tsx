import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { backend } from '../backend'
import { authorsLabel, formatCitation, yearLabel, type CiteOptions } from '../citations'
import { canonicalRef } from '../draft'
import { getCanon, setReferencias, addMarcas, deleteFicha, deleteMarca, getFicha, getSettings, getSource, listFichas, listFicheros, listMarcas, listTags, newId, saveFicha, saveMarca, savePagination, setSettings, type FichaDraft, type MarcaDraft } from '../store'
import { citedPages, sheetLabel, sheetOfPage, type PageRange } from '../pagination'
import { EventBus, FindState, lacksTextLayer, openPdf, PDFFindController, PDFLinkService, PDFViewer, type PDFDocumentProxy } from '../pdf/pdfjs'
import { captureSelection, type Capture } from '../pdf/selection'
import { clampScale, readerStateKey, readReaderState, wheelZoomFactor, type ReaderState } from '../pdf/view-state'
import { countAnnotations, pdfWithMarks, readAnnotations, type ExportItem } from '../pdf/annotations'
import { renderCrop } from '../pdf/crop'
import { anchorHit, fichaFieldsFrom, marcaAt, rectBetween, startOf } from '../pdf/marks'
import { DEFAULT_HL_COLOR, isHlColor, type Anchor, type Ficha, type Fichero, type HlColor, type Marca, type Source } from '../types'
import { FichaForm } from './FichaForm'
import { FindBar, type FindStatus } from './FindBar'
import { ColorDots, MarkPopover, MarksPanel, RecorteImage } from './Marks'
import { PdfSidebar } from './PdfSidebar'
import { SidePanel } from './SidePanel'
import { PaginationEditor } from './PaginationEditor'
import { useGrowing } from '../useGrowing'
import { useCommandKey } from '../useCommandKey'
import { useCommand } from '../commands'
import { citeSelection, missingRefs, newCanon, positionAt, refHere } from '../canon'
import { CanonPanel, CanonPopover, canonPins, useCanon, type CanonPin, type CanonPop } from './Canon'

const OCR_URL = 'https://www.ilovepdf.com/ocr-pdf'

interface Props {
  sourceId: string
  cite: CiteOptions
  /** Ficha que se muestra al abrir (se salta a su pasaje). */
  focusFichaId?: string
  /** Ficha ya existente a la que se le va a marcar su pasaje en el PDF. */
  linkFichaId?: string
  backLabel: string
  onBack: () => void
}

// `seq` distingue cada apertura del formulario: una selección nueva trae una cita nueva, aunque
// el formulario ya estuviera abierto con otra.
type Panel = { kind: 'list' } | { kind: 'form'; draft: FichaDraft; num: number | null; notice?: string; seq?: number; fromMarca?: string } | { kind: 'pagination' } | { kind: 'canon' }

/** Qué hace un clic en el PDF: seleccionar texto, poner una nota, recortar un rectángulo o marcar un ancla canónica. */
type Tool = 'texto' | 'nota' | 'recorte' | 'canon'
let formSeq = 0

/** Una posición en el PDF: hoja y punto de arriba a la izquierda, en unidades del PDF. */
type Loc = { pageNumber: number; top: number; left: number }

export function Reader({ sourceId, cite, focusFichaId, linkFichaId, backLabel, onBack }: Props) {
  const [source, setSource] = useState<Source | null>(null)
  const [fichas, setFichas] = useState<Ficha[]>([])
  const [knownTags, setKnownTags] = useState<string[]>([])
  const [ficheros, setFicheros] = useState<Fichero[]>([])
  const [defaultFichero, setDefaultFichero] = useState('')
  const [linking, setLinking] = useState<Ficha | null>(null)
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [noText, setNoText] = useState(false)
  const [page, setPage] = useState(1)
  const [pageInput, setPageInput] = useState('1')
  const [panel, setPanel] = useState<Panel>({ kind: 'list' })
  const [activeId, setActiveId] = useState<string | null>(null)
  const [pending, setPending] = useState<Capture | null>(null)
  const [draftRanges, setDraftRanges] = useState<PageRange[] | null>(null)
  const [zoom, setZoom] = useState<number | null>(null)
  // Búsqueda (⌘F). `findKey` cambia con cada ⌘F para devolver el foco a la barra.
  const [findOpen, setFindOpen] = useState(false)
  const [findKey, setFindKey] = useState(0)
  const [findStatus, setFindStatus] = useState<FindStatus>({ current: 0, total: 0, notFound: false })
  const eventBusRef = useRef<InstanceType<typeof EventBus> | null>(null)
  const linkRef = useRef<InstanceType<typeof PDFLinkService> | null>(null)
  // Panel de índice y miniaturas: se recuerda abierto o cerrado (para todas las fuentes).
  const [sidebar, setSidebar] = useState(false)
  // «Volver»: dónde estabas antes de cada salto. `location` es la posición actual, según pdf.js.
  const location = useRef<Loc | null>(null)
  const history = useRef<Loc[]>([])
  const [canGoBack, setCanGoBack] = useState(false)
  const searched = useRef(false)
  // Marcas del PDF que no son fichas: resaltados, notas y recortes.
  const [marcas, setMarcas] = useState<Marca[]>([])
  const [tool, setTool] = useState<Tool>('texto')
  const [popover, setPopover] = useState<{ id: string; at: { x: number; y: number } } | null>(null)
  const [lastColor, setLastColor] = useState<HlColor>(DEFAULT_HL_COLOR)
  const [sideTab, setSideTab] = useState<'fichas' | 'marcas'>('fichas')
  // Recorte en curso: hoja y esquinas (0–1).
  const [drag, setDrag] = useState<{ page: number; from: [number, number]; to: [number, number] } | null>(null)
  const [markError, setMarkError] = useState('')
  // Anotaciones que trae el PDF: cuántas hay sin importar (para ofrecerlo) y lo que se está haciendo.
  const [annotOffer, setAnnotOffer] = useState(0)
  const [busy, setBusy] = useState('')
  const [markNotice, setMarkNotice] = useState('')
  const annotSetting = useRef<string | undefined>(undefined)
  /** Zoom y hoja guardados la última vez que se leyó esta fuente (JSON en los ajustes del proyecto). */
  const savedView = useRef<string | undefined>(undefined)
  const linkSheet = useRef<number | null>(null)

  const containerRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<HTMLDivElement>(null)
  const pdfViewer = useRef<InstanceType<typeof PDFViewer> | null>(null)

  // Cita canónica (acd): solo en las fuentes marcadas como obra canónica.
  const canon = useCanon(sourceId, doc, !!source?.canonical)
  const [canonPop, setCanonPop] = useState<CanonPop | null>(null)
  // Referencia que rige bajo el ratón.
  const [here, setHere] = useState<string | null>(null)
  const hoverFrame = useRef(0)

  const reloadFichas = useCallback(async () => {
    setFichas(await listFichas({ sourceId }))
    setKnownTags(await listTags())
  }, [sourceId])
  const reloadMarcas = useCallback(async () => setMarcas(await listMarcas(sourceId)), [sourceId])

  // ---- Carga ---------------------------------------------------------------
  useEffect(() => {
    let cancelled = false
    let opened: PDFDocumentProxy | null = null
    ;(async () => {
      const s = await getSource(sourceId)
      if (!s?.pdfFile) throw new Error('La fuente no tiene PDF.')
      const all = await listFichas({ sourceId })
      opened = await openPdf(await backend.readPdf(s.pdfFile))
      if (cancelled) return void opened.loadingTask.destroy()
      setSource(s)
      setFichas(all)
      setMarcas(await listMarcas(sourceId))
      setKnownTags(await listTags())
      const fs = await listFicheros()
      const settings = await getSettings()
      const last = settings.lastFichero
      savedView.current = settings[readerStateKey(sourceId)]
      setSidebar(settings.lectorIndice === '1')
      if (isHlColor(settings.colorResaltado)) setLastColor(settings.colorResaltado)
      if (settings.lectorPestana === 'marcas') setSideTab('marcas')
      annotSetting.current = settings[`anotaciones:${sourceId}`]
      setFicheros(fs)
      setDefaultFichero(fs.some((f) => f.id === last) ? last : fs[0].id)
      if (linkFichaId) {
        const f = await getFicha(linkFichaId)
        setLinking(f)
        // Para marcar el pasaje de una ficha sin marcar, el PDF se abre en la página que cita.
        if (f?.pageLabel) linkSheet.current = sheetOfPage(s.pagination, f.pageLabel, opened.numPages)
      }
      if (focusFichaId) setActiveId(focusFichaId)
      setDoc(opened)
      setNoText(await lacksTextLayer(opened))
      // Si el PDF trae anotaciones y aún no se decidió qué hacer con ellas, se ofrece importarlas.
      if (!annotSetting.current) {
        const n = await countAnnotations(opened)
        if (!cancelled && n) setAnnotOffer(n)
      }
      // Una obra canónica sin mapa se abre en el panel de la cita canónica: sus fichas se citan
      // por la referencia, no por la página. Las demás, recién adjuntadas, piden verificar la paginación.
      // Si se abrió para ver o marcar una ficha, se queda en la lista de fichas.
      if (s.canonical) {
        const { entry } = await getCanon(s.id)
        if (!cancelled && !focusFichaId && !linkFichaId && !entry?.map.anchors.length) setPanel({ kind: 'canon' })
      } else if (!s.paginationVerified && !all.some((f) => f.anchor)) {
        setDraftRanges(s.pagination)
        setPanel({ kind: 'pagination' })
      }
    })().catch((e) => !cancelled && setError(String(e?.message ?? e)))
    return () => {
      cancelled = true
      void opened?.loadingTask.destroy()
    }
  }, [sourceId])

  // ---- Resaltados ------------------------------------------------------------
  // Lo que hay que pintar se guarda en una ref para que los eventos de PDF.js vean siempre lo último.
  const paintState = useRef<{ fichas: Ficha[]; marcas: Marca[]; activeId: string | null; draft: Anchor | null; canon: CanonPin[] | null }>({ fichas: [], marcas: [], activeId: null, draft: null, canon: null })
  const draftAnchor = panel.kind === 'form' && !panel.draft.id ? panel.draft.anchor : null

  const paintPage = useCallback((pageDiv: HTMLElement) => {
    const n = Number(pageDiv.dataset.pageNumber)
    pageDiv.querySelector(':scope > .og-hl-layer')?.remove()
    const layer = document.createElement('div')
    layer.className = 'og-hl-layer'
    const add = (anchor: Anchor, cls: string) => {
      for (const group of anchor.rects) {
        if (group.page !== n) continue
        for (const [x, y, w, h] of group.r) {
          const el = document.createElement('div')
          el.className = `og-hl ${cls}`
          el.style.cssText = `left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%`
          layer.appendChild(el)
        }
      }
    }
    const st = paintState.current
    const color = (c?: HlColor) => (c && c !== 'amarillo' ? `c-${c}` : '')
    const outline = (page: number, [x, y, w, h]: [number, number, number, number], cls: string) => {
      if (page !== n) return
      const el = document.createElement('div')
      el.className = cls
      el.style.cssText = `left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%`
      layer.appendChild(el)
    }
    for (const m of st.marcas) {
      const active = m.id === st.activeId ? 'active' : ''
      if (m.kind === 'resaltado' && m.anchor) add(m.anchor, `${color(m.color)} ${active}`)
      else if (m.kind === 'recorte' && m.page && m.rect) outline(m.page, m.rect, `og-crop ${active}`)
      else if (m.page === n && m.kind === 'nota' && m.at) {
        const el = document.createElement('div')
        el.className = `og-note ${active} ${(m.texto ?? '').trim() ? '' : 'empty'}`
        el.style.cssText = `left:${m.at[0] * 100}%;top:${m.at[1] * 100}%`
        el.title = m.texto ?? ''
        el.textContent = '✎'
        layer.appendChild(el)
      }
    }
    for (const f of st.fichas) {
      if (!f.anchor) continue
      const active = f.id === st.activeId ? 'active' : ''
      // Una ficha que nació de un recorte se marca con su recuadro, no con un resaltado.
      if (f.imagen) for (const g of f.anchor.rects) for (const r of g.r) outline(g.page, r, `og-crop ficha ${active}`)
      else add(f.anchor, `${color(f.color)} ${active}`)
    }
    if (st.draft) add(st.draft, 'draft')
    if (layer.childElementCount) pageDiv.appendChild(layer)
    // Anclas y propuestas canónicas: una etiqueta en el margen y una guía a lo ancho.
    pageDiv.querySelector(':scope > .og-canon-layer')?.remove()
    const pins = st.canon?.filter((p) => p.page === n)
    if (pins?.length) {
      const cl = document.createElement('div')
      cl.className = 'og-canon-layer'
      for (const p of pins) {
        const guide = document.createElement('div')
        guide.className = `og-canon-guide ${p.cls}`
        guide.style.top = `${p.y * 100}%`
        const pin = document.createElement('div')
        pin.className = `og-canon-pin ${p.cls}`
        pin.style.top = `${p.y * 100}%`
        if (p.column) pin.style.left = '50%'
        pin.dataset.canonPin = p.key
        pin.textContent = p.label
        pin.title = p.label
        cl.append(guide, pin)
      }
      pageDiv.appendChild(cl)
    }
  }, [])

  // Las anclas canónicas se ven mientras el panel de la cita canónica está abierto.
  const pins = useMemo(() => (panel.kind === 'canon' ? canonPins(canon) : null), [panel.kind, canon.entry, canon.candidates, canon.schemeId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Lo activo: la marca con el globo abierto, o la ficha elegida.
  const activeMark = popover?.id ?? activeId
  useEffect(() => {
    // Mientras se hace una ficha a partir de una marca, la marca no se pinta: ya lo hace el borrador.
    const hidden = panel.kind === 'form' ? panel.fromMarca : undefined
    paintState.current = { fichas, marcas: hidden ? marcas.filter((m) => m.id !== hidden) : marcas, activeId: activeMark, draft: draftAnchor, canon: pins }
    viewerRef.current?.querySelectorAll<HTMLElement>('.page').forEach(paintPage)
  }, [fichas, marcas, activeMark, draftAnchor, panel, paintPage, pins])

  // ---- Visor -----------------------------------------------------------------
  useEffect(() => {
    if (!doc || !containerRef.current || !viewerRef.current) return
    const eventBus = new EventBus()
    const linkService = new PDFLinkService({ eventBus })
    // El buscador de pdf.js: no distingue acentos ni mayúsculas y une las palabras cortadas con guion.
    const findController = new PDFFindController({ eventBus, linkService })
    const viewer = new PDFViewer({ container: containerRef.current, viewer: viewerRef.current, eventBus, linkService, findController, textLayerMode: 1, annotationMode: 0 })
    linkService.setViewer(viewer)
    pdfViewer.current = viewer
    eventBusRef.current = eventBus
    linkRef.current = linkService
    eventBus.on('updatefindmatchescount', (e: { matchesCount: { current: number; total: number } }) => {
      setFindStatus((st) => ({ ...st, ...e.matchesCount, notFound: false }))
    })
    eventBus.on('updatefindcontrolstate', (e: { state: number; matchesCount: { current: number; total: number } }) => {
      if (e.state === FindState.PENDING) return
      setFindStatus({ ...e.matchesCount, notFound: e.state === FindState.NOT_FOUND })
    })
    // Se vuelve al zoom y al punto de la última vez, salvo si se abrió para ir a una ficha.
    // Al abrir, las hojas aún no tienen su tamaño real (pdf.js supone el de la primera hasta leerlas
    // todas) y WebKit recorta el salto: se repite cuando las hojas ya están, como hace el visor de
    // pdf.js, mientras no hayas tocado nada. Hasta entonces no se guarda nada, para no apuntar la
    // hoja 1 de un salto que se quedó corto.
    let target: ReaderState | null = null
    let restored = false
    const container = containerRef.current
    const goToTarget = () => {
      if (!target) return
      if (target.top !== undefined && target.left !== undefined) {
        viewer.scrollPageIntoView({ pageNumber: target.page, destArray: [null, { name: 'XYZ' }, target.left, target.top, null], allowNegativeOffset: true })
      } else viewer.currentPageNumber = target.page
    }
    const finishRestore = () => { target = null; restored = true }
    // Cualquier gesto tuyo manda: deja de reintentar.
    const onUserMove = () => { if (target) finishRestore() }
    // En toda la ventana: pulsar una miniatura o el índice también cuenta.
    window.addEventListener('wheel', onUserMove, { passive: true, capture: true })
    window.addEventListener('mousedown', onUserMove, true)
    window.addEventListener('keydown', onUserMove, true)
    window.addEventListener('touchstart', onUserMove, { passive: true, capture: true })
    let restoreTimer = 0
    eventBus.on('pagesinit', () => {
      const saved = readReaderState(savedView.current, doc.numPages)
      viewer.currentScaleValue = saved && saved.scale !== 'page-width' ? String(saved.scale) : 'page-width'
      const focus = paintState.current.fichas.find((f) => f.id === focusFichaId)
      if (focus) setTimeout(() => jumpRef.current(focus, false), 150)
      // Para marcar el pasaje de una ficha sin marcar: a la hoja que cita, con los mismos reintentos
      // que la vuelta al punto de la última vez (el primer salto puede quedarse corto).
      const link = !focus && linkSheet.current ? { scale: 'page-width' as const, page: linkSheet.current } : null
      if (!link && (focus || linkFichaId || !saved || (saved.page === 1 && !saved.top))) return finishRestore()
      target = link ?? saved
      goToTarget()
      requestAnimationFrame(goToTarget)
      // Por si las hojas tardan (un PDF largo o escaneado): se deja de intentar a los 5 s.
      restoreTimer = window.setTimeout(finishRestore, 5000)
    })
    eventBus.on('pagesloaded', () => { goToTarget(); requestAnimationFrame(() => { goToTarget(); if (target) setTimeout(finishRestore, 300) }) })
    let firstRender = true
    eventBus.on('pagerendered', () => { if (firstRender) { firstRender = false; requestAnimationFrame(goToTarget) } })

    let saveTimer = 0
    const writeState = () => {
      clearTimeout(saveTimer)
      saveTimer = 0
      if (!restored) return
      const here = location.current
      const state: ReaderState = {
        scale: viewer.currentScaleValue === 'page-width' ? 'page-width' : viewer.currentScale,
        page: here?.pageNumber ?? viewer.currentPageNumber,
        ...(here ? { top: Math.round(here.top), left: Math.round(here.left) } : {}),
      }
      const json = JSON.stringify(state)
      if (json !== savedView.current) { savedView.current = json; void setSettings({ [readerStateKey(sourceId)]: json }) }
    }
    const save = () => {
      if (!restored) return
      clearTimeout(saveTimer)
      saveTimer = window.setTimeout(writeState, 600)
    }
    // Al cerrar el lector o la app, lo pendiente se guarda ya.
    const flush = () => { if (saveTimer) writeState() }
    window.addEventListener('pagehide', flush)
    eventBus.on('pagechanging', (e: { pageNumber: number }) => { setPage(e.pageNumber); setPageInput(String(e.pageNumber)) })
    eventBus.on('updateviewarea', (e: { location: Loc }) => {
      location.current = { pageNumber: e.location.pageNumber, top: e.location.top, left: e.location.left }
      save()
    })
    eventBus.on('scalechanging', (e: { scale: number }) => { setZoom(e.scale); save() })
    eventBus.on('pagerendered', (e: { source: { div: HTMLElement } }) => paintPage(e.source.div))
    viewer.setDocument(doc)
    linkService.setDocument(doc, null)
    findController.setDocument(doc)
    const onResize = () => { if (viewer.currentScaleValue === 'page-width') viewer.currentScaleValue = 'page-width' }
    window.addEventListener('resize', onResize)

    // ---- Pellizco del trackpad ----
    // Se amplía alrededor de los dedos (`origin`), no del centro. `drawingDelay` deja que la
    // página se estire al momento y se redibuje nítida cuando el gesto se detiene.
    const zoomTo = (to: number, x: number, y: number) => {
      const factor = clampScale(to) / viewer.currentScale
      if (Math.abs(factor - 1) < 0.005) return
      viewer.updateScale({ scaleFactor: factor, origin: [x, y], drawingDelay: 400 })
    }
    // WebKit (la app en macOS) envía el pellizco como gesturestart/change/end, con la escala acumulada.
    let gestureBase = 0
    const onGestureStart = (e: Event) => { e.preventDefault(); gestureBase = viewer.currentScale }
    const onGestureChange = (e: Event) => {
      e.preventDefault()
      const g = e as Event & { scale: number; clientX: number; clientY: number }
      if (gestureBase) zoomTo(gestureBase * g.scale, g.clientX, g.clientY)
    }
    const onGestureEnd = (e: Event) => { e.preventDefault(); gestureBase = 0 }
    // Chrome, Firefox y Windows lo envían como `wheel` con ctrlKey, en pasos pequeños: la escala
    // deseada se acumula aparte porque pdf.js redondea a centésimas y los pasos se perderían.
    let wanted = 0
    let lastWheel = 0
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      if (gestureBase) return
      const t = performance.now()
      if (t - lastWheel > 300) wanted = viewer.currentScale
      lastWheel = t
      wanted = clampScale(wanted * wheelZoomFactor(e.deltaY, e.deltaMode))
      zoomTo(wanted, e.clientX, e.clientY)
    }
    container.addEventListener('wheel', onWheel, { passive: false })
    container.addEventListener('gesturestart', onGestureStart)
    container.addEventListener('gesturechange', onGestureChange)
    container.addEventListener('gestureend', onGestureEnd)
    return () => {
      flush()
      clearTimeout(restoreTimer)
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('wheel', onUserMove, { capture: true })
      window.removeEventListener('mousedown', onUserMove, true)
      window.removeEventListener('keydown', onUserMove, true)
      window.removeEventListener('touchstart', onUserMove, { capture: true })
      container.removeEventListener('wheel', onWheel)
      container.removeEventListener('gesturestart', onGestureStart)
      container.removeEventListener('gesturechange', onGestureChange)
      container.removeEventListener('gestureend', onGestureEnd)
      window.removeEventListener('resize', onResize)
      viewer.setDocument(null as never)
      findController.setDocument(null as never)
      pdfViewer.current = null
      eventBusRef.current = null
      linkRef.current = null
    }
  }, [doc, paintPage])

  // Esc deja el modo Nota o Recorte.
  useEffect(() => {
    if (tool === 'texto') return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setTool('texto'); setDrag(null) } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tool])

  // M: marcar anclas, con el panel de la cita canónica abierto.
  useEffect(() => {
    if (panel.kind !== 'canon') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'm' && e.key !== 'M') return
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]')) return
      setTool((cur) => (cur === 'canon' ? 'texto' : 'canon'))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [panel.kind])
  // Al cerrar el panel se deja de marcar.
  useEffect(() => {
    if (panel.kind !== 'canon') { setTool((cur) => (cur === 'canon' ? 'texto' : cur)); setCanonPop(null) }
  }, [panel.kind])

  const goBackRef = useRef(() => {})
  // ⌘+ / ⌘− / ⌘0 (Ctrl en Windows): ampliar, reducir y ajustar al ancho. ⌘F busca y ⌘[ vuelve.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return
      const v = pdfViewer.current
      if (!v) return
      if (e.key === 'f' || e.key === 'F') { setFindOpen(true); setFindKey((k) => k + 1) }
      // ⌘[ como en Safari; en un teclado español «[» lleva ⌥, así que también ⌘← fuera de los campos de texto.
      else if (e.key === '[' || e.code === 'BracketLeft' || (e.key === 'ArrowLeft' && !(e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]'))) goBackRef.current()
      else if (e.key === '+' || e.key === '=') v.increaseScale()
      else if (e.key === '-') v.decreaseScale()
      else if (e.key === '0') v.currentScaleValue = 'page-width'
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /** Antes de saltar: se apunta dónde estás, para poder volver. */
  const remember = useCallback(() => {
    const here = location.current
    if (!here) return
    const last = history.current.at(-1)
    if (last && last.pageNumber === here.pageNumber && Math.abs(last.top - here.top) < 20) return
    history.current = [...history.current.slice(-49), here]
    setCanGoBack(true)
  }, [])

  const goBack = useCallback(() => {
    const v = pdfViewer.current
    const to = history.current.pop()
    setCanGoBack(history.current.length > 0)
    if (!v || !to) return
    v.scrollPageIntoView({ pageNumber: to.pageNumber, destArray: [null, { name: 'XYZ' }, to.left, to.top, null], allowNegativeOffset: true })
  }, [])

  const find = useCallback((query: string, { previous, again }: { previous: boolean; again: boolean }) => {
    if (!query.trim()) setFindStatus({ current: 0, total: 0, notFound: false })
    // Se vuelve a donde estabas antes de la búsqueda, no a cada resultado.
    else if (!searched.current) { remember(); searched.current = true }
    eventBusRef.current?.dispatch('find', {
      // Sin acentos en la búsqueda, pdf.js encuentra la palabra con y sin ellos («individuación»
      // también halla «individuacion»); con acentos, solo la acentuada.
      source: null, type: again ? 'again' : '', query: query.normalize('NFD').replace(/\p{M}/gu, ''), caseSensitive: false, entireWord: false,
      highlightAll: true, findPrevious: previous, matchDiacritics: false,
    })
  }, [])

  const closeFind = useCallback(() => {
    eventBusRef.current?.dispatch('findbarclose', { source: null })
    setFindOpen(false)
    setFindStatus({ current: 0, total: 0, notFound: false })
    searched.current = false
  }, [])

  const toggleSidebar = () => {
    setSidebar((open) => { void setSettings({ lectorIndice: open ? '' : '1' }); return !open })
  }
  // El PDF cambia de ancho al abrir o cerrar el panel: si estaba ajustado al ancho, se reajusta.
  useEffect(() => {
    const v = pdfViewer.current
    if (v?.currentScaleValue === 'page-width') requestAnimationFrame(() => { v.currentScaleValue = 'page-width' })
  }, [sidebar])

  const goToPage = useCallback((p: number) => {
    const v = pdfViewer.current
    if (v && p >= 1 && p <= v.pagesCount) v.currentPageNumber = p
  }, [])

  /** Saltar a una hoja desde el índice, las miniaturas o el número de hoja: se puede volver. */
  const jumpToPage = useCallback((p: number) => {
    if (p === pdfViewer.current?.currentPageNumber) return
    remember()
    goToPage(p)
  }, [goToPage, remember])

  const jumpTo = useCallback((f: Ficha, back = true) => {
    setActiveId(f.id)
    const first = f.anchor?.rects[0]
    const container = containerRef.current
    if (!first || !container) return
    if (back) remember()
    goToPage(first.page)
    requestAnimationFrame(() => {
      const pageDiv = viewerRef.current?.querySelector<HTMLElement>(`.page[data-page-number="${first.page}"]`)
      if (pageDiv) container.scrollTop = pageDiv.offsetTop + first.r[0][1] * pageDiv.clientHeight - container.clientHeight * 0.3
    })
  }, [goToPage, remember])

  goBackRef.current = goBack
  const jumpRef = useRef(jumpTo)
  jumpRef.current = jumpTo

  // ---- Selección → ficha ---------------------------------------------------------
  useEffect(() => {
    const onChange = () => {
      const sel = window.getSelection()
      if (!sel || sel.isCollapsed) setPending(null)
    }
    document.addEventListener('selectionchange', onChange)
    return () => document.removeEventListener('selectionchange', onChange)
  }, [])

  const onMouseUp = () => {
    // Se espera un instante: el navegador termina de fijar la selección tras el mouseup.
    setTimeout(() => setPending(viewerRef.current ? captureSelection(viewerRef.current) : null), 0)
  }

  /** Referencia canónica de un pasaje, si la fuente es una obra canónica con mapa; si no, ''. */
  const canonRefOf = (a: Anchor) => (source?.canonical && canon.entry ? citeSelection(canon.entry, canon.text, a)?.text ?? '' : '')

  const startFicha = () => {
    if (!pending || !source) return
    const { anchor } = pending
    // Si la cita cruza de página, se le quitaron el encabezado y el pie que quedaban en medio.
    const notice = pending.dropped.length ? `La cita cruza de página: se quitó ${pending.dropped.map((d) => `«${d}»`).join(' y ')}. Revisa el texto.` : undefined
    setPending(null)
    window.getSelection()?.removeAllRanges()
    if (linking) {
      // Se marca el pasaje de una ficha que ya existía: conserva su texto y su página.
      const { num, createdAt: _c, updatedAt: _u, ...draft } = linking
      const computed = citedPages(source.pagination, anchor.start, anchor.end)
      setActiveId(linking.id)
      setPanel({ kind: 'form', seq: ++formSeq, num, notice, draft: { ...draft, anchor, pageLabel: draft.pageLabel || computed, pageManual: (draft.pageLabel || computed) !== computed, referencia: draft.referencia || canonRefOf(anchor) } })
      setLinking(null)
      return
    }
    setPanel({
      kind: 'form',
      seq: ++formSeq,
      num: null,
      notice,
      draft: {
        ficheroId: defaultFichero, notaPermanente: '', cita: anchor.exact, sourceId: source.id,
        pageLabel: citedPages(source.pagination, anchor.start, anchor.end), pageManual: false,
        anchor, tags: [], referencia: canonRefOf(anchor), notas: '', extra: {},
      },
    })
    setActiveId(null)
  }

  /** Ficha de esta fuente sin pasaje marcado, en la hoja que se está leyendo. */
  const blankFicha = () => {
    if (!source) return
    setActiveId(null)
    setPanel({
      kind: 'form', seq: ++formSeq, num: null,
      draft: {
        ficheroId: defaultFichero, notaPermanente: '', cita: '', sourceId: source.id,
        pageLabel: sheetLabel(source.pagination, page) ?? '', pageManual: true,
        anchor: null, tags: [], referencia: '', notas: '', extra: {},
      },
    })
  }
  // ⌘N: con un pasaje seleccionado, su ficha (como «+ Ficha»); sin selección, una ficha en blanco
  // de esta fuente, salvo que ya haya una abierta.
  const newFichaHere = () => {
    if (pending && tool === 'texto') startFicha()
    else if (panel.kind !== 'form') blankFicha()
  }
  useCommandKey('KeyN', newFichaHere)
  useCommand('reader', 'new', newFichaHere, !!source)

  const editFicha = useCallback((f: Ficha) => {
    setActiveId(f.id)
    const { num, createdAt: _c, updatedAt: _u, ...draft } = f
    setPanel({ kind: 'form', num, draft })
  }, [])

  // ---- Marcas ----------------------------------------------------------------------

  /** Hoja y punto (0–1) bajo el ratón, o null si no está sobre una hoja. */
  const pointOn = (e: { target: EventTarget | null; clientX: number; clientY: number }, pageDiv?: HTMLElement | null) => {
    const div = pageDiv ?? (e.target as HTMLElement).closest?.<HTMLElement>('.page')
    if (!div) return null
    const box = div.getBoundingClientRect()
    return {
      div, page: Number(div.dataset.pageNumber),
      x: (e.clientX - box.left - div.clientLeft) / div.clientWidth,
      y: (e.clientY - box.top - div.clientTop) / div.clientHeight,
    }
  }

  const failed = (e: unknown) => setMarkError(e instanceof Error ? e.message : String(e))

  /** Resalta la selección con un color, sin hacer ficha. */
  const highlight = async (color: HlColor) => {
    if (!pending || !source) return
    const anchor = pending.anchor
    setPending(null)
    window.getSelection()?.removeAllRanges()
    setLastColor(color)
    void setSettings({ colorResaltado: color })
    try {
      await saveMarca({ sourceId: source.id, kind: 'resaltado', anchor, color })
      await reloadMarcas()
    } catch (e) { failed(e) }
  }

  const updateMarca = async (m: Marca, patch: Partial<MarcaDraft>) => {
    try {
      await saveMarca({ ...m, ...patch })
      await reloadMarcas()
    } catch (e) { failed(e) }
  }

  const removeMarca = async (m: Marca) => {
    setPopover(null)
    try {
      await deleteMarca(m.id)
      if (m.imagen) await backend.deleteRecorte(m.imagen).catch(() => {})
      await reloadMarcas()
    } catch (e) { failed(e) }
  }

  /** Abre el formulario de una ficha nueva que hereda el pasaje (y el color o la imagen) de una marca. */
  const fichaFromMarca = (m: Marca) => {
    const fields = fichaFieldsFrom(m)
    if (!fields || !source) return
    setPopover(null)
    setActiveId(null)
    setPanel({
      kind: 'form', seq: ++formSeq, num: null, fromMarca: m.id,
      draft: {
        ficheroId: defaultFichero, notaPermanente: '', sourceId: source.id,
        pageLabel: citedPages(source.pagination, fields.anchor.start, fields.anchor.end), pageManual: false,
        tags: [], referencia: canonRefOf(fields.anchor), notas: '', extra: {}, ...fields,
      },
    })
  }

  const openMarca = (m: Marca, at: { x: number; y: number }) => {
    setActiveId(null)
    setPopover({ id: m.id, at })
  }

  /** Desde el panel de marcas: lleva a la marca y abre su globo. */
  const showMarca = (m: Marca) => {
    const st = startOf(m)
    const container = containerRef.current
    if (!st || !container) return
    remember()
    goToPage(st.page)
    requestAnimationFrame(() => {
      const pageDiv = viewerRef.current?.querySelector<HTMLElement>(`.page[data-page-number="${st.page}"]`)
      if (!pageDiv) return
      container.scrollTop = pageDiv.offsetTop + st.y * pageDiv.clientHeight - container.clientHeight * 0.3
      const box = pageDiv.getBoundingClientRect()
      const x = m.kind === 'nota' && m.at ? m.at[0] : m.kind === 'recorte' && m.rect ? m.rect[0] : (m.anchor?.rects[0]?.r[0]?.[0] ?? 0.1)
      requestAnimationFrame(() => {
        const b = pageDiv.getBoundingClientRect()
        openMarca(m, { x: box.left + x * pageDiv.clientWidth, y: b.top + st.y * pageDiv.clientHeight + 14 })
      })
    })
  }

  // ---- Anotaciones del PDF ----

  const importAnnotations = async () => {
    if (!doc || !source) return
    setAnnotOffer(0)
    setBusy('Leyendo las anotaciones del PDF…')
    try {
      const found = await readAnnotations(doc)
      const known = new Set(marcas.map((m) => m.origen).filter(Boolean))
      const fresh = found.filter((a) => !known.has(a.origen))
      await addMarcas(fresh.map(({ origen, kind, page, anchor, color, at, texto }) => (
        kind === 'resaltado' ? { sourceId: source.id, kind, anchor, color, texto: texto || undefined, origen } : { sourceId: source.id, kind, page, at, texto, origen }
      )))
      void setSettings({ [`anotaciones:${source.id}`]: 'importadas' })
      annotSetting.current = 'importadas'
      await reloadMarcas()
      const hl = fresh.filter((a) => a.kind === 'resaltado').length
      const notes = fresh.length - hl
      setMarkNotice(
        !found.length ? 'Este PDF no trae resaltados ni notas que importar.'
          : !fresh.length ? 'Las anotaciones de este PDF ya estaban importadas.'
          : `Importadas: ${[hl && `${hl} resaltado${hl > 1 ? 's' : ''}`, notes && `${notes} nota${notes > 1 ? 's' : ''}`].filter(Boolean).join(' y ')}. Están en la pestaña «Marcas».`,
      )
      setSideTab('marcas')
    } catch (e) { failed(e) } finally { setBusy('') }
  }

  const declineAnnotations = () => {
    setAnnotOffer(0)
    annotSetting.current = 'no'
    if (source) void setSettings({ [`anotaciones:${source.id}`]: 'no' })
  }

  const exportPdf = async () => {
    if (!doc || !source?.pdfFile) return
    setBusy('Preparando la copia…')
    try {
      const items: ExportItem[] = []
      for (const m of marcas) {
        if (m.kind === 'resaltado' && m.anchor) for (const g of m.anchor.rects) items.push({ kind: 'resaltado', page: g.page, rects: g.r, color: m.color ?? 'amarillo', texto: m.texto ?? '', id: m.id })
        else if (m.kind === 'nota' && m.page && m.at) items.push({ kind: 'nota', page: m.page, at: m.at, texto: m.texto ?? '', id: m.id })
        else if (m.kind === 'recorte' && m.page && m.rect) items.push({ kind: 'recuadro', page: m.page, rect: m.rect, texto: '', id: m.id })
      }
      for (const f of fichas) {
        if (!f.anchor) continue
        const texto = [`Ficha ${f.num}${f.notaPermanente ? `: ${f.notaPermanente}` : ''}`, f.notas].filter((t) => t?.trim()).join('\n\n')
        for (const g of f.anchor.rects) {
          if (f.imagen) for (const r of g.r) items.push({ kind: 'recuadro', page: g.page, rect: r, texto, id: f.id })
          else items.push({ kind: 'resaltado', page: g.page, rects: g.r, color: f.color ?? 'amarillo', texto, id: f.id })
        }
      }
      const bytes = await pdfWithMarks(await backend.readPdf(source.pdfFile), doc, items, annotSetting.current === 'importadas')
      const name = `${source.citekey || 'fuente'} (con marcas).pdf`
      if (await backend.saveBinaryFile(name, bytes, 'application/pdf')) setMarkNotice(`Copia guardada: «${name}». El PDF del proyecto no cambia.`)
    } catch (e) { failed(e) } finally { setBusy('') }
  }

  const chooseTool = (t: Tool) => {
    setTool((cur) => (cur === t ? 'texto' : t))
    setPending(null)
    window.getSelection()?.removeAllRanges()
  }

  // Recorte: se arrastra un rectángulo sobre una hoja. Los oyentes se ponen al pulsar, para no
  // perder un arrastre rápido.
  const onMouseDown = (e: React.MouseEvent) => {
    if (tool !== 'recorte' || e.button !== 0) return
    const p = pointOn(e)
    if (!p) return
    e.preventDefault()
    const pageDiv = p.div
    let current = { page: p.page, from: [p.x, p.y] as [number, number], to: [p.x, p.y] as [number, number] }
    setDrag(current)
    const onMove = (ev: MouseEvent) => {
      const q = pointOn(ev, pageDiv)
      if (!q) return
      current = { ...current, to: [q.x, q.y] }
      setDrag(current)
    }
    const onUp = (ev: MouseEvent) => {
      window.removeEventListener('mousemove', onMove)
      onMove(ev)
      setDrag(null)
      void finishCrop(current.page, rectBetween(current.from, current.to), pageDiv)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp, { once: true })
  }

  const finishCrop = async (page: number, rect: [number, number, number, number], pageDiv: HTMLElement) => {
    if (!doc || !source || rect[2] < 0.01 || rect[3] < 0.01) return
    try {
      const id = newId()
      const imagen = `${id}.png`
      await backend.saveRecorte(imagen, await renderCrop(doc, page, rect))
      await saveMarca({ id, sourceId: source.id, kind: 'recorte', page, rect, imagen })
      const all = await listMarcas(source.id)
      setMarcas(all)
      setTool('texto')
      const created = all.find((m) => m.imagen === imagen)
      const box = pageDiv.getBoundingClientRect()
      if (created) openMarca(created, { x: box.left + (rect[0] + rect[2]) * pageDiv.clientWidth, y: box.top + (rect[1] + rect[3]) * pageDiv.clientHeight })
    } catch (err) { failed(err) }
  }

  // Clic en el PDF: pone una nota (modo Nota), abre el globo de una marca o la ficha de un resaltado.
  const onClick = async (e: React.MouseEvent) => {
    const pin = (e.target as HTMLElement).closest?.<HTMLElement>('[data-canon-pin]')?.dataset.canonPin
    if (pin) return openPin(pin, { x: e.clientX, y: e.clientY })
    if (!window.getSelection()?.isCollapsed) return
    const p = pointOn(e)
    if (!p || !source) return
    if (tool === 'canon') {
      setCanonPop({ kind: 'new', at: { x: e.clientX, y: e.clientY }, pos: positionAt(canon.entry ?? newCanon(canon.schemeId), canon.text, p.page, p.x, p.y) })
      return
    }
    if (tool === 'nota') {
      try {
        await saveMarca({ sourceId: source.id, kind: 'nota', page: p.page, at: [p.x, p.y], texto: '' })
        const all = await listMarcas(source.id)
        setMarcas(all)
        setTool('texto')
        openMarca(all[all.length - 1], { x: e.clientX, y: e.clientY })
      } catch (err) { failed(err) }
      return
    }
    if (tool !== 'texto') return
    const m = marcaAt(marcas, p.page, p.x, p.y)
    if (m) return openMarca(m, { x: e.clientX, y: e.clientY })
    const hit = fichas.find((f) => anchorHit(f.anchor, p.page, p.x, p.y))
    if (hit && panel.kind !== 'form') editFicha(hit)
  }

  // ---- Cita canónica ----

  const openCanon = () => {
    if (panel.kind === 'canon') return setPanel({ kind: 'list' })
    setPanel({ kind: 'canon' })
  }

  const openPin = (key: string, at: { x: number; y: number }) => {
    const [kind, id] = [key.slice(0, 1), key.slice(2)]
    setCanonPop(kind === 'a' ? { kind: 'anchor', at, id } : { kind: 'cand', at, index: Number(id) })
  }

  /** Lleva a una propuesta de la detección y abre su globo. */
  const showCandidate = (index: number) => {
    const c = canon.candidates[index]
    const container = containerRef.current
    if (!c || !container) return
    remember()
    goToPage(c.page)
    requestAnimationFrame(() => {
      const pageDiv = viewerRef.current?.querySelector<HTMLElement>(`.page[data-page-number="${c.page}"]`)
      if (!pageDiv) return
      container.scrollTop = pageDiv.offsetTop + c.y * pageDiv.clientHeight - container.clientHeight * 0.3
      requestAnimationFrame(() => {
        const b = pageDiv.getBoundingClientRect()
        setCanonPop({ kind: 'cand', index, at: { x: b.left + (c.column ? b.width / 2 : 0) + 60, y: b.top + c.y * pageDiv.clientHeight } })
      })
    })
  }

  // Al pasar el ratón: la referencia que rige ahí (una vez por fotograma).
  const onMouseMove = (e: React.MouseEvent) => {
    if (!canon.entry || hoverFrame.current) return
    const { clientX, clientY, target } = e
    hoverFrame.current = requestAnimationFrame(() => {
      hoverFrame.current = 0
      const p = pointOn({ target, clientX, clientY })
      if (!p || !canon.entry) return setHere(null)
      const t = refHere(canon.entry, positionAt(canon.entry, canon.text, p.page, p.x, p.y))
      setHere((cur) => (cur === t ? cur : t))
    })
  }

  const fillable = useMemo(
    () => (panel.kind === 'canon' && canon.entry ? missingRefs(canon.entry, canon.text, fichas) : []),
    [panel.kind, canon.entry, canon.text, fichas],
  )
  const fillRefs = async () => {
    try {
      await setReferencias(fillable)
      await reloadFichas()
    } catch (e) { canon.setError(e instanceof Error ? e.message : String(e)) }
  }

  const openPagination = () => {
    if (!source) return
    setDraftRanges(source.pagination)
    setPanel({ kind: 'pagination' })
  }

  const ranges = (panel.kind === 'pagination' && draftRanges) || source?.pagination || []
  const pageLabel = sheetLabel(ranges, page)
  const title = useMemo(() => (source ? [authorsLabel(source.csl), yearLabel(source.csl)].filter(Boolean).join(' ') : ''), [source])
  // Lo que rige bajo el ratón o, si no está sobre el PDF, al principio de la hoja que se lee.
  const hereText = source?.canonical && canon.entry ? (here ?? refHere(canon.entry, { page, y: 0.02 })) : ''
  const pendingCanon = pending && source?.canonical && canon.entry ? citeSelection(canon.entry, canon.text, pending.anchor) : null

  if (error) {
    return (
      <div className="fatal">
        <p>No se pudo abrir el PDF: {error}</p>
        <button onClick={onBack}>Volver a la biblioteca</button>
      </div>
    )
  }

  return (
    <div className="reader">
      <header className="topbar">
        <button onClick={onBack}>← {backLabel}</button>
        <button className={`sidebar-toggle ${sidebar ? 'on' : ''}`} onClick={toggleSidebar} aria-pressed={sidebar} title="Índice y hojas" data-testid="sidebar-toggle">☰</button>
        <div className="reader-title">
          <strong>{title}</strong>
          <span>{source?.csl.title}</span>
        </div>
        <div className="spacer" />
        <div className="mark-tools" role="group" aria-label="Marcar">
          <button className={tool === 'nota' ? 'on' : ''} aria-pressed={tool === 'nota'} onClick={() => chooseTool('nota')} title="Nota al margen: pulsa en la hoja donde quieras ponerla (Esc para cancelar)" data-testid="tool-nota">✎<span className="tool-label"> Nota</span></button>
          <button className={tool === 'recorte' ? 'on' : ''} aria-pressed={tool === 'recorte'} onClick={() => chooseTool('recorte')} title="Recorte: arrastra un rectángulo sobre la hoja (Esc para cancelar)" data-testid="tool-recorte">▭<span className="tool-label"> Recorte</span></button>
        </div>
        {canGoBack && <button onClick={goBack} title="Volver a donde estabas antes del salto (⌘← o ⌘[)" data-testid="reader-back" aria-label="Volver">↩<span className="tool-label"> Volver</span></button>}
        <form className="page-nav" onSubmit={(e) => { e.preventDefault(); jumpToPage(Number(pageInput)) }}>
          Hoja
          <input value={pageInput} onChange={(e) => setPageInput(e.target.value)} onBlur={() => setPageInput(String(page))} aria-label="Hoja del PDF" />
          de {doc?.numPages ?? '…'}
        </form>
        <button
          className={`cited-page ${source?.paginationVerified ? 'ok' : 'warn'}`} onClick={openPagination} data-testid="cited-page"
          title={source?.paginationVerified ? 'Paginación verificada. Pulsa para revisarla.' : 'Paginación sin verificar. Pulsa para comprobarla.'}
        >
          {pageLabel ? `Se cita: p. ${pageLabel}` : 'Hoja sin número'}
          <span>{source?.paginationVerified ? '✓' : '⚠ sin verificar'}</span>
        </button>
        {source?.canonical && (
          <button
            className={`canon-chip ${panel.kind === 'canon' ? 'on' : ''}`} onClick={openCanon} data-testid="canon-chip" aria-pressed={panel.kind === 'canon'}
            title={canon.entry ? 'Referencia canónica que rige aquí. Pulsa para detectar o marcar anclas.' : 'Esta obra aún no tiene mapa canónico. Pulsa para detectarlo o marcarlo.'}
          >
            {hereText ? `Se cita: ${hereText}` : canon.entry ? 'Cita canónica: —' : 'Cita canónica: sin mapa'}
          </button>
        )}
        <div className="zoom">
          <button onClick={() => pdfViewer.current?.decreaseScale()} aria-label="Reducir" title="Reducir (⌘−)">−</button>
          <span className="zoom-level" data-testid="zoom-level">{zoom ? `${Math.round(zoom * 100)} %` : ''}</span>
          <button onClick={() => { if (pdfViewer.current) pdfViewer.current.currentScaleValue = 'page-width' }} title="Ajustar al ancho (⌘0)" data-testid="zoom-fit">Ancho</button>
          <button onClick={() => pdfViewer.current?.increaseScale()} aria-label="Ampliar" title="Ampliar (⌘+)">+</button>
        </div>
      </header>

      {noText && (
        <div className="banner error">
          Este PDF no tiene capa de texto (está escaneado sin OCR), así que no se puede seleccionar nada. Añádele OCR y vuelve a adjuntarlo desde la biblioteca.
          <button className="link" onClick={() => void backend.openUrl(OCR_URL)}>Abrir iLovePDF OCR</button>
        </div>
      )}

      {annotOffer > 0 && (
        <div className="banner ok" data-testid="annotations-offer">
          <span>Este PDF trae {annotOffer} {annotOffer === 1 ? 'anotación' : 'anotaciones'} (resaltados o notas de Zotero, Vista Previa…). ¿Las copio como marcas? El PDF no se toca.</span>
          <button className="primary" onClick={() => void importAnnotations()}>Importarlas</button>
          <button className="link" onClick={declineAnnotations}>Ahora no</button>
        </div>
      )}
      {markNotice && (
        <div className="banner ok" data-testid="mark-notice">
          <span>{markNotice}</span>
          <button className="link" onClick={() => setMarkNotice('')}>Cerrar</button>
        </div>
      )}
      {markError && (
        <div className="banner error">
          <span>{markError}</span>
          <button className="link" onClick={() => setMarkError('')}>Cerrar</button>
        </div>
      )}

      {linking && (
        <div className="banner ok">
          <span>Selecciona en el PDF el pasaje de la ficha {linking.num}: <em>«{linking.cita.slice(0, 110)}{linking.cita.length > 110 ? '…' : ''}»</em></span>
          <button className="link" onClick={() => setLinking(null)}>Cancelar</button>
        </div>
      )}

      <div className="reader-body">
        {sidebar && doc && (
          <PdfSidebar
            doc={doc} page={page} onPage={jumpToPage}
            pageLabel={(n) => sheetLabel(ranges, n) ?? ''}
            onDest={(dest) => { remember(); void linkRef.current?.goToDestination(dest as never) }}
          />
        )}
        <div className="pdf-pane">
          {findOpen && <FindBar status={findStatus} onFind={find} onClose={closeFind} focusKey={findKey} />}
          {/* Flota sobre el PDF: no lo mueve al aparecer ni al irse. */}
          {tool !== 'texto' && (
            <div className="tool-hint" data-testid="tool-banner">
              <span>{tool === 'nota' ? 'Pulsa en la hoja donde quieras poner la nota.' : tool === 'canon' ? 'Pulsa a la altura donde empieza un lugar («n. 30», «328a»…).' : 'Arrastra un rectángulo sobre la hoja: tabla, esquema o trozo de un escaneo.'}</span>
              <button className="link" onClick={() => setTool('texto')}>Cancelar (Esc)</button>
            </div>
          )}
          <div className={`pdf-container tool-${tool}`} ref={containerRef} onMouseUp={onMouseUp} onMouseDown={onMouseDown} onMouseMove={onMouseMove} onMouseLeave={() => setHere(null)} onClick={(e) => void onClick(e)}>
            <div className="pdfViewer" ref={viewerRef} />
          </div>
          {drag && <DragBox drag={drag} viewer={viewerRef.current} />}
          {pending && panel.kind !== 'pagination' && tool === 'texto' && (
            <div className="selection-bar" style={{ left: Math.min(pending.client.x + 6, window.innerWidth - 480), top: pending.client.y + 6 }} data-testid="selection-bar">
              {!linking && <ColorDots value={null} onPick={(c) => void highlight(c)} />}
              <button
                className="primary" data-testid="new-ficha"
                onMouseDown={(e) => e.preventDefault()} onClick={startFicha}
              >
                {linking ? `Vincular a la ficha ${linking.num}` : '+ Ficha'} · {pendingCanon ? pendingCanon.text : `p. ${source ? citedPages(source.pagination, pending.anchor.start, pending.anchor.end) || '¿?' : ''}`}
              </button>
            </div>
          )}
          {canonPop && <CanonPopover key={JSON.stringify(canonPop)} pop={canonPop} canon={canon} onClose={() => setCanonPop(null)} />}
          {popover && (() => {
            const m = marcas.find((x) => x.id === popover.id)
            return m ? (
              <MarkPopover
                key={m.id} marca={m} at={popover.at}
                onColor={(c) => { setLastColor(c); void setSettings({ colorResaltado: c }); void updateMarca(m, { color: c }) }}
                onText={(texto) => void updateMarca(m, { texto })}
                onFicha={() => fichaFromMarca(m)}
                onDelete={() => void removeMarca(m)}
                onClose={(texto) => {
                  setPopover(null)
                  if (m.kind !== 'nota') return
                  // Una nota que se cierra vacía no se queda.
                  if (!texto.trim()) void removeMarca(m)
                  else if (texto !== (m.texto ?? '')) void updateMarca(m, { texto })
                }}
              />
            ) : null
          })()}
        </div>

        <SidePanel reserve={340} revealKey={panel.kind === 'list' ? null : panel.kind === 'form' ? (panel.draft.id ?? panel.draft.anchor?.exact ?? 'nueva') : panel.kind === 'canon' ? 'canon' : 'paginacion'}>
          {source && panel.kind === 'form' && panel.notice && <div className="banner warn form-notice" data-testid="cross-page-notice">{panel.notice}</div>}
          {source && panel.kind === 'form' && (
            <FichaForm
              key={panel.seq ?? panel.draft.id ?? 'new'} draft={panel.draft} num={panel.num} sources={[source]} ficheros={ficheros} lockSource cite={cite} knownTags={knownTags}
              onCancel={() => setPanel({ kind: 'list' })}
              onVerifyPagination={openPagination}
              onSave={async (d) => {
                const id = await saveFicha(d, { replacesMarca: panel.fromMarca })
                if (panel.fromMarca) await reloadMarcas()
                if (d.ficheroId !== defaultFichero) { setDefaultFichero(d.ficheroId); void setSettings({ lastFichero: d.ficheroId }) }
                await reloadFichas()
                setActiveId(id)
                setPanel({ kind: 'list' })
              }}
              onDelete={panel.draft.id ? async () => {
                await deleteFicha(panel.draft.id!)
                if (panel.draft.imagen) await backend.deleteRecorte(panel.draft.imagen).catch(() => {})
                await reloadFichas()
                setActiveId(null)
                setPanel({ kind: 'list' })
              } : undefined}
            />
          )}

          {source && doc && panel.kind === 'pagination' && draftRanges && (
            <PaginationEditor
              source={source} ranges={draftRanges} onChange={setDraftRanges} currentPage={page} numPages={doc.numPages} fichas={fichas}
              onGoToPage={goToPage}
              onCancel={() => { setDraftRanges(null); setPanel({ kind: 'list' }) }}
              onSave={async (next, verified, relabel) => {
                const note = verified ? 'Verificada a mano.' : source.paginationNote
                await savePagination(source.id, next, verified, note, relabel)
                setSource(await getSource(source.id))
                await reloadFichas()
                setDraftRanges(null)
                setPanel({ kind: 'list' })
              }}
            />
          )}

          {source?.canonical && panel.kind === 'canon' && (
            <CanonPanel
              canon={canon} marking={tool === 'canon'} onMarking={() => chooseTool('canon')}
              onCandidate={showCandidate} fillable={fillable.length} onFill={() => void fillRefs()}
              onClose={() => setPanel({ kind: 'list' })}
            />
          )}

          {source && panel.kind === 'list' && (
            <div className="side-tabs" role="tablist">
              <button role="tab" aria-selected={sideTab === 'fichas'} className={sideTab === 'fichas' ? 'on' : ''} onClick={() => { setSideTab('fichas'); void setSettings({ lectorPestana: '' }) }}>
                Fichas <span className="muted">{fichas.length}</span>
              </button>
              <button role="tab" aria-selected={sideTab === 'marcas'} className={sideTab === 'marcas' ? 'on' : ''} onClick={() => { setSideTab('marcas'); void setSettings({ lectorPestana: 'marcas' }) }} data-testid="tab-marcas">
                Marcas <span className="muted">{marcas.length + fichas.filter((f) => f.anchor).length}</span>
              </button>
            </div>
          )}
          {source && panel.kind === 'list' && sideTab === 'fichas' && (
            <FichaList fichas={fichas} source={source} cite={cite} activeId={activeId} onJump={jumpTo} onEdit={editFicha} onLink={setLinking} />
          )}
          {source && panel.kind === 'list' && sideTab === 'marcas' && (
            <MarksPanel
              marcas={marcas} fichas={fichas} activeId={activeMark}
              pageLabel={(n) => sheetLabel(ranges, n) ?? ''}
              onMarca={showMarca} onFicha={(f) => jumpTo(f)}
              onImport={() => void importAnnotations()} onExport={() => void exportPdf()} busy={busy}
            />
          )}
        </SidePanel>
      </div>
    </div>
  )
}

interface ListProps {
  fichas: Ficha[]
  source: Source
  cite: CiteOptions
  activeId: string | null
  onJump: (f: Ficha) => void
  onEdit: (f: Ficha) => void
  onLink: (f: Ficha) => void
}

// La lista no se vuelve a pintar al pasar de hoja: solo cuando cambian sus fichas o la activa.
const FichaList = memo(function FichaList({ fichas, source, cite, activeId, onJump, onEdit, onLink }: ListProps) {
  const { limit, sentinel, reveal } = useGrowing(fichas.length, null, 40)
  // La ficha activa (p. ej. al pulsar su resaltado en el PDF) siempre está pintada.
  const activeIndex = activeId ? fichas.findIndex((f) => f.id === activeId) : -1
  useEffect(() => { if (activeIndex >= limit) reveal(activeIndex) }, [activeIndex, limit, reveal])
  return (
    <div className="ficha-list">
      {fichas.length === 0 && <p className="muted">Selecciona un pasaje en el PDF y pulsa <strong>+ Ficha</strong>.</p>}
      {fichas.slice(0, limit).map((f) => (
        <FichaCard key={f.id} ficha={f} source={source} cite={cite} active={f.id === activeId} onJump={onJump} onEdit={onEdit} onLink={onLink} />
      ))}
      {limit < fichas.length && <div ref={sentinel} className="list-more muted small">…</div>}
    </div>
  )
})

interface CardProps {
  ficha: Ficha
  source: Source
  cite: CiteOptions
  active: boolean
  onJump: (f: Ficha) => void
  onEdit: (f: Ficha) => void
  onLink: (f: Ficha) => void
}

const FichaCard = memo(function FichaCard({ ficha: f, source, cite, active, onJump, onEdit, onLink }: CardProps) {
  return (
    <article className={active ? 'ficha-card active' : 'ficha-card'} onClick={() => onJump(f)} data-testid="ficha-card">
      <header>
        <span className="ficha-num">{f.num}</span>
        <h3>{f.notaPermanente || <em className="muted">Sin nota permanente</em>}</h3>
        <button className="link" onClick={(e) => { e.stopPropagation(); onEdit(f) }}>Editar</button>
      </header>
      {f.imagen && <RecorteImage name={f.imagen} className="ficha-card-image" />}
      {(f.cita || !f.imagen) && <blockquote>{f.cita}</blockquote>}
      {!f.anchor && <button className="link" onClick={(e) => { e.stopPropagation(); onLink(f) }}>Sin marcar en el PDF: marcar el pasaje…</button>}
      <div className="ficha-citation" dangerouslySetInnerHTML={{ __html: formatCitation(source.csl, f.pageLabel, cite, canonicalRef(source, f)) }} />
      {f.tags.length > 0 && <div className="tags">{f.tags.map((t) => <span key={t} className="tag">{t}</span>)}</div>}
    </article>
  )
})

/** El rectángulo de un recorte mientras se arrastra, dibujado sobre su hoja. */
function DragBox({ drag, viewer }: { drag: { page: number; from: [number, number]; to: [number, number] }; viewer: HTMLElement | null }) {
  const pageDiv = viewer?.querySelector<HTMLElement>(`.page[data-page-number="${drag.page}"]`)
  if (!pageDiv) return null
  const box = pageDiv.getBoundingClientRect()
  const [x, y, w, h] = rectBetween(drag.from, drag.to)
  return (
    <div
      className="crop-drag"
      style={{ left: box.left + pageDiv.clientLeft + x * pageDiv.clientWidth, top: box.top + pageDiv.clientTop + y * pageDiv.clientHeight, width: w * pageDiv.clientWidth, height: h * pageDiv.clientHeight }}
    />
  )
}
