// Pedidos a una sección desde fuera (el buscador ⌘O): «crea algo», «abre este texto aquí»…
// Si la sección ya está en pantalla, lo atiende al momento; si no, se guarda y lo atiende al montarse
// en cuanto esté lista (sus datos cargados, sin un formulario abierto encima).
import { useEffect, useRef } from 'react'

export type CommandSection = 'library' | 'fichero' | 'drafts' | 'reader'

export type Command =
  | { name: 'new' }
  | { name: 'editSource'; sourceId: string }
  /** `needle` es lo encontrado, por si el texto cambió desde que se buscó. */
  | { name: 'openDraft'; draft: string; from?: number; to?: number; needle?: string }

type Targeted = Command & { section: CommandSection }

let pending: { command: Targeted; at: number } | null = null
const EVENT = 'organon:command'
/** Un pedido que nadie atiende en este tiempo (p. ej. la sección no llegó a abrirse) se olvida. */
const TTL = 10_000

export function sendCommand(section: CommandSection, command: Command) {
  pending = { command: { ...command, section }, at: Date.now() }
  window.dispatchEvent(new Event(EVENT))
}

/**
 * Atiende un pedido para esta sección mientras `ready` sea cierto. Lo que llegó antes de estar lista
 * se atiende en cuanto lo esté.
 */
export function useCommand<N extends Command['name']>(
  section: CommandSection,
  name: N,
  handler: (c: Extract<Command, { name: N }>) => void,
  ready = true,
) {
  const ref = useRef(handler)
  ref.current = handler
  useEffect(() => {
    if (!ready) return
    const take = () => {
      if (!pending || pending.command.section !== section || pending.command.name !== name) return
      const { command, at } = pending
      pending = null
      if (Date.now() - at < TTL) ref.current(command as unknown as Extract<Command, { name: N }>)
    }
    take()
    window.addEventListener(EVENT, take)
    return () => window.removeEventListener(EVENT, take)
  }, [section, name, ready])
}
