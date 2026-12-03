import type { ChatMcpSendRule } from '../../../../shared/chat-mcp'
import type { DecisionEntry, PermissionRule } from '../../../../shared/permissions-core'
import { kindOf, labelOf, otherName, str } from '../../../../shared/permissions-core'

export interface Riesgo {
  cls: 'ok' | 'danger'
  label: 'Riesgo bajo' | 'Destructivo'
}

export const riesgoDe = (destructivo: string | null): Riesgo =>
  destructivo ? { cls: 'danger', label: 'Destructivo' } : { cls: 'ok', label: 'Riesgo bajo' }

/** Lo que pide el pedido en una línea: el comando, la dirección o el nombre de la herramienta. */
export function comandoDe(tool: string, input: Record<string, unknown>): string {
  const kind = kindOf(tool)
  if (kind === 'cmd') return str(input.command) ?? ''
  if (kind === 'net') return str(input.url) ?? str(input.query) ?? ''
  if (kind === 'edit') return labelOf(kind, tool, input)
  return otherName(tool)
}

export interface Seleccion {
  /** -1 si no hay pedido a la vista. */
  idx: number
  /** El pedido elegido ya no está: hay que elegir otro a mano, no se salta solo. */
  perdido: boolean
}

export interface Avance {
  de: string
  a: string
}

/**
 * Pedido a la vista. Sin elección se toma el primero; si el elegido desapareció solo se pasa al
 * siguiente cuando fue el propio usuario quien lo respondió (`avance`); en cualquier otro caso queda
 * `perdido`, para que ningún botón actúe sobre un pedido que nadie miró.
 */
export function seleccionar(ids: string[], elegido: string | null, avance: Avance | null = null): Seleccion {
  if (ids.length === 0) return { idx: -1, perdido: false }
  if (elegido === null) return { idx: 0, perdido: false }
  const i = ids.indexOf(elegido)
  if (i >= 0) return { idx: i, perdido: false }
  const j = avance && avance.de === elegido ? ids.indexOf(avance.a) : -1
  return j >= 0 ? { idx: j, perdido: false } : { idx: -1, perdido: true }
}

/** Pedido que sigue al respondido: el de abajo, o el de arriba si era el último. */
export function siguienteTrasResponder(ids: string[], respondido: string): string | null {
  const i = ids.indexOf(respondido)
  if (i < 0) return null
  return ids[i + 1] ?? ids[i - 1] ?? null
}

export const segundosRestantes = (expiresAt: number, now: number): number => Math.max(0, Math.ceil((expiresAt - now) / 1000))

export const esUrgente = (secs: number): boolean => secs <= 15

export const MAX_DETALLE = 2000

/** Argumentos de un pedido de otra herramienta (MCP, etc.) en JSON legible; `error` avisa si no se pudo armar. */
export function detalleDe(input: Record<string, unknown>): { texto: string; error: boolean } {
  let json: string
  try {
    json = JSON.stringify(input, null, 2) ?? ''
  } catch {
    return { texto: 'No se pudo mostrar los argumentos de este pedido.', error: true }
  }
  if (json === '{}') return { texto: '', error: false }
  return { texto: json.length > MAX_DETALLE ? `${json.slice(0, MAX_DETALLE)}\n…` : json, error: false }
}

export const siguiente = (n: number, idx: number, delta: number): number => (n <= 0 ? 0 : (((idx + delta) % n) + n) % n)

export const textoEtiquetaPendientes = (n: number): string => (n === 1 ? '1 pendiente' : `${n} pendientes`)

/** Nombre corto para mostrar: en MCP, la herramienta sin el prefijo. */
export const toolLabel = (tool: string): string => otherName(tool)

export const etiquetaDe = (tag: DecisionEntry['tag']): { label: string; cls: 'ok' | 'lila' | 'coral' | 'muted' } => {
  switch (tag) {
    case 'once':
      return { label: 'Permitido', cls: 'ok' }
    case 'always':
      return { label: 'Permitido siempre', cls: 'lila' }
    case 'rule':
      return { label: 'Regla', cls: 'lila' }
    case 'deny':
      return { label: 'Rechazado', cls: 'coral' }
    case 'terminal':
      return { label: 'Terminal', cls: 'muted' }
    default:
      return { label: 'Decisión', cls: 'muted' }
  }
}

export interface FilaRegla {
  clave: string
  label: string
  mono: boolean
  espacio: string
  /** null: la fila no se puede apagar, solo quitar. */
  on: boolean | null
  origen: 'espacio' | 'chat'
  /** Solo en las del chat: con qué se quita. */
  destino?: string
}

export function filasDeReglas(rules: PermissionRule[], spaces: Record<string, { name: string }>, chat: readonly ChatMcpSendRule[]): FilaRegla[] {
  const filas = [...rules]
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((r): FilaRegla => ({
      clave: r.id,
      label: r.label,
      mono: r.kind === 'cmd',
      espacio: spaces[r.workspaceId]?.name ?? 'Espacio borrado',
      on: r.on,
      origen: 'espacio'
    }))
  for (const r of chat) {
    const aQuien = r.destino === 'todos' ? 'cualquier conversación' : r.label
    filas.push({ clave: `chat:${r.destino}`, label: `Chat: enviar sin preguntar a ${aQuien}`, mono: false, espacio: 'Chat', on: null, origen: 'chat', destino: r.destino })
  }
  return filas
}
