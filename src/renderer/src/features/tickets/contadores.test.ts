import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Estado, Ticket } from '../../../../shared/tickets'
import { columnasDe, contadores, enPestana, esAltaPrioridad, fechaVence, pestanasDe, textoVence } from './contadores'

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

test('contadores: vencen pronto cuenta lo vencido y los próximos 3 días, sin lo hecho', () => {
  const con = (id: string, vence: string, estado = 'doing'): Ticket => ({ id, titulo: id, estado, vence })
  const c = contadores([con('A-1', '2026-11-30'), con('A-2', '2026-12-05'), con('A-3', '2026-12-06'), con('A-4', '2026-12-02', 'done')], [estados], AHORA)
  assert.equal(c.vencenPronto, 2)
})

test('contadores: las horas de la semana se suman solo de los tickets que las traen', () => {
  const c = contadores([{ id: 'A-1', titulo: 'a', minutosSemana: 90 }, { id: 'A-2', titulo: 'b' }, { id: 'A-3', titulo: 'c', minutosSemana: 0 }], [estados], AHORA)
  assert.equal(c.horasSemanaMin, 90)
})

test('textoVence: hoy, mañana, vencida y más adelante', () => {
  assert.equal(textoVence('2026-12-02', AHORA), 'Vence hoy')
  assert.equal(textoVence('2026-12-03', AHORA), 'Vence mañana')
  assert.equal(textoVence('2026-11-28', AHORA), 'Venció el 28/11')
  assert.equal(textoVence('2026-12-20', AHORA), 'Vence el 20/12')
})

test('pestanasDe: «Todos» suma todo y «Sin asignar» desaparece en cero', () => {
  assert.deepEqual(pestanasDe(['mios', 'equipo', 'mios']).map((p) => [p.id, p.n]), [['mios', 2], ['equipo', 1], ['todos', 3]])
  assert.deepEqual(pestanasDe(['sin', 'mios']).map((p) => [p.id, p.n]), [['mios', 1], ['equipo', 0], ['todos', 2], ['sin', 1]])
  assert.deepEqual(pestanasDe([]).map((p) => p.id), ['mios', 'equipo', 'todos'])
})

test('enPestana: «Todos» deja pasar cualquiera y las demás solo lo suyo', () => {
  assert.equal(enPestana('todos', 'sin'), true)
  assert.equal(enPestana('mios', 'mios'), true)
  assert.equal(enPestana('mios', 'equipo'), false)
})

test('fechaVence: sin repetir «Vence» y marcando lo vencido', () => {
  assert.equal(fechaVence('2026-12-02', AHORA), 'Hoy')
  assert.equal(fechaVence('2026-12-03', AHORA), 'Mañana')
  assert.equal(fechaVence('2026-11-28', AHORA), '28/11 (vencido)')
  assert.equal(fechaVence('2026-12-20', AHORA), '20/12')
})

test('columnasDe no pierde un ticket con una categoría que no se reconoce', () => {
  const raros = [{ clave: 'x', nombre: 'Otro', categoria: 'curso' }] as unknown as Estado[]
  assert.deepEqual(columnasDe([t('A-1', 'x')], raros)[0]!.tickets.map((x) => x.id), ['A-1'])
})
