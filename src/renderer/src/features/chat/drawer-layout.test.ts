import test from 'node:test'
import assert from 'node:assert/strict'
import { drawerWidth, isNarrow, personasLabel, totalUnread, unreadLabel } from './drawer-layout'

test('drawerWidth: con y sin lista', () => {
  assert.equal(drawerWidth(true, 1600), 900)
  assert.equal(drawerWidth(false, 1600), 650)
})

test('drawerWidth: tope por ventana', () => {
  assert.equal(drawerWidth(false, 700), 650)
  assert.equal(drawerWidth(true, 700), 700)
  assert.equal(drawerWidth(false, 500), 500)
})

test('isNarrow: bajo 900', () => {
  assert.equal(isNarrow(899), true)
  assert.equal(isNarrow(900), false)
})

test('totalUnread: null y suma', () => {
  assert.equal(totalUnread(null), 0)
  assert.equal(totalUnread({ teams: [{ unread: 2 }, { unread: 1 }], threads: [{ unread: 4 }] }), 7)
  assert.equal(totalUnread({ teams: [], threads: [] }), 0)
})

test('unreadLabel', () => {
  assert.equal(unreadLabel(0), '')
  assert.equal(unreadLabel(1), '1 sin leer')
  assert.equal(unreadLabel(5), '5 sin leer')
})

test('personasLabel', () => {
  assert.equal(personasLabel(1), '1 persona')
  assert.equal(personasLabel(3), '3 personas')
})
