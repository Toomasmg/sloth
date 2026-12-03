import test from 'node:test'
import assert from 'node:assert/strict'
import { origenEfectivo, ramasEnSegmentado } from './nuevo-espacio-origen'

const hay = (ids: string[]) => (id: string): boolean => ids.includes(id)

test('la pestaña ticket manda sobre la plantilla elegida', () => {
  assert.equal(origenEfectivo('ticket', 'a', hay(['a'])), 'ticket')
})

test('carpeta con plantilla existente es origen plantilla', () => {
  assert.equal(origenEfectivo('carpeta', 'a', hay(['a'])), 'plantilla')
})

test('carpeta en blanco o con plantilla borrada es origen carpeta', () => {
  assert.equal(origenEfectivo('carpeta', '', hay(['a'])), 'carpeta')
  assert.equal(origenEfectivo('carpeta', 'x', hay(['a'])), 'carpeta')
})

test('el segmentado sirve de 1 a 3 ramas', () => {
  assert.equal(ramasEnSegmentado([]), false)
  assert.equal(ramasEnSegmentado(['main']), true)
  assert.equal(ramasEnSegmentado(['main', 'staging', 'dev']), true)
  assert.equal(ramasEnSegmentado(['a', 'b', 'c', 'd']), false)
})
