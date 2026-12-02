import { test } from 'node:test'
import assert from 'node:assert/strict'
import { aplicaMinutos, hace } from './tiempo'

test('aplicaMinutos suma y no baja de cero', () => {
  assert.equal(aplicaMinutos(null, 30), 30)
  assert.equal(aplicaMinutos(20, -30), 0)
  assert.equal(aplicaMinutos(90, -30), 60)
})

test('hace formatea el tiempo transcurrido', () => {
  const ahora = 10_000_000_000
  assert.equal(hace(ahora - 30_000, ahora), 'hace un momento')
  assert.equal(hace(ahora - 5 * 60_000, ahora), 'hace 5 min')
  assert.equal(hace(ahora - 3 * 3_600_000, ahora), 'hace 3 h')
  assert.equal(hace(ahora - 4 * 86_400_000, ahora), 'hace 4 d')
})
