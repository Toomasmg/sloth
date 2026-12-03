import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TERM_PALETTES, UI_CORNERS, UI_FACES } from '../../../../shared/settings-model'
import { FUENTES_UI, RADIOS, ansiDe } from './apariencia'

test('cada opción de esquinas y de fuente tiene su entrada, y la de siempre no pisa nada', () => {
  for (const c of UI_CORNERS) assert.ok(c in RADIOS)
  for (const f of UI_FACES) assert.ok(f in FUENTES_UI)
  assert.equal(RADIOS.suaves, null)
  assert.equal(FUENTES_UI.inter, null)
})

test('los radios van de menos a más redondos', () => {
  const px = (c: keyof typeof RADIOS): number[] => Object.values(RADIOS[c] ?? {}).map(parseFloat)
  assert.ok(px('cuadradas').every((v, i) => v < px('redondas')[i]))
})

test('la paleta de Sloth no pisa los colores; las otras traen los 16 ANSI en oscuro y claro', () => {
  assert.equal(ansiDe('sloth', true), null)
  for (const p of TERM_PALETTES.filter((x) => x !== 'sloth'))
    for (const dark of [true, false]) assert.equal(Object.keys(ansiDe(p, dark) ?? {}).length, 16)
})
