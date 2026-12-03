// Arma una carpeta de datos temporal con lo que muestra el board «Nueva · vista completa»:
// 2 cuentas, 3 espacios, planes, colores y uso de la ventana de 5 h. No toca el userData real.
// Uso: node scripts/demo-diseno.mjs [carpeta]   |   node scripts/demo-diseno.mjs --limpiar <carpeta>
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'

const PREFIJO = 'sloth-demo-'
const TOPE = 10_000_000
const args = process.argv.slice(2)

if (args[0] === '--limpiar') {
  const dir = args[1] ? resolve(args[1]) : ''
  if (!dir || !basename(dir).startsWith(PREFIJO)) {
    process.stderr.write(`Solo borro carpetas que empiezan con ${PREFIJO}.\n`)
    process.exit(1)
  }
  rmSync(dir, { recursive: true, force: true })
  process.stdout.write(`Borrada ${dir}\n`)
  process.exit(0)
}

let dir
if (args[0]) {
  dir = resolve(args[0])
  mkdirSync(dir, { recursive: true })
} else {
  dir = mkdtempSync(join(tmpdir(), PREFIJO))
}
const escribir = (ruta, datos) => {
  mkdirSync(join(ruta, '..'), { recursive: true })
  writeFileSync(ruta, JSON.stringify(datos))
}

const features = join(dir, 'features')
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
escribir(join(features, 'onboarding.json'), { version: 1, completed: true, step: 0, updatedAt: 1 })
escribir(join(features, 'help.json'), { lastSeen: version })

const creado = 1_700_000_000_000
const cuentas = [
  { id: 'acc-cosmos', label: 'Cosmos-Fusion', plan: 'Team', color: '#b59cff', usados: 2_300_000 },
  { id: 'acc-personal', label: 'Proyectos-Personales', plan: 'Pro', color: '#7fc4d4', usados: 1_200_000 }
].map((c) => ({ ...c, configDir: join(dir, 'accounts', c.id) }))

const espacios = [
  { id: 'cosmos-ai', name: 'Cosmos-Ai', accountId: 'acc-cosmos', branch: 'main' },
  { id: 'sloth', name: 'Sloth', accountId: 'acc-personal', branch: 'staging' },
  { id: 'arquitectura-diseno', name: 'Arquitectura-diseno', accountId: 'acc-personal' }
].map((w, i) => {
  const cwd = join(dir, 'repos', w.id)
  mkdirSync(cwd, { recursive: true })
  return { ...w, repoPath: cwd, cwd, autoStartClaude: false, createdAt: creado + i }
})

escribir(join(dir, 'sloth-state.json'), {
  version: 1,
  accounts: cuentas.map((c) => ({ id: c.id, label: c.label, configDir: c.configDir, createdAt: creado })),
  workspaces: espacios,
  openPanes: ['cosmos-ai', 'sloth']
})

escribir(join(features, 'settings.json'), {
  uiFontSize: 13,
  accountPlans: Object.fromEntries(cuentas.map((c) => [c.id, c.plan])),
  accountColors: Object.fromEntries(cuentas.map((c) => [c.id, c.color])),
  accountCupos: Object.fromEntries(cuentas.map((c) => [c.id, TOPE]))
})

// El cupo cuenta entrada + salida + caché escrita de las últimas 5 h (src/shared/cupo.ts): 2,3 M y 1,2 M sobre 10 M dan 23 % y 12 %.
const haceUnaHora = new Date(Date.now() - 3_600_000).toISOString()
for (const c of cuentas) {
  const carpeta = join(c.configDir, 'projects', 'demo')
  mkdirSync(carpeta, { recursive: true })
  const lineas = [0, 1, 2, 3].map((n) =>
    JSON.stringify({
      type: 'assistant',
      timestamp: haceUnaHora,
      message: { id: `msg-${c.id}-${n}`, usage: { input_tokens: c.usados / 4, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } }
    })
  )
  writeFileSync(join(carpeta, 'demo.jsonl'), lineas.join('\n') + '\n')
}

const salida = `
Datos de ejemplo en ${dir}

1) Levantá la app con ellos:
   SLOTH_E2E=1 SLOTH_USER_DATA="${dir}" npm run dev

2) Ventana a 1920x1016 para comparar con el board (maximizada en un monitor Full HD con zoom 100 %).

3) Clic derecho > Inspeccionar > consola, y pegá:
   const ev = (...a) => window.__TAURI_INTERNALS__.invoke('ipc_invoke', { channel: 'e2e:ui:enviar', args: a })
   ev('agent:status', 'cosmos-ai', { state: 'working', detail: 'corriendo tests', at: Date.now() })
   ev('agent:status', 'sloth', { state: 'waiting', at: Date.now() })
   ev('permission:new', { id: 'p1', workspaceId: 'sloth', tool: 'Bash', input: { command: 'npm test' }, at: Date.now(), expiresAt: Date.now() + 6e5 })

Perfiles («Trabajo» #8b5cf6 y «Personal» #0891b2): no se siembran, el formato vive en Rust. Crealos a mano en Configuración si hace falta el chip.

Al terminar:
   node scripts/demo-diseno.mjs --limpiar "${dir}"
`
process.stdout.write(salida)
