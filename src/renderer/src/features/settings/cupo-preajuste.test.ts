import { test } from 'node:test'
import assert from 'node:assert/strict'
import { preajusteDe, topeDePreajuste } from './cupo-preajuste'

const PRO = 2_000_000

test('topeDePreajuste: automático borra, el resto multiplica el tope del plan', () => {
  assert.equal(topeDePreajuste('auto', PRO), null)
  assert.equal(topeDePreajuste('auto', undefined), null)
  assert.equal(topeDePreajuste('bajo', PRO), 1_000_000)
  assert.equal(topeDePreajuste('medio', PRO), 2_000_000)
  assert.equal(topeDePreajuste('alto', PRO), 4_000_000)
  assert.equal(topeDePreajuste('alto', undefined), undefined)
})

test('preajusteDe: sin tope propio es automático y un valor suelto es personalizado', () => {
  assert.equal(preajusteDe(undefined, PRO), 'auto')
  assert.equal(preajusteDe(undefined, undefined), 'auto')
  assert.equal(preajusteDe(1_000_000, PRO), 'bajo')
  assert.equal(preajusteDe(2_000_000, PRO), 'medio')
  assert.equal(preajusteDe(4_000_000, PRO), 'alto')
  assert.equal(preajusteDe(3_000_000, PRO), 'personalizado')
  assert.equal(preajusteDe(3_000_000, undefined), 'personalizado')
})

test('ida y vuelta: lo que arma cada preajuste se reconoce', () => {
  for (const p of ['bajo', 'medio', 'alto'] as const) {
    const tope = topeDePreajuste(p, 10_000_000)
    assert.equal(typeof tope, 'number')
    assert.equal(preajusteDe(tope as number, 10_000_000), p)
  }
})
