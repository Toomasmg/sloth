import type { DetailItem, SessionInfo, SessionRow } from './types'
import { matchesAll, wordsOf } from '../help/text'
import { fmtTok } from '../../format'

export type Range = 'hoy' | '7' | '30' | 'todo'
export const RANGES: { id: Range; name: string; maxDay: number }[] = [
  { id: 'hoy', name: 'Hoy', maxDay: 0 },
  { id: '7', name: '7 días', maxDay: 6 },
  { id: '30', name: '30 días', maxDay: 29 },
  { id: 'todo', name: 'Todo', maxDay: Infinity }
]

const DAY_MS = 86_400_000
const startOfDay = (ms: number): number => {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** 0 = hoy, 1 = ayer, … */
export const dayIndex = (ms: number, now = Date.now()): number => Math.round((startOfDay(now) - startOfDay(ms)) / DAY_MS)

export function dayLabel(ms: number, now = Date.now()): string {
  const i = dayIndex(ms, now)
  if (i === 0) return 'Hoy'
  if (i === 1) return 'Ayer'
  const s = new Date(ms).toLocaleDateString('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: new Date(ms).getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric'
  })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function grupoTiempo(ms: number, now: number): 'HOY' | 'AYER' | 'ANTES' {
  const i = dayIndex(ms, now)
  return i <= 0 ? 'HOY' : i === 1 ? 'AYER' : 'ANTES'
}

export const fmtTime = (ms: number): string => new Date(ms).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })

export function durLabel(start: number, end: number): string {
  const m = Math.max(1, Math.round((end - start) / 60_000))
  return m >= 60 ? (m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 60)} h`) : `${m} min`
}

export const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

/** Color estable por espacio (tokens del tema, nunca solo color: el nombre va al lado). */
const PALETTE = ['var(--accent)', 'var(--done)', 'var(--waiting)', 'var(--info)', 'var(--team)', 'var(--text-3)']
export function spaceColor(key: string): string {
  let h = 0
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0
  return PALETTE[h % PALETTE.length]
}

/** Texto plano para «Copiar resumen». */
export function plainSummary(s: SessionInfo): string {
  const head = `${s.title}\n${fmtDay(s.start)} · ${fmtTime(s.start)} · ${s.spaceName} · ${s.accountLabel}`
  return s.lastAnswer ? `${head}\n\n${s.lastAnswer}` : head
}

const fmtDay = (ms: number): string => new Date(ms).toLocaleDateString('es-AR')

export interface Filters {
  q: string
  space: string
  acc: string
  range: Range
  showHidden: boolean
}

/** Qué sesiones entran con los filtros (la búsqueda de texto es aparte: `textKeys`). */
export function filterRows(
  rows: SessionRow[],
  f: Filters,
  hidden: Set<string>,
  textKeys: Set<string>,
  now = Date.now()
): SessionRow[] {
  const words = wordsOf(f.q)
  const maxDay = RANGES.find((r) => r.id === f.range)?.maxDay ?? 29
  return rows.filter((r) => {
    if (f.acc !== 'todas' && r.accountId !== f.acc) return false
    if (f.space !== 'todos' && r.spaceKey !== f.space) return false
    if (dayIndex(r.start, now) > maxDay) return false
    const isHidden = hidden.has(r.key)
    if (isHidden && !f.showHidden) return false
    if (words.length === 0) return true
    if (textKeys.has(r.key)) return true
    return matchesAll([r.title, r.spaceName, r.accountLabel, r.branch, ...r.files.map((x) => x.path)].join(' '), words)
  })
}

/** Espacios que aparecen en la lista (para el filtro), con cuántas conversaciones tienen. */
export function spaceOptions(rows: SessionRow[], f: Pick<Filters, 'acc' | 'range' | 'showHidden'>, hidden: Set<string>, now = Date.now()) {
  const maxDay = RANGES.find((r) => r.id === f.range)?.maxDay ?? 29
  const map = new Map<string, { key: string; name: string; n: number; color: string }>()
  for (const r of rows) {
    if (f.acc !== 'todas' && r.accountId !== f.acc) continue
    if (dayIndex(r.start, now) > maxDay) continue
    if (hidden.has(r.key) && !f.showHidden) continue
    const cur = map.get(r.spaceKey) ?? { key: r.spaceKey, name: r.spaceName, n: 0, color: spaceColor(r.spaceKey) }
    cur.n++
    map.set(r.spaceKey, cur)
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'))
}

/** Clave para pedir/recordar el detalle de una fila. */
export const rowKey = (r: { accountId: string; sessionId: string }): string => `${r.accountId}:${r.sessionId}`

/**
 * La conversación de un enlace de Windows se ve aunque la dejen afuera el rango, el tope de la lista o que esté oculta.
 * Con filtros puestos por la persona, mandan los filtros.
 */
export function conEnlazada(visibles: SessionRow[], enlazada: SessionRow | undefined, conFiltros: boolean): SessionRow[] {
  if (!enlazada || conFiltros || visibles.some((r) => rowKey(r) === rowKey(enlazada))) return visibles
  return [...visibles, enlazada]
}

export function groupRows(rows: SessionRow[], pinned: Set<string>, now = Date.now()) {
  const pins = rows.filter((r) => pinned.has(r.key)).sort((a, b) => b.start - a.start)
  const rest = rows.filter((r) => !pinned.has(r.key)).sort((a, b) => b.start - a.start)
  const days: { label: string; n: number; items: SessionRow[] }[] = []
  for (const r of rest) {
    const label = grupoTiempo(r.start, now)
    const last = days[days.length - 1]
    if (last && last.label === label) {
      last.items.push(r)
      last.n++
    } else days.push({ label, n: 1, items: [r] })
  }
  return { pins, days }
}

/** Una fila de la lista del historial; la primera de cada grupo lleva su título. */
export interface FilaLista {
  row: SessionRow
  cabecera?: { label: string; n: number }
}

/** Los grupos de `groupRows` en una sola lista plana (para dibujarla con ventana virtual): fijadas primero, después los días. */
export function filasDeGrupos(g: ReturnType<typeof groupRows>): FilaLista[] {
  const out: FilaLista[] = []
  const grupo = (label: string, items: SessionRow[]): void => {
    items.forEach((row, i) => out.push(i === 0 ? { row, cabecera: { label, n: items.length } } : { row }))
  }
  grupo('Fijadas', g.pins)
  for (const d of g.days) grupo(d.label, d.items)
  return out
}

export function statusOf(r: SessionRow, livePermissionSpaces: Set<string>): 'perm' | 'ok' | 'int' {
  if (r.spaceId && livePermissionSpaces.has(r.spaceId)) return 'perm'
  return r.status
}

export const STATUS_LABEL = { perm: 'Esperando permiso', ok: 'Terminada', int: 'Interrumpida' } as const

export interface Resumen {
  sesiones: number
  tiempo: string
  completadas: number
  fijadas: number
  usoTotal: string
}

const SIN_DATO = '—'

const usoDe = (rows: readonly Pick<SessionRow, 'tokens'>[]): string => {
  const conDato = rows.flatMap((r) => (r.tokens === undefined ? [] : [r.tokens]))
  return conDato.length ? fmtTok(conDato.reduce((a, n) => a + n, 0)) : SIN_DATO
}

/** Suma de lo que duró cada sesión (de su primer a su último mensaje); «—» si no hay ninguna. */
export function tiempoConClaude(rows: readonly Pick<SessionRow, 'start' | 'end'>[]): string {
  const min = rows.reduce((a, r) => a + Math.max(0, Math.round((r.end - r.start) / 60_000)), 0)
  if (min <= 0) return SIN_DATO
  return min >= 60 ? (min % 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${Math.floor(min / 60)} h`) : `${min} min`
}

