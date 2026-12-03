import test from 'node:test'
import assert from 'node:assert/strict'
import { comandosDe, conEnlazada, filasDeGrupos, groupRows, grupoTiempo, lineaDeTiempo, resumenDe, tiempoConClaude, tilesDe } from './model'
import type { DetailItem, SessionRow } from './types'

const DIA = 86_400_000
const AHORA = new Date(2026, 10, 30, 15, 0, 0).getTime()

const fila = (key: string, start: number): SessionRow => ({
  key,
  accountId: 'a',
  accountLabel: 'A',
  sessionId: key,
  cwd: '',
  spaceId: null,
  spaceKey: 'k',
  spaceName: 'Espacio',
  branch: '',
  title: key,
  start,
  end: start,
  messages: 1,
  tools: 0,
  files: [],
  status: 'ok'
})

test('conEnlazada: suma la del enlace una sola vez y los filtros de la persona la pueden sacar', () => {
  const vieja = { ...fila('s1', AHORA - 90 * DIA), key: 'a:s1' }
  const otra = fila('s2', AHORA)
  assert.deepEqual(conEnlazada([otra], vieja, false), [otra, vieja])
  assert.deepEqual(conEnlazada([otra, vieja], vieja, false), [otra, vieja])
  assert.deepEqual(conEnlazada([otra], vieja, true), [otra])
  assert.deepEqual(conEnlazada([otra], undefined, false), [otra])
})

test('filasDeGrupos: sin filas, lista vacía', () => {
  assert.deepEqual(filasDeGrupos(groupRows([], new Set(), AHORA)), [])
})

test('filasDeGrupos: fijadas primero y el título solo en la primera de cada grupo', () => {
  const rows = [fila('hoy1', AHORA - 1000), fila('hoy2', AHORA - 2000), fila('ayer', AHORA - DIA), fila('fija', AHORA - 3 * DIA)]
  const filas = filasDeGrupos(groupRows(rows, new Set(['fija']), AHORA))
  assert.deepEqual(
    filas.map((f) => [f.row.key, f.cabecera ?? null]),
    [
      ['fija', { label: 'Fijadas', n: 1 }],
      ['hoy1', { label: 'HOY', n: 2 }],
      ['hoy2', null],
      ['ayer', { label: 'AYER', n: 1 }]
    ]
  )
})

test('filasDeGrupos: mantiene todas las filas y en el orden de los grupos', () => {
  const rows = Array.from({ length: 500 }, (_, i) => fila(`s${i}`, AHORA - i * 3_600_000))
  const g = groupRows(rows, new Set(['s7', 's300']), AHORA)
  const filas = filasDeGrupos(g)
  assert.equal(filas.length, 500)
  assert.deepEqual(
    filas.map((f) => f.row.key),
    [...g.pins, ...g.days.flatMap((d) => d.items)].map((r) => r.key)
  )
  assert.equal(filas.filter((f) => f.cabecera).length, 1 + g.days.length)
})

test('resumenDe: sin filas, todo en cero', () => {
  assert.deepEqual(resumenDe([], new Set(), new Set()), { sesiones: 0, tiempo: '—', completadas: 0, fijadas: 0, usoTotal: '—' })
})

test('resumenDe: cuenta fijadas y no cuenta como completada la interrumpida ni la que espera permiso', () => {
  const rows = [fila('a', AHORA), { ...fila('b', AHORA), status: 'int' as const }, { ...fila('c', AHORA), spaceId: 'w1' }]
  const r = resumenDe(rows, new Set(['a:a']), new Set(['w1']))
  assert.equal(r.sesiones, 3)
  assert.equal(r.completadas, 1)
  assert.equal(r.fijadas, 1)
})

test('tilesDe: sin rama muestra «—» y sin archivos cambios en cero', () => {
  const t = tilesDe({ files: [] }, fila('a', AHORA))
  assert.deepEqual(t.map((x) => x.valor), ['1 min', '—', '+0 −0', '—'])
})

