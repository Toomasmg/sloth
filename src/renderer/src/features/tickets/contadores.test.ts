import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Estado, Ticket } from '../../../../shared/tickets'
import { columnasDe, contadores, esAltaPrioridad } from './contadores'

const estados: Estado[] = [
  { clave: 'todo', nombre: 'Por hacer', categoria: 'pendiente' },
  { clave: 'doing', nombre: 'En curso', categoria: 'en_curso' },
  { clave: 'blocked', nombre: 'Bloqueado', categoria: 'bloqueado' },
  { clave: 'qa', nombre: 'QA', categoria: 'revision' },
  { clave: 'done', nombre: 'Listo', categoria: 'hecho' }
]
const t = (id: string, estado?: string, fecha?: string): Ticket => ({ id, titulo: id, estado, fecha })
const AHORA = Date.parse('2026-12-02T12:00:00Z')

test('columnasDe reparte por categoría, deja los sin estado en Por hacer y suma bloqueado a En curso', () => {
  const cols = columnasDe([t('A-1', 'todo'), t('A-2', 'doing'), t('A-3', 'blocked'), t('A-4', 'qa'), t('A-5', 'done'), t('A-6')], estados)
  assert.deepEqual(cols.map((c) => [c.nombre, c.tickets.map((x) => x.id)]), [
    ['Por hacer', ['A-1', 'A-6']],
    ['En curso', ['A-2', 'A-3']],
    ['Revisión', ['A-4']],
    ['Hecho', ['A-5']]
  ])
})

test('contadores: en curso y hechos de los últimos 7 días', () => {
  const c = contadores([t('A-1', 'doing'), t('A-2', 'doing'), t('A-3', 'done', '2026-12-01T10:00:00Z'), t('A-4', 'done', '2026-11-20T10:00:00Z'), t('A-5', 'done'), t('A-6', 'qa')], [estados], AHORA)
  assert.equal(c.enCurso, 2)
  assert.equal(c.hechosSemana, 1)
})

test('contadores: una fecha futura o ilegible no cuenta como hecha esta semana', () => {
  const c = contadores([t('A-1', 'done', '2027-01-01T00:00:00Z'), t('A-2', 'done', 'ayer')], [estados], AHORA)
  assert.equal(c.hechosSemana, 0)
})

test('contadores: sin fecha de vencimiento ni horas en la lista devuelve null, no cero', () => {
  const c = contadores([], [estados], AHORA)
  assert.equal(c.vencenPronto, null)
  assert.equal(c.horasSemanaMin, null)
})

test('esAltaPrioridad: urgente y alta sí, media y baja no', () => {
  assert.equal(esAltaPrioridad(0), true)
  assert.equal(esAltaPrioridad(1), true)
  assert.equal(esAltaPrioridad(2), false)
  assert.equal(esAltaPrioridad(9), false)
})
