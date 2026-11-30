import { useSyncExternalStore } from 'react'
import type { CostoEspacio } from './model'
import { useUi, type UiCtx } from '../host'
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
    const nuevo = await leer()
    ultimaLectura = Date.now()
    // Mismo contenido: se conserva el objeto para no volver a renderizar cada chip.
    if (JSON.stringify(nuevo) !== JSON.stringify(costos)) {
      costos = nuevo
      oyentes.forEach((o) => o())
    }
  } catch {
    // Se queda con lo último que había: el gasto es informativo y el próximo ciclo reintenta.
    ultimaLectura = Date.now()
  } finally {
    leyendo = false
  }
}

export const ultimoCosto = (): Record<string, CostoEspacio> => costos

export const leerCosto = (ui: Pick<UiCtx, 'invoke'>): Promise<Record<string, CostoEspacio>> => ui.invoke<Record<string, CostoEspacio>>('feat:costo:por-espacio')

const suscribir = (o: () => void): (() => void) => {
  oyentes.add(o)
  return () => {
    oyentes.delete(o)
  }
}

export function useCosto(): Record<string, CostoEspacio> {
  const ui = useUi()
  const actual = useSyncExternalStore(suscribir, () => costos)
  useVisiblePolling(() => void refrescar(() => leerCosto(ui)), 60_000)
  return actual
}
