import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CHIME_SPEC, conVolumen } from './logic'

test('conVolumen escala el pico y no toca el resto', () => {
  const base = CHIME_SPEC.done
  assert.equal(conVolumen(base, 100).peak, base.peak)
  assert.equal(conVolumen(base, 50).peak, base.peak / 2)
  assert.equal(conVolumen(base, 0).peak, 0)
  assert.deepEqual(conVolumen(base, 30).notes, base.notes)
})

test('conVolumen acota lo que sale de rango', () => {
  const base = CHIME_SPEC.done
  assert.equal(conVolumen(base, 500).peak, base.peak)
  assert.equal(conVolumen(base, -5).peak, 0)
  assert.equal(conVolumen(base, Number.NaN).peak, base.peak)
})
