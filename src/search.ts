// El motor del buscador (⌘O): sin acentos ni mayúsculas, todas las palabras en cualquier orden,
// y un fragmento con lo encontrado resaltado.

/** Texto plegado (sin acentos, en minúsculas) y, para cada carácter, su posición en el original. */
export interface Folded {
  text: string
  /** `map[i]` es el índice en el original del carácter plegado `i`; `map[text.length]` es el final. */
  map: number[]
}

const MARKS = /\p{M}/gu

/** Pliega un trozo: quita acentos y diacríticos, separa ligaduras («ﬁ» → «fi») y pasa a minúsculas. */
export const foldText = (s: string) => s.normalize('NFKD').replace(MARKS, '').toLowerCase()

export function fold(s: string): Folded {
  const parts: string[] = []
  const map: number[] = []
  for (let i = 0; i < s.length; ) {
    // Lo más común (ASCII) va por tramos enteros, que en minúsculas no cambian de largo; lo demás se
    // pliega carácter a carácter para no perder la posición.
    let j = i
    while (j < s.length && s.charCodeAt(j) < 128) j++
    if (j > i) {
      parts.push(s.slice(i, j).toLowerCase())
      for (let k = i; k < j; k++) map.push(k)
      i = j
      continue
    }
    const ch = String.fromCodePoint(s.codePointAt(i)!)
    const f = foldText(ch)
    for (let k = 0; k < f.length; k++) map.push(i)
    parts.push(f)
    i += ch.length
  }
  map.push(s.length)
  return { text: parts.join(''), map }
}

/** Las palabras de la búsqueda, plegadas y sin repetir. Las comillas y la puntuación de los bordes no cuentan. */
export function queryWords(q: string): string[] {
  const words = foldText(q)
    .split(/\s+/)
    .map((w) => w.replace(/^[«»"'“”‘’¿¡(),;:]+|[«»"'“”‘’?!(),;:]+$/g, ''))
    .filter(Boolean)
  // Si una palabra está dentro de otra («scot» y «scotus»), basta con la más larga.
  return [...new Set(words)].filter((w, _, all) => !all.some((o) => o !== w && o.includes(w)))
}

const isWordChar = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c)

export interface Field {
  text: string
  /** Cuánto pesa una coincidencia aquí (el título más que el cuerpo). */
  weight: number
}

export interface Hit {
  /** Campo donde está la coincidencia que se muestra. */
  field: number
  /** Posición en el texto original del campo. */
  start: number
  end: number
}

export interface Scored {
  score: number
  /** La mejor coincidencia de cada campo con alguna (para elegir qué fragmento enseñar). */
  hits: Hit[]
}

/** Búsqueda ya preparada: las palabras y la frase entera, plegadas. */
export interface Query {
  words: string[]
  phrase: string
}

export function prepareQuery(q: string): Query {
  const words = queryWords(q)
  return { words, phrase: foldText(q).replace(/\s+/g, ' ').trim() }
}

/** Campos plegados una vez y reutilizados en cada tecla. */
export class Doc<T> {
  private folded: (Folded | null)[]
  constructor(readonly item: T, readonly fields: Field[]) {
    this.folded = fields.map(() => null)
  }
  foldedField(i: number): Folded {
    return (this.folded[i] ??= fold(this.fields[i].text))
  }
}

/**
 * Puntúa un documento: todas las palabras deben aparecer en algún campo. Cada palabra vale el peso
 * del mejor campo donde aparece, más si empieza palabra y más aún si es la palabra entera. La frase
 * completa, tal cual, suma aparte.
 */
export function score<T>(doc: Doc<T>, q: Query): Scored | null {
  if (!q.words.length) return null
  let total = 0
  const best = new Map<number, Hit & { value: number }>()
  for (const w of q.words) {
    let wordBest = 0
    for (let i = 0; i < doc.fields.length; i++) {
      const { weight, text } = doc.fields[i]
      if (!text) continue
      const f = doc.foldedField(i)
      let at = f.text.indexOf(w)
      let value = 0
      let first = -1
      while (at >= 0) {
        const starts = !isWordChar(f.text[at - 1])
        const whole = starts && !isWordChar(f.text[at + w.length])
        const v = weight * (whole ? 1.3 : starts ? 1 : 0.55)
        if (v > value) { value = v; first = at }
        if (whole) break
        at = f.text.indexOf(w, at + 1)
      }
      if (!value) continue
      wordBest = Math.max(wordBest, value)
      const prev = best.get(i)
      if (!prev || value > prev.value) best.set(i, { field: i, start: f.map[first], end: f.map[first + w.length], value })
    }
    if (!wordBest) return null
    total += wordBest
  }
  // La frase entera (más de una palabra) en un campo: es casi seguro lo que se busca.
  if (q.words.length > 1 && q.phrase) {
    for (let i = 0; i < doc.fields.length; i++) {
      const f = doc.foldedField(i)
      const at = f.text.indexOf(q.phrase)
      if (at < 0) continue
      total += doc.fields[i].weight * q.words.length
      const prev = best.get(i)
      best.set(i, { field: i, start: f.map[at], end: f.map[at + q.phrase.length], value: (prev?.value ?? 0) + 100 })
    }
  }
  // Un título que es exactamente lo buscado va primero.
  const title = doc.fields[0]
  if (title?.text && foldText(title.text).trim() === q.phrase) total += title.weight * 3
  const hits = [...best.values()].sort((a, b) => b.value - a.value).map(({ field, start, end }) => ({ field, start, end }))
  return { score: total, hits }
}

/** Tramos [inicio, fin) del original donde aparece alguna de las palabras, ordenados y sin solaparse. */
export function highlightRanges(text: string, words: string[], folded: Folded = fold(text)): [number, number][] {
  const raw: [number, number][] = []
  for (const w of words) {
    let at = folded.text.indexOf(w)
    while (at >= 0) {
      raw.push([folded.map[at], folded.map[at + w.length]])
      at = folded.text.indexOf(w, at + w.length)
    }
  }
  raw.sort((a, b) => a[0] - b[0])
  const out: [number, number][] = []
  for (const r of raw) {
    const last = out[out.length - 1]
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1])
    else out.push([...r])
  }
  return out
}

