import { test } from 'node:test'
import assert from 'node:assert/strict'
import { faseDeEstado, textoBusqueda } from './updates-estado'

test('textoBusqueda: un texto por fase y nada en reposo', () => {
  assert.equal(textoBusqueda('idle'), null)
  assert.equal(textoBusqueda('buscando'), 'Buscando actualizaciones…')
  assert.equal(textoBusqueda('nueva', '0.9.2'), 'Hay una versión nueva (0.9.2).')
  assert.equal(textoBusqueda('nueva'), 'Hay una versión nueva.')
  assert.equal(textoBusqueda('bajando', '0.9.2'), 'Descargando 0.9.2…')
  assert.equal(textoBusqueda('bajando'), 'Descargando…')
  assert.equal(textoBusqueda('al-dia'), 'Tenés la última versión.')
  assert.equal(textoBusqueda('error'), 'No se pudo buscar. Probá de nuevo.')
})

test('faseDeEstado: traduce el estado del updater', () => {
  assert.equal(faseDeEstado('checking'), 'buscando')
  assert.equal(faseDeEstado('available'), 'nueva')
  assert.equal(faseDeEstado('ready'), 'nueva')
  assert.equal(faseDeEstado('downloading'), 'bajando')
  assert.equal(faseDeEstado('error'), 'error')
  assert.equal(faseDeEstado('idle', true), 'al-dia')
  assert.equal(faseDeEstado('idle'), 'idle')
})
