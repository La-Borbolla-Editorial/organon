import { useCallback, useEffect, useMemo, useState } from 'react'
import { backend, type ProjectInfo } from './backend'
import { DEFAULT_LOCALE, DEFAULT_STYLE, LOCALES, STYLES, type CiteOptions, type LocaleId, type StyleId } from './citations'
import { DraftsView } from './components/DraftsView'
import { FicheroView } from './components/FicheroView'
import { Library } from './components/Library'
import { ProjectPicker } from './components/ProjectPicker'
import { Reader } from './components/Reader'
import { Settings, SettingsContext } from './components/Settings'
import { sendCommand, type Command, type CommandSection } from './commands'
import { Palette, type PaletteAction } from './components/Palette'
import type { Ficha, Source } from './types'
import { changedOnDisk, getSettings, loadProject, setConflictHandler, setSettings, unloadProject } from './store'

type Section = 'library' | 'fichero' | 'drafts'
/** `seq` vuelve a montar la vista aunque se pida lo mismo que ya está abierto (desde el buscador). */
type View =
  | { name: 'library' }
  | { name: 'fichero'; focusFichaId?: string; seq?: number }
  | { name: 'drafts' }
  | { name: 'reader'; sourceId: string; from: Section; focusFichaId?: string; linkFichaId?: string; seq?: number }

const SECTION_NAME: Record<Section, string> = { library: 'Biblioteca', fichero: 'Fichero', drafts: 'Escritura' }
let viewSeq = 0

function viewFromHash(): View {
  const m = /^#\/fuente\/([\w-]+)$/.exec(location.hash)
  if (m) return { name: 'reader', sourceId: m[1], from: 'library' }
  return location.hash === '#/fichero' ? { name: 'fichero' } : location.hash === '#/escritura' ? { name: 'drafts' } : { name: 'library' }
}

