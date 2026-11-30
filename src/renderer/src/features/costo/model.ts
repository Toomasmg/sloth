import type { UsageTotals } from '../../../../shared/types'
import { tokensCupo } from '../../../../shared/cupo'
import { fmtTok } from '../../format'

export interface CostoEspacio {
  today: UsageTotals
  last7d: UsageTotals
  conversacion: UsageTotals | null
  compartido: number
}

export const cupoDe = (t: UsageTotals): number => tokensCupo(t)

/** Mayor gasto de hoy primero; a igual gasto, el de los 7 días. Solo los ids que tienen dato. */
export function ordenarPorHoy(costos: Record<string, CostoEspacio>, ids: readonly string[]): string[] {
  return ids.filter((id) => costos[id] !== undefined).sort((a, b) => cupoDe(costos[b].today) - cupoDe(costos[a].today) || cupoDe(costos[b].last7d) - cupoDe(costos[a].last7d))
}

export function tituloCosto(c: CostoEspacio): string {
  const lineas = [`Hoy: ${fmtTok(cupoDe(c.today))}`, `7 días: ${fmtTok(cupoDe(c.last7d))}`]
  if (c.conversacion) lineas.push(`Conversación (en 7 días): ${fmtTok(cupoDe(c.conversacion))}`)
  if (c.compartido > 1) lineas.push(`Compartido con ${c.compartido - 1} ${c.compartido === 2 ? 'espacio' : 'espacios'}: el número incluye a todos.`)
  return lineas.join('\n')
}

/** Para lectores de pantalla: dice qué es cada número y que «~» es aproximado. */
export function descripcionCosto(c: CostoEspacio): string {
  const aprox = c.compartido > 1 ? 'aproximadamente ' : ''
  return `Gasto de hoy: ${aprox}${fmtTok(cupoDe(c.today))} tokens. Últimos 7 días: ${fmtTok(cupoDe(c.last7d))} tokens.`
}
