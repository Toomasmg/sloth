import { useSyncExternalStore } from 'react'

/** Si el panel «Espacios» está fijo al lado (no plegado ni como hoja). Lo escribe App; lo leen las Vistas. */
let alLado = false
const subs = new Set<() => void>()

export function setPanelAlLado(v: boolean): void {
  if (v === alLado) return
  alLado = v
  subs.forEach((f) => f())
}

const subscribe = (f: () => void): (() => void) => {
  subs.add(f)
  return () => {
    subs.delete(f)
  }
}

export const usePanelAlLado = (): boolean => useSyncExternalStore(subscribe, () => alLado)
