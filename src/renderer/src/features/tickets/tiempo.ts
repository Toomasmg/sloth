export const PASOS_HORAS = [30, 60, -30] as const

export function aplicaMinutos(actual: number | null, delta: number): number {
  return Math.max(0, (actual ?? 0) + delta)
}

/** Por qué no se puede aplicar este paso de horas (null = sí se puede). `actual`: minutos cargados, null si no hay registro. */
export function motivoPasoHoras(delta: number, actual: number | null, permiteRestar: boolean): string | null {
  if (delta >= 0) return null
  if (!permiteRestar) return 'Este conector no permite restar horas'
  if ((actual ?? 0) + delta < 0) return 'No hay tantas horas cargadas'
  return null
}

export function hace(ms: number, ahora: number): string {
  const min = Math.floor(Math.max(0, ahora - ms) / 60_000)
  if (min < 1) return 'hace un momento'
  if (min < 60) return `hace ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `hace ${h} h`
  return `hace ${Math.floor(h / 24)} d`
}
