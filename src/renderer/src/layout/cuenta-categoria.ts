import { categoriaDeCuenta, type CategoriaCuenta } from '../../../shared/cuenta-categoria'

export type { CategoriaCuenta }

export function categoriaCuenta(plan: string | undefined, propia?: CategoriaCuenta): CategoriaCuenta {
  return categoriaDeCuenta(propia, plan)
}
