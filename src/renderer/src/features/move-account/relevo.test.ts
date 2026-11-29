import test from 'node:test'
import assert from 'node:assert/strict'
import { parseRelevo, textoRelevo, type RelevoOffer } from './relevo'

const base: RelevoOffer = { from: 'Ana', toId: 'b', toLabel: 'Beto', usedPct: 20, resetsAt: null, autoStart: true, text: 'seguí' }

test('textoRelevo sin reinicio', () => {
  assert.equal(textoRelevo(base, () => 'x'), 'Ana llegó al límite. Seguir en Beto (usó 20 %)')
})

test('textoRelevo con reinicio', () => {
  assert.equal(textoRelevo({ ...base, resetsAt: 5 }, (ms) => `a las ${ms}`), 'Ana llegó al límite. Seguir en Beto (usó 20 %, reinicia a las 5)')
})

test('textoRelevo redondea el porcentaje', () => {
  assert.match(textoRelevo({ ...base, usedPct: 19.6 }, () => ''), /usó 20 %/)
})

test('parseRelevo rechaza lo que no es una oferta', () => {
  for (const x of [null, undefined, 3, 'x', {}, { ...base, usedPct: '20' }, { ...base, usedPct: NaN }, { ...base, toId: '' }, { ...base, autoStart: 1 }, { ...base, resetsAt: 'a' }]) {
    assert.equal(parseRelevo(x), null)
  }
})

test('parseRelevo devuelve la oferta válida', () => {
  assert.deepEqual(parseRelevo(base), base)
  assert.deepEqual(parseRelevo({ ...base, resetsAt: 9 }), { ...base, resetsAt: 9 })
})
