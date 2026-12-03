import type { AgentState } from '../../../shared/types'
import { destructivoDe, kindOf } from '../../../shared/permissions-core'

export type PildoraEstado = { texto: 'Te necesita' | 'Trabajando' | 'Listo'; tono: 'waiting' | 'working' | 'done' } | null

export function pildora(state: AgentState | undefined, permisos: number): PildoraEstado {
  if (permisos > 0 || state === 'waiting') return { texto: 'Te necesita', tono: 'waiting' }
  if (state === 'working') return { texto: 'Trabajando', tono: 'working' }
  if (state === 'done') return { texto: 'Listo', tono: 'done' }
  return null
}

export function lineaCuenta(cuenta: string | undefined, plan: string | undefined): string {
  if (!cuenta) return 'cuenta borrada'
  return plan ? `${cuenta} · ${plan}` : cuenta
}

export function textoPermiso(comando: string | undefined, max = 48): { texto: string; comando: string | null } {
  const limpio = (comando ?? '').replace(/\s+/g, ' ').trim()
  if (!limpio) return { texto: 'Pide permiso', comando: null }
  const corto = limpio.length > max ? `${limpio.slice(0, max - 1).trimEnd()}…` : limpio
  return { texto: 'Pide permiso para correr', comando: corto }
}

/** Largo del comando que el encabezado muestra entero; con más, antes de permitir hay que verlo completo en el cajón. */
export const MAX_COMANDO_INLINE = 48

/** Permitir desde el encabezado solo si el comando se ve completo y no es destructivo; rechazar siempre se puede. */
export function permisoInline(tool: string, input: Record<string, unknown>): { permitir: boolean } {
  const kind = kindOf(tool)
  if (kind !== 'cmd') return { permitir: false }
  const limpio = typeof input.command === 'string' ? input.command.replace(/\s+/g, ' ').trim() : ''
  if (!limpio || limpio.length > MAX_COMANDO_INLINE) return { permitir: false }
  return { permitir: destructivoDe(kind, input) === null }
}

export function colorTab(state: AgentState | undefined, permisos: number): 'waiting' | 'working' | 'done' | 'idle' {
  return pildora(state, permisos)?.tono ?? 'idle'
}

export function tokensCorto(n: number): string {
  const sinCero = (v: number): string => v.toFixed(1).replace(/\.0$/, '').replace('.', ',')
  if (n >= 1e6) return `${sinCero(n / 1e6)}M`
  if (n >= 1e4) return `${Math.round(n / 1e3)}k`
  if (n >= 1e3) return `${sinCero(n / 1e3)}k`
  return `${Math.max(0, Math.round(n))}`
}
