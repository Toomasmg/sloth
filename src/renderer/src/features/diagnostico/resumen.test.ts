import { test } from 'node:test'
import assert from 'node:assert/strict'
import { filasDelResumen, parseResumen } from './resumen'

const ok = { sloth: '0.9.1', nucleo: 'Tauri', daemon: true, cuentas: 2, funciones: ['git', 'chat'], datos: '%APPDATA%\\Sloth' }

test('parseResumen acepta la forma del canal y descarta funciones que no son texto', () => {
  assert.deepEqual(parseResumen({ ...ok, funciones: ['git', 3, null] })?.funciones, ['git'])
  assert.equal(parseResumen(ok)?.cuentas, 2)
})

test('parseResumen rechaza lo que no tiene la forma esperada', () => {
  for (const mal of [null, 'x', [], { ...ok, daemon: 'si' }, { ...ok, cuentas: Number.NaN }, { ...ok, funciones: 'git' }, { ...ok, sloth: undefined }]) {
    assert.equal(parseResumen(mal), null)
  }
})

test('filasDelResumen muestra el estado del daemon y las funciones', () => {
  const filas = filasDelResumen(ok)
  assert.equal(filas.find((f) => f.nombre === 'Daemon')?.valor, 'Conectado')
  assert.equal(filas.find((f) => f.nombre === 'Funciones')?.valor, 'git, chat')
  assert.equal(filasDelResumen({ ...ok, daemon: false, funciones: [] }).find((f) => f.nombre === 'Funciones')?.valor, 'Ninguna')
})
