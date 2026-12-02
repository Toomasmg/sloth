export type CategoriaCuenta = 'TRABAJO' | 'PERSONAL'

// No hay un campo de categoría por cuenta: se deduce del plan que escribió el usuario.
export function categoriaCuenta(plan: string | undefined): CategoriaCuenta {
  const p = plan?.trim().toLowerCase()
  return p === 'team' || p === 'enterprise' ? 'TRABAJO' : 'PERSONAL'
}
