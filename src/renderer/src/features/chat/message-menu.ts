export type MsgAction = 'reply' | 'copy' | 'edit' | 'delete'

export function menuActions(o: { mine: boolean; canAct: boolean; failed: boolean }): MsgAction[] {
  const out: MsgAction[] = []
  if (o.canAct) out.push('reply')
  out.push('copy')
  if (o.canAct && o.mine) out.push('edit')
  // Mientras dice «Enviando…» no se ofrece borrar: el envío ya salió y el mensaje llegaría igual a todos.
  if (o.mine && (o.canAct || o.failed)) out.push('delete')
  return out
}

export function menuSide(mine: boolean): 'left' | 'right' {
  return mine ? 'right' : 'left'
}

export const MENU_GAP = 4

/** Mide desde el botón ⋯ (no desde la burbuja, que queda 12 px más abajo) y elige el lado donde el menú entra; si no entra en ninguno, el de más lugar. */
export function menuPlacement(anchorTop: number, anchorBottom: number, viewTop: number, viewBottom: number, menuHeight: number): 'above' | 'below' {
  const room = menuHeight + MENU_GAP
  const above = anchorTop - viewTop
  const below = viewBottom - anchorBottom
  if (above >= room) return 'above'
  if (below >= room) return 'below'
  return below > above ? 'below' : 'above'
}
