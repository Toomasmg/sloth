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
// Los estados son íconos, puntos y etiquetas cortas: en claro el diseño los valida con 3 (WCAG 1.4.11) y en oscuro siguen en 4,5.
const ESTADOS = ['--working', '--waiting', '--done', '--danger']
const BORDE_SOBRE = ['--bg', '--sunken', '--surface', '--raised', '--input-bg', '--surface-hover']
function paresDeEstado(min: number): [string, string, number][] {
  return ESTADOS.flatMap((t): [string, string, number][] => ESTADO_SOBRE.map((f) => [t, f, min]))
}
const PARES: [string, string, number][] = [
  ...TEXTO_SOBRE.flatMap((f): [string, string, number][] => [['--text', f, 4.5], ['--text-2', f, 4.5], ['--text-3', f, 4.5]]),
  ...PLACEHOLDER_SOBRE.map((f): [string, string, number] => ['--placeholder', f, 4.5]),
  ['--on-accent', '--accent', 4.5],
  ['--accent', '--bg', 4.5],
  ['--accent', '--raised', 4.5],
  ...['--accent', '--team', '--info'].flatMap((t): [string, string, number][] => ESTADO_SOBRE.map((f) => [t, f, 4.5])),
  ...BORDE_SOBRE.flatMap((f): [string, string, number][] => [['--control-border', f, 3], ['--focus', f, 3]])
]

const NOCHE = new Map([...OSCURO, ...bloque("html[data-night='true']:not([data-theme='light'])")])

for (const [nombre, tema] of [['oscuro', OSCURO], ['claro', CLARO], ['más oscuro', NOCHE]] as const) {
  test(`contraste AA de los tokens (${nombre})`, () => {
    const fallas: string[] = []
    const pares = [...PARES, ...paresDeEstado(tema === CLARO ? 3 : 4.5)]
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
  for (const nombre of ['cielo', 'hoja', 'lila', 'ambar']) {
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
