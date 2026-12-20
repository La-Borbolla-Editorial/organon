// Citas con formato: metadatos CSL-JSON (Zotero) + estilo .csl + citeproc.
// Añadir un estilo es añadir su archivo .csl a src/csl y una línea a STYLES.
import { Cite } from '@citation-js/core'
import '@citation-js/plugin-bibtex'
import CSL from 'citeproc'
import apa from './csl/apa.csl?raw'
import chicagoAuthorDate from './csl/chicago-author-date.csl?raw'
import chicagoNotes from './csl/chicago-notes-bibliography.csl?raw'
import chicagoShort from './csl/chicago-shortened-notes-bibliography.csl?raw'
import localeEn from './csl/locales-en-US.xml?raw'
import localeEs from './csl/locales-es-ES.xml?raw'
import mla from './csl/modern-language-association.csl?raw'
import type { CslItem } from './types'

export const STYLES = {
  'chicago-short': { name: 'Chicago (notas abreviadas y bibliografía)', xml: chicagoShort },
  'chicago-notes': { name: 'Chicago (notas completas y bibliografía)', xml: chicagoNotes },
  'chicago-author-date': { name: 'Chicago (autor-año)', xml: chicagoAuthorDate },
  apa: { name: 'APA 7.ª', xml: apa },
  mla: { name: 'MLA 9.ª', xml: mla },
} as const
export type StyleId = keyof typeof STYLES
export const DEFAULT_STYLE: StyleId = 'chicago-short'

export const LOCALES = { 'es-ES': 'Español', 'en-US': 'English' } as const
export type LocaleId = keyof typeof LOCALES
export const DEFAULT_LOCALE: LocaleId = 'es-ES'
const LOCALE_XML: Record<string, string> = { 'es-ES': localeEs, 'en-US': localeEn }

export interface CiteOptions {
  style: StyleId
  locale: LocaleId
}

// ---- Importación desde Zotero --------------------------------------------

/** Lee una exportación de Zotero: BibTeX/BibLaTeX (.bib) o CSL JSON (.json). */
export async function parseZoteroExport(text: string): Promise<CslItem[]> {
  const t = text.trim()
  let items: any[]
  if (t.startsWith('[') || t.startsWith('{')) {
    const data = JSON.parse(t)
    items = Array.isArray(data) ? data : Array.isArray(data.items) ? data.items : [data]
  } else {
    items = (await Cite.async(t)).data
  }
  return items
    .filter((i) => i && typeof i === 'object' && (i.title || i.author || i.editor))
    .map((i) => {
      const { _graph, ...rest } = i
      return { type: 'document', ...rest, id: String(rest.id ?? rest['citation-key'] ?? '') }
    })
}

// ---- Formato --------------------------------------------------------------

const items = new Map<string, CslItem>()
const engines = new Map<string, any>()

function engine(o: CiteOptions) {
  const key = `${o.style}|${o.locale}`
  let e = engines.get(key)
  if (!e) {
    const sys = {
      retrieveLocale: (lang: string) => LOCALE_XML[lang] ?? localeEn,
      retrieveItem: (id: string) => items.get(id),
    }
    e = new CSL.Engine(sys, STYLES[o.style].xml, o.locale, true)
    engines.set(key, e)
  }
  return e
}

// citeproc guarda su propia copia de cada ítem, así que un ítem que cambia (la vista previa del
// formulario de fuentes, a cada tecla) entra con otro nombre. Rehacer el motor costaba ~0,7 s.
const current = new Map<string, { csl: CslItem; key: string }>()
let version = 0

/** Registra el ítem y devuelve el nombre con que lo conoce citeproc. */
function register(csl: CslItem): string {
  const prev = current.get(csl.id)
  if (prev && (prev.csl === csl || JSON.stringify(prev.csl) === JSON.stringify(csl))) return prev.key
  if (prev) items.delete(prev.key)
  const key = prev ? `${csl.id}@@v${++version}` : csl.id
  items.set(key, { ...csl, id: key })
  current.set(csl.id, { csl, key })
  return key
}

