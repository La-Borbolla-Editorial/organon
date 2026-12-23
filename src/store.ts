// Datos del proyecto abierto. Un proyecto es una carpeta con tres archivos
// JSON legibles (más `pdfs/`):
//
//   organon.json   ajustes del proyecto y lista de ficheros
//   fuentes.json   fuentes: metadatos CSL, PDF adjunto y paginación
//   fichas.json    fichas
//   marcas.json    resaltados, notas y recortes del PDF que no son fichas
//   mapas.json     mapas canónicos de los PDF de obras canónicas (acd)
//
// Todo se carga en memoria al abrir el proyecto (son cientos de fichas, no
// millones) y cada cambio reescribe el archivo afectado de forma atómica.
import { backend, type Stamps } from './backend'
import { DEFAULT_PAGINATION, type PageRange } from './pagination'
import { suggestCitekey } from './source-form'
import { matchSource, orderKey, type ImportedFicha } from './fichero-io'
import { applyColumns, reorder, type ColumnDraft } from './fichero-table'
import { readCanon, type CanonEntry } from './canon'
import { DEFAULT_COLUMNS, type Column, type CslItem, type Ficha, type Fichero, type Marca, type Source } from './types'

const FORMAT = 1
const FILES = { project: 'organon.json', sources: 'fuentes.json', fichas: 'fichas.json', marcas: 'marcas.json', mapas: 'mapas.json' } as const

interface ProjectFile {
  format: number
  settings: Record<string, string>
  ficheros: Fichero[]
}

interface Data {
  project: ProjectFile
  sources: Source[]
  fichas: Ficha[]
  marcas: Marca[]
  /** Mapa canónico de cada fuente, por id. Se guarda tal cual; se valida al leerlo. */
  mapas: Record<string, unknown>
}

let data: Data | null = null
// Sello de cada archivo tal como Organon lo leyó o escribió por última vez.
let stamps: Stamps = {}
let onConflict: () => void = () => {}

/** Se llama cuando un guardado se rechaza porque los archivos cambiaron fuera de Organon. */
export function setConflictHandler(handler: () => void): void {
  onConflict = handler
}

/** true si algún archivo del proyecto cambió en disco desde que se cargó o se guardó. */
export async function changedOnDisk(): Promise<boolean> {
  if (!data) return false
  await queue
  const now = await backend.dataStamps(Object.values(FILES))
  return Object.values(FILES).some((name) => (now[name] ?? null) !== (stamps[name] ?? null))
}

function db(): Data {
  if (!data) throw new Error('No hay ningún proyecto abierto.')
  return data
}

async function readJson<T>(name: string): Promise<T | null> {
  const text = await backend.readData(name)
  if (text === null || !text.trim()) return null
  try {
    return JSON.parse(text) as T
  } catch (e) {
    throw new Error(`El archivo ${name} del proyecto está dañado: ${e instanceof Error ? e.message : e}`)
  }
}

/** Carga en memoria el proyecto que el núcleo tiene abierto. Si la carpeta es nueva, lo inicia. */
export async function loadProject(): Promise<void> {
  data = null
  // Los sellos se toman antes de leer: un cambio posterior se detectará.
  stamps = await backend.dataStamps(Object.values(FILES))
  const project = await readJson<ProjectFile>(FILES.project)
  if (project && project.format > FORMAT) throw new Error('Este proyecto se creó con una versión más reciente de Organon.')
  const sources = await readJson<{ fuentes: Source[] }>(FILES.sources)
  const fichas = await readJson<{ fichas: Ficha[] }>(FILES.fichas)
  const marcas = await readJson<{ marcas: Marca[] }>(FILES.marcas)
  const mapas = await readJson<{ mapas: Record<string, unknown> }>(FILES.mapas)
  data = {
    project: {
      format: FORMAT,
      settings: project?.settings ?? {},
      ficheros: ((project?.ficheros?.length ? project.ficheros : [{ id: 'general', name: 'General' }]) as Partial<Fichero>[] as Fichero[]).map((f) => ({ ...f, marker: f.marker?.trim() || 'f.', columns: withUsage(f.columns?.length ? f.columns : DEFAULT_COLUMNS) })),
    },
    sources: sources?.fuentes ?? [],
    fichas: fichas?.fichas ?? [],
    marcas: marcas?.marcas ?? [],
    mapas: mapas?.mapas ?? {},
  }
  if (!project) await persist('project')
}

