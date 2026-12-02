import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Person, TeamPr, TeamTicket } from './model'
import { actividad, contarFiltros, cosasParaAtender, filtrarPersonas } from './filtro'

const pr = (o: Partial<TeamPr> = {}): TeamPr => ({
  repo: 'o/r',
  number: 1,
  title: 't',
  login: 'ana',
  branch: 'b',
  isDraft: false,
  review: 'approved',
  ci: 'pass',
  checks: { pass: 1, fail: 0, running: 0 },
  url: 'https://github.com/o/r/pull/1',
  ...o
})
const ticket = (o: Partial<TeamTicket> = {}): TeamTicket => ({ id: 'A-1', titulo: 't', estado: 'x', estadoNombre: 'X', categoria: 'en_curso', ...o })
const persona = (key: string, o: Partial<Person> = {}): Person => ({ key, nombre: key, logins: [], enConector: false, tickets: [], prs: [], ...o })

const libre = persona('libre')
const conCi = persona('ci', { prs: [pr({ ci: 'fail' })] })
const conReview = persona('review', { prs: [pr({ review: 'pending' })] })
const conBloqueo = persona('bloqueo', { tickets: [ticket({ categoria: 'bloqueado' })] })
const todos = [libre, conCi, conReview, conBloqueo]

test('una persona sin nada no tiene cosas para atender', () => {
  assert.equal(cosasParaAtender(libre), 0)
})

test('suma CI fallando, review pendiente y tickets bloqueados', () => {
  const p = persona('x', { prs: [pr({ ci: 'fail', review: 'pending' }), pr({ ci: 'fail' })], tickets: [ticket({ categoria: 'bloqueado' }), ticket()] })
  assert.equal(cosasParaAtender(p), 4)
})

test('un PR en borrador no espera review', () => {
  assert.equal(cosasParaAtender(persona('x', { prs: [pr({ review: 'pending', isDraft: true })] })), 0)
})

test('todas no filtra', () => {
  assert.deepEqual(filtrarPersonas(todos, 'todas'), todos)
})

test('cada filtro deja a quien corresponde', () => {
  assert.deepEqual(filtrarPersonas(todos, 'ci'), [conCi])
  assert.deepEqual(filtrarPersonas(todos, 'review'), [conReview])
  assert.deepEqual(filtrarPersonas(todos, 'atender'), [conCi, conReview, conBloqueo])
})

test('cuenta personas por filtro', () => {
  assert.deepEqual(contarFiltros(todos), { todas: 4, atender: 3, ci: 1, review: 1 })
  assert.deepEqual(contarFiltros([]), { todas: 0, atender: 0, ci: 0, review: 0 })
})

test('la actividad prefiere el ticket en curso, después la rama, si no hay nada lo dice', () => {
  assert.equal(actividad(persona('x', { tickets: [ticket({ categoria: 'bloqueado' }), ticket({ id: 'B-2', titulo: 'Hacer' })] })), 'B-2 Hacer')
  assert.equal(actividad(persona('x', { prs: [pr({ isDraft: true, branch: 'a' }), pr({ branch: 'feat/x' })] })), 'Rama feat/x')
  assert.equal(actividad(libre), 'Sin actividad')
})
