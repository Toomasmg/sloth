export type Preajuste = 'auto' | 'bajo' | 'medio' | 'alto'
export type PreajusteActual = Preajuste | 'personalizado'

// Relativos al tope del plan: el diseño muestra valores fijos de ejemplo que no sirven para planes distintos.
const MULTIPLOS: Record<Exclude<Preajuste, 'auto'>, number> = { bajo: 0.5, medio: 1, alto: 2 }

export const PREAJUSTES: readonly { value: Preajuste; label: string }[] = [
  { value: 'auto', label: 'Automático' },
  { value: 'bajo', label: 'Bajo' },
  { value: 'medio', label: 'Medio' },
  { value: 'alto', label: 'Alto' }
]

/** `null` borra el tope propio (vale el del plan); `undefined` si el plan no tiene tope y no hay con qué multiplicar. */
export function topeDePreajuste(p: Preajuste, topePlan: number | undefined): number | null | undefined {
  if (p === 'auto') return null
  if (topePlan === undefined) return undefined
  return Math.round(topePlan * MULTIPLOS[p])
}

export function preajusteDe(topeActual: number | undefined, topePlan: number | undefined): PreajusteActual {
  if (topeActual === undefined) return 'auto'
  if (topePlan === undefined) return 'personalizado'
  for (const p of ['bajo', 'medio', 'alto'] as const) if (topeDePreajuste(p, topePlan) === topeActual) return p
  return 'personalizado'
}