/**
 * Los ficheros de antes de 0.8 no tienen la columna «Veces usada»: se les añade al final. Si el
 * nombre ya lo usa una columna propia, se le pone otro.
 */
function withUsage(columns: Column[]): Column[] {
  if (columns.some((c) => c.field === 'usos')) return columns
  const taken = new Set(columns.map((c) => c.header.trim().toLowerCase()))
  const header = ['Veces usada', 'Veces usada (Organon)', 'Usos en Escritura'].find((h) => !taken.has(h.toLowerCase())) ?? 'Usos'
  return [...columns, { header, field: 'usos' }]
}

export function unloadProject(): void {
  data = null
}

// Las coordenadas de los resaltados se guardan con 4 decimales: de sobra y más legible.
const stringify = (value: unknown) => JSON.stringify(value, (_k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e4) / 1e4 : v), 2) + '\n'

// Las escrituras van en cola para que nunca se pisen entre sí.
let queue: Promise<unknown> = Promise.resolve()
function persist(...which: (keyof typeof FILES)[]): Promise<void> {
  const d = db()
  const files = which.map((w) => ({
    name: FILES[w],
    content: stringify(
      w === 'project' ? d.project
        : w === 'sources' ? { format: FORMAT, fuentes: d.sources }
        : w === 'marcas' ? { format: FORMAT, marcas: d.marcas }
        : w === 'mapas' ? { format: FORMAT, mapas: d.mapas }
        : { format: FORMAT, fichas: d.fichas },
    ),
  }))
  const run = queue.then(async () => {
    try {
      // Se comprueban todos los archivos: si cualquiera cambió, la copia en memoria ya no vale.
      stamps = { ...stamps, ...(await backend.writeData(files, stamps)) }
    } catch (e) {
      if (String(e instanceof Error ? e.message : e).includes('CONFLICT')) {
        onConflict()
        throw new Error('Los archivos del proyecto cambiaron fuera de Organon. Recarga el proyecto: este último cambio no se ha guardado.')
      }
      throw e
    }
  })
  queue = run.catch(() => {})
  return run
}

const now = () => new Date().toISOString()
export const newId = () => crypto.randomUUID()

// ---- Ajustes del proyecto ---------------------------------------------------

export const getSettings = async (): Promise<Record<string, string>> => ({ ...db().project.settings })

export async function setSettings(patch: Record<string, string>): Promise<void> {
  const d = db()
  d.project = { ...d.project, settings: { ...d.project.settings, ...patch } }
  await persist('project')
}

// ---- Ficheros ------------------------------------------------------------------

export const listFicheros = async (): Promise<Fichero[]> => db().project.ficheros

export async function createFichero(name: string, columns: Column[] = DEFAULT_COLUMNS, marker = 'f.'): Promise<string> {
  const d = db()
  const id = newId()
  d.project = { ...d.project, ficheros: [...d.project.ficheros, { id, name, marker, columns }] }
  await persist('project')
  return id
}

export async function updateFichero(id: string, patch: Partial<Pick<Fichero, 'name' | 'columns' | 'marker'>>): Promise<void> {
  const d = db()
  d.project = { ...d.project, ficheros: d.project.ficheros.map((f) => (f.id === id ? { ...f, ...patch } : f)) }
  await persist('project')
}

/**
 * Guarda el editor de columnas de un fichero. Al renombrar una columna, sus
 * valores pasan al nombre nuevo; al eliminarla, se borran de las fichas.
 */
