import test from 'node:test'
import assert from 'node:assert/strict'
import { filtrarRamas } from './ramas-filtro'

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
