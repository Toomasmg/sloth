import type { PrRow, RepoPrs } from '../../../../shared/prs'
import { checksLabel, reviewLabel } from '../prs/model'

export function prDeRama(repos: RepoPrs[], head: string): PrRow | null {
  if (!head) return null
  for (const repo of repos) {
    const pr = repo.prs.find((r) => r.head === head && !r.crossRepo)
    if (pr) return pr
  }
  return null
}

export function resumenPr(r: PrRow): { checks: string; revision: string | null; conflicto: boolean } {
  return { checks: checksLabel(r), revision: reviewLabel(r.review), conflicto: r.mergeable === 'conflict' }
}
