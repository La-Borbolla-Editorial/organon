# Cambios

## 0.10.0 (en curso)

- **Cita canónica con acd 0.2.0.** En las fuentes marcadas como *obra canónica*, el Lector sabe qué
  referencia rige en cada punto del PDF («II d. 3 q. 1 n. 29», «327a», «1094a1»), igual que la
  paginación dice qué página impresa es cada hoja. Las demás fuentes no cambian.
  - **Mapa canónico** de cada fuente, en `mapas.json`, con su esquema: *Ordinatio*, comentarios a
    las *Sentencias*, *Summa theologiae*, Stephanus, Bekker, Kant (*Crítica de la razón pura* A/B y
    edición de la Academia) y parágrafos.
  - **Detectar** lee las marcas impresas (números del margen, «[29]», «(29)», encabezados como
    «Quaestio II») y las propone: verdes las seguras, naranjas las sospechosas, con su corrección.
    Nada entra al mapa hasta que se acepta. Si no hay marcas del esquema elegido, dice con cuál de
    los otros sí las hay y lo ofrece.
  - **Marcar** a mano: un clic a la altura donde empieza un lugar propone el valor siguiente; también
    se marca dónde termina el texto. Lo marcado a mano manda sobre lo detectado. La referencia se
    puede escribir con comas («II, d. 3, n. 188») o, si basta, con el número solo («30» → «n. 30»).
  - **Al leer**, junto a la página citada se ve la referencia que rige bajo el ratón.
  - **Fichas:** al hacer una ficha de un pasaje, su referencia canónica se rellena sola y se cita en
    lugar de la página. Las fichas que ya tenían pasaje y no referencia se completan con un botón.
- **Una obra canónica sin mapa se abre en el panel de la cita canónica**, no en la paginación: sus
  fichas se citan por la referencia, no por la página.
- **PDF arrastrado.** En la ficha de una fuente, el PDF se puede arrastrar desde el Finder en lugar de
  buscarlo con «Adjuntar PDF…». Un archivo soltado en otro sitio de la ventana ya no hace nada.

## 0.9.1

- **Buscador (⌘O): aviso antes de perder una ficha.** Si hay una ficha con cambios sin guardar, el
  primer Intro sobre algo que la cerraría avisa; el segundo, sobre el mismo resultado, la descarta y
  abre. «Ajustes» y «Nueva ficha» (en el Fichero y el lector) no la cierran y no avisan.
- **⌘O no se abre sobre un diálogo** (como la ficha de una fuente), que se cerraría sin guardar.
- **Marcar el pasaje de una ficha** llega a la página citada también en PDF largos o escaneados: el
  salto se reintenta, como al volver al punto de la última vez.
- **Escritura.** El buscador y «Veces usada» ven lo último escrito, aunque aún no se haya guardado.
  Abrir un texto desde el buscador ya no selecciona en otro si el pedido no se pudo abrir.
- **Citas.** Una fuente editada se cita con sus datos nuevos en los textos, y los autores de un
  documento ya no cuentan para distinguir nombres iguales en el siguiente.
- **Ortografía (macOS).** Las casillas del menú siguen lo que se cambie con el clic derecho o el panel
  de ortografía, también en `tauri dev`.
- **Rendimiento.** El buscador abre y responde más rápido con tesis largas; componer las citas de un
  texto ya no crea el motor cada vez; la vista final solo dibuja lo que está a la vista; las listas
  largas no se repintan enteras al cambiar la búsqueda.

## 0.9.0

- **Buscador (⌘O).** Una barra en medio de la ventana, desde cualquier sección, que busca en las
  fichas, los textos de Escritura y las fuentes, y ofrece las acciones comunes (Nueva ficha, Nueva
  fuente, Nuevo texto, Ajustes, Ir a…). No distingue acentos ni mayúsculas, y las palabras pueden
  ir en cualquier orden. Los resultados van en una sola lista, de la mejor coincidencia a la peor,
  cada uno con su tipo y con dónde coincide. ↑↓ eligen, Intro abre y Esc cierra.
  - **Fichas:** Intro la abre en el Fichero; ⌘Intro, en su pasaje del PDF. «12» o «f. 12» encuentran
    la ficha por su número.
  - **Textos:** se abren con lo encontrado seleccionado.
  - **Fuentes:** Intro abre su PDF; ⌘Intro, la ficha de la fuente.
