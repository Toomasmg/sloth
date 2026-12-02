import type { Account, AgentState, Workspace } from '../../../shared/types'

export interface GrupoCuenta {
  cuenta: Account
  /** Todos los espacios de la cuenta: el resumen del encabezado los cuenta aunque el filtro oculte algunos. */
  todos: Workspace[]
  visibles: Workspace[]
  abierto: boolean
}

export interface ModeloSidebar {
  grupos: GrupoCuenta[]
  huerfanos: Workspace[]
  sinResultados: boolean
}

export function normalizarFiltro(texto: string): string {
  return texto.trim().toLowerCase()
}

export function coincide(ws: Pick<Workspace, 'name' | 'branch' | 'ticket'>, filtro: string): boolean {
  return !filtro || `${ws.name} ${ws.branch ?? ''} ${ws.ticket ?? ''}`.toLowerCase().includes(filtro)
}

/**
 * Lo que dibuja el panel. Con filtro, las cuentas sin coincidencias desaparecen y las que quedan se ven
 * abiertas aunque estén plegadas (si no, el resultado quedaría escondido).
 */
export function armarModelo(cuentas: readonly Account[], espacios: readonly Workspace[], filtro: string, plegadas: Readonly<Record<string, boolean>>): ModeloSidebar {
  const grupos: GrupoCuenta[] = []
  for (const cuenta of cuentas) {
    const todos = espacios.filter((w) => w.accountId === cuenta.id)
    const visibles = todos.filter((w) => coincide(w, filtro))
    if (filtro && visibles.length === 0) continue
    grupos.push({ cuenta, todos, visibles, abierto: !plegadas[cuenta.id] || !!filtro })
  }
  const ids = new Set(cuentas.map((a) => a.id))
  const huerfanos = espacios.filter((w) => !ids.has(w.accountId) && coincide(w, filtro))
  return { grupos, huerfanos, sinResultados: !!filtro && grupos.length === 0 && huerfanos.length === 0 }
}

/** Lo guardado en localStorage de las cuentas plegadas; cualquier cosa rara vale como «ninguna». */
export function leerPlegadas(crudo: string | null): Record<string, boolean> {
  try {
    const v = JSON.parse(crudo ?? '{}') as unknown
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, boolean>) : {}
  } catch {
    return {}
  }
}

export type TonoFila = 'waiting' | 'working' | 'done' | 'danger' | 'idle'

export interface FilaEspacioModelo {
  sub: string
  mono: boolean
  palabra: string
  tono: TonoFila
  pildora: boolean
}

/** Sub-línea y estado de la fila de un espacio. Pedir un permiso pesa más que el estado del agente. */
export function filaEspacio(
  ws: { branch?: string; cwdCorto: string },
  agente: { state: AgentState; detail?: string } | undefined,
  permisos: number
): FilaEspacioModelo {
  const rama = ws.branch ?? ws.cwdCorto
  if (permisos > 0) return { sub: `${rama} · pide permiso`, mono: true, palabra: 'Te necesita', tono: 'waiting', pildora: true }
  switch (agente?.state) {
    case 'working':
      return { sub: `${rama} · ${agente.detail ?? 'trabajando'}`, mono: true, palabra: 'Trabajando', tono: 'working', pildora: false }
    case 'waiting':
      return { sub: `${rama} · te espera`, mono: true, palabra: 'Te necesita', tono: 'waiting', pildora: true }
    case 'done':
      return { sub: `${rama} · terminó`, mono: true, palabra: 'Listo', tono: 'done', pildora: false }
    case 'exited':
      return { sub: rama, mono: true, palabra: 'Terminó', tono: 'danger', pildora: false }
    case 'sleeping':
      return { sub: 'Dormido', mono: false, palabra: 'Libre', tono: 'idle', pildora: false }
    default:
      return { sub: 'Sin sesión abierta', mono: false, palabra: 'Libre', tono: 'idle', pildora: false }
  }
}
