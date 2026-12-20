// Formularios con cambios sin guardar (una ficha o una fuente a medio editar). El buscador (⌘O) lo
// consulta antes de abrir algo que los cerraría.
import { useEffect } from 'react'

const dirty = new Set<symbol>()

export const hasUnsaved = () => dirty.size > 0

/** Mientras `isDirty` sea cierto, este formulario cuenta como «sin guardar». */
export function useUnsaved(isDirty: boolean) {
  useEffect(() => {
    if (!isDirty) return
    const key = Symbol('formulario')
    dirty.add(key)
    return () => { dirty.delete(key) }
  }, [isDirty])
}
