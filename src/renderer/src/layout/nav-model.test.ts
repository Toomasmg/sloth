import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NAV_FOOT, NAV_LABEL, NAV_MAIN, NAV_RAIL_LABEL, conPanel, destOf, esPaginaPrincipal, navDestForKey } from './nav-model'

const key = (code: string, mods: Partial<{ ctrlKey: boolean; shiftKey: boolean; altKey: boolean; metaKey: boolean }> = {}) => ({
  code,
  ctrlKey: true,
  shiftKey: true,
  altKey: false,
  metaKey: false,
  ...mods
})

test('Ctrl+Shift+1…6 lleva a cada destino del riel, en orden', () => {
  assert.deepEqual(
    ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6'].map((c) => navDestForKey(key(c))),
    ['espacios', 'tickets', 'equipo', 'historial', 'ramas', 'prs']
  )
  // Ctrl+Shift+Numpad2 con NumLock es Ctrl+Shift+↓, que la terminal tiene que recibir.
  assert.equal(navDestForKey(key('Numpad2')), null)
})

test('no pisa Ctrl+1…4 (ir al panel) ni Ctrl+Alt+1…4 (distribución)', () => {
  assert.equal(navDestForKey(key('Digit1', { shiftKey: false })), null)
  assert.equal(navDestForKey(key('Digit1', { altKey: true })), null)
  assert.equal(navDestForKey(key('Digit7')), null)
  assert.equal(navDestForKey(key('Digit1', { metaKey: true })), null)
})

test('la Vista de arriba define el destino; Reportar y Exportar marcan a su madre', () => {
  assert.equal(destOf(null), 'espacios')
  assert.equal(destOf('f-tickets-view-title'), 'tickets')
  assert.equal(destOf('f-prs-view-title'), 'prs')
  assert.equal(destOf('rp-view-title'), 'ayuda')
  assert.equal(destOf('fr-view-title'), 'ayuda')
  assert.equal(destOf('f-ei-view-title'), 'ajustes')
  assert.equal(destOf('otra-cosa'), 'espacios')
})

test('el riel tiene una etiqueta corta por destino', () => {
  for (const d of [...NAV_MAIN, ...NAV_FOOT]) {
    const t = NAV_RAIL_LABEL[d]
    assert.ok(t.length > 0 && t.length <= 9, `${d}: «${t}»`)
  }
  assert.equal(Object.keys(NAV_RAIL_LABEL).length, NAV_MAIN.length + NAV_FOOT.length)
})

test('solo Ayuda se queda sin el panel «Espacios»', () => {
  assert.equal(conPanel('ayuda'), false)
  for (const d of [...NAV_MAIN, 'ajustes' as const]) assert.equal(conPanel(d), true, d)
})

test('las páginas principales son las del riel; las que se abren desde otra no', () => {
  assert.equal(esPaginaPrincipal('hist-view-title'), true)
  assert.equal(esPaginaPrincipal('rp-view-title'), false)
  assert.equal(esPaginaPrincipal('f-ei-view-title'), false)
  assert.equal(NAV_LABEL.ramas, 'Ramas')
})
