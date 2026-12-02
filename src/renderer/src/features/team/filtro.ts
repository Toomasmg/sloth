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
  const r = p.prs.find((x) => !x.isDraft && x.branch) ?? p.prs.find((x) => x.branch)
  return r ? `Rama ${r.branch}` : 'Sin actividad'
}

export interface ReparticionEquipo {
  active: Person[]
  idle: Person[]
  conteos: Record<FiltroEquipo, number>
  mostrarFiltros: boolean
  nadiePendiente: boolean
}

const conTrabajo = (p: Person): boolean => p.prs.length > 0 || p.tickets.length > 0

/**
 * Los filtros miran a todos los que tienen trabajo, bots incluidos: son el mismo universo que cuentan los
 * totales del resumen. Sin filtro, los bots y los que no tienen nada van al final.
 */
export function repartirEquipo(people: Person[], f: FiltroEquipo): ReparticionEquipo {
  const universo = people.filter(conTrabajo)
  const humanos = universo.filter((p) => !p.isBot)
  const active = f === 'todas' ? humanos : filtrarPersonas(universo, f)
  const idle = f === 'todas' ? people.filter((p) => p.isBot || !conTrabajo(p)) : []
  return {
    active,
    idle,
    conteos: { ...contarFiltros(universo), todas: humanos.length },
    mostrarFiltros: universo.length > 0 || f !== 'todas',
    nadiePendiente: f !== 'todas' && active.length === 0
  }
}
