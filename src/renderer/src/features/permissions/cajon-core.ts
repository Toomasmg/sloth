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

/** Índice del pedido a mostrar: el actual si sigue vivo, si no el primero. */
export const elegirPedido = (ids: string[], actual: string | null): number => {
  const i = actual === null ? -1 : ids.indexOf(actual)
  return i >= 0 ? i : 0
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
}

export function filasDeReglas(rules: PermissionRule[], spaces: Record<string, { name: string }>, chatSendAlways: boolean): FilaRegla[] {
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
  if (chatSendAlways) filas.push({ clave: 'chat-enviar', label: 'Chat: enviar mensajes sin preguntar', mono: false, espacio: 'Chat', on: null, origen: 'chat' })
  return filas
}
