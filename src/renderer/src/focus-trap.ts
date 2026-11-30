export const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

/** A dónde va el foco con Tab / Shift+Tab dentro de un contenedor de `count` elementos; -1 si no hay nada que enfocar. */
export function nextFocusIndex(count: number, current: number, shift: boolean): number {
  if (count <= 0) return -1
  if (current < 0 || current >= count) return shift ? count - 1 : 0
  if (shift) return current === 0 ? count - 1 : current - 1
  return current === count - 1 ? 0 : current + 1
}

/**
 * Si algo que aparece solo (una terminal que terminó de conectar) puede llevarse el foco: cuando ya está adentro de
 * su propio panel, o cuando nadie lo tiene (`activo` es el body o nada) y su panel es el `primero` (el enfocado o,
 * si no hay, el primero visible). Así al abrir Sloth el foco va siempre al mismo panel, no al que conecta antes.
 */
export function focoLibrePara(
  activo: Element | null,
  body: Element | null,
  panel: Pick<Element, 'contains'> | null,
  primero: unknown,
): boolean {
  if (activo && panel?.contains(activo)) return true
  return (!activo || activo === body) && Boolean(panel) && panel === primero
}
