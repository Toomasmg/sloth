import { test } from 'node:test'
import assert from 'node:assert/strict'
import { visibles } from './atajos-lista'

test('visibles quita Enviar a varios y conserva el resto en orden', () => {
  const l = [{ id: 'palette' }, { id: 'dictado' }, { id: 'new' }, { id: 'broadcast' }, { id: 'help' }]
  assert.deepEqual(visibles(l).map((a) => a.id), ['palette', 'dictado', 'new', 'help'])
})

test('visibles no muta la entrada', () => {
  const l = [{ id: 'broadcast' }, { id: 'new' }]
  visibles(l)
  assert.equal(l.length, 2)
})
