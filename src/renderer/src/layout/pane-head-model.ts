import type { AgentState } from '../../../shared/types'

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
