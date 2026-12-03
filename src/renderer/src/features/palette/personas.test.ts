import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ChatProfile, ChatSnapshot } from '../../../../shared/chat'
import { fuzzyFilter } from './fuzzy'
import { knownPeople } from './personas'

const p = (id: string, login: string, name?: string): ChatProfile => ({ id, login, name })
const snap = (auth: ChatSnapshot['auth']): ChatSnapshot => ({ auth, threads: [{ id: 't1', other: p('2', 'ana', 'Ana Paz'), unread: 0 }] }) as unknown as ChatSnapshot

test('junta los directos y los miembros conocidos, sin vos ni repetidos', () => {
  const gente = knownPeople(snap({ status: 'signedIn', me: p('1', 'yo') }), [p('1', 'yo'), p('2', 'ana'), p('3', 'beto')])
  assert.deepEqual(
    gente.map((g) => g.id),
    ['2', '3']
  )
  assert.equal(gente[0].name, 'Ana Paz')
})

test('sin sesión de chat no hay personas', () => {
  assert.deepEqual(knownPeople(null, [p('3', 'beto')]), [])
  assert.deepEqual(knownPeople(snap({ status: 'signedOut' }), [p('3', 'beto')]), [])
})

test('se encuentran por nombre o por login', () => {
  const items = knownPeople(snap({ status: 'signedIn', me: p('1', 'yo') }), []).map((g) => ({ title: g.name ?? g.login, subtitle: `@${g.login}` }))
  assert.equal(fuzzyFilter(items, 'paz').length, 1)
  assert.equal(fuzzyFilter(items, 'ana').length, 1)
  assert.equal(fuzzyFilter(items, 'zzz').length, 0)
})
