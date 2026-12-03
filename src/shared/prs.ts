export type ChecksState = 'ok' | 'fail' | 'pending' | 'none'
export type ReviewState = 'approved' | 'changes' | 'required' | 'none'
export type Mergeable = 'yes' | 'conflict' | 'unknown'

/** Archivos en conflicto según el clon local, con el motivo de que la lista pueda venir vacía. */
export interface ConflictFilesResult {
  files: string[]
  motivo: 'conflicto' | 'limpio-local' | 'sin-clon' | 'no-se-pudo' | 'sin-conflicto'
}
export type MergeMethod = 'squash' | 'merge' | 'rebase'

export interface PrCheck {
  name: string
  url: string | null
}

export type CheckState = 'ok' | 'fail' | 'pending'

/** Un check del último commit, con cuánto tardó (null si todavía corre o GitHub no dio las dos fechas). */
export interface PrCheckDetail {
  name: string
  url: string | null
  state: CheckState
  durationMs: number | null
}

export interface PrRow {
  /** 'owner/name' */
  repo: string
  number: number
  title: string
  url: string
  author: string
  isDraft: boolean
  base: string
  head: string
  crossRepo: boolean
  /** En un PR de un fork, si el autor dejó que los mantenedores toquen su rama. */
  maintainerCanModify: boolean
  headSha: string
  updatedAt: string
  checks: ChecksState
  checkCounts: { ok: number; fail: number; pending: number }
  /** Hasta 5, con el link a cada check. */
  failing: PrCheck[]
  review: ReviewState
  reviewRequestedFromMe: boolean
  mine: boolean
  mergeable: Mergeable
  /** mergeStateStatus de GitHub (CLEAN, BLOCKED, BEHIND, DIRTY…). */
  mergeState: string
  additions: number
  deletions: number
  changedFiles: number
  /** Hasta 50, en el orden de GitHub. */
  checkList: PrCheckDetail[]
}

export interface RepoPrs {
  repo: string
  /** Carpetas de los espacios que apuntan a este repo. */
  repoPaths: string[]
  /** null si GitHub no la informó (o el dato viene de un caché viejo). */
  defaultBranch: string | null
  mergeMethods: MergeMethod[]
  prs: PrRow[]
  error: string | null
}

export type PrsProblem = 'no-gh' | 'no-login' | 'no-repos' | null

export interface PrsSnapshot {
  problem: PrsProblem
  login: string | null
  repos: RepoPrs[]
  /** ms del último refresco completo; 0 = nunca. */
  at: number
  refreshing: boolean
}

export interface PrTarget {
  repo: string
  number: number
}

export type OpenBranchMode = 'local' | 'copy'

export type OpenBranchResult =
  | { kind: 'opened'; id: string; created: boolean }
  | { kind: 'diverged'; branch: string; ahead: number; behind: number; copy: string }

export interface MergeOptions {
  /** Solo se manda en true si el usuario lo tildó. */
  deleteBranch?: boolean
}

// Misma lista que RAMAS_PROTEGIDAS de native/core/src/features/prs.rs: si cambia una, cambia la otra.
const PROTECTED_BRANCHES = new Set(['main', 'master', 'staging', 'develop', 'production', 'release'])

/** Por qué no se ofrece el rebase en GitHub de este PR, o null si se puede. */
export function rebaseBlocker(pr: PrRow, repo: Pick<RepoPrs, 'defaultBranch' | 'prs'>): string | null {
  if (pr.crossRepo) return pr.maintainerCanModify ? null : 'Es de un fork que no deja modificar su rama.'
  if (!repo.defaultBranch) return 'No sé cuál es la rama por defecto del repo: refrescá.'
  if (pr.head === repo.defaultBranch) return `${pr.head} es la rama por defecto del repo.`
  if (PROTECTED_BRANCHES.has(pr.head)) return `${pr.head} es una rama protegida.`
  if (repo.prs.some((p) => p.number !== pr.number && p.base === pr.head)) return `Otros PR salen de ${pr.head}.`
  return null
}

/** Por qué no se ofrece borrar la rama al mergear este PR, o null si se puede. Rust vuelve a decidirlo con lo que dice GitHub. */
export function deleteBranchBlocker(pr: PrRow, repo: Pick<RepoPrs, 'defaultBranch' | 'prs'>): string | null {
  if (pr.crossRepo) return 'El PR viene de un fork.'
  if (!repo.defaultBranch) return 'No sé cuál es la rama por defecto del repo: refrescá.'
  if (pr.head === repo.defaultBranch) return `${pr.head} es la rama por defecto del repo.`
  if (PROTECTED_BRANCHES.has(pr.head)) return `${pr.head} es una rama protegida.`
  if (repo.prs.some((p) => p.number !== pr.number && p.base === pr.head)) return `Otros PR salen de ${pr.head}.`
  return null
}
