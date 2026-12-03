import { test } from 'node:test'
import assert from 'node:assert/strict'
import { espacioGit } from './espacio-git'

const ws = (id: string, repoPath = `C:\\repos\\${id}`, cwd = repoPath) => ({ id, repoPath, cwd })
const todos = [ws('a'), ws('b'), ws('c')]

test('gana el espacio que abrió la vista desde su cajón', () => {
  assert.equal(espacioGit('a', ['a', 'b'], todos, 'b'), 'b')
})

test('si el espacio del cajón ya no existe, sigue con el enfocado', () => {
  assert.equal(espacioGit('a', ['a'], todos, 'borrado'), 'a')
})

test('el enfocado, y si no hay, el primer panel abierto', () => {
  assert.equal(espacioGit('b', ['a', 'b'], todos, null), 'b')
  assert.equal(espacioGit(null, ['c', 'a'], todos, null), 'c')
})

test('los paneles de inicio de sesión no cuentan', () => {
  assert.equal(espacioGit('login:x', ['login:x', 'b'], todos, null), 'b')
  assert.equal(espacioGit('login:x', ['login:x'], todos, null), null)
})

test('sin paneles abiertos no hay espacio', () => {
  assert.equal(espacioGit(null, [], todos, null), null)
})

test('con un repo pedido prefiere un espacio de ese repo, aunque no esté abierto', () => {
  assert.equal(espacioGit('a', ['a'], todos, null, 'c:/repos/C/'), 'c')
  const dos = [ws('a', 'C:\\r'), ws('b', 'C:\\r', 'C:\\r-feat'), ws('c')]
  assert.equal(espacioGit('b', ['a', 'b'], dos, null, 'C:\\r'), 'b')
  assert.equal(espacioGit('c', ['c', 'a'], dos, null, 'C:\\r'), 'a')
})

test('un repo pedido que no tiene espacio cae en el enfocado', () => {
  assert.equal(espacioGit('a', ['a'], todos, null, 'C:\\otro'), 'a')
})