- **Ortografía (macOS).** Menú nuevo «Edición → Ortografía y gramática», con el corrector del sistema:
  reconoce el idioma de cada párrafo (español, inglés…), subraya al escribir y, con clic derecho,
  sugiere y aprende palabras. Viene con «Revisar al escribir» encendido y con «Corregir
  automáticamente» apagado, para que no cambie palabras latinas; los dos se cambian en el menú.
  Se revisan Escritura y los campos de prosa de fichas y fuentes; no la página, los tags, la
  referencia canónica, los nombres ni los identificadores. Los menús de la app están en castellano.
- **Marcar el pasaje de una ficha** que aún no lo tiene abre el PDF en la página que cita, no en la
  primera.

## 0.8.0

- **Escritura: filtrar las fichas por uso.** En el panel «Fichas», un selector muestra todas, solo
  las que ningún texto cita aún o solo las que este texto no cita. Cada tarjeta dice cuántas veces
  la citan este texto y los demás. El texto que estás escribiendo cuenta en vivo, guardado o no.
- **Fichero: columna «Veces usada».** Cuántas veces citan cada ficha los textos de Escritura
  (`{f. N}` y `[f. N]`). Se ordena y se filtra como un número (desde / hasta), y con «Sin usar» o
  «Usadas». Es calculada: no se guarda en la ficha y al importar un CSV se ignora. Los ficheros que
  ya tenías la reciben al final; se puede ocultar o mover en «Columnas…».
- **Atajos de teclado.** ⌘, abre los Ajustes; ⌘1, ⌘2 y ⌘3 llevan a Biblioteca, Fichero y
  Escritura (Ctrl en Windows). ⌘N crea según dónde estés: una fuente en la Biblioteca, una ficha en
  el Fichero, un texto en Escritura y, en el Lector, la ficha del pasaje seleccionado o, sin
  selección, una ficha en blanco de esa fuente con la página que estás leyendo.
- **Arreglo: el texto de las fichas del panel de Escritura se puede seleccionar y copiar.** Con el
  cursor en el editor, la selección se deshacía al instante.
- **Ajustes: primero «Este proyecto»,** después «Apariencia». Con un proyecto abierto, los Ajustes
  abren en su pestaña.

## 0.7.1

- **Cada PDF se abre donde lo cerraste.** En la app de macOS los PDF se abrían siempre al principio
  aunque la posición se guardaba: al abrir, las hojas aún no tienen su tamaño y el salto se quedaba
  corto. Ahora se repite cuando ya lo tienen (mientras no toques nada), y vuelve al punto exacto de
  la hoja, no solo a su comienzo. Tampoco se pierde la posición si cierras justo después de moverte.

## 0.7.0: el editor de PDF

Leer:

- **Zoom con el trackpad.** Pellizcar acerca o aleja alrededor de los dedos. También ⌘+, ⌘− y
  ⌘0 (ajustar al ancho). Junto a los botones se ve el porcentaje.
- **Cada fuente se abre donde la dejaste**, con el mismo zoom.
- **Buscar en el PDF (⌘F).** Resalta todos los resultados; Intro y ⇧Intro saltan de uno a otro.
  No distingue mayúsculas ni acentos, y encuentra las palabras cortadas con guion al final de línea.
- **Índice y hojas.** El botón ☰ abre un panel con el índice del PDF (si lo trae) y las hojas en
  miniatura, cada una con su página impresa.
