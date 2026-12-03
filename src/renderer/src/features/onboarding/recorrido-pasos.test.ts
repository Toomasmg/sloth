import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PASOS_RECORRIDO, acotarPaso, etiquetaBoton, siguientePaso } from './recorrido-pasos'

test('el recorrido tiene tres pasos con título y texto', () => {
  assert.equal(PASOS_RECORRIDO.length, 3)
  for (const p of PASOS_RECORRIDO) assert.ok(p.titulo && p.texto)
})

test('del paso 1 se pasa al 2 y del último no hay siguiente', () => {
  assert.equal(siguientePaso(1), 2)
  assert.equal(siguientePaso(2), 3)
  assert.equal(siguientePaso(3), null)
})

test('el último paso dice Empezar', () => {
  assert.equal(etiquetaBoton(1), 'Siguiente')
  assert.equal(etiquetaBoton(3), 'Empezar')
})

test('un paso fuera de rango se acota a 1..3', () => {
  assert.equal(acotarPaso(0), 1)
  assert.equal(acotarPaso(-4), 1)
  assert.equal(acotarPaso(9), 3)
  assert.equal(acotarPaso(Number.NaN), 1)
  assert.equal(siguientePaso(9), null)
  assert.equal(etiquetaBoton(9), 'Empezar')
})