export interface Snippet {
  text: string
  ranges: [number, number][]
}

/**
 * Un trozo de `text` alrededor de `at`, de unos `size` caracteres, cortado en palabras enteras, con
 * los espacios y saltos de línea juntados y «…» donde se corta. Los tramos marcan las palabras.
 */
export function snippet(text: string, at: number, words: string[], size = 140): Snippet {
  let from = Math.max(0, at - Math.round(size * 0.35))
  let to = Math.min(text.length, from + size)
  from = Math.max(0, Math.min(from, to - size))
  if (from > 0) {
    const space = text.slice(from, at).search(/\s/)
    if (space >= 0) from += space + 1
  }
  if (to < text.length) {
    const tail = text.slice(at, to)
    const space = Math.max(tail.lastIndexOf(' '), tail.lastIndexOf('\n'))
    if (space > 0) to = at + space
  }
  const piece = text.slice(from, to)
  // Se juntan los blancos, recordando dónde cae cada carácter, para que los tramos sigan en su sitio.
  let out = from > 0 ? '…' : ''
  const map: number[] = []
  let lastSpace = false
  for (let i = 0; i < piece.length; i++) {
    const c = piece[i]
    if (/\s/.test(c)) {
      if (lastSpace) continue
      lastSpace = true
      map[i] = out.length
      out += ' '
    } else {
      lastSpace = false
      map[i] = out.length
      out += c
    }
  }
  const trimmed = out.trimEnd()
  const pos = (i: number) => {
    // Primera posición de salida en o después del carácter `i` del trozo.
    for (let k = i; k < piece.length; k++) if (map[k] !== undefined) return map[k]
    return trimmed.length
  }
  const ranges = highlightRanges(piece, words)
    .map(([a, b]) => [pos(a), Math.min(trimmed.length, pos(b - 1) + 1)] as [number, number])
    .filter(([a, b]) => b > a)
  return { text: to < text.length ? `${trimmed}…` : trimmed, ranges }
}

