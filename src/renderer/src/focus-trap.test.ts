import { test } from 'node:test'
import assert from 'node:assert/strict'
import { focoLibrePara, nextFocusIndex } from './focus-trap'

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
