import test from 'node:test'
import assert from 'node:assert/strict'
import { armar, leer } from './enlace'

const SID = '11111111-2222-3333-4444-555555555555'

test('enlace: ida y vuelta, con blancos alrededor y el prefijo en mayúsculas', () => {
  const e = armar('acc_1-B', SID)
  assert.equal(e, `sloth://historial/acc_1-B/${SID}`)
  assert.deepEqual(leer(`  ${e}\n`), { accountId: 'acc_1-B', sessionId: SID })
  assert.deepEqual(leer(`SLOTH://Historial/Acc/${SID}`), { accountId: 'Acc', sessionId: SID })
})

test('enlace: rechaza rutas, barras de más y vacíos', () => {
  const malos = [
    '',
    'sloth://historial/',
    `sloth://historial//${SID}`,
    'sloth://historial/acc/',
    `sloth://historial/../${SID}`,
    'sloth://historial/acc/..',
    `sloth://historial/acc/${SID}/`,
    `sloth://historial/acc/x/${SID}`,
    `sloth://historial/a\\b/${SID}`,
    `sloth://historial/${'a'.repeat(65)}/${SID}`,
    `https://historial/acc/${SID}`,
    `mirá sloth://historial/acc/${SID}`
  ]
  for (const t of malos) assert.equal(leer(t), null, t)
  assert.equal(armar('..', SID), null)
  assert.equal(armar('acc', 'no-uuid'), null)
})
