import test from 'node:test'
import assert from 'node:assert/strict'
import { menuActions, menuPlacement, menuSide } from './message-menu'

test('un mensaje ajeno se responde y se copia', () => {
  assert.deepEqual(menuActions({ mine: false, canAct: true, failed: false }), ['reply', 'copy'])
})

test('un mensaje propio suma editar y eliminar', () => {
  assert.deepEqual(menuActions({ mine: true, canAct: true, failed: false }), ['reply', 'copy', 'edit', 'delete'])
})

test('un propio que no se envió solo se copia o se elimina', () => {
  assert.deepEqual(menuActions({ mine: true, canAct: false, failed: true }), ['copy', 'delete'])
})

test('sin poder actuar, uno ajeno solo se copia', () => {
  assert.deepEqual(menuActions({ mine: false, canAct: false, failed: false }), ['copy'])
})

test('un propio enviándose no se puede eliminar', () => {
  assert.deepEqual(menuActions({ mine: true, canAct: false, failed: false }), ['copy'])
})

test('los propios abren a la derecha y los ajenos a la izquierda', () => {
  assert.equal(menuSide(true), 'right')
  assert.equal(menuSide(false), 'left')
})

test('si arriba no entra el menú, va abajo', () => {
  assert.equal(menuPlacement(200, 0, 120), 'above')
  assert.equal(menuPlacement(60, 0, 120), 'below')
})