export async function saveFicheroColumns(id: string, drafts: ColumnDraft[]): Promise<void> {
  const d = db()
  const fichero = d.project.ficheros.find((f) => f.id === id)
  if (!fichero) return
  const { columns, changed } = applyColumns(d.fichas.filter((f) => f.ficheroId === id), fichero.columns, drafts)
  d.project = { ...d.project, ficheros: d.project.ficheros.map((f) => (f.id === id ? { ...f, columns } : f)) }
  if (!changed.length) return persist('project')
  const byId = new Map(changed.map((f) => [f.id, f]))
  d.fichas = d.fichas.map((f) => byId.get(f.id) ?? f)
  await persist('project', 'fichas')
}

/** Mueve una ficha delante de otra (o al final) en el orden manual de su fichero. Su número no cambia. */
export async function moveFicha(id: string, beforeId: string | null): Promise<void> {
  const d = db()
  const ficheroId = d.fichas.find((f) => f.id === id)?.ficheroId
  const changes = reorder(d.fichas.filter((f) => f.ficheroId === ficheroId), id, beforeId)
  if (!changes.size) return
  d.fichas = d.fichas.map((f) => (changes.has(f.id) ? { ...f, orden: changes.get(f.id) } : f))
  await persist('fichas')
}

/** Posición de una ficha que se añade al final del fichero. */
const endOrder = (fichas: Ficha[], ficheroId: string) => fichas.reduce((m, f) => (f.ficheroId === ficheroId ? Math.max(m, orderKey(f)) : m), 0) + 1

/** Elimina un fichero CON sus fichas. Siempre queda al menos un fichero. */
export async function deleteFichero(id: string): Promise<void> {
  const d = db()
  if (d.project.ficheros.length <= 1) throw new Error('El proyecto necesita al menos un fichero.')
  // También se olvidan sus filtros guardados.
  const { [`vista:${id}`]: _vista, ...settings } = d.project.settings
  d.project = { ...d.project, settings, ficheros: d.project.ficheros.filter((f) => f.id !== id) }
  d.fichas = d.fichas.filter((f) => f.ficheroId !== id)
  await persist('project', 'fichas')
}

/**
 * Vuelca en un fichero las fichas leídas de un CSV. Con `updateById`, las que
 * ya existen con el mismo ID se actualizan (conservan su posición en el PDF y
 * su fuente si el CSV no la reconoce); el resto se añade.
 */
export async function importFichas(ficheroId: string, rows: ImportedFicha[], updateById: boolean): Promise<{ added: number; updated: number }> {
  const d = db()
  const existing = new Map(d.fichas.filter((f) => f.ficheroId === ficheroId).map((f) => [f.num, f]))
  let nextNum = Math.max(0, ...existing.keys(), ...rows.map((r) => r.num ?? 0)) + 1
  const taken = new Set(existing.keys())
  const replaced = new Map<string, Ficha>()
  const added: Ficha[] = []
  let end = endOrder(d.fichas, ficheroId)
  for (const { num, ...fields } of rows) {
    const old = updateById && num !== null ? existing.get(num) : undefined
    if (old) {
      const sourceId = fields.sourceId ?? old.sourceId
      const pageChanged = fields.pageLabel !== old.pageLabel
      replaced.set(old.id, { ...old, ...fields, sourceId, extra: { ...fields.extra }, pageManual: old.pageManual || pageChanged, updatedAt: now() })
    } else {
      let n = num
      if (n === null || taken.has(n)) n = nextNum++
      taken.add(n)
      added.push({ ...fields, id: newId(), num: n, orden: end++, ficheroId, pageManual: true, anchor: null, createdAt: now(), updatedAt: now() })
    }
  }
  d.fichas = [...d.fichas.map((f) => replaced.get(f.id) ?? f), ...added]
  await persist('fichas')
  return { added: added.length, updated: replaced.size }
}

/**
 * Busca fuente para las fichas importadas que aún no la tienen, usando el
 * autor y el título que traían en el CSV. Devuelve cuántas vinculó.
 */
