import { test } from 'node:test'
import assert from 'node:assert/strict'
import { terminalesActivas } from './status-model'

test('terminalesActivas pluraliza según la cantidad', () => {
  assert.equal(terminalesActivas(0), '0 terminales activas')
  assert.equal(terminalesActivas(1), '1 terminal activa')
  assert.equal(terminalesActivas(2), '2 terminales activas')
})