// Lo ya formateado, por ítem: citeproc tarda milisegundos por cita y las listas tienen cientos.
// El almacén sustituye el objeto CSL al editar una fuente, así que lo cacheado nunca queda viejo.
const formatted = new WeakMap<CslItem, Map<string, string>>()
function memo(csl: CslItem, key: string, make: () => string): string {
  let m = formatted.get(csl)
  if (!m) formatted.set(csl, (m = new Map()))
  let v = m.get(key)
  if (v === undefined) m.set(key, (v = make()))
  return v
}

/**
 * Referencia canónica tal como se citará: la primera línea del campo de la ficha
 * («Ord. II, d. 3, p. 1, q. 6, n. 188»). Lo que va debajo son notas.
 */
export const canonicalText = (canonical?: string) => (canonical ?? '').trim().split(/\n/)[0].trim()

/**
 * Lo que señala el pasaje dentro de la obra. En una obra canónica la referencia canónica
 * ocupa el lugar de la página, con la misma estructura de cita del estilo («Escoto,
 * Ordinatio, Ord. II, d. 3»): va detrás de la obra tal cual, sin «p.» ni otra etiqueta.
 */
function locate(page: string, canonical?: string): Record<string, string> {
  const ref = canonicalText(canonical)
  if (ref) return { suffix: `, ${ref}` }
  return page.trim() ? { locator: page.trim(), label: 'page' } : {}
}

/** Cita (HTML) de una fuente con su página (o su referencia canónica), p. ej. «Pini, “Scotus on Individuation”, 69». */
export function formatCitation(csl: CslItem, page: string, o: CiteOptions, canonical?: string): string {
  return memo(csl, `c|${o.style}|${o.locale}|${page}|${canonical ?? ''}`, () => citationNow(csl, page, o, canonical))
}

function citationNow(csl: CslItem, page: string, o: CiteOptions, canonical?: string): string {
  try {
    // makeCitationCluster lee el ítem por su nombre sin registrarlo antes: registrarlo (updateItems)
    // costaba otro tanto por cita y no cambia el resultado.
    const key = register(csl)
    return engine(o).makeCitationCluster([{ id: key, ...locate(page, canonical) }])
  } catch (err) {
    console.error('citeproc', err)
    return escapeHtml([authorsLabel(csl), csl.title, canonicalText(canonical) || page].filter(Boolean).join(', '))
  }
}

/** Entrada de bibliografía (HTML) de una fuente. */
export function formatBibliographyEntry(csl: CslItem, o: CiteOptions): string {
  return memo(csl, `b|${o.style}|${o.locale}`, () => bibliographyNow(csl, o))
}

function bibliographyNow(csl: CslItem, o: CiteOptions): string {
  try {
    const key = register(csl)
    const e = engine(o)
    e.updateItems([key])
    const [, entries] = e.makeBibliography()
    return String(entries[0] ?? '').trim()
  } catch (err) {
    console.error('citeproc', err)
    return escapeHtml([authorsLabel(csl), csl.title].filter(Boolean).join('. '))
  }
}

// ---- Un documento entero: citas numeradas en orden y bibliografía -----------------

export interface CiteItem {
  csl: CslItem
  page: string
  /** Referencia canónica («II d. 3 n. 29»): se cita en lugar de la página. */
  canonical?: string
  /** Texto que precede a la referencia dentro de la nota: «cf.», «véase»… */
  prefix?: string
}

export interface Sequence {
  /** Texto (HTML) de cada cita, en el orden recibido. Vacío si la cita no tenía fuentes. */
  texts: string[]
  /** true si el estilo cita en notas al pie; false si cita en el texto (autor-año). */
  isNote: boolean
  /** Entradas de bibliografía (HTML) de todas las fuentes citadas, ya ordenadas. */
  bibliography: string[]
}

/**
 * Da formato a todas las citas de un documento, en orden. A diferencia de
 * `formatCitation`, aquí el estilo sabe qué se citó antes: primera cita
 * completa y siguientes abreviadas, «ibid.», etc., según lo que mande el estilo.
 */
