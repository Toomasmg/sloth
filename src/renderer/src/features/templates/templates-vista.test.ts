import test from 'node:test'
import assert from 'node:assert/strict'
import { estadoLista, textoConteo, textoVacio } from './templates-vista'

test('estadoLista: cargando, vacía, sin resultados y ok', () => {
  assert.equal(estadoLista(false, 0, 0, ''), 'cargando')
  assert.equal(estadoLista(true, 0, 0, ''), 'vacia')
  assert.equal(estadoLista(true, 3, 0, 'x'), 'sin-resultados')
  assert.equal(estadoLista(true, 3, 3, ''), 'ok')
  assert.equal(estadoLista(true, 3, 3, 'x'), 'ok')
})

test('estadoLista: una búsqueda de solo espacios no cuenta', () => {
  assert.equal(estadoLista(true, 3, 0, '   '), 'ok')
})

test('textoVacio', () => {
  assert.equal(textoVacio('sin-resultados', '  abc '), 'Ninguna plantilla coincide con «abc».')
  assert.equal(textoVacio('vacia', ''), 'Todavía no hay plantillas. Creá una con «Nueva plantilla».')
  assert.equal(textoVacio('ok', 'x'), '')
  assert.equal(textoVacio('cargando', 'x'), '')
})

test('textoConteo singular y plural', () => {
  assert.equal(textoConteo(1, 0), '1 plantilla · 0 del equipo')
  assert.equal(textoConteo(3, 2), '3 plantillas · 2 del equipo')
})
