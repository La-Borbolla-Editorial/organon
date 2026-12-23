---
title: Novedades
description: Qué cambió en Organon de la versión 0.6 a la 0.10, con enlaces a la guía de cada cosa.
---

Un resumen de lo nuevo en cada versión, con un enlace a donde se explica. La lista completa, con todos los arreglos, está en el [CHANGELOG](https://github.com/La-Borbolla-Editorial/organon/blob/main/CHANGELOG.md).

## 0.10.0

- **Cita canónica.** En las obras canónicas, el lector sabe qué referencia rige en cada punto del PDF (`II d. 3 q. 1 n. 29`, `327a`, `1094a1`). Detecta las marcas impresas, tú las confirmas o marcas las tuyas, y cada ficha nace con su referencia. Para la *Ordinatio* de Escoto, los comentarios a las *Sentencias*, la *Summa theologiae*, Platón (Stephanus), Aristóteles (Bekker), Kant (A/B y Academia) y obras por parágrafos. → [Obras canónicas](/organon/guias/obras-canonicas/)
- **Fichas que ya tenías:** un botón les pone la referencia a todas las que tienen pasaje y no referencia. → [Fichas que ya tenías](/organon/guias/obras-canonicas/#fichas-que-ya-tenías)
- **Una obra canónica sin mapa** se abre en el panel de la cita canónica, no en el de paginación.
- **Arrastrar el PDF** a la ficha de una fuente para adjuntarlo. → [Añadir fuentes](/organon/guias/anadir-fuentes/)

Recomendación: para la cita canónica, usa un PDF [reducido a las secciones que te importan](/organon/guias/obras-canonicas/#antes-de-empezar-un-pdf-reducido).

## 0.9.1

- **El buscador avisa** antes de cerrar una ficha con cambios sin guardar: el primer Intro avisa; el segundo la descarta y abre el resultado. → [El buscador](/organon/guias/buscador/#con-el-buscador-abierto)
- El buscador y «Veces usada» ven lo último que escribiste, aunque aún no se haya guardado.
- Más rapidez con tesis largas en el buscador, las citas y la vista final.

## 0.9.0

- **Buscador (⌘O).** Desde cualquier sección, busca a la vez en fichas, textos y fuentes, y ofrece las acciones comunes. Sin acentos ni mayúsculas, con las palabras en cualquier orden, en una sola lista de la mejor coincidencia a la peor. ⌘Intro abre una ficha en su pasaje del PDF. → [El buscador](/organon/guias/buscador/)
- **Ortografía (macOS).** Menú **Edición → Ortografía y gramática**, con el corrector del sistema: reconoce el idioma de cada párrafo y subraya al escribir, sin corregir solo. → [Escribir con fichas](/organon/guias/escribir-con-fichas/#ortografía-macos)
- **Marcar el pasaje de una ficha** que no lo tiene abre el PDF en la página que cita. → [Leer y marcar](/organon/guias/leer-y-marcar/#marcar-el-pasaje-de-una-ficha-que-no-lo-tiene)

## 0.8.0

- **Veces usada.** Columna nueva en el Fichero: cuántas veces citan cada ficha tus textos. Se ordena y se filtra, con *Sin usar* y *Usadas*. → [Trabajar en el Fichero](/organon/guias/trabajar-en-el-fichero/#la-columna-veces-usada)
- **Filtrar las fichas por uso en Escritura:** todas, las que ningún texto cita o las que este texto no cita. Cada tarjeta dice cuántas veces se cita. → [Escribir con fichas](/organon/guias/escribir-con-fichas/#fichas-usadas-y-sin-usar)
- **Atajos:** ⌘, abre los Ajustes; ⌘1, ⌘2 y ⌘3 van a Biblioteca, Fichero y Escritura; ⌘N crea según la sección (en el lector, la ficha del pasaje seleccionado o una en blanco). → [Atajos de teclado](/organon/referencia/atajos/)
- **Ajustes** empieza por *Este proyecto*. → [Ajustes y temas](/organon/guias/ajustes-y-temas/)
- El texto de las fichas del panel de Escritura se puede seleccionar y copiar.

## 0.7.0 y 0.7.1: el editor de PDF

Leer:

- **Zoom con el trackpad** y con ⌘+, ⌘− y ⌘0.
- **Cada fuente se abre donde la dejaste**, con el mismo zoom.
- **Buscar en el PDF** con ⌘F.
- **Índice y hojas:** el índice del PDF y las miniaturas, cada una con su página impresa.
- **Volver** (⌘←) tras un salto.

→ [Leer y marcar](/organon/guias/leer-y-marcar/#moverse-por-el-pdf)

Marcar:

- **Resaltados en seis colores**, sin hacer ficha. Se convierten en ficha cuando quieras.
- **Las fichas tienen color** en el PDF.
- **Notas al margen** y **recortes** de tablas, esquemas o escaneos.
- **Pestaña Marcas**, con todo lo marcado en el orden del PDF, filtrable por tipo y color.
- **Importar las anotaciones** que el PDF ya trae (Zotero, Vista Previa, el iPad) y **exportar una copia** del PDF con tus marcas.

→ [Resaltados, notas y recortes](/organon/guias/resaltados-notas-y-recortes/)

Las marcas se guardan en `marcas.json` y las imágenes en `recortes/`. → [Archivos del proyecto](/organon/referencia/archivos-del-proyecto/#marcasjson)

## 0.6.0 a 0.6.2: el Fichero como hoja de cálculo

- **Ordenar y filtrar por columna**, desde el menú de cada encabezado: por texto, por valores o por rango. Cada fichero recuerda los suyos.
- **Orden manual** de las filas arrastrándolas (o con Alt+↑ / Alt+↓), sin que cambie el número de ninguna ficha.
- **Columnas propias** de texto, número, fecha, casilla o lista de opciones, en **Columnas…**
- Fechas y números en cualquier formato habitual para ordenar y filtrar; las casillas se exportan como `TRUE` / `FALSE`.
- Esc cierra solo lo que está encima.

→ [Trabajar en el Fichero](/organon/guias/trabajar-en-el-fichero/)