// Lo último compuesto: al escribir texto corriente las citas no cambian y no se recalculan.
let lastSequence: { key: string; result: Sequence } | null = null

// Un motor por estilo e idioma para los documentos, aparte del de las citas sueltas: crearlo cuesta
// medio segundo y se rehacía cada vez que cambiaba una cita. `rebuildProcessorState` lo deja como
// nuevo en cada documento.
const sequenceEngines = new Map<string, any>()
function sequenceEngine(o: CiteOptions) {
  const key = `${o.style}|${o.locale}`
  let e = sequenceEngines.get(key)
  if (!e) {
    const sys = { retrieveLocale: (lang: string) => LOCALE_XML[lang] ?? localeEn, retrieveItem: (id: string) => items.get(id) }
    e = new CSL.Engine(sys, STYLES[o.style].xml, o.locale, true)
    sequenceEngines.set(key, e)
  }
  return e
}

export function formatSequence(clusters: CiteItem[][], o: CiteOptions): Sequence {
  const local = new Map<string, CslItem>()
  for (const cluster of clusters) for (const item of cluster) local.set(item.csl.id, item.csl)
  // Cada ítem con el nombre que le da `register`: si una fuente cambió, el motor la ve como otra.
  const keyOf = new Map([...local.values()].map((csl) => [csl.id, register(csl)]))
  const citations = clusters.flatMap((cluster, i) => cluster.length ? [{
    citationID: `c${i}`,
    citationItems: cluster.map((item) => ({
      id: keyOf.get(item.csl.id)!,
      ...locate(item.page, item.canonical),
      ...(item.prefix ? { prefix: `${item.prefix} ` } : {}),
    })),
    properties: { noteIndex: 0 },
  }] : [])
  citations.forEach((c, n) => { c.properties.noteIndex = n + 1 })
  const key = JSON.stringify([o.style, o.locale, clusters.length, citations, [...local.values()]])
  if (lastSequence?.key === key) return lastSequence.result

  const e = sequenceEngine(o)
  const texts = clusters.map(() => '')
  // Todas las citas de una vez: citeproc las procesa en un solo pase, con sus posiciones
  // (ibid., forma breve…) y la desambiguación. Una a una, el coste crecía al cuadrado.
  if (citations.length) {
    // Se vacía antes lo del documento anterior: si no, sus autores siguen contando para distinguir
    // nombres iguales («X. Williams»).
    e.updateItems([])
    const out = e.rebuildProcessorState(citations, 'html', []) as [string, number, string][]
    for (const [id, , text] of out) texts[Number(id.slice(1))] = text
  }
  const isNote = e.opt.xclass === 'note'
  const bib = local.size ? e.makeBibliography() : null
  const result = { texts, isNote, bibliography: bib ? (bib[1] as string[]).map((entry) => entry.trim()) : [] }
  lastSequence = { key, result }
  return result
}

// ---- Etiquetas breves para la interfaz -----------------------------------

const escapeHtml = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

export function authorsLabel(csl: CslItem): string {
  const people: any[] = csl.author?.length ? csl.author : (csl.editor ?? [])
  const names = people.map((p) => p.family ?? p.literal ?? p.given ?? '').filter(Boolean)
  if (names.length <= 2) return names.join(' y ')
  return `${names[0]} et al.`
}

export function yearLabel(csl: CslItem): string {
  const y = csl.issued?.['date-parts']?.[0]?.[0] ?? csl.issued?.literal ?? csl.issued?.raw
  return y ? String(y) : ''
}

/** Primera página impresa según los metadatos («68-95» → 68), si la hay. */
export function firstPageFromCsl(csl: CslItem): { first: number; last: number | null } | null {
  const m = /^\s*(\d+)\s*(?:[-–—]+\s*(\d+))?/.exec(String(csl.page ?? ''))
  if (!m) return null
  return { first: Number(m[1]), last: m[2] ? Number(m[2]) : null }
}
