/** Vistas abiertas, de abajo hacia arriba. Las registra `View` al montarse; el riel de navegación las lee. */
export interface ViewEntry {
  id: string
  /** Lo mismo que el botón de volver: si hay cambios sin guardar, pregunta antes. */
  request: () => void
  isDirty: () => boolean
  /** Con una operación en curso que no se puede dejar: no se navega. */
  isBusy?: () => boolean
  /** Se va a cerrar porque se navega a otro lado, no por su botón de volver ni por Esc. */
  onNavigate?: () => void
  /** La pidieron de nuevo estando tapada y quedó arriba. */
  onRaise?: () => void
}

let stack: ViewEntry[] = []
const subs = new Set<() => void>()
const emit = (): void => subs.forEach((f) => f())

export function pushView(entry: ViewEntry): () => void {
  stack = [...stack, entry]
  emit()
  return () => {
    stack = stack.filter((e) => e !== entry)
    emit()
  }
}

export const getViews = (): readonly ViewEntry[] => stack

export function subscribeViews(f: () => void): () => void {
  subs.add(f)
  return () => {
    subs.delete(f)
  }
}

/** Id de la Vista de arriba, o null si se ven los espacios. */
export const topViewId = (): string | null => stack[stack.length - 1]?.id ?? null

/**
 * Cierra todas las Vistas, de arriba hacia abajo. Si una tiene cambios sin guardar, le pide que
 * pregunte y para ahí: devuelve false y no se navega a ningún lado. Con una ocupada no cierra ninguna.
 * `salvo` es la del destino cuando ya está montada debajo: cerrarla y reabrirla la perdería al terminar la salida.
 */
export function closeAllViews(salvo?: string): boolean {
  const otras = stack.filter((e) => e.id !== salvo)
  if (otras.some((e) => e.isBusy?.())) return false
  for (const e of otras.reverse()) {
    if (e.isDirty()) {
      e.request()
      return false
    }
    e.onNavigate?.()
    e.request()
  }
  return true
}

/** Solo la Vista de arriba responde a Esc: las de abajo no se ven. */
export const isTopView = (entry: ViewEntry): boolean => stack[stack.length - 1] === entry

/** Cuántas Vistas tiene encima. Una que todavía no se registró es la que se está abriendo: ninguna. */
export function viewDepth(entry: ViewEntry): number {
  const i = stack.indexOf(entry)
  return i < 0 ? 0 : stack.length - 1 - i
}

/** Volver a pedir una página que ya está montada debajo de otra la trae arriba: si no, se abriría a ciegas. */
export function raiseView(id: string): void {
  const entry = stack.find((e) => e.id === id)
  if (!entry || isTopView(entry)) return
  stack = [...stack.filter((e) => e !== entry), entry]
  emit()
  entry.onRaise?.()
}
