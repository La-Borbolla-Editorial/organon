---
title: Archivos del proyecto
description: El formato de organon.json, fuentes.json, fichas.json, marcas.json y mapas.json, las carpetas de PDF, recortes y textos, y qué datos salen del equipo.
sidebar:
  order: 3
---

Todo lo que Organon sabe de un proyecto está en su carpeta, en archivos que puedes leer. Esta página describe su formato, para quien quiera leerlos con otras herramientas, escribir scripts o arreglar algo a mano.

```text
Tesis/
├── organon.json
├── fuentes.json
├── fichas.json
├── marcas.json
├── mapas.json
├── pdfs/
│   ├── pini2005-3f2a9c1e.pdf
│   └── .papelera/
├── recortes/
│   └── 9c41d0e2-….png
└── escritura/
    ├── Capítulo 2.md
    └── .papelera/
```

Los JSON se escriben con sangría de dos espacios, una propiedad por línea, y las coordenadas redondeadas a 4 decimales. Cada escritura es atómica: el archivo se reemplaza entero de una vez, así que un corte de luz no deja un JSON a medias.

<aside>

**Antes de editar a mano**, cierra el proyecto en Organon (vuelve a la pantalla de proyectos) y haz una copia. Si editas con el proyecto abierto, Organon detectará el cambio y te pedirá recargar, sin sobrescribir nada.

</aside>

## organon.json

Ajustes del proyecto y lista de ficheros.

```json
{
  "format": 1,
  "settings": {
    "style": "chicago-short",
    "locale": "es-ES",
    "lastFichero": "general",
    "lastDraft": "Capítulo 2",
    "colorResaltado": "verde",
    "lector:3f2a9c1e-…": "{\"scale\":1.25,\"page\":20}",
    "vista:general": "{\"sort\":{\"header\":\"Página\"},\"filters\":{}}"
  },
  "ficheros": [
    {
      "id": "general",
      "name": "General",
      "marker": "f.",
      "columns": [
        { "header": "ID", "field": "num" },
        { "header": "Nota permanente", "field": "notaPermanente", "width": 260 },
        { "header": "Cita", "field": "cita" },
        { "header": "Tags", "field": "tags" },
        { "header": "Autor", "field": "autor" },
        { "header": "Paper/Texto", "field": "fuente" },
        { "header": "Página", "field": "pageLabel" },
        { "header": "Obra Canónica", "field": "referencia" },
        { "header": "Notas", "field": "notas" },
        { "header": "Veces usada", "field": "usos" },
        { "header": "Estado", "field": "extra", "kind": "lista", "options": ["Pendiente", "En curso", "Lista"] }
      ]
    }
  ]
}
```

