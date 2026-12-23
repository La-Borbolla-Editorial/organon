// Cita canónica de una obra (la Ordinatio, la República, la Ética…) con acd: el mapa canónico
// del PDF dice qué referencia rige en cada punto («II d. 3 q. 1 n. 29», «327a»), igual que la
// paginación dice qué página impresa es cada hoja.
//
// Cada fuente tiene, como mucho, un mapa (en `mapas.json`) y un esquema elegido. El mapa puede
// guardar varios esquemas; se usa el elegido.
import {
  builtinSchemes, cite, createMap, formatRef, fromPdfjs, getScheme, parseRef, prepareText, refAt, validateMap,
  type CanonMap, type Citation, type Position, type PreparedText, type Scheme,
} from 'acd'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { Anchor, Ficha } from './types'

export interface CanonEntry {
  /** Esquema con el que se cita esta fuente (uno de los del mapa). */
  scheme: string
  map: CanonMap
}

export const SCHEMES: Scheme[] = builtinSchemes

/** Cómo se escribe una referencia en cada esquema incluido, de ejemplo para el campo. */
export const PLACEHOLDERS: Record<string, string> = {
  ordinatio: 'II d. 3 q. 1 n. 29',
  sententiae: 'II d. 3 q. 1 a. 2 ad 3',
  summa: 'I-II q. 90 a. 4 ad 2',
  stephanus: 'II, 368a',
  bekker: 'I 1, 1094a1',
  'kant-krv': 'A 51/B 75',
  'kant-aa': 'AA 4:421',
  paragraphs: '§ 43',
}

/**
 * Lee una referencia escrita a mano, con más holgura que `parseRef`: admite comas entre las partes
 * («II, d. 3, n. 188») y, si el último nivel del esquema tiene rótulo, el número solo («30» →
 * «n. 30»). `null` si no se entiende.
 */
export function readRef(scheme: Scheme, text: string): Record<string, string> | null {
  const t = text.trim()
  if (!t) return null
  const exact = parseRef(scheme, t)
  if (exact) return exact
  const spaced = t.replace(/\s*[,;]\s*/g, ' ')
  const loose = parseRef(scheme, spaced)
  if (loose) return loose
  const last = scheme.levels[scheme.levels.length - 1]
  if (last?.label && /^\d+$/.test(spaced)) return parseRef(scheme, `${last.label} ${spaced}`)
  return null
}

/** Mapa vacío con un esquema. `pdf` identifica el PDF para el que se hace (huella de pdf.js y hojas). */
export function newCanon(schemeId: string, pdf?: CanonMap['pdf']): CanonEntry {
  const scheme = SCHEMES.find((s) => s.id === schemeId) ?? SCHEMES[0]
  return { scheme: scheme.id, map: createMap([scheme], pdf) }
}

/** Cambia el esquema elegido. Las anclas de los otros esquemas se quedan en el mapa. */
export function withScheme(entry: CanonEntry, schemeId: string): CanonEntry {
  if (entry.map.schemes.some((s) => s.id === schemeId)) return { ...entry, scheme: schemeId }
  const scheme = SCHEMES.find((s) => s.id === schemeId)
  if (!scheme) return entry
  return { scheme: schemeId, map: { ...entry.map, schemes: [...entry.map.schemes, scheme] } }
}

/** Lee lo guardado en `mapas.json`. `null` si no es un mapa válido (no se usa a medias). */
export function readCanon(raw: unknown): CanonEntry | null {
  if (!raw || typeof raw !== 'object') return null
  const { scheme, map } = raw as Partial<CanonEntry>
  if (typeof scheme !== 'string' || validateMap(map).length) return null
  return map!.schemes.some((s) => s.id === scheme) ? { scheme, map: map! } : null
}

export function schemeOf(entry: CanonEntry): Scheme {
  return getScheme(entry.map, entry.scheme)
}

/**
 * Punto del PDF para acd: hoja, altura (0–1) y, en hojas a dos columnas, la columna. `x` va de 0 a
 * 1 sobre el ancho de la hoja. La columna sale de la disposición de la hoja si ya se leyó su texto;
 * si no, de las anclas detectadas en esa hoja.
 */
