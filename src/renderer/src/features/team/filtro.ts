import type { Person } from './model'

export type FiltroEquipo = 'todas' | 'atender' | 'ci' | 'review'

const conCiFallando = (p: Person): number => p.prs.filter((r) => r.ci === 'fail').length
const esperanReview = (p: Person): number => p.prs.filter((r) => !r.isDraft && r.review === 'pending').length
const bloqueados = (p: Person): number => p.tickets.filter((t) => t.categoria === 'bloqueado').length

export function cosasParaAtender(p: Person): number {
  return conCiFallando(p) + esperanReview(p) + bloqueados(p)
}

export function filtrarPersonas(ps: Person[], f: FiltroEquipo): Person[] {
  if (f === 'atender') return ps.filter((p) => cosasParaAtender(p) > 0)
  if (f === 'ci') return ps.filter((p) => conCiFallando(p) > 0)
  if (f === 'review') return ps.filter((p) => esperanReview(p) > 0)
  return ps
}

export function contarFiltros(ps: Person[]): Record<FiltroEquipo, number> {
  return {
    todas: ps.length,
    atender: filtrarPersonas(ps, 'atender').length,
    ci: filtrarPersonas(ps, 'ci').length,
    review: filtrarPersonas(ps, 'review').length
  }
}

export function actividad(p: Person): string {
  const t = p.tickets.find((x) => x.categoria === 'en_curso')
  if (t) return `${t.id} ${t.titulo}`
  const r = p.prs.find((x) => !x.isDraft) ?? p.prs[0]
  return r ? `Rama ${r.branch}` : 'Sin actividad'
}
