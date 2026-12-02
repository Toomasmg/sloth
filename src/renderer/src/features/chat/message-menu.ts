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

/** Si arriba de la burbuja no entra el menú dentro del área visible, va abajo. */
export function menuPlacement(bubbleTop: number, viewTop: number, menuHeight: number): 'above' | 'below' {
  return bubbleTop - menuHeight < viewTop ? 'below' : 'above'
}
