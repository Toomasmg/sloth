import { isLoginPane } from '../../../../shared/types'
import type { Workspace } from '../../../../shared/types'

export type EspacioGit = Pick<Workspace, 'id' | 'repoPath' | 'cwd'>

export const normRuta = (p: string): string => p.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase()

/**
 * De qué espacio es la vista git: el que la abrió desde su cajón; si no, el enfocado o el primer panel
 * abierto. Con `repoPath` (se pidió un repo puntual) va primero un espacio de ese repo.
 */
export function espacioGit(focused: string | null, openPanes: string[], workspaces: EspacioGit[], gitWsId: string | null, repoPath: string | null = null): string | null {
  const porId = (id: string | null): EspacioGit | undefined => (id && !isLoginPane(id) ? workspaces.find((w) => w.id === id) : undefined)
  const pedido = porId(gitWsId)
  if (pedido) return pedido.id
  const aLaVista = [focused, ...openPanes].map(porId).filter((w): w is EspacioGit => !!w)
  if (repoPath) {
    const buscado = normRuta(repoPath)
    const delRepo = [...aLaVista, ...workspaces].find((w) => normRuta(w.repoPath) === buscado || normRuta(w.cwd) === buscado)
    if (delRepo) return delRepo.id
  }
  return aLaVista[0]?.id ?? null
}

/**
 * El espacio de la página se fija al pedirla: un salto de foco (la paleta, un panel que abre Rust) no puede
 * cambiar de repo con un mensaje de commit o un borrador de PR a medio escribir. `previo` es el que se venía
 * mostrando; `mismoPedido` = nadie volvió a abrir la página desde entonces.
 */
export function espacioFijado(previo: string | null, mismoPedido: boolean, focused: string | null, openPanes: string[], workspaces: EspacioGit[], gitWsId: string | null, repoPath: string | null): string | null {
  if (mismoPedido && workspaces.some((w) => w.id === previo)) return previo
  // Con un repo pedido, entre varios espacios de ese repo se sigue con el que ya se veía.
  return espacioGit(repoPath && previo ? previo : focused, openPanes, workspaces, gitWsId, repoPath)
}