test('tilesDe: suma lo agregado y lo borrado de los archivos', () => {
  const files = [{ path: 'x', add: 3, del: 1 }, { path: 'y', add: 2, del: 4 }]
  const t = tilesDe({ files }, { ...fila('a', AHORA), branch: 'feat/x', end: AHORA + 5 * 60_000 })
  assert.deepEqual(t.map((x) => x.valor), ['5 min', '—', '+5 −5', 'feat/x'])
})

test('tiempoConClaude suma las duraciones y dice «—» sin sesiones', () => {
  const m = (min: number): { start: number; end: number } => ({ start: 0, end: min * 60_000 })
  assert.equal(tiempoConClaude([]), '—')
  assert.equal(tiempoConClaude([m(20), m(25)]), '45 min')
  assert.equal(tiempoConClaude([m(90), m(30)]), '2 h')
  assert.equal(tiempoConClaude([m(90)]), '1 h 30 min')
})

test('el uso suma solo las sesiones con dato y dice «—» si ninguna lo tiene', () => {
  const uso = (rows: SessionRow[]): string => resumenDe(rows, new Set(), new Set()).usoTotal
  assert.equal(uso([fila('a', AHORA)]), '—')
  assert.equal(uso([{ ...fila('a', AHORA), tokens: 900 }, { ...fila('b', AHORA), tokens: 1300 }, fila('c', AHORA)]), '2k')
  assert.equal(tilesDe({ files: [] }, { ...fila('a', AHORA), tokens: 0 })[1].valor, '0')
})

test('grupoTiempo corta en la medianoche local', () => {
  const medianoche = new Date(2026, 10, 30, 0, 0, 0).getTime()
  assert.equal(grupoTiempo(medianoche, AHORA), 'HOY')
  assert.equal(grupoTiempo(medianoche - 1, AHORA), 'AYER')
  assert.equal(grupoTiempo(medianoche - DIA, AHORA), 'AYER')
  assert.equal(grupoTiempo(medianoche - DIA - 1, AHORA), 'ANTES')
})

const herramienta = (kind: 'read' | 'edit' | 'run', title: string, cmd = '', ts?: number): DetailItem => ({ k: 'tool', kind, title, cmd, meta: '', err: false, lines: [], ts })

test('lineaDeTiempo: sin horas en las herramientas quedan solo el inicio y el fin', () => {
  const t = lineaDeTiempo({ items: [herramienta('read', 'Leyó a'), herramienta('run', 'Ejecutó b')], start: 10, end: 20, status: 'ok' })
  assert.deepEqual(t, [{ ms: 10, texto: 'Empezó la sesión' }, { ms: 20, texto: 'Terminó' }])
})

test('lineaDeTiempo: la primera lectura, edición y ejecución en orden de hora, y la interrumpida se cortó', () => {
  const items = [herramienta('run', 'Ejecutó tests', 'npm test', 12), herramienta('read', 'Leyó a', '', 14), herramienta('read', 'Leyó b', '', 15), herramienta('edit', 'Editó a', '', 16)]
  const t = lineaDeTiempo({ items, start: 10, end: 20, status: 'int' })
  assert.deepEqual(t.map((x) => x.texto), ['Empezó la sesión', 'Ejecutó tests', 'Leyó a', 'Editó a', 'Se cortó'])
})

test('comandosDe: sin vacíos ni repetidos y con tope', () => {
  const items = [herramienta('run', 'a', 'ls'), herramienta('run', 'b', '  '), herramienta('read', 'c', 'no'), herramienta('run', 'd', 'ls'), herramienta('run', 'e', 'npm test'), herramienta('run', 'f', 'git status')]
  assert.deepEqual(comandosDe(items), ['ls', 'npm test', 'git status'])
  assert.deepEqual(comandosDe(items, 2), ['ls', 'npm test'])
})
