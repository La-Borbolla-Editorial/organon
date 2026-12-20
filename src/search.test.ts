import { describe, expect, it } from 'vitest'
import { Doc, fold, locate, plainMarkdown, toPlain, highlightRanges, numberQuery, prepareQuery, queryWords, score, snippet } from './search'

describe('fold', () => {
  it('pliega igual por tramos ASCII que carácter a carácter', () => {
    const s = 'Escoto: «Ἀριστοτέλης» y ÆON 😀 Ünd ﬁn — ÀB\ncd'
    const f = fold(s)
    let text = ''
    const map: number[] = []
    for (let i = 0; i < s.length; ) {
      const ch = String.fromCodePoint(s.codePointAt(i)!)
      const piece = ch.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
      for (let k = 0; k < piece.length; k++) map.push(i)
      text += piece
      i += ch.length
    }
    map.push(s.length)
    expect(f.text).toBe(text)
    expect(f.map).toEqual(map)
  })
  it('quita acentos y mayúsculas y recuerda las posiciones', () => {
    const f = fold('Ánima Haecceïtas')
    expect(f.text).toBe('anima haecceitas')
    expect(f.map[0]).toBe(0)
    expect(f.map[f.text.length]).toBe('Ánima Haecceïtas'.length)
  })
  it('separa ligaduras sin perder el sitio', () => {
    const f = fold('ﬁnis est')
    expect(f.text).toBe('finis est')
    expect(f.map[2]).toBe(1) // la «n» sigue en su sitio original
  })
})

describe('queryWords', () => {
  it('pliega, separa y quita la puntuación de los bordes', () => {
    expect(queryWords('  «Haecceitas»,  Escoto? ')).toEqual(['haecceitas', 'escoto'])
  })
  it('se queda con la palabra más larga si una contiene a otra', () => {
    expect(queryWords('scot scotus')).toEqual(['scotus'])
  })
})

describe('score', () => {
  const doc = (title: string, body = '') => new Doc(title, [{ text: title, weight: 3 }, { text: body, weight: 1 }])
  it('pide todas las palabras, en cualquier orden y en cualquier campo', () => {
    expect(score(doc('Scotus on Individuation', 'Pini 2005'), prepareQuery('pini individuation'))).not.toBeNull()
    expect(score(doc('Scotus on Individuation', 'Pini 2005'), prepareQuery('pini ockham'))).toBeNull()
  })
  it('no distingue acentos', () => {
    expect(score(doc('La individuación'), prepareQuery('INDIVIDUACION'))).not.toBeNull()
  })
  it('vale más en el título que en el cuerpo, y más al empezar palabra', () => {
    const q = prepareQuery('forma')
    const inTitle = score(doc('La forma'), q)!.score
    const inBody = score(doc('Otra cosa', 'la forma'), q)!.score
    const inside = score(doc('La deformación'), q)!.score
    expect(inTitle).toBeGreaterThan(inBody)
    expect(inTitle).toBeGreaterThan(inside)
  })
  it('premia la frase entera', () => {
    const q = prepareQuery('ultima realitas')
    expect(score(doc('x', 'ultima realitas entis'), q)!.score).toBeGreaterThan(score(doc('x', 'realitas … ultima'), q)!.score)
  })
  it('apunta a la coincidencia en el original', () => {
    const body = 'Según Escoto, la haecceïtas'
    const s = score(doc('Título', body), prepareQuery('haecceitas'))!
    expect(s.hits[0]).toEqual({ field: 1, start: body.indexOf('haec'), end: body.length })
  })
})

describe('highlightRanges', () => {
  it('junta los tramos que se tocan', () => {
    expect(highlightRanges('Escoto escotista', ['esco', 'escotis'])).toEqual([[0, 4], [7, 14]])
  })
})

describe('snippet', () => {
  it('corta en palabras, junta blancos y marca lo encontrado', () => {
    const text = 'Primera línea.\n\nAquí   dice que la haecceitas es la última realidad del ente, y sigue un buen rato más.'
    const s = snippet(text, text.indexOf('haecceitas'), ['haecceitas'], 50)
    expect(s.text.startsWith('…')).toBe(true)
    expect(s.text.endsWith('…')).toBe(true)
    expect(s.text).not.toMatch(/\s{2}/)
    const [a, b] = s.ranges[0]
    expect(s.text.slice(a, b)).toBe('haecceitas')
  })
  it('sin cortes si el texto es corto', () => {
    const s = snippet('La forma', 3, ['forma'])
    expect(s).toEqual({ text: 'La forma', ranges: [[3, 8]] })
  })
})

describe('numberQuery', () => {
  it('reconoce el número de una ficha con o sin marcador', () => {
    expect(numberQuery('12')).toEqual({ prefix: '', num: 12 })
    expect(numberQuery('f. 12')).toEqual({ prefix: 'f', num: 12 })
    expect(numberQuery('F.12')).toEqual({ prefix: 'f', num: 12 })
    expect(numberQuery('#7')).toEqual({ prefix: '', num: 7 })
    expect(numberQuery('haecceitas 12')).toBeNull()
  })
})

describe('locate', () => {
  it('encuentra la aparición más cercana, aunque el texto haya cambiado', () => {
    const text = 'forma A … forma B … Forma C'
    expect(locate(text, 'forma', 18)).toEqual([text.indexOf('Forma'), text.indexOf('Forma') + 5])
    expect(locate(text, 'forma', 0)).toEqual([0, 5])
    expect(locate(text, 'materia', 0)).toBeNull()
  })
})

describe('plainMarkdown', () => {
  it('quita las marcas y conserva las referencias', () => {
    const md = '---\nfichero: Tesis\n---\n# Título uno\n\nUn **párrafo** con *cursiva*, `código`, un [enlace](https://x.org) y {f. 2}.\n> Cita\n\n---\nnombre_de_archivo'
    const p = plainMarkdown(md)
    expect(p.text).toBe('Título uno\n\nUn párrafo con cursiva, código, un enlace y {f. 2}.\nCita\n\n\nnombre_de_archivo')
    const i = md.indexOf('cursiva')
    expect(p.text.slice(toPlain(p.map, i), toPlain(p.map, i) + 7)).toBe('cursiva')
  })
})
