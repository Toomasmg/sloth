import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { PermissionRule } from '../../../../shared/permissions-core'
import { comandoDe, elegirPedido, etiquetaDe, filasDeReglas, riesgoDe, siguiente, textoEtiquetaPendientes, toolLabel } from './cajon-core'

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

test('etiquetaDe cubre los cinco tags', () => {
  assert.deepEqual(etiquetaDe('once'), { label: 'Permitido', cls: 'ok' })
  assert.deepEqual(etiquetaDe('always'), { label: 'Permitido siempre', cls: 'lila' })
  assert.deepEqual(etiquetaDe('rule'), { label: 'Regla', cls: 'lila' })
  assert.deepEqual(etiquetaDe('deny'), { label: 'Rechazado', cls: 'coral' })
  assert.deepEqual(etiquetaDe('terminal'), { label: 'Terminal', cls: 'muted' })
})

test('toolLabel saca el prefijo de MCP', () => {
  assert.equal(toolLabel('Bash'), 'Bash')
  assert.equal(toolLabel('mcp__srv__hacer'), 'hacer')
})

const regla = (id: string, createdAt: number, kind: PermissionRule['kind'] = 'cmd'): PermissionRule => ({
  id,
  workspaceId: 'w1',
  kind,
  tool: 'Bash',
  match: id,
  label: id,
  on: true,
  createdAt
})

test('filasDeReglas ordena por fecha desc y deja el chat al final', () => {
  const filas = filasDeReglas([regla('a', 1), regla('b', 3, 'net'), regla('c', 2)], { w1: { name: 'Uno' } }, true)
  assert.deepEqual(
    filas.map((f) => f.clave),
    ['b', 'c', 'a', 'chat-enviar']
  )
  assert.equal(filas[0].mono, false)
  assert.equal(filas[1].mono, true)
  assert.equal(filas[0].espacio, 'Uno')
  assert.deepEqual([filas[3].on, filas[3].origen, filas[3].espacio], [null, 'chat', 'Chat'])
})

test('filasDeReglas sin chat no suma y marca el espacio borrado', () => {
  const filas = filasDeReglas([regla('a', 1)], {}, false)
  assert.equal(filas.length, 1)
  assert.equal(filas[0].espacio, 'Espacio borrado')
})
