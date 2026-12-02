import { test } from 'node:test'
import assert from 'node:assert/strict'
import { etiquetaSugerida, textoSugerida } from './sugerida'

test('etiquetaSugerida toma la etiqueta de la respuesta y descarta lo que no sirve', () => {
  assert.equal(etiquetaSugerida({ id: 'a1', label: 'Trabajo' }), 'Trabajo')
  for (const mal of [null, undefined, 'x', {}, { label: 3 }, { label: '  ' }, { label: 'x'.repeat(81) }]) assert.equal(etiquetaSugerida(mal), null)
})

test('textoSugerida nombra la cuenta o vuelve al texto genérico', () => {
  assert.equal(textoSugerida('Trabajo'), 'Sugerida: Trabajo (con sesión y menos uso en 5 h)')
  assert.equal(textoSugerida(null), 'Sugerida (con sesión y menos uso en 5 h)')
})