export function resumenDe(rows: SessionRow[], pinned: Set<string>, livePerm: Set<string>): Resumen {
  return {
    sesiones: rows.length,
    tiempo: tiempoConClaude(rows),
    completadas: rows.filter((r) => statusOf(r, livePerm) === 'ok').length,
    fijadas: rows.filter((r) => pinned.has(rowKey(r))).length,
    usoTotal: usoDe(rows)
  }
}

export function tilesDe(info: Pick<SessionInfo, 'files'>, row: Pick<SessionRow, 'start' | 'end' | 'branch' | 'tokens'>): { rotulo: string; valor: string }[] {
  const add = info.files.reduce((a, f) => a + f.add, 0)
  const del = info.files.reduce((a, f) => a + f.del, 0)
  return [
    { rotulo: 'Duración', valor: durLabel(row.start, row.end) },
    { rotulo: 'Uso', valor: usoDe([row]) },
    { rotulo: 'Cambios', valor: `+${add} −${del}` },
    { rotulo: 'Rama', valor: row.branch || '—' }
  ]
}

type Herramienta = Extract<DetailItem, { k: 'tool' }>

/** Solo hechos con hora en el transcript: no se narra lo que pasó entre medio. */
export function lineaDeTiempo(info: Pick<SessionInfo, 'items' | 'start' | 'end' | 'status'>): { ms: number; texto: string }[] {
  const primeros = (['read', 'edit', 'run'] as const)
    .flatMap((kind) => {
      const it = info.items.find((x): x is Herramienta => x.k === 'tool' && x.kind === kind && x.ts !== undefined)
      return it?.ts === undefined ? [] : [{ ms: it.ts, texto: it.title }]
    })
    .sort((a, b) => a.ms - b.ms)
  return [{ ms: info.start, texto: 'Empezó la sesión' }, ...primeros, { ms: info.end, texto: info.status === 'int' ? 'Se cortó' : 'Terminó' }]
}

export function comandosDe(items: DetailItem[], max = 5): string[] {
  const cmds = items.flatMap((it) => (it.k === 'tool' && it.kind === 'run' && it.cmd.trim() ? [it.cmd.trim()] : []))
  return [...new Set(cmds)].slice(0, max)
}
