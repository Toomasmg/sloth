/** Abrir el panel «Celular» desde la paleta o un aviso, o alternarlo desde la barra. Lo escucha el Global de «celular». */
const listeners = new Set<(alternar: boolean) => void>()
export const onOpenCelular = (cb: (alternar: boolean) => void): (() => void) => {
  listeners.add(cb)
  return () => listeners.delete(cb)
}
export const openCelular = (): void => listeners.forEach((l) => l(false))
export const toggleCelular = (): void => listeners.forEach((l) => l(true))
