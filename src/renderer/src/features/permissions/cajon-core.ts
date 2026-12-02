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
