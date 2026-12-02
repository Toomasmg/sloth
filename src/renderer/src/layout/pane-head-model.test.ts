import { test } from 'node:test'
import assert from 'node:assert/strict'
import { colorTab, lineaCuenta, pildora, textoPermiso, tokensCorto } from './pane-head-model'

test('pildora: un permiso pendiente pesa más que el estado', () => {
  assert.deepEqual(pildora('working', 1), { texto: 'Te necesita', tono: 'waiting' })
  assert.deepEqual(pildora('waiting', 0), { texto: 'Te necesita', tono: 'waiting' })
  assert.deepEqual(pildora('working', 0), { texto: 'Trabajando', tono: 'working' })
  assert.deepEqual(pildora('done', 0), { texto: 'Listo', tono: 'done' })
})

test('pildora: sin estado visible devuelve null', () => {
  assert.equal(pildora('idle', 0), null)
  assert.equal(pildora('sleeping', 0), null)
  assert.equal(pildora(undefined, 0), null)
})

test('lineaCuenta', () => {
  assert.equal(lineaCuenta('Trabajo', 'Max 5x'), 'Trabajo · Max 5x')
  assert.equal(lineaCuenta('Trabajo', undefined), 'Trabajo')
  assert.equal(lineaCuenta('Trabajo', ''), 'Trabajo')
  assert.equal(lineaCuenta(undefined, 'Pro'), 'cuenta borrada')
})

test('textoPermiso', () => {
  assert.deepEqual(textoPermiso('npm test'), { texto: 'Pide permiso para correr', comando: 'npm test' })
  assert.deepEqual(textoPermiso('a  b   c'), { texto: 'Pide permiso para correr', comando: 'a b c' })
  assert.deepEqual(textoPermiso(''), { texto: 'Pide permiso', comando: null })
  assert.deepEqual(textoPermiso(undefined), { texto: 'Pide permiso', comando: null })
  assert.equal(textoPermiso('x'.repeat(100), 10).comando, `${'x'.repeat(9)}…`)
})

test('colorTab sigue el criterio de la píldora y suma idle', () => {
  assert.equal(colorTab('working', 1), 'waiting')
  assert.equal(colorTab('working', 0), 'working')
  assert.equal(colorTab('done', 0), 'done')
  assert.equal(colorTab('idle', 0), 'idle')
  assert.equal(colorTab(undefined, 0), 'idle')
})

test('tokensCorto', () => {
  assert.equal(tokensCorto(0), '0')
  assert.equal(tokensCorto(999), '999')
  assert.equal(tokensCorto(1200), '1,2k')
  assert.equal(tokensCorto(820_000), '820k')
  assert.equal(tokensCorto(3_600_000), '3,6M')
  assert.equal(tokensCorto(2_000_000), '2M')
})