export async function linkOrphanFichas(): Promise<number> {
  const d = db()
  const headers = new Map(d.project.ficheros.map((f) => [f.id, { autor: f.columns.find((c) => c.field === 'autor')?.header, fuente: f.columns.find((c) => c.field === 'fuente')?.header }]))
  let linked = 0
  d.fichas = d.fichas.map((f) => {
    if (f.sourceId) return f
    const h = headers.get(f.ficheroId)
    const source = matchSource(d.sources, (h?.autor && f.extra[h.autor]) || '', (h?.fuente && f.extra[h.fuente]) || '')
    if (!source) return f
    linked++
    return { ...f, sourceId: source.id }
  })
  if (linked) await persist('fichas')
  return linked
}

// ---- Fuentes ------------------------------------------------------------------

const byCitekey = (a: Source, b: Source) => a.citekey.localeCompare(b.citekey, 'es', { sensitivity: 'base' })

export const listSources = async (): Promise<Source[]> => [...db().sources].sort(byCitekey)

export const getSource = async (id: string): Promise<Source | null> => db().sources.find((s) => s.id === id) ?? null

function replaceSource(id: string, patch: Partial<Source>) {
  const d = db()
  d.sources = d.sources.map((s) => (s.id === id ? { ...s, ...patch } : s))
}

/** Importa ítems CSL. Los que ya existen (misma clave de cita) actualizan sus metadatos. */
export async function upsertSources(items: CslItem[]): Promise<{ added: number; updated: number }> {
  const d = db()
  let added = 0
  let updated = 0
  for (const item of items) {
    const citekey = String(item['citation-key'] ?? item.id ?? '').trim() || newId()
    const existing = d.sources.find((s) => s.citekey === citekey)
    if (existing) {
      updated++
      replaceSource(existing.id, { csl: { ...item, id: existing.id } })
    } else {
      added++
      const id = newId()
      d.sources = [...d.sources, { id, citekey, csl: { ...item, id }, pdfFile: null, pdfPages: null, pagination: DEFAULT_PAGINATION, paginationVerified: false, paginationNote: '' }]
    }
  }
  await persist('sources')
  return { added, updated }
}

/** Crea una fuente a mano (sin `id`) o guarda los metadatos editados de una existente. */
export async function saveSource(csl: Record<string, any>, id?: string, extra: Pick<Source, 'canonical'> = {}): Promise<string> {
  const d = db()
  if (id) {
    replaceSource(id, { csl: { ...csl, id }, ...extra })
  } else {
    id = newId()
    const citekey = suggestCitekey(csl, new Set(d.sources.map((s) => s.citekey)))
    d.sources = [...d.sources, { id, citekey, csl: { ...csl, id }, pdfFile: null, pdfPages: null, pagination: DEFAULT_PAGINATION, paginationVerified: false, paginationNote: '', ...extra }]
  }
  await persist('sources')
  return id
}

export async function setSourcePdf(id: string, pdfFile: string, pdfPages: number, pagination: PageRange[], note: string): Promise<void> {
  replaceSource(id, { pdfFile, pdfPages, pagination, paginationVerified: false, paginationNote: note })
  await persist('sources')
}

/**
 * Quita el PDF de una fuente: la fuente y sus fichas se quedan (con su texto, su
 * página y su posición en el PDF, por si se vuelve a adjuntar el mismo). El archivo
 * se mueve a `pdfs/.papelera/`.
 */
export async function removeSourcePdf(id: string): Promise<void> {
  const file = db().sources.find((s) => s.id === id)?.pdfFile
  if (!file) return
  replaceSource(id, { pdfFile: null, pdfPages: null, paginationVerified: false })
  await persist('sources')
  await backend.trashPdf(file).catch(() => {}) // si no se puede mover, solo queda un archivo suelto en pdfs/
}

/**
 * Guarda la paginación de una fuente y, a la vez, las páginas recalculadas de
 * las fichas que el usuario aceptó cambiar (los dos archivos o ninguno).
 */
