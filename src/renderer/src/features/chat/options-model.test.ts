import test from 'node:test'
import assert from 'node:assert/strict'
import { optionsFor } from './options-model'

test('owner y admin administran el equipo', () => {
  for (const role of ['owner', 'admin']) {
    assert.deepEqual(optionsFor({ kind: 'team', role, extras: true }), { invite: true, retention: 'edit', clear: true, leave: true, editPhoto: true })
  }
})

test('member solo ve la retención y puede salir', () => {
  assert.deepEqual(optionsFor({ kind: 'team', role: 'member', extras: true }), { invite: false, retention: 'view', clear: false, leave: true, editPhoto: false })
})

test('DM: sin invitar, retención ni salir; vaciar con extras', () => {
  assert.deepEqual(optionsFor({ kind: 'dm', extras: true }), { invite: false, retention: 'none', clear: true, leave: false, editPhoto: false })
})

test('sin extras del servidor se oculta retención y vaciar', () => {
  const o = optionsFor({ kind: 'team', role: 'owner', extras: false })
  assert.equal(o.retention, 'none')
  assert.equal(o.clear, false)
  assert.equal(optionsFor({ kind: 'dm', extras: false }).clear, false)
})