export function App() {
  const [ready, setReady] = useState(false)
  const [project, setProject] = useState<ProjectInfo | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [view, setViewState] = useState<View>(viewFromHash)
  const [cite, setCite] = useState<CiteOptions>({ style: DEFAULT_STYLE, locale: DEFAULT_LOCALE })
  // Los archivos del proyecto cambiaron fuera de Organon: 'changed' al volver a la ventana, 'conflict' si se rechazó un guardado.
  const [stale, setStale] = useState<'changed' | 'conflict' | null>(null)
  const [epoch, setEpoch] = useState(0)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const openSettings = useCallback(() => setSettingsOpen(true), [])

  // La vista se refleja en la dirección para que sobreviva a una recarga.
  const setView = useCallback((v: View) => {
    history.replaceState(null, '', v.name === 'reader' ? `#/fuente/${v.sourceId}` : v.name === 'fichero' ? '#/fichero' : v.name === 'drafts' ? '#/escritura' : '#/')
    setViewState(v)
  }, [])

  /** Carga los datos del proyecto que el núcleo ya tiene abierto. */
  const enter = useCallback(async (info: ProjectInfo) => {
    await loadProject()
    const s = await getSettings()
    setCite({
      style: s.style in STYLES ? (s.style as StyleId) : DEFAULT_STYLE,
      locale: s.locale in LOCALES ? (s.locale as LocaleId) : DEFAULT_LOCALE,
    })
    setProject(info)
  }, [])

  const openProject = useCallback(async (path: string) => {
    setError(null)
    setStale(null)
    try {
      setView({ name: 'library' })
      await enter(await backend.openProject(path))
    } catch (e) {
      await backend.closeProject().catch(() => {})
      setError(`No se pudo abrir el proyecto: ${e instanceof Error ? e.message : e}`)
    }
  }, [enter, setView])

  const closeProject = useCallback(async () => {
    await backend.closeProject()
    unloadProject()
    setStale(null)
    setProject(null)
    setView({ name: 'library' })
  }, [setView])

  // Al arrancar: el proyecto que siga abierto (recarga) o, si no, el último usado.
  useEffect(() => {
    ;(async () => {
      const current = await backend.currentProject()
      if (current) await enter(current)
      else {
        setView({ name: 'library' })
        const last = (await backend.recentProjects())[0]
        if (last?.exists) await enter(await backend.openProject(last.path))
      }
    })()
      .catch((e) => {
        void backend.closeProject().catch(() => {})
        setError(`No se pudo abrir el último proyecto: ${e instanceof Error ? e.message : e}`)
      })
      .finally(() => setReady(true))
  }, [enter, setView])

  useEffect(() => {
    setConflictHandler(() => setStale('conflict'))
    const check = () => {
      if (document.visibilityState === 'visible') void changedOnDisk().then((changed) => changed && setStale((s) => s ?? 'changed')).catch(() => {})
    }
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])

  // Atajos (⌘ en macOS, Ctrl en Windows): ⌘O abre el buscador; ⌘, los Ajustes; ⌘1/2/3, Biblioteca,
  // Fichero y Escritura. Con el buscador abierto, ⌘, ⌘1/2/3 y ⌘N lo cierran y hacen lo suyo.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return
      if (e.code === 'KeyO') {
        // Ni sobre los Ajustes ni sobre un diálogo (la ficha de una fuente): se cerraría sin guardar.
        if (!project || settingsOpen || document.querySelector('.modal-backdrop')) return
        setPaletteOpen(true)
        // Ya abierto: vuelve al campo y selecciona lo escrito, para buscar otra cosa.
        document.querySelector<HTMLInputElement>('[data-testid=palette-input]')?.select()
      } else if (e.key === ',') {
        setPaletteOpen(false)
        setSettingsOpen(true)
      } else if (e.code === 'KeyN') {
        setPaletteOpen(false)
        return // lo atiende la sección
      } else if (project && !settingsOpen) {
        const name = ({ Digit1: 'library', Digit2: 'fichero', Digit3: 'drafts' } as const)[e.code as 'Digit1']
        if (!name) return
        setPaletteOpen(false)
        setView({ name })
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [project, settingsOpen, setView])

  const reloadProject = useCallback(async () => {
    if (!project) return
    try {
      await enter(project)
      setStale(null)
      setEpoch((n) => n + 1) // vuelve a montar las vistas con los datos recién leídos
    } catch (e) {
      setError(`No se pudo recargar el proyecto: ${e instanceof Error ? e.message : e}`)
      await closeProject()
    }
  }, [project, enter, closeProject])

  const changeCite = useCallback((next: CiteOptions) => {
    setCite(next)
    void setSettings({ style: next.style, locale: next.locale })
  }, [])

  // ---- Buscador (⌘O) ---------------------------------------------------------------------
  const section: Section = view.name === 'reader' ? view.from : view.name
  const here: CommandSection = view.name
  /** Pide algo a una sección: si no está en pantalla, se va a ella y lo atiende al montarse. */
  const ask = useCallback((target: CommandSection & Section, command: Command) => {
    sendCommand(target, command)
    if (view.name !== target) setView({ name: target })
  }, [view.name, setView])

  const actions: PaletteAction[] = useMemo(() => {
    const goTo = (s: Section, shortcut: string, keywords: string): PaletteAction => ({ id: `ir-${s}`, label: `Ir a ${SECTION_NAME[s]}`, keywords, shortcut, run: () => setView({ name: s }) })
    return [
      {
        id: 'nueva-ficha', label: 'Nueva ficha', keywords: 'crear añadir ficha cita', shortcut: here === 'fichero' || here === 'reader' ? '⌘N' : undefined,
        // Aquí no sustituye una ficha que se esté editando: si la hay, se queda.
        keepsForms: here === 'fichero' || here === 'reader',
        run: () => (here === 'reader' ? sendCommand('reader', { name: 'new' }) : ask('fichero', { name: 'new' })),
      },
      { id: 'nueva-fuente', label: 'Nueva fuente', keywords: 'crear añadir fuente bibliografía referencia libro artículo', shortcut: here === 'library' ? '⌘N' : undefined, run: () => ask('library', { name: 'new' }) },
      { id: 'nuevo-texto', label: 'Nuevo texto', keywords: 'crear documento borrador escrito capítulo escritura', shortcut: here === 'drafts' ? '⌘N' : undefined, run: () => ask('drafts', { name: 'new' }) },
      { id: 'ajustes', label: 'Ajustes', keywords: 'preferencias configuración tema apariencia estilo de cita idioma papelera', shortcut: '⌘,', keepsForms: true, run: () => setSettingsOpen(true) },
      ...([['library', '⌘1', 'fuentes biblioteca'], ['fichero', '⌘2', 'fichas fichero'], ['drafts', '⌘3', 'textos documentos escritura']] as const)
        .filter(([s]) => s !== here)
        .map(([s, k, w]) => goTo(s, k, w)),
      { id: 'proyecto', label: 'Cambiar de proyecto', keywords: 'abrir cerrar otro proyecto carpeta', run: () => void closeProject() },
    ]
  }, [here, ask, setView, closeProject])

  const openFicha = useCallback(async (f: Ficha, inPdf: boolean) => {
    if (inPdf && f.sourceId) {
      setView({ name: 'reader', sourceId: f.sourceId, from: section, ...(f.anchor ? { focusFichaId: f.id } : { linkFichaId: f.id }), seq: ++viewSeq })
    } else {
      setView({ name: 'fichero', focusFichaId: f.id, seq: ++viewSeq })
    }
  }, [section, setView])

  const openSource = useCallback((s: Source, edit: boolean) => {
    if (!edit && s.pdfFile) setView({ name: 'reader', sourceId: s.id, from: section, seq: ++viewSeq })
    else ask('library', { name: 'editSource', sourceId: s.id })
  }, [section, setView, ask])

  const openDraft = useCallback((name: string, match?: { from: number; to: number; needle: string }) => {
    ask('drafts', { name: 'openDraft', draft: name, ...match })
  }, [ask])

  if (!ready) return null
  const settings = settingsOpen && <Settings project={project} cite={cite} onCiteChange={changeCite} onClose={() => setSettingsOpen(false)} />
  if (!project) {
    return (
      <SettingsContext.Provider value={openSettings}>
        <ProjectPicker error={error} onOpen={(path) => void openProject(path)} />
        {settings}
      </SettingsContext.Provider>
    )
  }
  let content
  if (view.name === 'reader') {
    content = (
      <Reader
        key={`${epoch}:${view.sourceId}:${view.linkFichaId ?? view.focusFichaId ?? ''}:${view.seq ?? ''}`} sourceId={view.sourceId} cite={cite}
        focusFichaId={view.focusFichaId} linkFichaId={view.linkFichaId}
        backLabel={SECTION_NAME[view.from]} onBack={() => setView({ name: view.from })}
      />
    )
  } else if (view.name === 'fichero') {
    content = (
      <FicheroView
        key={`${project.path}:${epoch}:${view.focusFichaId ?? ''}:${view.seq ?? ''}`} project={project} cite={cite} onSection={(name) => setView({ name })} onSwitchProject={() => void closeProject()}
        focusFichaId={view.focusFichaId}
        onOpenPdf={(sourceId, ficha) => setView({ name: 'reader', sourceId, from: 'fichero', ...ficha })}
      />
    )
  } else if (view.name === 'drafts') {
    content = (
      <DraftsView
        key={`${project.path}:${epoch}`} project={project} cite={cite} onSection={(name) => setView({ name })} onSwitchProject={() => void closeProject()}
        onOpenFicha={(id) => setView({ name: 'fichero', focusFichaId: id })}
      />
    )
  } else {
    content = (
      <Library
        key={`${project.path}:${epoch}`} project={project} cite={cite} onSection={(name) => setView({ name })}
        onOpen={(sourceId) => setView({ name: 'reader', sourceId, from: 'library' })} onSwitchProject={() => void closeProject()}
      />
    )
  }
  return (
    <SettingsContext.Provider value={openSettings}>
      {stale && (
        <div className="stale-bar" role="alert">
          <span>
            {stale === 'conflict'
              ? 'Los archivos del proyecto cambiaron fuera de Organon y tu último cambio no se ha guardado.'
              : 'Los archivos del proyecto cambiaron fuera de Organon (una sincronización o una edición a mano).'}{' '}
            Recarga para ver la versión del disco; hasta entonces no se puede guardar.
          </span>
          <button className="primary" onClick={() => void reloadProject()} data-testid="reload-project">Recargar el proyecto</button>
        </div>
      )}
      {content}
      {settings}
      {paletteOpen && (
        <Palette
          actions={actions} onClose={() => setPaletteOpen(false)}
          onOpenFicha={(f, inPdf) => void openFicha(f, inPdf)} onOpenSource={openSource} onOpenDraft={openDraft}
        />
      )}
    </SettingsContext.Provider>
  )
}
