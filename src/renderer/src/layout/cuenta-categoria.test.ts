import { test } from 'node:test'
import assert from 'node:assert/strict'
import { categoriaCuenta } from './cuenta-categoria'

test('categoriaCuenta: Team y Enterprise son trabajo, sin importar mayúsculas ni espacios', () => {
  assert.equal(categoriaCuenta('Team'), 'TRABAJO')
  assert.equal(categoriaCuenta(' team '), 'TRABAJO')
  assert.equal(categoriaCuenta('Enterprise'), 'TRABAJO')
})

test('categoriaCuenta: el resto es personal', () => {
  assert.equal(categoriaCuenta('Pro'), 'PERSONAL')
  assert.equal(categoriaCuenta('Max'), 'PERSONAL')
  assert.equal(categoriaCuenta(undefined), 'PERSONAL')
})
