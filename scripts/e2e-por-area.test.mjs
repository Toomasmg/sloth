import { test } from 'node:test'
import assert from 'node:assert/strict'
import { elegir, HUMO, NADA, TODO } from './e2e-por-area.mjs'

const SPECS = [
  'barra-estados.spec.ts',
  'celular-pagina.spec.ts',
  'celular.spec.ts',
  'chat-avisos.spec.ts',
  'configuracion.spec.ts',
  'pantallas.spec.ts',
  'pendientes-riel.spec.ts',
  'salidas-funciones.spec.ts',
  'salidas.spec.ts',
  'tamano-minimo.spec.ts'
]

test('lo compartido corre todo', () => {
  for (const a of [
    'src/renderer/src/App.tsx',
    'src/renderer/src/layout/shell.css',
    'src/renderer/src/tokens.css',
    'src/shared/settings-model.ts',
    'e2e/sloth.ts',
    'package.json',
    '.github/workflows/ci.yml'
  ]) {
    assert.equal(elegir([a], SPECS), TODO, a)
  }
})

test('una función corre sus pruebas y las de humo', () => {
  assert.deepEqual(elegir(['src/renderer/src/features/chat/Chat.tsx'], SPECS), ['chat-avisos.spec.ts', ...HUMO].sort())
  assert.deepEqual(
    elegir(['src/renderer/src/features/celular/index.tsx'], SPECS),
    ['celular-pagina.spec.ts', 'celular.spec.ts', ...HUMO].sort()
  )
})

test('una función sin pruebas propias corre solo las de humo', () => {
  assert.deepEqual(elegir(['src/renderer/src/features/history/History.tsx'], SPECS), [...HUMO].sort())
})

test('un spec cambiado corre ese spec', () => {
  assert.deepEqual(elegir(['e2e/tamano-minimo.spec.ts'], SPECS), ['tamano-minimo.spec.ts'])
})

test('Rust corre las de humo; la página del celu, las del celular', () => {
  assert.deepEqual(elegir(['native/core/src/settings_model.rs'], SPECS), [...HUMO].sort())
  assert.deepEqual(elegir(['native/core/src/features/celular/pagina/app.css'], SPECS), ['celular-pagina.spec.ts', 'celular.spec.ts'])
})

test('documentación y tests unitarios no corren e2e', () => {
  assert.equal(elegir(['README.md', 'src/shared/x.test.ts', '.claude/skills/a/SKILL.md'], SPECS), NADA)
  assert.equal(elegir([], SPECS), NADA)
})

test('un spec borrado no deja la lista vacía (vacía correría todo)', () => {
  assert.equal(elegir(['e2e/viejo.spec.ts'], SPECS), NADA)
})

test('basta un archivo compartido entre varios para correr todo', () => {
  assert.equal(elegir(['src/renderer/src/features/chat/Chat.tsx', 'src/renderer/src/styles.css'], SPECS), TODO)
})
