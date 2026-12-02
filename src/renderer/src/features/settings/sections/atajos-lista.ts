// Se siguen pudiendo usar desde el teclado; solo se sacan de la lista para cambiarlos.
export const OCULTOS_EN_MENU: readonly string[] = ['broadcast', 'dictado']

export function visibles<T extends { id: string }>(l: readonly T[]): T[] {
  return l.filter((a) => !OCULTOS_EN_MENU.includes(a.id))
}
