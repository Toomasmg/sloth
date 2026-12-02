import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cuentasPorEnlazar } from './enlazar-setup'

test('cuentasPorEnlazar: solo las de Claude con el setup apagado quedan pendientes', () => {
  const r = cuentasPorEnlazar([
    { id: 'a', label: 'A' },
    { id: 'b', label: 'B', shareSetup: false },
    { id: 'c', label: 'C', shareSetup: true, proveedor: 'claude' },
    { id: 'd', label: 'D', shareSetup: false, proveedor: 'claude' }
  ])
  assert.deepEqual(r.pendientes.map((c) => c.id), ['b', 'd'])
  assert.equal(r.enlazables, 4)
})

test('cuentasPorEnlazar: saltea las de otros agentes y las de un agente desconocido', () => {
  const r = cuentasPorEnlazar([
    { id: 'a', label: 'A', shareSetup: false, proveedor: 'codex' },
    { id: 'b', label: 'B', shareSetup: false, proveedor: 'agente-nuevo' },
    { id: 'c', label: 'C', shareSetup: true }
  ])
  assert.deepEqual(r.pendientes, [])
  assert.equal(r.enlazables, 1)
})

test('cuentasPorEnlazar: sin cuentas no hay nada pendiente', () => {
  assert.deepEqual(cuentasPorEnlazar([]), { pendientes: [], enlazables: 0 })
})
