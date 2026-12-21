# Plan para 0.10.0: referencias canónicas con acd

Acordado el 20 dic 2026. Sustituye al plan del corrector propio, que queda para
una versión posterior (ver al final). Marca con [x] lo que vaya quedando hecho.

## La idea

Hoy una obra canónica (la *Ordinatio*, la *República*, la *Metafísica*) se cita por su referencia
canónica, pero esa referencia se escribe **a mano** en cada ficha («Obra canónica / referencias»).
Con 0.10.0, Organon la saca sola del PDF, igual que ya hace con la página impresa:

- Cada fuente canónica tiene un **mapa canónico** de acd: qué lugar («II d. 3 q. 1 n. 29», «327a»)
  rige en cada punto del PDF.
- El mapa se hace **una vez por fuente**: Organon detecta las marcas del margen y los encabezados,
  tú aceptas o corriges las propuestas, y marcas a mano lo que falte.
- Desde entonces, **al crear una ficha** la referencia canónica sale de la selección
  («n. 29–31», «327e–328a»), como hoy sale la página. Siempre se puede corregir a mano.

Es la primera integración de acd en Organon: acd ya resuelve el mapa, la detección y la cita (con
su visor de prueba); Organon pone la interfaz, el guardado en el proyecto y el enlace con las fichas.

## 1. Traer acd a Organon

- [ ] **Dependencia.** acd entra como dependencia de npm desde su repo de GitHub, fijada al tag
  `v0.1.0` (creado el 21 dic 2026): `npm install github:La-Borbolla-Editorial/acd#v0.1.0`; el
  script `prepare` de acd lo compila al instalar. No se publica en npm por ahora.
- [ ] **Adaptador de posiciones.** Pasar el `anchor` de una ficha (hoja y rectángulos de la
  selección) al `Position` de acd (hoja y altura). Ojo: los dos llaman `Anchor` a cosas distintas.
- [ ] **Fragmentos de pdf.js.** El Lector ya usa pdf.js; `fromPdfjs` convierte su texto a lo que
  espera `detect`.

## 2. El mapa de cada fuente

- [ ] **Dónde se guarda.** Un archivo JSON (`acd/0.1`) por fuente dentro de la carpeta del
  proyecto, legible y que viaja con la tesis, como el resto de Organon.
- [ ] **Esquema de la fuente.** Al marcar una fuente como obra canónica, elegir su esquema:
  `ordinatio`, `stephanus`, `bekker` o `paragraphs`. Son los cuatro que trae acd y los únicos de
  0.10.0.
- [ ] **Relación con la paginación.** El mapa canónico convive con la paginación impresa: la página
  sigue disponible aunque se cite por el lugar canónico.

## 3. Hacer el mapa en el Lector

- [ ] **Detectar.** Un botón que propone anclas en el margen de cada hoja: verdes las seguras,
  naranjas las sospechosas (con su corrección). Clic para aceptar, corregir o descartar;
  «Aceptar las seguras» de una vez. Como en el visor de acd.
- [ ] **Marcar a mano, para corregir** lo que la detección no vea o vea mal (tecla a decidir):
  clic a la altura donde empieza un lugar; el campo trae el valor siguiente. Un ancla a mano manda
  sobre lo detectado.
- [ ] **Inicio y fin del texto:** marcar dónde empieza (para saltar el estudio introductorio) y
  dónde acaba (notas, índices).
- [ ] **Al pasar el ratón**, qué lugar rige en ese punto.

## 4. Fichas con referencia canónica

- [ ] **Al crear una ficha** de una fuente con mapa, la referencia canónica se rellena sola desde
  la selección y se muestra antes de guardar, como la página.
- [ ] **Escrita a mano gana:** si la corriges, no se recalcula (como `pageManual`).
- [ ] **Fichas antiguas:** opción para rellenar la referencia de las fichas que ya tienen pasaje
  marcado en el PDF y no tienen referencia.
- [ ] **Avisos:** la exportación ya avisa si una ficha canónica no tiene referencia; mantenerlo.

## Decidido

- **Cómo entra acd:** dependencia de npm desde el repo de GitHub, fijada a un tag. Sin publicar
  en npm ni copiar el código.
- **Alcance de 0.10.0:** la detección de acd y el marcado a mano, que sirve para corregirla
  cuando haga falta.
- **Esquemas:** los cuatro que trae acd (`ordinatio`, `stephanus`, `bekker`, `paragraphs`).
- **Pendientes de acd** (reinicio del número en la *Ordinatio* y «q. un.», letras griegas de la
  *Metafísica*, hojas a dos columnas): se tratan aparte, en acd, no en este plan.

## Más adelante: descargar esquemas

La idea a futuro es que cada usuario descargue los esquemas que necesita para cada proyecto, en
lugar de que vengan todos con la app. Para no cerrarle el paso, 0.10.0 ya guarda en el proyecto el
nombre del esquema que usa cada fuente, y lee los esquemas como datos (JSON), no como código.
acd ya los trae así desde 0.1.0 (`acd/schemes/*.json`, con `loadScheme` y `validateScheme`).

## Para después: el corrector propio

El plan anterior (diccionarios Hunspell de español, inglés y latín con `spellbook`; varios
idiomas activos a la vez; ignorar lo que no es prosa; diccionario del proyecto; igual en macOS y
Windows) queda aplazado, con sus dudas de licencia, tamaño y menú de Ortografía. Mientras tanto
sigue el corrector de macOS de 0.9.0.
