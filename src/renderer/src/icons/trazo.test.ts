import { test } from 'node:test'
import assert from 'node:assert/strict'
import { trazoPorTamano } from './trazo'

test('los tamaños del diseño tienen su trazo', () => {
  assert.equal(trazoPorTamano(16), 1.8)
  assert.equal(trazoPorTamano(20), 1.6)
  assert.equal(trazoPorTamano(24), 1.5)
  assert.equal(trazoPorTamano(32), 1.4)
})

test('los tamaños intermedios usan el escalón que les toca', () => {
  assert.equal(trazoPorTamano(14), 1.8)
  assert.equal(trazoPorTamano(18), 1.6)
  assert.equal(trazoPorTamano(28), 1.4)
})