export async function savePagination(id: string, pagination: PageRange[], verified: boolean, note: string, relabel: { fichaId: string; pageLabel: string }[]): Promise<void> {
  const d = db()
  replaceSource(id, { pagination, paginationVerified: verified, paginationNote: note })
  if (!relabel.length) return persist('sources')
  const next = new Map(relabel.map((r) => [r.fichaId, r.pageLabel]))
  d.fichas = d.fichas.map((f) => (next.has(f.id) ? { ...f, pageLabel: next.get(f.id)!, updatedAt: now() } : f))
  await persist('sources', 'fichas')
}

/** Elimina la fuente. Sus fichas se conservan, sin fuente. */
export async function deleteSource(id: string): Promise<void> {
  const d = db()
  d.sources = d.sources.filter((s) => s.id !== id)
  // Sus marcas eran del PDF de esta fuente: se van con ella.
  if (d.marcas.some((m) => m.sourceId === id)) {
    d.marcas = d.marcas.filter((m) => m.sourceId !== id)
    await persist('marcas')
  }
  if (id in d.mapas) {
    const { [id]: _gone, ...rest } = d.mapas
    d.mapas = rest
    await persist('mapas')
  }
  // También se olvida dónde se había quedado su lectura y qué se decidió sobre sus anotaciones.
  const keys = [`lector:${id}`, `anotaciones:${id}`].filter((k) => k in d.project.settings)
  if (keys.length) {
    const settings = Object.fromEntries(Object.entries(d.project.settings).filter(([k]) => !keys.includes(k)))
    d.project = { ...d.project, settings }
    await persist('project')
  }
  const orphans = d.fichas.some((f) => f.sourceId === id)
  d.fichas = d.fichas.map((f) => (f.sourceId === id ? { ...f, sourceId: null, updatedAt: now() } : f))
  await persist(...(orphans ? (['sources', 'fichas'] as const) : (['sources'] as const)))
}

// ---- Fichas -------------------------------------------------------------------

export const getFicha = async (id: string): Promise<Ficha | null> => db().fichas.find((f) => f.id === id) ?? null

export async function listFichas(filter: { sourceId?: string; ficheroId?: string } = {}): Promise<Ficha[]> {
  const all = db().fichas
  if (filter.ficheroId) return all.filter((f) => f.ficheroId === filter.ficheroId).sort((a, b) => a.num - b.num)
  if (!filter.sourceId) return [...all].sort((a, b) => a.ficheroId.localeCompare(b.ficheroId) || a.num - b.num)
  return all.filter((f) => f.sourceId === filter.sourceId).sort((a, b) => (a.anchor?.start.page ?? 0) - (b.anchor?.start.page ?? 0) || a.num - b.num)
}

export async function countFichasBySource(): Promise<Record<string, number>> {
  const counts: Record<string, number> = {}
  for (const f of db().fichas) if (f.sourceId) counts[f.sourceId] = (counts[f.sourceId] ?? 0) + 1
  return counts
}

export async function listTags(): Promise<string[]> {
  return [...new Set(db().fichas.flatMap((f) => f.tags))].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }))
}

export type FichaDraft = Omit<Ficha, 'id' | 'num' | 'orden' | 'createdAt' | 'updatedAt'> & { id?: string }

