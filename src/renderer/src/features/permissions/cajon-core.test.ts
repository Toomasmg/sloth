import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { PermissionRule } from '../../../../shared/permissions-core'
import {
  MAX_DETALLE,
  comandoDe,
  detalleDe,
  esUrgente,
  etiquetaDe,
  filasDeReglas,
  riesgoDe,
  seleccionar,
  segundosRestantes,
  siguiente,
  siguienteTrasResponder,
  textoEtiquetaPendientes,
  toolLabel
} from './cajon-core'
import type { DecisionEntry } from '../../../../shared/permissions-core'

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

test('seleccionar toma el primero solo si no hay elección', () => {
  assert.deepEqual(seleccionar(['a', 'b', 'c'], 'b'), { idx: 1, perdido: false })
  assert.deepEqual(seleccionar(['a', 'b'], null), { idx: 0, perdido: false })
  assert.deepEqual(seleccionar([], 'a'), { idx: -1, perdido: false })
})

test('seleccionar no salta a otro pedido si el elegido desapareció', () => {
  assert.deepEqual(seleccionar(['b', 'c'], 'a'), { idx: -1, perdido: true })
  assert.deepEqual(seleccionar(['b', 'c'], 'a', { de: 'x', a: 'b' }), { idx: -1, perdido: true })
})

test('seleccionar sigue el avance de un pedido que respondió el usuario', () => {
  assert.deepEqual(seleccionar(['b', 'c'], 'a', { de: 'a', a: 'b' }), { idx: 0, perdido: false })
  assert.deepEqual(seleccionar(['c'], 'a', { de: 'a', a: 'b' }), { idx: -1, perdido: true })
  assert.deepEqual(seleccionar(['a', 'b'], 'a', { de: 'a', a: 'b' }), { idx: 0, perdido: false })
})

test('siguienteTrasResponder da el de abajo, o el de arriba si era el último', () => {
  assert.equal(siguienteTrasResponder(['a', 'b', 'c'], 'a'), 'b')
  assert.equal(siguienteTrasResponder(['a', 'b', 'c'], 'c'), 'b')
  assert.equal(siguienteTrasResponder(['a'], 'a'), null)
  assert.equal(siguienteTrasResponder(['a', 'b'], 'z'), null)
})

test('segundosRestantes redondea para arriba y no baja de cero', () => {
  assert.equal(segundosRestantes(10_500, 10_000), 1)
  assert.equal(segundosRestantes(10_000, 20_000), 0)
  assert.equal(esUrgente(15), true)
  assert.equal(esUrgente(16), false)
})

test('detalleDe muestra los argumentos, recortados, y avisa si no puede', () => {
  assert.deepEqual(detalleDe({}), { texto: '', error: false })
  assert.deepEqual(detalleDe({ repo: 'a/b' }), { texto: JSON.stringify({ repo: 'a/b' }, null, 2), error: false })
  const largo = detalleDe({ texto: 'x'.repeat(5000) })
  assert.equal(largo.texto.length, MAX_DETALLE + 2)
  assert.ok(largo.texto.endsWith('\n…'))
  const ciclico: Record<string, unknown> = {}
  ciclico.yo = ciclico
  assert.equal(detalleDe(ciclico).error, true)
  assert.equal(detalleDe({ n: 1n }).error, true)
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

test('etiquetaDe no se rompe con una etiqueta desconocida', () => {
  assert.deepEqual(etiquetaDe('nueva' as DecisionEntry['tag']), { label: 'Decisión', cls: 'muted' })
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
  const filas = filasDeReglas([regla('a', 1), regla('b', 3, 'net'), regla('c', 2)], { w1: { name: 'Uno' } }, [
    { destino: 'todos', label: 'Cualquier conversación' },
    { destino: 'team:t1', label: 'Diseño' }
  ])
  assert.deepEqual(
    filas.map((f) => f.clave),
    ['b', 'c', 'a', 'chat:todos', 'chat:team:t1']
  )
  assert.equal(filas[0].mono, false)
  assert.equal(filas[1].mono, true)
  assert.equal(filas[0].espacio, 'Uno')
  assert.deepEqual([filas[3].on, filas[3].origen, filas[3].espacio], [null, 'chat', 'Chat'])
  assert.deepEqual([filas[3].label, filas[3].destino], ['Chat: enviar sin preguntar a cualquier conversación', 'todos'])
  assert.deepEqual([filas[4].label, filas[4].destino], ['Chat: enviar sin preguntar a Diseño', 'team:t1'])
})

test('filasDeReglas sin chat no suma y marca el espacio borrado', () => {
  const filas = filasDeReglas([regla('a', 1)], {}, [])
  assert.equal(filas.length, 1)
  assert.equal(filas[0].espacio, 'Espacio borrado')
})
