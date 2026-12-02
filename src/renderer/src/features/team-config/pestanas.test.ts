import test from 'node:test'
import assert from 'node:assert/strict'
import { pestanaInicial } from './pestanas'

test('import con repoPath abre Importar', () => {
  assert.equal(pestanaInicial({ kind: 'import', repoPath: 'C:/repo' }), 'import')
})

test('import sin repoPath cae en Exportar', () => {
  assert.equal(pestanaInicial({ kind: 'import' }), 'export')
})

test('export abre Exportar, con o sin repoPath', () => {
  assert.equal(pestanaInicial({ kind: 'export' }), 'export')
  assert.equal(pestanaInicial({ kind: 'export', repoPath: 'C:/repo' }), 'export')
})

test('repoPath de solo espacios cae en Exportar', () => {
  assert.equal(pestanaInicial({ kind: 'import', repoPath: '   ' }), 'export')
})
