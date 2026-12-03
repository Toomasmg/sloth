import { test } from 'node:test'
import assert from 'node:assert/strict'
import { accionPrimaria, filtrarPorGrupo, grupoDe, resumen } from './resumen'
import type { PrRow } from '../../../../shared/prs'

const row = (over: Partial<PrRow> = {}): PrRow => ({
  repo: 'a/b',
  number: 1,
  title: 't',
  url: 'https://github.com/a/b/pull/1',
  author: 'x',
  isDraft: false,
  base: 'main',
  head: 'f',
  crossRepo: false,
  maintainerCanModify: false,
  headSha: 'abc',
  updatedAt: '',
  checks: 'ok',
  checkCounts: { ok: 1, fail: 0, pending: 0 },
  failing: [],
  review: 'none',
  reviewRequestedFromMe: false,
  mine: false,
  mergeable: 'yes',
  mergeState: 'CLEAN',
  additions: 0,
  deletions: 0,
  changedFiles: 0,
  checkList: [],
  ...over
})

test('un caso por grupo', () => {
  assert.equal(grupoDe(row({ mergeable: 'conflict' })), 'atencion')
  assert.equal(grupoDe(row({ checks: 'fail' })), 'atencion')
  assert.equal(grupoDe(row({ review: 'changes' })), 'atencion')
  assert.equal(grupoDe(row({ checks: 'pending' })), 'corriendo')
  assert.equal(grupoDe(row()), 'listos')
  assert.equal(grupoDe(row({ review: 'required', mergeState: 'BLOCKED' })), 'revision')
  assert.equal(grupoDe(row({ mergeState: 'BEHIND' })), null)
})

test('un borrador no está listo', () => {
  assert.equal(grupoDe(row({ isDraft: true })), null)
})

test('el conflicto gana sobre checks pendientes', () => {
  assert.equal(grupoDe(row({ mergeable: 'conflict', checks: 'pending' })), 'atencion')
})

test('resumen suma por grupo', () => {
  const prs = [row(), row({ number: 2 }), row({ number: 3, checks: 'fail' }), row({ number: 4, checks: 'pending' }), row({ number: 5, isDraft: true })]
  assert.deepEqual(resumen(prs), { atencion: 1, listos: 2, corriendo: 1, revision: 0 })
})

test('filtrarPorGrupo', () => {
  const prs = [row(), row({ number: 2, checks: 'fail' })]
  assert.equal(filtrarPorGrupo(prs, null), prs)
  assert.deepEqual(filtrarPorGrupo(prs, 'atencion').map((r) => r.number), [2])
  assert.deepEqual(filtrarPorGrupo(prs, 'corriendo'), [])
})

test('accionPrimaria', () => {
  assert.equal(accionPrimaria(row({ mergeable: 'conflict' })), 'resolver')
  assert.equal(accionPrimaria(row()), 'mergear')
  assert.equal(accionPrimaria(row({ isDraft: true })), null)
  assert.equal(accionPrimaria(row({ checks: 'fail' })), null)
})
