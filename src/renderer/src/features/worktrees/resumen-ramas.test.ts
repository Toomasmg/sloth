import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { PrRow, PrsSnapshot, RepoPrs } from '../../../../shared/prs'
import type { LocalBranch } from '../git/util'
import { estadoPr, prDelEspacio, reposDelEspacio, reposEnAlcance, resumenRamas } from './resumen-ramas'

const rama = (name: string, x: Partial<LocalBranch> = {}): LocalBranch => ({ name, current: false, upstream: null, author: '', date: 0, ahead: 0, behind: 0, gone: false, subject: '', merged: false, ...x })
const pr = (head: string, x: Partial<PrRow> = {}): PrRow => ({ head, crossRepo: false, checks: 'ok', review: 'none', isDraft: false, ...x }) as PrRow
const repo = (ruta: string, prs: PrRow[], error: string | null = null): RepoPrs => ({ repo: 'o/r', repoPaths: [ruta], defaultBranch: 'main', mergeMethods: [], prs, error })
const snap = (repos: RepoPrs[], problem: PrsSnapshot['problem'] = null): PrsSnapshot => ({ problem, login: null, repos, at: 1, refreshing: false })
const ws = { repoPath: 'C:\\r', cwd: 'C:\\r-copia' }

test('sin snapshot de PRs los contadores de PR quedan sin dato', () => {
  const r = resumenRamas([rama('a', { behind: 2 }), rama('b')], null)
  assert.deepEqual(r, { conPr: null, prError: null, porBajar: 1, mergeadas: 0 })
})

test('cuenta las ramas locales con PR y las que tienen el PR con error', () => {
  const repos = [repo('C:\\r', [pr('a', { checks: 'fail' }), pr('b'), pr('solo-remota', { checks: 'fail' })])]
  const r = resumenRamas([rama('a'), rama('b'), rama('c')], repos)
  assert.equal(r.conPr, 2)
  assert.equal(r.prError, 1)
})

test('las protegidas y la actual no cuentan como a limpiar', () => {
  const locals = [rama('staging', { merged: true }), rama('main', { merged: true }), rama('aca', { merged: true, current: true }), rama('vieja', { merged: true }), rama('viva')]
  assert.equal(resumenRamas(locals, null).mergeadas, 1)
})

test('solo entra el repo del espacio, por su carpeta o la del repo', () => {
  const propio = repo('c:/R/', [pr('a')])
  const ajeno = repo('C:\\otro', [pr('a', { checks: 'fail' })])
  assert.deepEqual(reposDelEspacio(snap([ajeno, propio]), ws), [propio])
  assert.deepEqual(reposDelEspacio(snap([repo('C:\\r-copia', [])]), ws)?.length, 1)
})

test('sin dato del repo no se informa cero', () => {
  assert.equal(reposDelEspacio(null, ws), null)
  assert.equal(reposDelEspacio(snap([repo('C:\\r', [])], 'no-login'), ws), null)
  assert.equal(reposDelEspacio(snap([repo('C:\\otro', [])]), ws), null)
  assert.equal(reposDelEspacio(snap([repo('C:\\r', [], 'sin acceso')]), ws), null)
})

test('el estado del PR prioriza el error', () => {
  assert.equal(estadoPr(pr('a', { checks: 'fail', isDraft: true })).texto, 'con error')
  assert.equal(estadoPr(pr('a', { review: 'approved' })).texto, 'aprobado')
  assert.equal(estadoPr(pr('a', { isDraft: true })).texto, 'borrador')
})

test('con dos repos que tienen la misma rama, el PR es el del repo del espacio', () => {
  const ajeno = repo('C:/otro', [pr('PROJ-123', { number: 1 })])
  const propio = repo('C:/r', [pr('PROJ-123', { number: 2 })])
  assert.equal(prDelEspacio(snap([ajeno, propio]), ws, 'PROJ-123')?.number, 2)
  assert.equal(prDelEspacio(snap([ajeno]), ws, 'PROJ-123'), null)
  assert.equal(prDelEspacio(snap([ajeno, propio]), undefined, 'PROJ-123'), null)
})

test('limpiar desde un repo no alcanza a los demás, ni cuando el pedido no aparece', () => {
  const escaneo = [
    { id: 'uno', mainPath: 'C:/uno', rows: [{ path: 'C:/uno-wt' }] },
    { id: 'dos', mainPath: 'C:/dos', rows: [] }
  ]
  const ids = (filtro: string, ruta: string | null): string[] => reposEnAlcance(escaneo, filtro, ruta).map((r) => r.id)
  assert.deepEqual(ids('uno', 'C:/uno-wt'), ['uno'])
  assert.deepEqual(ids('todos', 'c:/UNO-wt/'), ['uno', 'dos'])
  assert.deepEqual(ids('todos', null), ['uno', 'dos'])
  assert.deepEqual(ids('todos', 'C:/ajeno'), [])
})
