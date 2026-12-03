import { test } from 'node:test'
import assert from 'node:assert/strict'
import { prDeRama, resumenPr } from './pr-rama'
import type { PrRow, RepoPrs } from '../../../../shared/prs'

const pr = (o: Partial<PrRow>): PrRow => ({
  repo: 'a/b',
  number: 1,
  title: 'T',
  url: 'https://github.com/a/b/pull/1',
  author: 'yo',
  isDraft: false,
  base: 'staging',
  head: 'feat/x',
  crossRepo: false,
  maintainerCanModify: false,
  headSha: 'abc',
  updatedAt: '2026-01-01T00:00:00Z',
  checks: 'ok',
  checkCounts: { ok: 3, fail: 0, pending: 0 },
  failing: [],
  review: 'none',
  reviewRequestedFromMe: false,
  mine: true,
  mergeable: 'yes',
  mergeState: 'CLEAN',
  additions: 0,
  deletions: 0,
  changedFiles: 0,
  checkList: [],
  ...o
})

const repos = (prs: PrRow[]): RepoPrs[] => [{ repo: 'a/b', repoPaths: [], defaultBranch: null, mergeMethods: [], prs, error: null }]

test('encuentra el PR por rama', () => {
  const r = repos([pr({ number: 1, head: 'otra' }), pr({ number: 2 })])
  assert.equal(prDeRama(r, 'feat/x')?.number, 2)
})

test('ignora PRs de forks', () => {
  assert.equal(prDeRama(repos([pr({ crossRepo: true })]), 'feat/x'), null)
})

test('rama vacía no encuentra nada', () => {
  assert.equal(prDeRama(repos([pr({ head: '' })]), ''), null)
})

test('resumen con checks fallando y conflicto', () => {
  const s = resumenPr(pr({ checks: 'fail', checkCounts: { ok: 1, fail: 2, pending: 0 }, mergeable: 'conflict', review: 'changes' }))
  assert.deepEqual(s, { checks: '2 checks fallando', revision: 'Cambios pedidos', conflicto: true })
})

test('resumen sin revisión ni conflicto', () => {
  const s = resumenPr(pr({}))
  assert.deepEqual(s, { checks: 'Checks pasando', revision: null, conflicto: false })
})
