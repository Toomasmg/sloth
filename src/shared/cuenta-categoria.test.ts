import { test } from 'node:test'
import assert from 'node:assert/strict'
import { categoriaDeCuenta } from './cuenta-categoria'

test('categoriaDeCuenta: la etiqueta propia gana sobre el plan', () => {
  assert.equal(categoriaDeCuenta('PERSONAL', 'Team'), 'PERSONAL')
  assert.equal(categoriaDeCuenta('TRABAJO', 'Pro'), 'TRABAJO')
  assert.equal(categoriaDeCuenta('TRABAJO', undefined), 'TRABAJO')
})

test('categoriaDeCuenta: sin etiqueta, Team y Enterprise son trabajo sin importar mayúsculas ni espacios', () => {
  assert.equal(categoriaDeCuenta(undefined, 'Team'), 'TRABAJO')
  assert.equal(categoriaDeCuenta(undefined, ' enterprise '), 'TRABAJO')
})

test('categoriaDeCuenta: sin etiqueta ni plan de trabajo es personal', () => {
  assert.equal(categoriaDeCuenta(undefined, 'Max'), 'PERSONAL')
  assert.equal(categoriaDeCuenta(undefined, undefined), 'PERSONAL')
})
