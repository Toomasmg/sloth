import test from 'node:test'
import assert from 'node:assert/strict'
import { filasDeGrupos, groupRows } from './model'
import type { SessionRow } from './types'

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
      ['hoy1', { label: 'Hoy', n: 2 }],
      ['hoy2', null],
      ['ayer', { label: 'Ayer', n: 1 }]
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
