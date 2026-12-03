import test from 'node:test'
import assert from 'node:assert/strict'
import { optionsFor } from './options-model'

test('owner y admin administran el equipo', () => {
  for (const role of ['owner', 'admin'] as const) {
    assert.deepEqual(optionsFor({ kind: 'team', role, extras: true }), { manage: true, retention: 'edit', clear: true })
  }
})

test('member solo ve la retención', () => {
  assert.deepEqual(optionsFor({ kind: 'team', role: 'member', extras: true }), { manage: false, retention: 'view', clear: false })
})

test('DM: sin administrar ni retención; vaciar con extras', () => {
  assert.deepEqual(optionsFor({ kind: 'dm', extras: true }), { manage: false, retention: 'none', clear: true })
})

test('sin extras del servidor se oculta retención y vaciar', () => {
  const o = optionsFor({ kind: 'team', role: 'owner', extras: false })
  assert.equal(o.retention, 'none')
  assert.equal(o.clear, false)
  assert.equal(optionsFor({ kind: 'dm', extras: false }).clear, false)
})
