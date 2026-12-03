import type { PrRow, PrsSnapshot, RepoPrs } from '../../../../shared/prs'
import type { LocalBranch } from '../git/util'
import { prDeRama } from '../git/pr-rama'
import { normRuta } from './espacio-git'
import type { EspacioGit } from './espacio-git'

/** Las mismas ramas largas que `marcar_mergeadas` (git_ops.rs): nunca se ofrecen para limpiar. */
export const esRamaLarga = (nombre: string): boolean => ['main', 'master', 'staging', 'develop'].includes(nombre)

/**
 * El repo de GitHub del espacio dentro del snapshot: otra carpeta puede tener una rama con el mismo
 * nombre y su PR no es el de acá. null = no hay dato de este repo.
 */
export function reposDelEspacio(snap: PrsSnapshot | null, ws: Omit<EspacioGit, 'id'> | undefined): RepoPrs[] | null {
  if (!snap || snap.problem || !ws) return null
  const rutas = [ws.repoPath, ws.cwd].map(normRuta)
  const propios = snap.repos.filter((r) => r.repoPaths.some((p) => rutas.includes(normRuta(p))))
  // Un repo con error y sin PRs no dice que no haya: no se sabe.
  return propios.length === 0 || propios.every((r) => r.error && r.prs.length === 0) ? null : propios
}

export interface ResumenRamas {
  conPr: number | null
  prError: number | null
  porBajar: number
  mergeadas: number
}

export function resumenRamas(locals: LocalBranch[], repos: RepoPrs[] | null): ResumenRamas {
  const prs = repos ? locals.map((b) => prDeRama(repos, b.name)).filter((p): p is PrRow => !!p) : null
  return {
    conPr: prs ? prs.length : null,
    prError: prs ? prs.filter((p) => p.checks === 'fail').length : null,
    porBajar: locals.filter((b) => b.behind > 0).length,
    mergeadas: locals.filter((b) => b.merged && !b.current && !esRamaLarga(b.name)).length
  }
}

export function estadoPr(p: PrRow): { texto: string; tono: 'ok' | 'info' | 'warn' | 'err' } {
  if (p.checks === 'fail') return { texto: 'con error', tono: 'err' }
  if (p.isDraft) return { texto: 'borrador', tono: 'info' }
  if (p.review === 'changes') return { texto: 'pide cambios', tono: 'warn' }
  if (p.checks === 'pending') return { texto: 'checks pendientes', tono: 'warn' }
  if (p.review === 'approved') return { texto: 'aprobado', tono: 'ok' }
  return { texto: 'abierto', tono: 'info' }
}

/** El PR de la rama del espacio, buscado solo en su repo. Ante la duda, ninguno. */
export function prDelEspacio(snap: PrsSnapshot | null, ws: Omit<EspacioGit, 'id'> | undefined, rama: string): PrRow | null {
  const repos = reposDelEspacio(snap, ws)
  return repos ? prDeRama(repos, rama) : null
}

interface RepoConRutas {
  id: string
  mainPath: string
  rows: readonly { path: string }[]
}

/** Id del repo al que pertenece una carpeta (la copia principal o una rama aparte). */
export function idDeRepo(repos: readonly RepoConRutas[], path: string): string | undefined {
  const buscada = normRuta(path)
  return repos.find((r) => normRuta(r.mainPath) === buscada || r.rows.some((x) => normRuta(x.path) === buscada))?.id
}

/**
 * Los repos que abarca «Limpiar»: el del filtro, o todos. Si se pidió un repo puntual y no aparece en el
 * escaneo, ninguno: «todos» preseleccionaría carpetas ajenas.
 */
export function reposEnAlcance<T extends RepoConRutas>(repos: readonly T[], filtro: string, repoPath: string | null): T[] {
  if (filtro !== 'todos') return repos.filter((r) => r.id === filtro)
  return repoPath && !idDeRepo(repos, repoPath) ? [] : [...repos]
}
