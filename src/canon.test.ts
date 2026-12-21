import { describe, expect, it } from 'vitest'
import { addAnchor } from 'acd'
import { citeSelection, missingRefs, newCanon, PLACEHOLDERS, positionAt, readCanon, readPdfText, readRef, refHere, SCHEMES, withScheme, type CanonEntry } from './canon'
import type { Anchor, Ficha } from './types'

/** Ordinatio II d. 3 q. 1 n. 29 en la hoja 37, n. 30 a media hoja 38. */
function ordinatio(): CanonEntry {
  let e = newCanon('ordinatio', { pages: 60 })
  e = { ...e, map: addAnchor(e.map, { scheme: 'ordinatio', page: 37, y: 0.18, set: { liber: 'II', dist: '3', q: '1', n: '29' }, origin: 'manual' }) }
  e = { ...e, map: addAnchor(e.map, { scheme: 'ordinatio', page: 38, y: 0.42, set: { n: '30' }, origin: 'manual' }) }
  return e
}

const pasaje = (rects: Anchor['rects']): Pick<Anchor, 'rects'> => ({ rects })

describe('cita canónica', () => {
  it('cita una selección de una hoja a otra por el centro de su primera y su última línea', () => {
    const c = citeSelection(ordinatio(), null, pasaje([
      { page: 37, r: [[0.1, 0.5, 0.8, 0.02]] },
      { page: 38, r: [[0.1, 0.1, 0.8, 0.02], [0.1, 0.6, 0.5, 0.02]] },
    ]))
    expect(c?.text).toBe('II d. 3 q. 1 n. 29–30')
  })

  it('no cita lo que está antes de la primera ancla', () => {
    expect(citeSelection(ordinatio(), null, pasaje([{ page: 12, r: [[0.1, 0.5, 0.8, 0.02]] }]))).toBeNull()
  })

  it('dice qué rige en un punto', () => {
    const e = ordinatio()
    expect(refHere(e, { page: 38, y: 0.3 })).toBe('II d. 3 q. 1 n. 29')
    expect(refHere(e, { page: 38, y: 0.5 })).toBe('II d. 3 q. 1 n. 30')
    expect(refHere(e, { page: 2, y: 0.5 })).toBe('')
  })

  it('solo da columna en las hojas que la tienen', () => {
    const e = ordinatio()
    expect(positionAt(e, null, 37, 0.8, 0.5).column).toBeUndefined()
    const two = { ...e, map: addAnchor(e.map, { scheme: 'ordinatio', page: 40, y: 0.2, column: 1, set: { n: '31' }, origin: 'detected', confidence: 0.9 }) }
    expect(positionAt(two, null, 40, 0.8, 0.5).column).toBe(1)
    expect(positionAt(two, null, 40, 0.2, 0.5).column).toBe(0)
  })

  it('propone la referencia de las fichas con pasaje y sin ella, sin tocar las demás', () => {
    const ficha = (id: string, referencia: string, anchor: Anchor | null) => ({ id, referencia, anchor }) as Ficha
    const a = { start: { page: 38, half: 0 }, end: { page: 38, half: 0 }, exact: '…', rects: [{ page: 38, r: [[0.1, 0.7, 0.8, 0.02]] }] } as Anchor
    expect(missingRefs(ordinatio(), null, [ficha('1', '', a), ficha('2', 'Ord. II d. 3 n. 30', a), ficha('3', '', null)]))
      .toEqual([{ fichaId: '1', referencia: 'II d. 3 q. 1 n. 30' }])
  })

  it('lee lo guardado y rechaza un mapa dañado', () => {
    const e = ordinatio()
    expect(readCanon(JSON.parse(JSON.stringify(e)))).toEqual(e)
    expect(readCanon({ scheme: 'ordinatio', map: { format: 'otro' } })).toBeNull()
    expect(readCanon({ scheme: 'bekker', map: e.map })).toBeNull()
    expect(readCanon(null)).toBeNull()
  })

  it('al cambiar de esquema conserva las anclas del anterior', () => {
    const e = withScheme(ordinatio(), 'paragraphs')
    expect(e.scheme).toBe('paragraphs')
    expect(e.map.schemes.map((s) => s.id)).toEqual(['ordinatio', 'paragraphs'])
    expect(e.map.anchors).toHaveLength(2)
  })

  it('dos lecturas del mismo PDF a la vez leen sus hojas una sola vez', async () => {
    let reads = 0
    const page = { view: [0, 0, 600, 800], getTextContent: async () => ({ items: [] }), getViewport: () => ({ width: 600, height: 800, transform: [1, 0, 0, -1, 0, 800] }) }
    const doc = { numPages: 3, getPage: async () => { reads++; return page } } as never
    const [a, b] = await Promise.all([readPdfText(doc), readPdfText(doc)])
    expect(a).toBe(b)
    expect(reads).toBe(3)
    expect(await readPdfText(doc)).toBe(a)
    expect(reads).toBe(3)
  })

  it('lee referencias escritas con comas o con el número solo', () => {
    const scheme = (id: string) => SCHEMES.find((s) => s.id === id)!
    const ord = scheme('ordinatio')
    expect(readRef(ord, 'II d. 3 n. 188')).toEqual({ liber: 'II', dist: '3', n: '188' })
    expect(readRef(ord, 'II, d. 3, n. 188')).toEqual({ liber: 'II', dist: '3', n: '188' })
    expect(readRef(ord, '30')).toEqual({ n: '30' })
    expect(readRef(scheme('summa'), 'I-II, q. 90, a. 4, ad 2')).toEqual({ pars: 'I-II', q: '90', a: '4', locus: 'ad', num: '2' })
    expect(readRef(scheme('stephanus'), 'II, 368a')).toEqual({ book: 'II', page: '368', sect: 'a' })
    expect(readRef(ord, 'hola')).toBeNull()
    expect(readRef(ord, '')).toBeNull()
  })

  it('cada esquema incluido tiene un ejemplo que se entiende', () => {
    for (const s of SCHEMES) {
      expect(PLACEHOLDERS[s.id], s.id).toBeTruthy()
      expect(readRef(s, PLACEHOLDERS[s.id]), s.id).not.toBeNull()
    }
  })
})
