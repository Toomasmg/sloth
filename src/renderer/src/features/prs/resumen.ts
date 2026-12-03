import type { PrRow } from '../../../../shared/prs'
import { mergeBlocker } from './model'

export type Grupo = 'atencion' | 'listos' | 'corriendo' | 'revision'

export function grupoDe(r: PrRow): Grupo | null {
  if (r.mergeable === 'conflict' || r.checks === 'fail' || r.review === 'changes') return 'atencion'
  if (r.checks === 'pending') return 'corriendo'
  if (!r.isDraft && mergeBlocker(r) === null) return 'listos'
  if (r.review === 'required') return 'revision'
  return null
}

export function resumen(prs: PrRow[]): Record<Grupo, number> {
  const out: Record<Grupo, number> = { atencion: 0, listos: 0, corriendo: 0, revision: 0 }
  for (const r of prs) {
    const g = grupoDe(r)
    if (g) out[g]++
  }
  return out
}

export function filtrarPorGrupo(prs: PrRow[], g: Grupo | null): PrRow[] {
  return g === null ? prs : prs.filter((r) => grupoDe(r) === g)
}

export function accionPrimaria(r: PrRow): 'resolver' | 'mergear' | null {
  if (r.mergeable === 'conflict') return 'resolver'
  return grupoDe(r) === 'listos' ? 'mergear' : null
}