- **Volver.** Después de saltar a una ficha, a una entrada del índice, a una hoja o a una búsqueda,
  «↩ Volver» (o ⌘←, o ⌘[) regresa a donde estabas.

Marcar:

- **Resaltar sin hacer ficha.** Al seleccionar un pasaje, junto a «+ Ficha» salen seis colores:
  uno resalta el pasaje con ese color. Organon recuerda el último que usaste y no le da ningún
  significado a los colores.
- **Las fichas también tienen color** en el PDF; se elige en su formulario.
- **Un resaltado se convierte en ficha** desde su globo («Hacer ficha»): la ficha hereda el pasaje,
  la cita y el color, y el resaltado suelto desaparece.
- **Notas al margen.** Con «✎ Nota», un clic en la hoja deja una nota. Una nota que se cierra vacía
  no se guarda.
- **Recortes.** Con «▭ Recorte» se arrastra un rectángulo sobre una tabla, un esquema o un escaneo
  sin texto. Organon guarda la imagen en `recortes/` y se puede hacer una ficha con ella.
- **Pestaña «Marcas»** junto a «Fichas». Reúne resaltados, notas, recortes y fichas en el orden del
  PDF, filtrables por tipo y por color; un clic lleva a cada una.
- Las marcas se guardan en `marcas.json`, en la carpeta del proyecto. Tus PDF no se modifican.
- La selección nueva en el PDF se pinta en gris, para no confundirla con el resaltado azul.

Entrar y salir:

- **Importar las anotaciones del PDF.** Si un PDF trae resaltados, subrayados o notas (de Zotero,
  Vista Previa, el iPad…), Organon lo avisa al abrirlo y los copia como marcas con su color, su
  texto y su comentario. También desde «Marcas → Importar del PDF». Importar dos veces no duplica
  nada, y el PDF no se toca. (Hasta ahora Organon no mostraba esas anotaciones.)
- **Exportar PDF con marcas.** Desde «Marcas», guarda una copia del PDF con los resaltados, las
  notas, los recortes y las fichas como anotaciones estándar, que se ven en Vista Previa, en Zotero
  o en el iPad. Las fichas llevan su número y su nota permanente. Si se importaron las anotaciones
  del PDF, la copia lleva las de Organon en su lugar, para que no salgan dos veces.

## 0.6.2

- **El formulario de fuentes ya no se arrastra al escribir.** La vista previa de la bibliografía
  rehacía el motor de citas a cada tecla (unos 0,7 s por letra); ahora tarda milisegundos.
- **Lector: una selección nueva trae su propia cita.** Con el formulario de una ficha abierto,
  seleccionar otro pasaje y pulsar «+ Ficha» se quedaba con la cita anterior.

## 0.6.1

Arreglos del Fichero 0.6.0 y de Escritura:

- **Esc cierra solo lo que está encima.** Cerrar con Esc el menú de una columna, «Columnas…», los
  Ajustes o el menú Exportar ya no cierra también la ficha que estás editando (ni pierde lo que
  no habías guardado).
- **Los filtros por valores guardan lo que ocultas**, no lo que se ve: un tag, una opción o una
  fuente nuevos aparecen siempre. Los filtros guardados por 0.6.0 se siguen entendiendo.
- **Una ficha guardada que los filtros ocultan ya no desaparece sin más:** un aviso lo dice y
  ofrece quitar la búsqueda y los filtros. Si la cambias de fichero, también lo avisa.
- **ID, Autor y Paper/Texto solo se pueden ocultar**, no quitar: guardan lo que traía el CSV
  (lo que identifica a una ficha sin fuente y lo que usa la vinculación automática).
- «Columnas…»: con cambios sin guardar, Esc, Cancelar o un clic fuera preguntan antes de
  descartarlos; el aviso de nombre vacío sale al guardar, no al añadir la columna.
- Renombrar una columna conserva su filtro y su orden.
- **Fechas** en cualquier formato habitual (14/03/2026, 14-3-26, 2026-03-14) para ordenar y
  filtrar; en la ficha se ven en el calendario.
- **Números** con separador de miles: «1.000» es mil, «1.000,5» y «1,000.5» también se entienden.
- Las casillas se exportan al CSV como TRUE / FALSE, que Google Sheets reconoce como casillas.
- La búsqueda del Fichero busca solo en las columnas visibles.
- Las filas también se mueven con el teclado: selecciona una con Tab y pulsa Alt+↑ / Alt+↓.
- Cambiar de fichero muy rápido ya no puede aplicarle los filtros del anterior; los filtros de un
  fichero eliminado se borran del proyecto.
- Escritura: se puede renombrar un texto cambiando solo mayúsculas («Prueba» → «prueba»); los
  nombres nuevos con `/ \ : * ? " < > |`, o reservados en Windows, se rechazan con un aviso claro.
- Escritura: la lista de fichas para insertar sigue el orden manual del Fichero y busca también
  en las columnas propias.

## 0.6.0

El Fichero, más hoja de cálculo:

- **Ordenar y filtrar por columna.** Cada encabezado abre un menú: ordenar A→Z / Z→A (los números
  como números, las fechas por fecha, las celdas vacías siempre al final) y filtrar por texto, por
  valores (tags, autor, fuente, listas, casillas: con casillas, como en Sheets) o por rango (ID,
  números, fechas). Los filtros se suman a la búsqueda, se ven como etiquetas sobre la tabla y cada
  fichero recuerda los suyos. Sustituyen a los antiguos selectores de tag y de fuente.
- **Orden manual.** Las filas se mueven arrastrándolas por el asa ⠿ que aparece a la izquierda.
  El número de la ficha (su ID en los borradores) no cambia nunca. Se puede mover con filtros
  puestos; mientras se ordena por una columna, no. El CSV se exporta en ese orden.
- **Columnas propias**, en **Columnas…**: de texto, número, fecha, casilla o lista de opciones.
  Aparecen en la tabla y como campos en la ficha, y se exportan al CSV. En el mismo panel se
  renombran (los valores pasan al nombre nuevo), se reordenan, se ocultan o se eliminan todas las
  columnas del fichero, y se recupera un campo de Organon que falte. También se pueden escribir a
  mano en `organon.json` (el README explica el formato).
- Al reimportar un CSV en un fichero, las columnas propias conservan su tipo y sus opciones.

## 0.5.2

- **Versión para Windows** (instalador `Organon-…-windows-x64-setup.exe`). Abrir enlaces y la
  carpeta de temas usa el navegador y el Explorador de Windows; los atajos se muestran como
  Ctrl+B / Ctrl+I.
- Los releases se compilan solos en GitHub (macOS Apple Silicon, macOS Intel y Windows) al subir
  una etiqueta de versión.

## 0.5.1

- Se puede **quitar el PDF de una fuente** (Biblioteca → Editar → «Quitar el PDF»). La fuente y sus
  fichas se quedan; el archivo pasa a `pdfs/.papelera/` en la carpeta del proyecto. Las fichas
  conservan su texto, su página y su marca en el PDF, por si se vuelve a adjuntar el mismo.
- **Papelera del proyecto** en Ajustes → Este proyecto: muestra lo que hay en la papelera de PDF y
  en la de textos de Escritura, y permite vaciarlas (se borra para siempre, con confirmación).

## 0.5.0

- **Rendimiento con proyectos grandes** (probado con 300 fuentes, 4000 fichas y un PDF de 500 hojas):
  - Fichero: buscar ya no traba el campo (de hasta 1,6 s por tecla a menos de 70 ms); abrir una
    ficha pasa de casi 1 s a menos de 0,1 s. Las filas se pintan a medida que se baja.
  - Lector: pasar de hoja ya no congela la lista de fichas (antes, 0,3–0,6 s en cada cambio de hoja);
    abrir un PDF con cientos de fichas tarda menos de la mitad.
  - Biblioteca: las fuentes se pintan a medida que se baja y las referencias formateadas se guardan,
    así que volver a ella es instantáneo.
- El cursor de escritura toma el color del tema («Cursor de escritura» en Personalizar → Texto).

## 0.4.1

- PDF: las hojas ya no empiezan con un hueco en blanco arriba. En la app, los márgenes de página no
  se aplicaban y macOS ponía los suyos.

## 0.4.0

- **Ajustes** (⚙︎ en la barra superior): apariencia de Organon y ajustes del proyecto.
- **Temas**: colores y tipografía de la interfaz definidos en archivos de tema. Vienen
  Organon, Noche (oscuro), Sepia y Gryphon (oscuro, basado en Gryphon Code Dark); cualquiera se puede personalizar con vista previa en vivo y
  guardar como tema propio (`temas/*.json` en la configuración de Organon).
- El estilo de cita y el idioma pasan de la Biblioteca a Ajustes → Este proyecto.
- **Obras canónicas.** Una fuente se puede marcar como obra canónica (la *Ordinatio*, la
  *Metafísica*…) desde «Editar» en la Biblioteca. Sus fichas se citan con la estructura normal del
  estilo, pero con la referencia canónica en lugar de la página («Escoto, *Ordinatio*, Ord. II, d. 3,
  p. 1, q. 6, n. 188»): la primera línea de «Obra canónica / referencias». Sin referencia canónica,
  se cita la página y se avisa.
- Escritura: en el panel de fichas, el título de cada ficha la abre en el Fichero.

## 0.3.2

- Escritura: un solo botón **Exportar**, con las opciones (Word, PDF, PDF con fichas, Markdown)
  en un menú, cada una con lo que hace.

## 0.3.1

- Tutorial de cinco minutos, con capturas: [TUTORIAL.md](TUTORIAL.md).

## 0.3.0

Escritura: los textos de la tesis, escritos con las fichas.

- Pestaña **Escritura**: textos en Markdown (`escritura/*.md` dentro del proyecto), con
  guardado automático y papelera.
- Referencias a fichas en el texto: `{f. 51}` inserta la cita con su nota; `[f. 51]` deja solo
  la nota. Variantes: un pedazo de la cita (`{f. 51 «pedazo»}`), la cita completa en la nota
  (`+`), otra página (`[f. 51, p. 70]`), prefijos (`[cf. f. 51; f. 60]`) y fichero explícito
  (`{Escoto f. 3}`).
- Marcador propio por fichero («f.», «e.»…) y fichero por defecto para cada texto.
- Notas al pie numeradas y bibliografía compuestas con el estilo de cita del proyecto
  (ibid., formas breves y desambiguación incluidas).
- Editor con dos modos que se alternan: **Texto** (se ve el resultado: títulos, cursivas, citas
  y números de nota) y **Markdown** (la sintaxis tal cual).
- Esquemas: Tab y Mayús+Tab anidan y desanidan; las listas numeradas se numeran solas por nivel
  y Enter continúa la lista. Cmd+B y Cmd+I para negrita y cursiva.
- Ver una ficha dentro del editor, debajo de la línea que la nombra, sin añadirla al texto
  (una a una o todas a la vez). Su texto se puede seleccionar y copiar.
- Panel lateral con la vista final del texto y un buscador de fichas para insertarlas o
  referenciarlas (también solo un pedazo seleccionado). La vista final puede ir **en vivo** o
  ponerse al día solo al pulsar «Actualizar».
- Exportación a **Word (.docx)** con notas al pie de verdad, a **PDF** (diálogo de impresión) y
  a **Markdown** con las citas resueltas. **PDF con fichas**: el texto tal como se escribe, con
  cada ficha nombrada desplegada debajo de su punto, como documento de trabajo.
- PDF y Word en EB Garamond (incluida con la app, licencia SIL OFL).
- Rápido en textos largos: cientos de referencias sin esperas al escribir.

Además:

- El panel lateral se puede ocultar y ya no se desborda en ventanas estrechas.
- Lector: una cita que cruza de página deja fuera el encabezado y el número de página que
  quedan en medio, y lo avisa.

## 0.2.1

- Fichero: columnas de ancho ajustable (se arrastra el borde del encabezado; el ancho se guarda con el fichero).
- El editor de ficha es un panel más ancho, con el borde arrastrable, y se cierra con Esc.
- Organon detecta si los archivos del proyecto cambiaron fuera de la app (una sincronización, una
  edición a mano): avisa, no los sobrescribe y permite recargar.
- Aviso al añadir una fuente que ya está en la biblioteca (mismo DOI, o mismo título y autor).
- Adjuntar o cambiar el PDF y eliminar la fuente se hacen desde el formulario «Editar»; al añadir
  una fuente se puede adjuntar su PDF en el mismo paso.
- Al corregir la paginación, la lista de fichas afectadas muestra el título de cada una.

## 0.2.0

- Añadir fuentes a mano, sin pasar por Zotero, y editar los metadatos de cualquier fuente.
- Rellenar una fuente a partir de su DOI (doi.org) o su ISBN (Open Library).

## 0.1.0

Primera versión.

- Proyectos en carpetas propias, con los datos en archivos JSON legibles.
- Biblioteca: importación desde Zotero (BibTeX, BibLaTeX, CSL JSON) y PDF adjunto por fuente.
- Lector de PDF: fichas a partir de una selección, resaltados y salto al pasaje.
- Paginación: página impresa deducida del PDF, verificación por fuente y corrección a mano
  (desplazamiento, romanos, hojas dobles, tramos sin numerar).
- Fichero: tabla con tus columnas, búsqueda y filtros por tag y por fuente.
- CSV: importación con asignación de columnas y exportación sin pérdida.
- Citas con formato: Chicago (tres variantes), APA y MLA, en español o inglés.

Solo macOS con Apple Silicon. La app no está firmada (ver el README).
