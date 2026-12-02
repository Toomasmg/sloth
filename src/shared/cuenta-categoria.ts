import type { CategoriaCuenta } from './settings-model'

export type { CategoriaCuenta }

// La etiqueta propia gana; sin ella se deduce del plan que escribió el usuario.
export function categoriaDeCuenta(propia: CategoriaCuenta | undefined, plan: string | undefined): CategoriaCuenta {
  if (propia === 'TRABAJO' || propia === 'PERSONAL') return propia
  const p = plan?.trim().toLowerCase()
  return p === 'team' || p === 'enterprise' ? 'TRABAJO' : 'PERSONAL'
}
