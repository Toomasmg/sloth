const listeners = new Set<() => void>()
export const onCopiarDiagnostico = (cb: () => void): (() => void) => {
  listeners.add(cb)
  return () => listeners.delete(cb)
}
export const pedirCopiarDiagnostico = (): void => listeners.forEach((l) => l())

const abrir = new Set<() => void>()
export const onAbrirDiagnostico = (cb: () => void): (() => void) => {
  abrir.add(cb)
  return () => abrir.delete(cb)
}
export const pedirAbrirDiagnostico = (): void => abrir.forEach((l) => l())
