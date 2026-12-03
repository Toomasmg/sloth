import test from 'node:test'
import assert from 'node:assert/strict'
import type { PrRow, RepoPrs } from '../../../../shared/prs'
import { filtrarRamas, soloConPr, soloMergeadas } from './ramas-filtro'

const RAMAS = [
  { name: 'feature/TCK-120-login', subject: 'Login con Google' },
  { name: 'fix/TCK-98-tabla', subject: 'La tabla vacía ya no se rompe' },
  { name: 'staging', subject: 'Merge de la release' }
]

test('filtrarRamas: sin búsqueda devuelve todas, en el mismo orden', () => {
  assert.deepEqual(filtrarRamas(RAMAS, '  '), RAMAS)
})

test('filtrarRamas: busca en el nombre y en el commit, sin mayúsculas ni tildes', () => {
  assert.deepEqual(filtrarRamas(RAMAS, 'tck-120').map((b) => b.name), ['feature/TCK-120-login'])
  assert.deepEqual(filtrarRamas(RAMAS, 'vacia').map((b) => b.name), ['fix/TCK-98-tabla'])
})

test('filtrarRamas: todas las palabras tienen que estar', () => {
  assert.deepEqual(filtrarRamas(RAMAS, 'fix tabla').map((b) => b.name), ['fix/TCK-98-tabla'])
  assert.deepEqual(filtrarRamas(RAMAS, 'fix login'), [])
})

test('soloConPr: deja las ramas con PR, no las de otro repo (fork)', () => {
  const pr = (head: string, crossRepo = false): PrRow => ({ head, crossRepo }) as PrRow
  const repos = [{ prs: [pr('fix/TCK-98-tabla'), pr('staging', true)] }] as RepoPrs[]
  assert.deepEqual(soloConPr(RAMAS, repos).map((b) => b.name), ['fix/TCK-98-tabla'])
  assert.deepEqual(soloConPr(RAMAS, []), [])
})

test('soloMergeadas deja las que ya entraron en la base', () => {
  assert.deepEqual(soloMergeadas([{ name: 'a', merged: true }, { name: 'b', merged: false }]).map((b) => b.name), ['a'])
})