| Campo | Qué es |
| --- | --- |
| `format` | Versión del formato. Organon se niega a abrir un proyecto con un formato más nuevo que el suyo. |
| `settings` | Ajustes del proyecto (ver la tabla de abajo). Todos los valores son texto. |
| `ficheros[].marker` | El [marcador](/organon/conceptos/fichas-y-ficheros/#ficheros) del fichero. |
| `ficheros[].columns` | Las columnas de la tabla y del CSV, en orden. Ver [Columnas de un fichero](#columnas-de-un-fichero). |

### Claves de `settings`

| Clave | Qué guarda |
| --- | --- |
| `style`, `locale` | El estilo y el idioma de las citas |
| `lastFichero`, `lastDraft` | El último fichero y el último texto abiertos |
| `colorResaltado` | El último color de resaltado que usaste |
| `lectorPestana`, `lectorIndice` | La pestaña del panel lateral del lector (Fichas o Marcas) y si el panel de índice y hojas estaba abierto |
| `lector:<id de la fuente>` | Dónde dejaste cada PDF: hoja, punto de la hoja y zoom |
| `vista:<id del fichero>` | El orden por columna y los filtros de cada fichero |
| `anotaciones:<id de la fuente>` | Si ya importaste las anotaciones de ese PDF (`importadas`) o dijiste que no (`no`) |

Los valores posibles de `style` son `chicago-short`, `chicago-notes`, `chicago-author-date`, `apa` y `mla`; los de `locale`, `es-ES` y `en-US`.

### Columnas de un fichero

Cada fichero tiene su lista `columns`, en el orden de la tabla. Se editan en **Columnas…** (ver [Trabajar en el Fichero](/organon/guias/trabajar-en-el-fichero/#columnas-propias)), pero también se pueden escribir a mano:

```json
"columns": [
  { "header": "ID", "field": "num" },
  { "header": "Cita", "field": "cita", "width": 400 },
  { "header": "Referencias", "field": "referencia", "hidden": true },
  { "header": "Estado", "field": "extra", "kind": "lista", "options": ["Pendiente", "En curso", "Lista"] },
  { "header": "Revisada", "field": "extra", "kind": "casilla" },
  { "header": "Leída", "field": "extra", "kind": "fecha" }
]
```

| Propiedad | Qué es |
| --- | --- |
| `header` | El nombre de la columna, único en el fichero. Es también el encabezado del CSV. |
| `field` | El campo de la ficha que muestra: `num`, `notaPermanente`, `cita`, `tags`, `autor`, `fuente`, `pageLabel`, `referencia`, `notas`, `usos` (*Veces usada*, calculada), o `extra` para una columna propia. |
| `kind` | Solo en columnas propias: `texto` (si falta), `numero`, `fecha` (AAAA-MM-DD), `casilla` o `lista`. |
| `options` | Las opciones de una columna `lista`. |
| `hidden` | `true` si está oculta en la tabla. Se sigue viendo en la ficha y se exporta. |
| `width` | El ancho en píxeles, si lo cambiaste. |

Los valores de las columnas propias se guardan en cada ficha, en `extra`, por nombre de columna. Si renombras una columna a mano, renombra también esa clave en las fichas (desde **Columnas…** se hace solo).

## fuentes.json

```json
{
  "format": 1,
  "fuentes": [
    {
      "id": "3f2a9c1e-…",
      "citekey": "pini2005",
      "csl": {
        "id": "3f2a9c1e-…",
        "type": "article-journal",
        "title": "Scotus on Individuation",
        "author": [{ "family": "Pini", "given": "Giorgio" }],
        "container-title": "Proceedings of the Society for Medieval Logic and Metaphysics",
        "volume": "5",
        "page": "50-69",
        "issued": { "date-parts": [[2005]] }
      },
      "pdfFile": "pini2005-3f2a9c1e.pdf",
      "pdfPages": 20,
      "pagination": [
        { "pdfStart": 1, "first": 50, "style": "arabic", "perPage": 1 }
      ],
      "paginationVerified": true,
      "paginationNote": "Verificada a mano.",
      "canonical": false
    }
  ]
}
```

| Campo | Qué es |
| --- | --- |
| `id` | Identificador interno (UUID). Las fichas apuntan a él. |
| `citekey` | La clave legible. Al reimportar desde Zotero, las fuentes se reconocen por ella. |
| `csl` | Los metadatos en [CSL-JSON](https://citeproc-js.readthedocs.io/en/latest/csl-json/markup.html). Se conservan todos los campos que traiga Zotero, aunque el formulario no los muestre. |
| `pdfFile` | Nombre del PDF dentro de `pdfs/`, o `null`. |
| `pdfPages` | Número de hojas del PDF. |
| `pagination` | Los [tramos](/organon/conceptos/pagina-impresa/#hoja-página-y-tramo). `style` es `arabic`, `roman` (i, ii), `ROMAN` (I, II) o `none`; `perPage` es `1` o `2`. |
| `paginationVerified` | Si confirmaste la paginación. |
| `paginationNote` | De dónde salió la paginación («Conjetura: según los números impresos…», «Verificada a mano.»). |
| `canonical` | Si es una [obra canónica](/organon/guias/obras-canonicas/). |

## fichas.json

```json
{
  "format": 1,
  "fichas": [
    {
      "id": "b71e…",
      "ficheroId": "general",
      "num": 51,
      "notaPermanente": "La individuación pide un principio positivo",
      "cita": "Some held that the principle is a positive entity, others that it is a negation.",
      "sourceId": "3f2a9c1e-…",
      "pageLabel": "69",
      "pageManual": false,
      "anchor": {
        "start": { "page": 20, "half": 0 },
        "end": { "page": 20, "half": 0 },
        "exact": "Some held that the principle is a positive entity, others that it is a negation.",
        "rects": [
          { "page": 20, "r": [[0.1182, 0.2311, 0.7604, 0.0142], [0.1182, 0.2483, 0.3127, 0.0142]] }
        ]
      },
      "tags": ["individuación", "TEXTO CLAVE"],
      "referencia": "",
      "notas": "",
      "extra": { "Paper/Texto": "Scotus on Individuation", "Estado": "Lista", "Revisada": "sí" },
      "orden": 51,
      "color": "verde",
      "createdAt": "2026-03-14T10:22:05.118Z",
      "updatedAt": "2026-03-14T10:24:40.002Z"
    }
  ]
}
```

| Campo | Qué es |
| --- | --- |
| `ficheroId` | El fichero al que pertenece. |
| `num` | El número visible, único dentro del fichero. |
| `sourceId` | La fuente, o `null`. |
| `pageLabel` | La página que se cita, como texto. |
| `pageManual` | `true` si la página se escribió a mano (o vino de un CSV): Organon no la recalcula al cambiar la paginación. |
| `anchor` | La posición en el PDF, o `null`. `start` y `end` son la hoja (desde 1) y la mitad (`0` izquierda, `1` derecha) donde empieza y termina; `exact`, el texto tal como salió del PDF; `rects`, los rectángulos del resaltado en coordenadas relativas a la página (x, y, ancho, alto, de 0 a 1). |
| `referencia` | El campo *Obra canónica / referencias*. |
| `extra` | Los valores de las columnas propias y de las columnas del CSV que Organon no interpreta, y el autor y título originales, por encabezado. |
| `orden` | Su posición en el [orden manual](/organon/guias/trabajar-en-el-fichero/#orden-manual) del fichero. Sin él, la ficha va en el lugar de su número. |
| `color` | El color de su resaltado en el PDF: `amarillo` (si falta), `verde`, `azul`, `rosa`, `naranja` o `morado`. |
| `imagen` | Si la ficha nació de un recorte, el nombre de su imagen en `recortes/`. |

## marcas.json

Las [marcas](/organon/guias/resaltados-notas-y-recortes/) del PDF que no son fichas: resaltados, notas al margen y recortes.

```json
{
  "format": 1,
  "marcas": [
    {
      "id": "5d0e…",
      "sourceId": "3f2a9c1e-…",
      "kind": "resaltado",
      "anchor": { "start": { "page": 20, "half": 0 }, "end": { "page": 20, "half": 0 }, "exact": "…", "rects": [ … ] },
      "color": "rosa",
      "createdAt": "2026-03-14T10:30:00.000Z",
      "updatedAt": "2026-03-14T10:30:00.000Z"
    },
    {
      "id": "77aa…",
      "sourceId": "3f2a9c1e-…",
      "kind": "nota",
      "page": 21,
      "at": [0.82, 0.14],
      "texto": "¿Contra Enrique de Gante?"
    },
    {
      "id": "9c41d0e2-…",
      "sourceId": "3f2a9c1e-…",
      "kind": "recorte",
      "page": 22,
      "rect": [0.12, 0.40, 0.76, 0.22],
      "imagen": "9c41d0e2-….png"
    }
  ]
}
```

(En el ejemplo, las dos últimas marcas omiten `createdAt` y `updatedAt` para abreviar.)

| Campo | Qué es |
| --- | --- |
| `kind` | `resaltado`, `nota` o `recorte`. |
| `anchor` | Resaltado: el pasaje, con el mismo formato que el `anchor` de una ficha. |
| `color` | Resaltado: su color. |
| `page` | Nota y recorte: la hoja del PDF (desde 1). |
| `at` | Nota: el punto de la hoja, de 0 a 1 desde la esquina superior izquierda. |
| `rect` | Recorte: el rectángulo (x, y, ancho, alto, de 0 a 1). |
| `texto` | Nota: su texto. Resaltado importado: su comentario. |
| `imagen` | Recorte: el archivo PNG en `recortes/`. |
| `origen` | Si la marca se importó de una anotación del PDF, cuál, para no importarla dos veces. |

## mapas.json

El [mapa canónico](/organon/guias/obras-canonicas/#hacer-el-mapa-canónico) de cada obra canónica, por el `id` de la fuente. Solo existe si has marcado o detectado algo.

```json
{
  "format": 1,
  "mapas": {
    "3f2a9c1e-…": {
      "scheme": "ordinatio",
      "map": {
        "format": "acd/0.1",
        "pdf": { "fingerprint": "9f2c…", "pages": 55 },
        "schemes": [ … ],
        "anchors": [
          { "id": "a1…", "scheme": "ordinatio", "page": 1, "y": 0.12, "set": { "liber": "II", "dist": "3", "q": "1", "n": "1" }, "origin": "manual" },
          { "id": "a2…", "scheme": "ordinatio", "page": 54, "y": 0.6, "set": {}, "origin": "manual", "stop": true }
        ]
      }
    }
  }
}
```

| Campo | Qué es |
| --- | --- |
| `scheme` | El esquema con el que se cita la fuente: `ordinatio`, `sententiae`, `summa`, `stephanus`, `bekker`, `kant-krv`, `kant-aa` o `paragraphs`. |
| `map.pdf` | La huella y el número de hojas del PDF con el que se hizo. Si el PDF cambia, Organon avisa. |
| `map.schemes` | Una copia completa del esquema, para que el mapa siga valiendo aunque cambien los incluidos. |
| `anchors[].page`, `y` | La hoja (desde 1) y la altura, de 0 (arriba) a 1. En hojas a varias columnas, también `column`. |
| `anchors[].set` | Los valores que cambian desde ese punto. Los demás se heredan del ancla anterior. |
| `anchors[].origin` | `manual` o `detected`. |
| `anchors[].stop` | `true` si ahí termina el texto. |

El formato es el de [acd](https://github.com/La-Borbolla-Editorial/acd). Si un mapa no es válido, Organon avisa y no lo usa.

## recortes/

Las imágenes PNG de los recortes, nombradas por el `id` de la marca. Si conviertes el recorte en ficha, la ficha se queda con la imagen (campo `imagen`).

## pdfs/

Copias de los PDF adjuntos. El nombre se forma con la clave de la fuente y el comienzo de su `id` (`pini2005-3f2a9c1e.pdf`). Organon no modifica nunca el contenido de un PDF: las fichas y las marcas están en `fichas.json` y `marcas.json`, no en el archivo. **Exportar PDF con marcas** guarda una copia aparte.

`pdfs/.papelera/` guarda los PDF quitados de sus fuentes hasta que vacíes la papelera.

## escritura/

Un archivo Markdown por texto, con el nombre del texto: `Capítulo 2.md`. Pueden empezar con una cabecera YAML:

```md
---
fichero: Escoto
---

## 2.1 El problema
…
```

La única clave que usa Organon es `fichero` (el fichero por defecto). Las demás se conservan.

`escritura/.papelera/` guarda los textos eliminados.

## Fuera del proyecto

Organon guarda en la carpeta de configuración de la app (`~/Library/Application Support/app.organon.desktop/` en macOS, `%APPDATA%\app.organon.desktop\` en Windows):

| Archivo | Contenido |
| --- | --- |
| `recientes.json` | La lista de proyectos recientes (rutas de carpetas). |
| `ajustes.json` | El tema elegido (`organon`, `noche`, `sepia`, `gryphon` o `archivo:mi-tema.json`). |
| `temas/*.json` | Tus temas. Ver [Formato de los temas](/organon/referencia/formato-de-tema/). |

## Privacidad: qué sale de tu equipo

Organon solo se conecta a internet en dos casos, y siempre porque lo pides:

| Cuándo | A dónde | Qué envía |
| --- | --- | --- |
| Buscas una fuente por DOI | `doi.org` | El DOI |
| Buscas una fuente por ISBN | `openlibrary.org` | El ISBN |

Además, el enlace **Abrir iLovePDF OCR** del aviso de PDF sin texto abre esa web en tu navegador; Organon no le envía nada.

No hay cuentas, telemetría, estadísticas de uso ni comprobación de actualizaciones.
