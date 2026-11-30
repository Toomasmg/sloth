import { test } from 'node:test'
import assert from 'node:assert/strict'
import { atraparTab, focoLibrePara, nextFocusIndex } from './focus-trap'

test('Tab avanza y da la vuelta al final', () => {
  assert.equal(nextFocusIndex(3, 0, false), 1)
  assert.equal(nextFocusIndex(3, 2, false), 0)
})

test('Shift+Tab retrocede y da la vuelta al principio', () => {
  assert.equal(nextFocusIndex(3, 1, true), 0)
  assert.equal(nextFocusIndex(3, 0, true), 2)
})

test('con el foco afuera entra por el primero o el último', () => {
  assert.equal(nextFocusIndex(3, -1, false), 0)
  assert.equal(nextFocusIndex(3, -1, true), 2)
})

test('sin elementos no hay destino', () => {
  assert.equal(nextFocusIndex(0, -1, false), -1)
})

test('una terminal que termina de conectar toma el foco si ya está en su panel o si nadie lo tiene y es la primera', () => {
  const body = {} as Element
  const enElPanel = {} as Element
  const afuera = {} as Element
  const panel = { contains: (el: Node | null) => el === enElPanel }
  const otro = { contains: () => false }
  assert.equal(focoLibrePara(null, body, panel, panel), true)
  assert.equal(focoLibrePara(body, body, panel, panel), true)
  assert.equal(focoLibrePara(enElPanel, body, panel, otro), true)
  assert.equal(focoLibrePara(afuera, body, panel, panel), false)
  assert.equal(focoLibrePara(afuera, body, null, null), false)
})

test('si la segunda terminal conecta antes, no se lleva el foco: espera a la primera', () => {
  const body = {} as Element
  const primera = { contains: () => false }
  const segunda = { contains: () => false }
  assert.equal(focoLibrePara(body, body, segunda, primera), false)
  assert.equal(focoLibrePara(null, body, segunda, primera), false)
  assert.equal(focoLibrePara(body, body, primera, primera), true)
  assert.equal(focoLibrePara(body, body, null, null), false)
})

function caja(n: number): { root: HTMLElement; items: HTMLElement[]; enfocado: () => unknown } {
  let foco: unknown = null
  const items = Array.from({ length: n }, () => {
    const el = { getClientRects: () => [{}], focus: () => (foco = el) }
    return el as unknown as HTMLElement
  })
  const root = { querySelectorAll: () => items, focus: () => (foco = root) } as unknown as HTMLElement
  return { root, items, enfocado: () => foco }
}

const tecla = (key: string, shiftKey = false): { key: string; shiftKey: boolean; preventDefault(): void; frenada: boolean } => {
  const e = { key, shiftKey, frenada: false, preventDefault: () => (e.frenada = true) }
  return e
}

test('atraparTab: Tab en el último vuelve al primero y Shift+Tab en el primero va al último', () => {
  const { root, items, enfocado } = caja(3)
  const e = tecla('Tab')
  atraparTab(e, root, items[2])
  assert.equal(e.frenada, true)
  assert.equal(enfocado(), items[0])
  atraparTab(tecla('Tab', true), root, items[0])
  assert.equal(enfocado(), items[2])
})

test('atraparTab: sin nada enfocable deja el foco en el diálogo; otras teclas no se tocan', () => {
  const vacia = caja(0)
  atraparTab(tecla('Tab'), vacia.root, null)
  assert.equal(vacia.enfocado(), vacia.root)
  const { root, items, enfocado } = caja(2)
  const e = tecla('Enter')
  atraparTab(e, root, items[0])
  assert.equal(e.frenada, false)
  assert.equal(enfocado(), null)
})
