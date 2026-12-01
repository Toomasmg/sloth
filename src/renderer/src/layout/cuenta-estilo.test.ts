import { test } from 'node:test'
import assert from 'node:assert/strict'
import { estiloCuenta, inicial } from './cuenta-estilo'

test('un hex válido pasa tal cual', () => {
  assert.deepEqual(estiloCuenta('#3b82f6'), { '--acc': '#3b82f6' })
  assert.deepEqual(estiloCuenta('#B07D10'), { '--acc': '#B07D10' })
})

test('hex inválido o ausente cae al acento', () => {
  for (const malo of [undefined, '', 'red', '#fff', '#12345g', 'url(x)', '#3b82f6;x']) {
    assert.deepEqual(estiloCuenta(malo), { '--acc': 'var(--accent)' })
  }
})

test('la inicial es la primera letra en mayúscula, o ? si no hay nombre', () => {
  assert.equal(inicial('trabajo'), 'T')
  assert.equal(inicial('  ñandú'), 'Ñ')
  assert.equal(inicial(''), '?')
  assert.equal(inicial('   '), '?')
})