/** «La ficha 12»: «12», «f. 12», «f.12», «#12» o el marcador de un fichero seguido del número. */
export function numberQuery(q: string): { prefix: string; num: number } | null {
  const m = /^\s*(?:#|([^\s\d]{1,6})\s*)?(\d{1,6})\s*$/u.exec(q)
  return m ? { prefix: foldText(m[1] ?? '').replace(/\.$/, ''), num: Number(m[2]) } : null
}

/**
 * Dónde está `needle` en `text` (sin acentos ni mayúsculas), la aparición más cercana a `near`.
 * Sirve para volver a encontrar algo en un texto que pudo cambiar un poco desde que se buscó.
 */
export function locate(text: string, needle: string, near: number): [number, number] | null {
  const n = foldText(needle)
  if (!n) return null
  const f = fold(text)
  let best: [number, number] | null = null
  let at = f.text.indexOf(n)
  while (at >= 0) {
    const r: [number, number] = [f.map[at], f.map[at + n.length]]
    if (!best || Math.abs(r[0] - near) < Math.abs(best[0] - near)) best = r
    at = f.text.indexOf(n, at + 1)
  }
  return best
}

/**
 * El texto de un borrador sin las marcas de Markdown (cabecera, «#», «**», «>», enlaces, código),
 * para enseñar fragmentos legibles. Las referencias a fichas ({f. 12}, [f. 12]) se quedan.
 * `map[i]` es la posición en el original del carácter `i`.
 */
export function plainMarkdown(md: string): { text: string; map: number[] } {
  const drop = new Uint8Array(md.length)
  const cut = (a: number, b: number) => drop.fill(1, a, b)
  const each = (re: RegExp, fn: (m: RegExpExecArray) => void) => { for (const m of md.matchAll(re)) fn(m as RegExpExecArray) }
  // Cabecera YAML al principio.
  const fm = /^---\n[\s\S]*?\n---[ \t]*(\n|$)/.exec(md)
  if (fm) cut(0, fm[0].length)
  // Marcas al comienzo de línea: títulos, citas en bloque, separadores.
  each(/^[ \t]*(#{1,6}[ \t]+|>[ \t]?)/gm, (m) => cut(m.index, m.index + m[0].length))
  each(/^[ \t]*([-*_])([ \t]*\1){2,}[ \t]*$/gm, (m) => cut(m.index, m.index + m[0].length))
  // Enlaces e imágenes: queda el texto visible.
  each(/!?\[([^\]\n]*)\]\(([^)\n]*)\)/g, (m) => {
    const open = m[0].startsWith('!') ? 2 : 1
    cut(m.index, m.index + open)
    const close = m.index + open + m[1].length
    cut(close, m.index + m[0].length)
  })
  // Énfasis y código: los signos, no lo de dentro.
  each(/(\*\*|__|\*|_|`)(?=\S)([^\n]*?\S)\1/g, (m) => {
    // «_» dentro de una palabra (nombre_de_archivo) no es énfasis.
    if (m[1].includes('_') && (/\w/.test(md[m.index - 1] ?? '') || /\w/.test(md[m.index + m[0].length] ?? ''))) return
    cut(m.index, m.index + m[1].length)
    cut(m.index + m[0].length - m[1].length, m.index + m[0].length)
  })
  let text = ''
  const map: number[] = []
  for (let i = 0; i < md.length; i++) {
    if (drop[i]) continue
    text += md[i]
    map.push(i)
  }
  map.push(md.length)
  return { text, map }
}

/** La posición en `plain` del carácter `i` del original (o la siguiente que se conserve). */
export function toPlain(map: number[], i: number): number {
  let lo = 0
  let hi = map.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (map[mid] < i) lo = mid + 1
    else hi = mid
  }
  return lo
}
