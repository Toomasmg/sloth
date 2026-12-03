import type { PrsSnapshot } from '../../../../shared/prs'

// Misma regla que `login_valido` de native/core/src/features/prs.rs: no empieza ni termina con guion.
const LOGIN_GH = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/

export interface PrMio {
  repo: string
  number: number
  title: string
}

/** Mis PRs abiertos y sin borrador: sobre cuáles se le puede pedir review a alguien. */
export function misPrs(snap: Pick<PrsSnapshot, 'repos'> | null): PrMio[] {
  if (!snap) return []
  return snap.repos.flatMap((r) => r.prs.filter((p) => p.mine && !p.isDraft).map((p) => ({ repo: r.repo, number: p.number, title: p.title })))
}

/** El login de otra persona al que pedirle review o escribirle: el primero válido que no soy yo. null si no hay a quién. */
export function loginAjeno(logins: string[], yo: string | null): string | null {
  return logins.find((l) => LOGIN_GH.test(l) && l.toLowerCase() !== yo?.toLowerCase()) ?? null
}
