# Plan para 0.10.0

## 1. Cita canónica con acd (empezado el 21 dic 2026)

[acd](https://github.com/La-Borbolla-Editorial/acd) 0.2.0, instalado desde GitHub fijado al tag
(`github:La-Borbolla-Editorial/acd#v0.2.0`). Solo corre en las fuentes marcadas como obra canónica.

- `src/canon.ts`: el mapa de una fuente (`{ scheme, map }`), de una selección del Lector a su cita, y
  la lectura del texto del PDF para detectar (una vez por PDF abierto).
- `mapas.json` en el proyecto: un mapa por fuente; se valida al leerlo (`validateMap`) y guarda la
  huella del PDF para avisar si el PDF cambió.
- `src/components/Canon.tsx`: el panel (esquema, Detectar, Marcar, propuestas por revisar, completar
  las referencias de las fichas) y el globo de cada ancla o propuesta. Las anclas se dibujan en el
  margen de cada hoja mientras el panel está abierto.
- Por hacer: probarlo con PDFs reales (la *Ordinatio* de Spade, una *República*), hojas a dos
  columnas, y si conviene ofrecer el esquema que propone `guessScheme` al abrir el panel por primera vez.

## 2. El corrector propio

Acordado el 15 dic 2026: en 0.9.0 se usa el corrector de macOS (menú Edición → Ortografía y
gramática); en 0.10.0, uno de Organon. Por detallar antes de empezar.

## La idea

- **Diccionarios Hunspell** de español, inglés y latín (los de LibreOffice), revisados en Rust con
  `spellbook`. El editor manda las palabras visibles y pinta él mismo los subrayados.
- **Una palabra está bien si la acepta cualquiera de los idiomas activos**, para que un párrafo con
  latín o inglés no se llene de rojo.
- **Ignorar lo que no es prosa:** referencias a fichas (`{f. 12}`, `[f. 12]`), URL, código y, si se
  quiere, las citas.
- **Diccionario del proyecto:** «Añadir al diccionario» guarda la palabra en el proyecto (viaja con
  la tesis a otro ordenador).
- **Igual en macOS y Windows**, con los idiomas elegidos en Ajustes.

## Por revisar

- La licencia del diccionario de español (GPL/LGPL/MPL) y cómo se distribuye con la app.
- El tamaño que añaden los diccionarios.
- Qué pasa con el menú de Ortografía de 0.9.0: si se queda para quien prefiera el del sistema.
