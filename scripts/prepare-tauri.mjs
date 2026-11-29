// Arma lo que el instalador de Tauri lleva además del ejecutable: los ejecutables de native/ (el daemon de terminales y
// sloth-hook), el ícono y Whisper. Todo queda en src-tauri/stage con la misma forma que tenía resources/ en Electron.
// También pasa la versión de package.json a tauri.conf.json.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const tauri = join(root, 'src-tauri')
const stage = join(tauri, 'stage')

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const confPath = join(tauri, 'tauri.conf.json')
const conf = JSON.parse(readFileSync(confPath, 'utf8'))
if (conf.version !== pkg.version) {
  conf.version = pkg.version
  writeFileSync(confPath, JSON.stringify(conf, null, 2) + '\n')
  console.log(`tauri.conf.json: versión ${pkg.version}`)
}

const necesita = (ruta, como) => {
  if (!existsSync(ruta)) throw new Error(`Falta ${ruta} (${como})`)
  return ruta
}

rmSync(stage, { recursive: true, force: true })
mkdirSync(join(stage, 'daemon'), { recursive: true })

cpSync(necesita(join(root, 'out', 'daemon', 'sloth-daemon.exe'), 'npm run build:daemon-rs'), join(stage, 'daemon', 'sloth-daemon.exe'))
// Los hooks de Claude Code y Codex y el MCP del chat: sin él, Claude los correría con `node`.
cpSync(necesita(join(root, 'out', 'daemon', 'sloth-hook.exe'), 'npm run build:daemon-rs'), join(stage, 'daemon', 'sloth-hook.exe'))
cpSync(necesita(join(root, 'build', 'icon.png'), 'ícono'), join(stage, 'icon.png'))

const whisper = join(root, 'vendor', 'whisper')
if (existsSync(whisper)) {
  cpSync(whisper, join(stage, 'whisper'), { recursive: true, filter: (o) => !/\.(bin|part)$/.test(o) })
} else {
  console.log('whisper: sin vendor/whisper (npm run build:whisper); el dictado no va en este instalador')
}

console.log(`tauri: recursos en ${stage}`)
