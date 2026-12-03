import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ChatProfile } from '../../../../shared/chat'
import { createMembersCache } from './members-cache'

const ana: ChatProfile = { id: '1', login: 'ana' }

test('no repite la consulta: ni mientras viaja ni mientras la cantidad es la misma', async () => {
  let calls = 0
  const cache = createMembersCache(async () => {
    calls++
    return [ana]
  })
  await Promise.all([cache.get('t', 2), cache.get('t', 2)])
  await cache.get('t', 2)
  assert.equal(calls, 1)
  assert.equal(cache.has('t', 2), true)
  await cache.get('t', 3)
  assert.equal(calls, 2)
})

test('lo que falla no queda guardado', async () => {
  let calls = 0
  const cache = createMembersCache(async () => {
    if (++calls === 1) throw new Error('sin red')
    return [ana]
  })
  await assert.rejects(cache.get('t', 2), /sin red/)
  assert.deepEqual(await cache.get('t', 2), [ana])
})

test('lo que vuelve después de vaciar no entra', async () => {
  const cache = createMembersCache(async () => [ana])
  const flying = cache.get('t', 2)
  cache.clear()
  await flying
  assert.deepEqual(cache.peek('t'), [])
})
