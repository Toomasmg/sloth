import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

function bloque(selector: string): Map<string, string> {
  const i = css.indexOf(`${selector} {`)
  assert.ok(i >= 0, `falta el bloque ${selector}`)
  const cuerpo = css.slice(css.indexOf('{', i) + 1, css.indexOf('\n}', i))
  const out = new Map<string, string>()
  for (const m of cuerpo.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out.set(m[1]!, m[2]!.trim())
  return out
}

const OSCURO = bloque(':root')
const CLARO = new Map([...OSCURO, ...bloque("html[data-theme='light']")])

function resolver(tema: Map<string, string>, nombre: string): string {
  let v = tema.get(nombre)
  assert.ok(v, `falta el token ${nombre}`)
  for (let n = 0; n < 10; n++) {
    const ref = /^var\((--[\w-]+)\)$/.exec(v)
    if (!ref) return v
    v = tema.get(ref[1]!)
    assert.ok(v, `falta el token ${ref[1]}`)
  }
  throw new Error(`referencia circular en ${nombre}`)
}

function rgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex)
  assert.ok(m, `no es un hex de 6 dígitos: ${hex}`)
  const n = parseInt(m[1]!, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function luminancia([r, g, b]: [number, number, number]): number {
  const c = [r, g, b].map((v) => {
    const x = v / 255
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!
}

function contraste(a: string, b: string): number {
  const [x, y] = [luminancia(rgb(a)), luminancia(rgb(b))].sort((p, q) => q - p)
  return (x! + 0.05) / (y! + 0.05)
}

// [texto o borde, fondo, mínimo]: 4,5 para texto y 3 para bordes de controles y foco (WCAG 1.4.3 y 1.4.11).
// Los fondos son todos los que de verdad llevan texto: superficies, hover de filas, botones, buscadores y paneles.
const TEXTO_SOBRE = ['--bg', '--sunken', '--surface', '--raised', '--overlay', '--surface-hover', '--card-hover', '--surface-2', '--input-bg', '--btn-2', '--search-bg', '--pane-bg', '--panes-bg', '--perm-bg']
const PLACEHOLDER_SOBRE = ['--bg', '--sunken', '--surface', '--raised', '--overlay', '--input-bg', '--search-bg', '--pane-bg']
const ESTADO_SOBRE = ['--bg', '--sunken', '--surface', '--raised', '--surface-hover']
const ESTADOS = ['--working', '--waiting', '--done', '--danger']
const BORDE_SOBRE = ['--bg', '--sunken', '--surface', '--raised', '--input-bg', '--surface-hover']
function paresDeEstado(min: number): [string, string, number][] {
  return ESTADOS.flatMap((t): [string, string, number][] => ESTADO_SOBRE.map((f) => [t, f, min]))
}
const PARES: [string, string, number][] = [
  ...TEXTO_SOBRE.flatMap((f): [string, string, number][] => [['--text', f, 4.5], ['--text-2', f, 4.5], ['--text-3', f, 4.5]]),
  ...PLACEHOLDER_SOBRE.map((f): [string, string, number] => ['--placeholder', f, 4.5]),
  ['--on-accent', '--accent', 4.5],
  ['--on-primary', '--primary', 4.5],
  ['--on-waiting', '--waiting', 4.5],
  ['--on-danger', '--danger', 4.5],
  ...ESTADO_SOBRE.map((f): [string, string, number] => ['--primary', f, 4.5]),
  ['--accent', '--bg', 4.5],
  ['--accent', '--raised', 4.5],
  ...['--accent', '--team', '--info'].flatMap((t): [string, string, number][] => ESTADO_SOBRE.map((f) => [t, f, 4.5])),
  ...BORDE_SOBRE.flatMap((f): [string, string, number][] => [['--control-border', f, 3], ['--focus', f, 3]])
]

const NOCHE = new Map([...OSCURO, ...bloque("html[data-night='true']:not([data-theme='light'])")])

for (const [nombre, tema] of [['oscuro', OSCURO], ['claro', CLARO], ['más oscuro', NOCHE]] as const) {
  test(`contraste AA de los tokens (${nombre})`, () => {
    const fallas: string[] = []
    const pares = [...PARES, ...paresDeEstado(4.5)]
    for (const [f, b, min] of pares) {
      const r = contraste(resolver(tema, f), resolver(tema, b))
      if (r < min) fallas.push(`${f} sobre ${b}: ${r.toFixed(2)} (mínimo ${min})`)
    }
    assert.deepEqual(fallas, [])
  })
}

// Cada acento elegible, con su texto encima y como texto sobre el fondo de su tema.
for (const [tema, base, prefijo] of [
  ['oscuro', OSCURO, 'html'],
  ['claro', CLARO, "html[data-theme='light']"]
] as const) {
  for (const nombre of ['cielo', 'indigo', 'lila', 'fucsia', 'rosa', 'coral', 'naranja', 'ambar', 'lima', 'hoja', 'turquesa', 'hielo']) {
    test(`contraste AA del acento ${nombre} (${tema})`, () => {
      const t = new Map([...base, ...bloque(`${prefijo}[data-accent='${nombre}']`)])
      const a = resolver(t, '--accent')
      assert.ok(contraste(resolver(t, '--accent-fg'), a) >= 4.5, `texto sobre ${nombre}`)
      assert.ok(contraste(a, resolver(t, '--bg')) >= 4.5, `${nombre} como texto sobre --bg`)
      assert.ok(contraste(a, resolver(t, '--surface')) >= 4.5, `${nombre} como texto sobre --surface`)
      assert.ok(contraste(a, resolver(t, '--surface-hover')) >= 4.5, `${nombre} como texto sobre --surface-hover`)
    })
  }
}

const ACC_ORIGINAL = ['#9FEAF9', '#C4A7FF', '#F9A8D4', '#86EFAC', '#FCD34D', '#7DD3FC', '#FDBA74', '#BEF264']
const HUE_ORIGINAL = [...ACC_ORIGINAL, '#F0ABFC', '#A5B4FC']
const TINT_ORIGINAL: [string, string][] = [
  ['#a9c7ff', 'rgba(138, 180, 255, 0.18)'],
  ['#c9b8ff', 'rgba(181, 156, 255, 0.18)'],
  ['#7fe0b9', 'rgba(95, 212, 166, 0.16)'],
  ['#f5c77e', 'rgba(240, 180, 90, 0.16)'],
  ['#c9cdd6', '#262b37']
]
const TPL_ORIGINAL: Record<string, string> = { cielo: '#8ab4ff', hoja: '#5fd4a6', lila: '#b59cff', ambar: '#f0b45a', coral: '#ff7a7a' }
const TILE_ORIGINAL: Record<string, string> = { gris: '#a6abb8', plata: '#c9cdd6', agua: '#7fc8e8' }

const rango = (n: number): number[] => Array.from({ length: n }, (_, i) => i + 1)
const IDENTIDAD = [
  ...rango(8).map((n) => `--acc-${n}`),
  ...rango(10).map((n) => `--hue-${n}`),
  ...Object.keys(TPL_ORIGINAL).map((k) => `--tpl-${k}`),
  ...Object.keys(TILE_ORIGINAL).map((k) => `--tile-${k}`)
]
const FONDOS_CLAROS = ['--bg', '--surface', '--raised']

test('las paletas de identidad en oscuro conservan los hex de siempre', () => {
  const esperado: [string, string][] = [
    ...ACC_ORIGINAL.map((h, i): [string, string] => [`--acc-${i + 1}`, h]),
    ...HUE_ORIGINAL.map((h, i): [string, string] => [`--hue-${i + 1}`, h]),
    ...Object.entries(TPL_ORIGINAL).map(([k, h]): [string, string] => [`--tpl-${k}`, h]),
    ...Object.entries(TILE_ORIGINAL).map(([k, h]): [string, string] => [`--tile-${k}`, h]),
    ...TINT_ORIGINAL.flatMap(([fg, bg], i): [string, string][] => [[`--tint-${i + 1}-fg`, fg], [`--tint-${i + 1}-bg`, bg]])
  ]
  assert.deepEqual(
    esperado.filter(([n, h]) => resolver(OSCURO, n).toLowerCase() !== h.toLowerCase()).map(([n]) => n),
    []
  )
})

test('colores de identidad en claro: 3:1 sobre los fondos y 4,5:1 con texto claro encima', () => {
  const fallas: string[] = []
  for (const n of IDENTIDAD) {
    const c = resolver(CLARO, n)
    for (const f of FONDOS_CLAROS) {
      const r = contraste(c, resolver(CLARO, f))
      if (r < 3) fallas.push(`${n} sobre ${f}: ${r.toFixed(2)}`)
    }
    const t = contraste(c, resolver(CLARO, '--ink'))
    if (t < 4.5) fallas.push(`${n} con --ink: ${t.toFixed(2)}`)
  }
  assert.deepEqual(fallas, [])
})

function mezclar(color: string, fondo: string): string {
  const m = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(color)
  if (!m) return color
  const a = Number(m[4])
  const base = rgb(fondo)
  const sobre = [Number(m[1]), Number(m[2]), Number(m[3])].map((v, i) => Math.round(v * a + base[i]! * (1 - a)))
  return `#${sobre.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

test('avatares de tickets en claro: texto 4,5:1 sobre su tinta mezclada con el fondo', () => {
  const fallas: string[] = []
  for (const n of rango(5)) {
    for (const f of ['--surface', '--bg']) {
      const fondo = mezclar(resolver(CLARO, `--tint-${n}-bg`), resolver(CLARO, f))
      const r = contraste(resolver(CLARO, `--tint-${n}-fg`), fondo)
      if (r < 4.5) fallas.push(`--tint-${n} sobre ${f}: ${r.toFixed(2)}`)
    }
  }
  assert.deepEqual(fallas, [])
})

// Contraste alto: tiene que cumplir lo mismo que el normal, en oscuro, claro y «más oscuro».
for (const [nombre, base, selector] of [
  ['oscuro', OSCURO, "html[data-contrast='alto']:not([data-theme='light'])"],
  ['claro', CLARO, "html[data-contrast='alto'][data-theme='light']"],
  ['más oscuro', NOCHE, "html[data-contrast='alto']:not([data-theme='light'])"]
] as const) {
  test(`contraste AA con contraste alto (${nombre})`, () => {
    const tema = new Map([...base, ...bloque(selector)])
    const fallas: string[] = []
    for (const [f, b, min] of [...PARES, ...paresDeEstado(4.5)]) {
      const r = contraste(resolver(tema, f), resolver(tema, b))
      if (r < min) fallas.push(`${f} sobre ${b}: ${r.toFixed(2)} (mínimo ${min})`)
      if (['--text-2', '--text-3'].includes(f) && r < 7) fallas.push(`${f} sobre ${b}: ${r.toFixed(2)} (alto pide 7)`)
    }
    assert.deepEqual(fallas, [])
  })
}
