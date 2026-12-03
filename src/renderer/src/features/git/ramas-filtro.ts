import type { RepoPrs } from '../../../../shared/prs'
import { prDeRama } from './pr-rama'

/** Un repo grande puede tener miles de ramas remotas: se dibujan de a este tanto, las más recientes primero. */
export const RAMAS_DE_A = 50

/** Con más ramas que esto aparece el buscador. */
export const UMBRAL_BUSCADOR = 15

const normal = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Cada palabra de la búsqueda tiene que estar en el nombre o en el último commit, sin mayúsculas ni tildes. */
export function filtrarRamas<T extends { name: string; subject: string }>(lista: readonly T[], q: string): T[] {
  const palabras = normal(q).split(/\s+/).filter(Boolean)
  if (palabras.length === 0) return [...lista]
  return lista.filter((b) => {
    const texto = normal(`${b.name} ${b.subject}`)
    return palabras.every((p) => texto.includes(p))
  })
}

/** Las ramas que tienen un PR en el último snapshot de GitHub (el PR se busca por el nombre de la rama, sin el «origin/»). */
export const soloConPr = <T extends { name: string }>(lista: readonly T[], repos: readonly RepoPrs[]): T[] => lista.filter((b) => prDeRama([...repos], b.name) !== null)

/** Las que ya entraron en la rama base: lo marca el lado Rust (`marcar_mergeadas`). */
export const soloMergeadas = <T extends { merged: boolean }>(lista: readonly T[]): T[] => lista.filter((b) => b.merged)
