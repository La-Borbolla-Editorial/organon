# Plan para 0.9.0: el buscador

Acordado el 28 nov 2026. Marca con [x] lo que vaya quedando hecho.

## La idea

**⌘O abre una barra de búsqueda en el centro de la ventana, como Spotlight,** desde cualquier
sección. Escribes y aparecen, en una sola lista ordenada por coincidencia, los resultados de todo el
proyecto y las acciones de Organon. Con ↑ y ↓ eliges un resultado, con Intro lo abres y con Esc cierras la barra.

```
┌─────────────────────────────────────────────────────────────┐
│ 🔍 haecceitas                                               │
├─────────────────────────────────────────────────────────────┤
│ ACCIONES                                                    │
│   Nueva ficha                                          ⌘N   │
│ FICHAS                                                      │
│ ▸ f. 12  La haecceitas no es una forma…    Pini 2005, p. 58 │
│   f. 31  «…ultima realitas entis…»         Noone 2003, p. 121│
│ TEXTOS                                                      │
│   Capítulo 2 · «…la haecceitas, según Escoto, …»            │
│ FUENTES                                                     │
│   Pini, «Scotus on Individuation» (2005)                    │
│ EN LOS PDF                                                  │
│   Pini 2005 · p. 61 · «…what Scotus calls haecceitas…»  (7) │
└─────────────────────────────────────────────────────────────┘
```

## Cómo busca

- **No distingue acentos ni mayúsculas.** «haecceitas» encuentra «Haecceitas» y «haecceïtas».
- **Todas las palabras deben aparecer, en cualquier orden.** «pini individuation» encuentra la
  fuente aunque las palabras estén en campos distintos.
- **Orden de los resultados.** Primero lo que coincide en el título o en el comienzo de una
  palabra; después lo que coincide en medio del texto. Dentro de cada grupo se muestran los
  primeros resultados, y un «Ver los N…» despliega el resto.
- **Un fragmento con la coincidencia resaltada**, para saber por qué apareció cada resultado.
- **Con la barra vacía** se ven las acciones y lo último que abriste.

## 1. La barra, las acciones y lo que ya está en el proyecto

- [x] **⌘O abre la barra** en cualquier sección, también en el Lector. Esc o un clic fuera la cierra.
- [x] **Acciones:** Nueva ficha, Nueva fuente, Nuevo texto, Ajustes, e Ir a Biblioteca / Fichero /
  Escritura. Cada una muestra su atajo. «Nueva ficha» y «Nuevo texto» llevan antes a su sección,
  si hace falta.
- [x] **Fichas.** Se busca en el número («12» o «f. 12»), la nota permanente, la cita, los tags, las
  notas, la referencia y la fuente. Intro abre la ficha en el Fichero; ⌘Intro la abre *in situ*, en
  su pasaje del PDF (o, si aún no lo tiene marcado, en la página que cita, para marcarlo).
- [x] **Textos de Escritura.** Se busca en el nombre y en el contenido. Intro abre el texto con el
  cursor en la coincidencia.
- [x] **Fuentes.** Se busca en autor, título, año y clave. Intro abre su PDF en el Lector, o la
  ficha de la fuente si no tiene PDF; ⌘Intro abre siempre la ficha de la fuente.
- [x] **Una sola lista, de la mejor coincidencia a la peor,** sin separar por tipo: puede ir una
  ficha, luego una fuente, luego un texto y otra ficha. Cada fila dice qué es (Ficha, Texto, Fuente,
  Acción). Se ven los 12 primeros; «Ver más» enseña el resto.

## 2. El texto de los PDF

> Pendiente: 0.9.0 salió el 16 dic 2026 con el bloque 1 y la ortografía del sistema. Los bloques 2
> y 3 quedan para una versión posterior.

Para buscar dentro de los PDF hay que extraer antes su texto, y eso es lento: unos segundos por
PDF. Organon lo hará una vez por PDF y lo guardará en un índice.

- [ ] **Índice del texto de cada PDF**, página por página. Se construye en segundo plano después de
  abrir el proyecto, y se rehace solo para los PDF nuevos o cambiados. Mientras se construye, la
  barra dice cuántos PDF faltan.
- [ ] **Resultados por PDF:** la página de la primera coincidencia, un fragmento y cuántas
  coincidencias hay en total.
- [ ] **Intro abre el PDF en esa página** con la búsqueda ⌘F ya hecha, así que se ven resaltadas las
  coincidencias y se salta de una a otra con Intro.
- [ ] Los PDF escaneados sin capa de texto no se pueden buscar. La barra lo dice, y reconocer el
  texto (OCR) queda fuera de esta versión.

## 3. Pulido

- [ ] **Recientes.** Con la barra vacía se ven las últimas fichas, textos y PDF abiertos.
- [ ] **Prefijos para buscar en un solo grupo** (quizá): `>` para acciones, `f ` para fichas,
  `t ` para textos, `p ` para los PDF.

## Por decidir

- **Dónde se guarda el índice de los PDF.** Hay dos opciones:
  - En la caché de Organon en este Mac. Es lo que propongo: el índice se puede reconstruir, y así
    no llena la carpeta del proyecto ni crea conflictos al sincronizarla. A cambio, otro ordenador
    tiene que construir su propio índice.
  - Dentro del proyecto, en `pdfs/.indice/`. Viaja con el proyecto, así que no hay que
    reconstruirlo en otro ordenador, pero ocupa espacio y se sincroniza.
- **Si los prefijos del bloque 3 valen la pena**, o basta con la lista y su etiqueta de tipo.
