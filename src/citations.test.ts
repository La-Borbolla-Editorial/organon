import { describe, expect, it } from 'vitest'
import { formatSequence, type CiteOptions } from './citations'

const o: CiteOptions = { style: 'apa', locale: 'es-ES' }
const item = (id: string, type: string, author: { given: string; family: string }, year: number, extra: object = {}) => ({
  id, type, title: `Obra ${id}`, author: [author], issued: { 'date-parts': [[year]] }, ...extra,
})

describe('formatSequence', () => {
  // El motor de citas se reutiliza de un documento a otro (crearlo cuesta medio segundo): lo del
  // documento anterior no debe cambiar cómo se cita en el siguiente.
  it('componer dos veces da lo mismo', () => {
    const williams = item('w', 'chapter', { given: 'X.', family: 'Williams' }, 2015)
    const noone = item('n', 'chapter', { given: 'Timothy B.', family: 'Noone' }, 2003, { editor: [{ given: 'Thomas', family: 'Williams' }] })
    const honnefelder = item('h', 'article-journal', { given: 'X.', family: 'Honnefelder' }, 1966)
    const cross = item('c', 'article-journal', { given: 'X.', family: 'Cross' }, 1979)
    const first = formatSequence([[{ csl: williams, page: '284' }], [{ csl: noone, page: '121' }]], o)
    expect(first.texts).toEqual(['(Williams, 2015, p. 284)', '(Noone, 2003, p. 121)'])
    const second = formatSequence([
      [{ csl: honnefelder, page: '39' }, { csl: williams, page: '' }, { csl: cross, page: '91' }],
      [{ csl: noone, page: '116' }],
    ], o)
    expect(second.texts).toEqual(['(Cross, 1979, p. 91; Honnefelder, 1966, p. 39; Williams, 2015)', '(Noone, 2003, p. 116)'])
  })
  it('una fuente editada se cita con sus datos nuevos', () => {
    const before = item('p', 'book', { given: 'Giorgio', family: 'Pini' }, 2005)
    const after = { ...before, issued: { 'date-parts': [[2006]] } }
    expect(formatSequence([[{ csl: before, page: '' }]], o).texts[0]).toBe('(Pini, 2005)')
    expect(formatSequence([[{ csl: after, page: '' }]], o).texts[0]).toBe('(Pini, 2006)')
  })
})
