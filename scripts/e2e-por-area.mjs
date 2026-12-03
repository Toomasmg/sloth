// Elige qué e2e corre un PR según los archivos que toca. El e2e entero tarda ~25 min en un solo runner; un PR que
// toca una función corre solo sus pruebas y las de humo. Lo compartido (layout, estilos, núcleo, el propio e2e)
// sigue corriendo todo, y el push a staging después del merge corre todo igual como red de seguridad.
import { execFileSync } from 'node:child_process'
import { appendFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const TODO = 'todo'
export const NADA = 'nada'

// Se abren en cualquier cambio que llegue a la interfaz: arrancan la app, recorren las pantallas y salen de cada función.
export const HUMO = ['pantallas.spec.ts', 'salidas-funciones.spec.ts', 'salidas.spec.ts']

const COMPARTIDO = [
  /^src\/renderer\/src\/(App\.tsx|main\.tsx|tauri-bridge\.ts|store\.ts|styles\.css|themes\.css|tokens\.css|index\.html)$/,
  /^src\/renderer\/src\/(layout|icons|components|hooks|lib)\//,
  /^src\/renderer\/src\/features\/(registry\.ts|host\.tsx|slots\.tsx)$/,
  /^src\/(shared|preload)\//,
  /^e2e\/(?!.*\.spec\.ts$)/,
  /^playwright\.config\.ts$/,
  /^package(-lock)?\.json$/,
  /^vite\.config\.|^electron\.vite\.config\.|^tsconfig/,
  /^src-tauri\/(tauri\.conf\.json|capabilities\/)/,
  /^\.github\/workflows\/ci\.yml$/,
  /^scripts\/(e2e-por-area|prepare-tauri|build-daemon-rs)\.mjs$/
]

// Carpeta de la función → sus pruebas (por prefijo del nombre del spec).
const POR_FUNCION = {
  celular: ['celular'],
  chat: ['chat'],
  dictado: ['dictado'],
  perfiles: ['perfiles'],
  onboarding: ['recorrido'],
  settings: ['configuracion'],
  diagnostico: ['diagnostico'],
  report: ['diagnostico'],
  permissions: ['pendientes-riel', 'barra-estados'],
  prs: ['pendientes-riel', 'barra-estados'],
  team: ['pendientes-riel'],
  tickets: ['pendientes-riel'],
  palette: ['menu', 'teclado'],
  'export-import': ['configuracion']
}

const SIN_E2E = [/\.md$/, /^docs\//, /^\.claude\//, /^readme\//, /^scripts\/readme\//, /\.test\.(ts|mjs)$/, /^LICENSE/]

const RUST = /^(src-tauri|native)\//
const PAGINA_CELU = /^native\/core\/src\/features\/celular\/pagina\//

export function elegir(archivos, specs) {
  const elegidos = new Set()
  const conPrefijo = (p) => specs.filter((s) => s.startsWith(p))
  for (const a of archivos) {
    if (SIN_E2E.some((r) => r.test(a))) continue
    if (COMPARTIDO.some((r) => r.test(a))) return TODO
    const spec = /^e2e\/(.+\.spec\.ts)$/.exec(a)
    if (spec) {
      elegidos.add(spec[1])
      continue
    }
    if (PAGINA_CELU.test(a)) {
      for (const s of conPrefijo('celular')) elegidos.add(s)
      continue
    }
    const funcion = /^src\/renderer\/src\/features\/([^/]+)\//.exec(a)
    if (funcion) {
      for (const p of POR_FUNCION[funcion[1]] ?? []) for (const s of conPrefijo(p)) elegidos.add(s)
      for (const s of HUMO) elegidos.add(s)
      continue
    }
    // Rust y el resto del renderer: las de humo prueban que la app arranca y que cada función abre y cierra.
    if (RUST.test(a) || a.startsWith('src/')) {
      for (const s of HUMO) elegidos.add(s)
      continue
    }
  }
  const lista = [...elegidos].filter((s) => specs.includes(s)).sort()
  return lista.length ? lista : NADA
}

function main() {
  const base = process.argv[2]
  const raiz = fileURLToPath(new URL('..', import.meta.url))
  const specs = readdirSync(new URL('../e2e/', import.meta.url)).filter((f) => f.endsWith('.spec.ts'))
  const archivos = base
    ? execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], { cwd: raiz, encoding: 'utf8' }).split('\n').filter(Boolean)
    : []
  const r = base ? elegir(archivos, specs) : TODO
  const salida = Array.isArray(r) ? r.map((s) => `e2e/${s}`).join(' ') : r
  process.stdout.write(`e2e: ${salida}\n`)
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `specs=${salida}\n`)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main()
