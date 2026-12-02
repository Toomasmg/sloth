import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { PrRow } from '../../../../shared/prs'
import { loginParaReview, misPrs } from './review'

const pr = (o: Partial<PrRow>): PrRow => ({ number: 1, title: 't', mine: true, isDraft: false, ...o }) as PrRow

test('misPrs deja solo mis PRs que no son borrador, con su repo', () => {
  const snap = {
    repos: [
      { repo: 'o/a', prs: [pr({ number: 1 }), pr({ number: 2, mine: false }), pr({ number: 3, isDraft: true })] },
      { repo: 'o/b', prs: [pr({ number: 4, title: 'otro' })] }
    ]
  }
  assert.deepEqual(misPrs(snap as never), [
    { repo: 'o/a', number: 1, title: 't' },
    { repo: 'o/b', number: 4, title: 'otro' }
  ])
  assert.deepEqual(misPrs(null), [])
})

test('loginParaReview toma el primer login válido que no soy yo', () => {
  assert.equal(loginParaReview(['ana'], 'yo'), 'ana')
  assert.equal(loginParaReview(['YO', 'ana'], 'yo'), 'ana')
  assert.equal(loginParaReview(['-x', 'a b', 'ana;rm', 'beto'], null), 'beto')
  assert.equal(loginParaReview(['yo'], 'yo'), null)
  assert.equal(loginParaReview([], 'yo'), null)
  assert.equal(loginParaReview(['--add-reviewer'], null), null)
})