/** Con `replacesMarca`, la ficha nace de esa marca (un resaltado o un recorte), que deja de existir. */
export async function saveFicha(draft: FichaDraft, opts: { replacesMarca?: string } = {}): Promise<string> {
  const d = db()
  // Un borrador hecho a partir de una ficha trae su posición: no se toca (pudo moverse mientras se editaba).
  const { id: draftId, orden: _orden, ...fields } = draft as FichaDraft & { orden?: number }
  let id = draftId
  const nextNum = () => Math.max(0, ...d.fichas.filter((f) => f.ficheroId === fields.ficheroId).map((f) => f.num)) + 1
  if (id) {
    // Al cambiar de fichero, la ficha recibe un ID nuevo en el de destino, y va al final.
    d.fichas = d.fichas.map((f) => (f.id !== id ? f : f.ficheroId === fields.ficheroId
      ? { ...f, ...fields, updatedAt: now() }
      : { ...f, ...fields, num: nextNum(), orden: endOrder(d.fichas, fields.ficheroId), updatedAt: now() }))
  } else {
    id = newId()
    const num = nextNum()
    d.fichas = [...d.fichas, { id, num, ...fields, orden: endOrder(d.fichas, fields.ficheroId), createdAt: now(), updatedAt: now() }]
  }
  if (opts.replacesMarca && d.marcas.some((m) => m.id === opts.replacesMarca)) {
    d.marcas = d.marcas.filter((m) => m.id !== opts.replacesMarca)
    await persist('fichas', 'marcas')
  } else await persist('fichas')
  return id
}

export async function deleteFicha(id: string): Promise<void> {
  const d = db()
  d.fichas = d.fichas.filter((f) => f.id !== id)
  await persist('fichas')
}

/** Pone la referencia canónica a varias fichas a la vez (las que el mapa sabe citar). */
export async function setReferencias(updates: { fichaId: string; referencia: string }[]): Promise<void> {
  if (!updates.length) return
  const d = db()
  const next = new Map(updates.map((u) => [u.fichaId, u.referencia]))
  d.fichas = d.fichas.map((f) => (next.has(f.id) ? { ...f, referencia: next.get(f.id)!, updatedAt: now() } : f))
  await persist('fichas')
}

// ---- Mapas canónicos -------------------------------------------------------------

/**
 * Mapa canónico de una fuente. `error` si lo guardado no es un mapa válido: entonces no se usa,
 * y no se sobrescribe hasta que se guarde uno nuevo.
 */
export async function getCanon(sourceId: string): Promise<{ entry: CanonEntry | null; error?: string }> {
  const raw = db().mapas[sourceId]
  if (raw === undefined) return { entry: null }
  const entry = readCanon(raw)
  return entry ? { entry } : { entry: null, error: 'El mapa canónico guardado de esta fuente está dañado (mapas.json). Si marcas o detectas algo, se empezará uno nuevo.' }
}

export async function saveCanon(sourceId: string, entry: CanonEntry | null): Promise<void> {
  const d = db()
  if (entry) d.mapas = { ...d.mapas, [sourceId]: entry }
  else {
    const { [sourceId]: _gone, ...rest } = d.mapas
    d.mapas = rest
  }
  await persist('mapas')
}

// ---- Marcas ---------------------------------------------------------------------

export const listMarcas = async (sourceId: string): Promise<Marca[]> => db().marcas.filter((m) => m.sourceId === sourceId)

export type MarcaDraft = Omit<Marca, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }

/** Crea o actualiza una marca. Devuelve su id. */
export async function saveMarca(draft: MarcaDraft): Promise<string> {
  const d = db()
  const { id: draftId, ...fields } = draft
  let id = draftId
  if (id && d.marcas.some((m) => m.id === id)) {
    d.marcas = d.marcas.map((m) => (m.id === id ? { ...m, ...fields, updatedAt: now() } : m))
  } else {
    // Un recorte trae su id (con él se nombra su imagen).
    id = id ?? newId()
    d.marcas = [...d.marcas, { id, ...fields, createdAt: now(), updatedAt: now() }]
  }
  await persist('marcas')
  return id
}

export async function deleteMarca(id: string): Promise<void> {
  const d = db()
  d.marcas = d.marcas.filter((m) => m.id !== id)
  await persist('marcas')
}

/** Añade varias marcas de una vez (al importar las anotaciones de un PDF). */
export async function addMarcas(drafts: Omit<MarcaDraft, 'id'>[]): Promise<void> {
  if (!drafts.length) return
  const d = db()
  d.marcas = [...d.marcas, ...drafts.map((m) => ({ id: newId(), ...m, createdAt: now(), updatedAt: now() }))]
  await persist('marcas')
}
