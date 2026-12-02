import { capacidadesDe } from './proveedores'

interface CuentaEnlazable {
  id: string
  label: string
  shareSetup?: boolean
  proveedor?: unknown
}

// Las cuentas de otros agentes no tienen ~/.claude para enlazar: no cuentan ni como pendientes ni como enlazadas.
export function cuentasPorEnlazar<T extends CuentaEnlazable>(cuentas: readonly T[]): { pendientes: T[]; enlazables: number } {
  const enlazables = cuentas.filter((c) => capacidadesDe(c)?.setupCompartido === true)
  return { pendientes: enlazables.filter((c) => c.shareSetup === false), enlazables: enlazables.length }
}
