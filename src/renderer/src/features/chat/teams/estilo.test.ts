import assert from 'node:assert/strict'
import { test } from 'node:test'
import { TEAM_EMOJIS } from './estilo'

test('cada emoji de la rejilla cumple lo que exige main: uno solo y hasta 8 bytes', () => {
  const grafemas = new Intl.Segmenter('es', { granularity: 'grapheme' })
  for (const e of TEAM_EMOJIS) {
    assert.equal([...grafemas.segment(e)].length, 1, e)
    assert.ok(new TextEncoder().encode(e).length <= 8, e)
    assert.ok(!e.includes(String.fromCharCode(0x200d)), e)
  }
  assert.equal(new Set(TEAM_EMOJIS).size, TEAM_EMOJIS.length)
})
