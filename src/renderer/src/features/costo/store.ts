import { useSyncExternalStore } from 'react'
import type { CostoEspacio } from './model'
import { useUi } from '../host'
import { useVisiblePolling } from '../../visibility'

const MIN_ENTRE_LECTURAS_MS = 15_000
const vacio: Record<string, CostoEspacio> = {}

let costos = vacio
let leyendo = false
let ultimaLectura = 0
const oyentes = new Set<() => void>()

// Todos los consumidores (un chip por panel y el sidebar) comparten una sola lectura.
export async function refrescar(leer: () => Promise<Record<string, CostoEspacio>>): Promise<void> {
  if (leyendo || Date.now() - ultimaLectura < MIN_ENTRE_LECTURAS_MS) return
  leyendo = true
  try {
    costos = await leer()
    ultimaLectura = Date.now()
    oyentes.forEach((o) => o())
  } catch {
    // Se queda con lo último que había: el gasto es informativo y el próximo ciclo reintenta.
    ultimaLectura = Date.now()
  } finally {
    leyendo = false
  }
}

export const ultimoCosto = (): Record<string, CostoEspacio> => costos

const suscribir = (o: () => void): (() => void) => {
  oyentes.add(o)
  return () => {
    oyentes.delete(o)
  }
}

export function useCosto(): Record<string, CostoEspacio> {
  const ui = useUi()
  const actual = useSyncExternalStore(suscribir, () => costos)
  useVisiblePolling(() => void refrescar(() => ui.invoke<Record<string, CostoEspacio>>('feat:costo:por-espacio')), 60_000)
  return actual
}
