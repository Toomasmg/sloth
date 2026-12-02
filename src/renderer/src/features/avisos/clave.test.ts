import { test } from 'node:test'
import assert from 'node:assert/strict'
import { claveAviso } from './clave'

test('claveAviso distingue por motivo y por archivo', () => {
  const base = { motivo: 'archivo bloqueado', archivo: 'a.json' }
  assert.equal(claveAviso(base), claveAviso({ ...base }))
  assert.notEqual(claveAviso(base), claveAviso({ ...base, motivo: 'versión futura' }))
  assert.notEqual(claveAviso(base), claveAviso({ ...base, archivo: 'b.json' }))
})