export function positionAt(entry: CanonEntry, text: PreparedText | null, page: number, x: number, y: number): Position {
  const pos: Position = { page, y: Math.min(1, Math.max(0, y)) }
  const layout = text?.layouts[page - 1]
  const cols = layout?.columns
  if (layout && cols && cols.length > 1) {
    const at = x * layout.box.width
    let column = 0
    for (let i = 1; i < cols.length; i++) if (at >= (cols[i - 1].right + cols[i].left) / 2) column = i
    pos.column = column
  } else if (!layout && entry.map.anchors.some((a) => a.page === page && (a.column ?? 0) > 0)) {
    pos.column = x < 0.5 ? 0 : 1
  }
  return pos
}

/** Inicio y fin de una selección del PDF: el centro de su primera línea y el de la última. */
export function selectionEnds(entry: CanonEntry, text: PreparedText | null, anchor: Pick<Anchor, 'rects'>): [Position, Position] | null {
  const groups = anchor.rects.filter((g) => g.r.length)
  if (!groups.length) return null
  const first = groups[0]
  const last = groups[groups.length - 1]
  const [x0, y0, , h0] = first.r[0]
  const [x1, y1, , h1] = last.r[last.r.length - 1]
  return [positionAt(entry, text, first.page, x0, y0 + h0 / 2), positionAt(entry, text, last.page, x1, y1 + h1 / 2)]
}

/** Cita canónica de una selección, o `null` si antes de ella no rige ninguna referencia. */
export function citeSelection(entry: CanonEntry, text: PreparedText | null, anchor: Pick<Anchor, 'rects'>): Citation | null {
  const ends = selectionEnds(entry, text, anchor)
  return ends ? cite(entry.map, entry.scheme, ends[0], ends[1]) : null
}

/** Referencia que rige en un punto, escrita como se cita; '' si no rige ninguna. */
export function refHere(entry: CanonEntry, pos: Position): string {
  return formatRef(schemeOf(entry), refAt(entry.map, entry.scheme, pos))
}

/**
 * Fichas de la fuente con pasaje marcado y sin referencia canónica, con la que les corresponde
 * según el mapa. Las que ya tienen una no se tocan.
 */
export function missingRefs(entry: CanonEntry, text: PreparedText | null, fichas: Ficha[]): { fichaId: string; referencia: string }[] {
  const out: { fichaId: string; referencia: string }[] = []
  for (const f of fichas) {
    if (!f.anchor || f.referencia.trim()) continue
    const c = citeSelection(entry, text, f.anchor)
    if (c) out.push({ fichaId: f.id, referencia: c.text })
  }
  return out
}

// ---- Texto del PDF para detectar --------------------------------------------------------

const prepared = new WeakMap<PDFDocumentProxy, PreparedText>()
// Lecturas en curso: si se pide otra vez mientras se lee, se espera a la misma.
const reading = new WeakMap<PDFDocumentProxy, Promise<PreparedText>>()

/** Texto ya leído de este PDF, si se leyó. */
export const preparedText = (doc: PDFDocumentProxy): PreparedText | null => prepared.get(doc) ?? null

/**
 * Lee el texto de todas las hojas y analiza su disposición, una sola vez por PDF abierto.
 * `onProgress` recibe la hoja que va leyendo.
 */
export function readPdfText(doc: PDFDocumentProxy, onProgress?: (page: number, pages: number) => void): Promise<PreparedText> {
  const done = prepared.get(doc)
  if (done) return Promise.resolve(done)
  const pending = reading.get(doc)
  if (pending) return pending
  const run = readAll(doc, onProgress).finally(() => reading.delete(doc))
  reading.set(doc, run)
  return run
}

async function readAll(doc: PDFDocumentProxy, onProgress?: (page: number, pages: number) => void): Promise<PreparedText> {
  const boxes = []
  const items = []
  for (let n = 1; n <= doc.numPages; n++) {
    onProgress?.(n, doc.numPages)
    const page = await doc.getPage(n)
    // Con el viewport, las hojas giradas (/Rotate) se leen derechas.
    const r = fromPdfjs(n, page.view, (await page.getTextContent()).items as never, page.getViewport({ scale: 1 }))
    boxes.push(r.box)
    items.push(...r.items)
    // Deja respirar a la interfaz en los PDF largos.
    if (n % 20 === 0) await new Promise((resolve) => setTimeout(resolve))
  }
  const text = prepareText(boxes, items)
  prepared.set(doc, text)
  return text
}
