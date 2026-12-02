import { test } from 'node:test'
import assert from 'node:assert/strict'
import { comandoDe, elegirPedido, riesgoDe, siguiente, textoEtiquetaPendientes } from './cajon-core'

test('riesgoDe distingue lo destructivo', () => {
  assert.deepEqual(riesgoDe(null), { cls: 'ok', label: 'Riesgo bajo' })
  assert.deepEqual(riesgoDe('rm -rf'), { cls: 'danger', label: 'Destructivo' })
})

test('comandoDe según el tipo de pedido', () => {
  assert.equal(comandoDe('Bash', { command: 'npm test' }), 'npm test')
  assert.equal(comandoDe('Bash', {}), '')
  assert.equal(comandoDe('WebFetch', { url: 'https://a.dev' }), 'https://a.dev')
  assert.equal(comandoDe('WebSearch', { query: 'sloth' }), 'sloth')
  assert.equal(comandoDe('Edit', { file_path: 'a.ts' }), 'Editar a.ts')
  assert.equal(comandoDe('mcp__srv__hacer', {}), 'hacer')
})

test('elegirPedido cae al primero si el actual no está', () => {
  assert.equal(elegirPedido(['a', 'b', 'c'], 'b'), 1)
  assert.equal(elegirPedido(['a', 'b'], 'x'), 0)
  assert.equal(elegirPedido(['a', 'b'], null), 0)
  assert.equal(elegirPedido([], 'a'), 0)
})

test('siguiente da la vuelta en los dos sentidos', () => {
  assert.equal(siguiente(3, 2, 1), 0)
  assert.equal(siguiente(3, 0, -1), 2)
  assert.equal(siguiente(3, 1, 1), 2)
  assert.equal(siguiente(0, 0, 1), 0)
})

test('textoEtiquetaPendientes pluraliza', () => {
  assert.equal(textoEtiquetaPendientes(1), '1 pendiente')
  assert.equal(textoEtiquetaPendientes(3), '3 pendientes')
})
