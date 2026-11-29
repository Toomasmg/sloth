import { test as base, expect, chromium, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * Sloth de verdad (el build de `out/`), aislado de los datos reales:
 * - carpeta de datos temporal (SLOTH_USER_DATA): otro lock, sin cuentas reales, se borra al final;
 * - terminales dentro del proceso (SLOTH_INPROCESS): no se levanta ni se toca ningún daemon;
 * - escala 1 y tamaño fijo: las capturas salen iguales en cualquier PC.
 */

export interface Seed {
  /** Espacios de prueba (con su cuenta). Las carpetas se crean solas. */
  workspaces?: { id: string; name: string; open?: boolean; accountId?: string; ticket?: string; branch?: string }[]
  /** Cuentas de más (sin sesión), por nombre: para las pantallas que piden dos cuentas. */
  extraAccounts?: string[]
  /** Espacios que arrancan dormidos. */
  asleep?: string[]
  /** Parche de Configuración (features/settings.json). */
  settings?: Record<string, unknown>
  /** Deja el asistente de bienvenida sin completar (por defecto se saltea). */
  onboarding?: boolean
  /** Flags de Chromium de más (p. ej. un micrófono falso que lee un .wav). */
  chromiumArgs?: string[]
  /** Nombre de la cuenta principal (por defecto «Prueba»). */
  accountLabel?: string
  /** Archivos de más en la carpeta de datos, por ruta relativa (p. ej. uno dañado). */
  archivos?: Record<string, string>
}

export const ACCOUNT_ID = 'acc-e2e'
/** Prefijo de las carpetas de datos de prueba (global-teardown barre las que queden). */
export const USERDATA_PREFIX = 'sloth-e2e-'
/** El proceso de cada app, guardado al abrirla: después de que se cierra sola, Playwright ya no lo da. */
const procs = new WeakMap<ElectronApplication, ReturnType<ElectronApplication['process']>>()
/** La carpeta de datos de prueba de cada app. */
const datos = new WeakMap<ElectronApplication, string>()

function seedUserData(dir: string, seed: Seed): void {
  const features = join(dir, 'features')
  mkdirSync(features, { recursive: true })
  // Sin asistente de bienvenida: se prueba la app ya usada.
  if (!seed.onboarding) writeFileSync(join(features, 'onboarding.json'), JSON.stringify({ version: 1, completed: true, step: 0, updatedAt: 1 }))
  // Sin «Novedades» al abrir: la versión actual ya se vio.
  const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
  writeFileSync(join(features, 'help.json'), JSON.stringify({ lastSeen: version }))
  if (seed.settings) writeFileSync(join(features, 'settings.json'), JSON.stringify(seed.settings))
  if (seed.asleep?.length) writeFileSync(join(features, 'sleep.json'), JSON.stringify({ asleep: seed.asleep }))
  for (const [ruta, texto] of Object.entries(seed.archivos ?? {})) writeFileSync(join(dir, ruta), texto)
  const ws = seed.workspaces ?? []
  if (!ws.length && !seed.extraAccounts?.length) return
  const configDir = join(dir, 'accounts', ACCOUNT_ID)
  mkdirSync(configDir, { recursive: true })
  const workspaces = ws.map((w, i) => {
    const cwd = join(dir, 'repos', w.id)
    mkdirSync(cwd, { recursive: true })
    return { id: w.id, name: w.name, repoPath: cwd, cwd, accountId: w.accountId ?? ACCOUNT_ID, autoStartClaude: false, createdAt: 1_700_000_000_000 + i, ticket: w.ticket, branch: w.branch }
  })
  const state = {
    version: 1,
    accounts: [
      { id: ACCOUNT_ID, label: seed.accountLabel ?? 'Prueba', configDir, createdAt: 1_700_000_000_000 },
      ...(seed.extraAccounts ?? []).map((label, i) => {
        const extraDir = join(dir, 'accounts', `acc-extra-${i}`)
        mkdirSync(extraDir, { recursive: true })
        return { id: `acc-extra-${i}`, label, configDir: extraDir, createdAt: 1_700_000_000_001 + i }
      })
    ],
    workspaces,
    openPanes: ws.filter((w) => w.open).map((w) => w.id)
  }
  writeFileSync(join(dir, 'sloth-state.json'), JSON.stringify(state))
}

/**
 * Sloth sobre Tauri (SLOTH_E2E_RUNTIME=tauri): se lanza el ejecutable de release, con WebView2 abierto a CDP, y
 * Playwright se conecta a su página. No hay `app.evaluate`: lo que las pruebas le piden al main pasa por las funciones
 * de abajo (`fijarTamano`, `cerrarConX`...), que en Tauri usan los canales `e2e:*` de Rust.
 */
async function launchTauri(userData: string, seed: Seed): Promise<{ app: ElectronApplication; page: Page; userData: string }> {
  const exe = process.env.SLOTH_TAURI_EXE ?? join('src-tauri', 'target', 'release', 'sloth.exe')
  const puerto = 9300 + Math.floor(Math.random() * 600)
  // --enable-automation: navigator.webdriver en true, que es lo que usa la interfaz para dejar xterm a la vista de las pruebas.
  const args = [`--remote-debugging-port=${puerto}`, '--enable-automation', '--force-device-scale-factor=1', ...(seed.chromiumArgs ?? [])].join(' ')
  const proc = spawn(exe, [], {
    stdio: 'ignore',
    env: {
      ...process.env,
      SLOTH_USER_DATA: userData,
      SLOTH_INPROCESS: '1',
      SLOTH_E2E: '1',
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: args,
      WEBVIEW2_USER_DATA_FOLDER: join(userData, 'webview')
    }
  })
  let browser: Awaited<ReturnType<typeof chromium.connectOverCDP>> | undefined
  const limite = Date.now() + 30_000
  while (!browser) {
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${puerto}`)
    } catch (e) {
      if (Date.now() > limite || proc.exitCode !== null) throw e
      await new Promise((r) => setTimeout(r, 300))
    }
  }
  const context = browser.contexts()[0]
  const page = context.pages()[0] ?? (await context.waitForEvent('page'))
  // La página puede estar visible antes de que Tauri inyecte su puente.
  await page.waitForFunction(() => '__TAURI_INTERNALS__' in window)
  const app = {
    process: () => proc,
    firstWindow: () => Promise.resolve(page),
    // Ventanas nuevas (el celu simulado de celular-terminal): llegan como páginas nuevas del mismo WebView2.
    waitForEvent: (evento: string) => (evento === 'window' ? context.waitForEvent('page') : Promise.reject(new Error(`Evento no soportado: ${evento}`)))
  } as unknown as ElectronApplication
  procs.set(app, proc)
  datos.set(app, userData)
  await expect.poll(async () => (await estadoDeVentana(app)).visible).toBe(true)
  await fijarTamano(app, 1280, 800)
  await page.waitForLoadState('domcontentloaded')
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  return { app, page, userData }
}

export async function launchSloth(seed: Seed = {}): Promise<{ app: ElectronApplication; page: Page; userData: string }> {
  const userData = mkdtempSync(join(tmpdir(), USERDATA_PREFIX))
  seedUserData(userData, seed)
  if (process.env.SLOTH_E2E_RUNTIME === 'tauri') return launchTauri(userData, seed)
  const app = await electron.launch({
    args: ['--force-device-scale-factor=1', ...(seed.chromiumArgs ?? []), '.'],
    env: { ...process.env, SLOTH_USER_DATA: userData, SLOTH_INPROCESS: '1', ELECTRON_RENDERER_URL: '' }
  })
  procs.set(app, app.process())
  datos.set(app, userData)
  const page = await app.firstWindow()
  // La ventana arranca oculta y se muestra al terminar de dibujarse (ready-to-show).
  await expect.poll(async () => (await estadoDeVentana(app)).visible).toBe(true)
  await fijarTamano(app, 1280, 800)
  await page.waitForLoadState('domcontentloaded')
  // Las fuentes son parte de la captura: se espera a que carguen.
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  return { app, page, userData }
}

/** Cierra Sloth sin preguntas (el aviso de la X es nativo y frenaría el cierre) y borra sus datos de prueba. */
export async function closeSloth(app: ElectronApplication, userData: string): Promise<void> {
  const proc = procs.get(app)
  if (proc && proc.exitCode === null) {
    const closed = new Promise<void>((r) => proc.once('exit', () => r()))
    await salir(app).catch(() => undefined)
    // Si no cierra en 5 s, se mata.
    await Promise.race([closed, new Promise((r) => setTimeout(r, 5000))])
    if (proc.exitCode === null) proc.kill()
  }
  // Los procesos hijos de Chromium tardan un poco más en soltar sus archivos. Lo que quede, lo barre global-teardown.
  await new Promise((r) => setTimeout(r, 300))
  try {
    rmSync(userData, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
  } catch {
    /* lo borra global-teardown */
  }
}

export const test = base.extend<{ seed: Seed; sloth: { app: ElectronApplication; page: Page } }>({
  seed: [{}, { option: true }],
  sloth: async ({ seed }, use) => {
    const { app, page, userData } = await launchSloth(seed)
    await use({ app, page })
    await closeSloth(app, userData)
  }
})

export { expect }

export const enTauri = process.env.SLOTH_E2E_RUNTIME === 'tauri'

/**
 * Lo que las pruebas le piden al main: en Electron, `app.evaluate`; en Tauri, un canal `e2e:*` de Rust
 * (src-tauri/src/e2e.rs, que solo existe con SLOTH_E2E=1).
 */
export async function pedirARust(app: ElectronApplication, canal: string, ...args: unknown[]): Promise<unknown> {
  const page = await app.firstWindow()
  return (
    page
      .evaluate(
        ([c, a]) => (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, p: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__.invoke('ipc_invoke', { channel: c, args: a }),
        [canal, args] as [string, unknown[]]
      )
      // Si lo que se pide cierra la app, la página desaparece antes de que llegue la respuesta (con Electron, no).
      .catch((e: unknown) => {
        if (/context was destroyed|Target (page, context or browser )?has been closed|Target closed|has been closed/i.test(String(e))) return undefined
        throw e
      })
  )
}

/** La carpeta de datos de prueba de esa app (`app.getPath('userData')`). */
export function carpetaDeDatos(app: ElectronApplication): string {
  const d = datos.get(app)
  if (!d) throw new Error('Esa app no la abrió launchSloth.')
  return d
}

export function estadoDeVentana(app: ElectronApplication): Promise<{ count: number; visible: boolean }> {
  if (enTauri) return pedirARust(app, 'e2e:ventana:estado') as Promise<{ count: number; visible: boolean }>
  return app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()
    return { count: w.length, visible: w[0]?.isVisible() ?? false }
  })
}

/** Tamaño de la ventana (sin maximizar). En Tauri va en pixeles físicos: las pruebas fuerzan la escala 1. */
export async function fijarTamano(app: ElectronApplication, ancho: number, alto: number): Promise<void> {
  if (enTauri) return void (await pedirARust(app, 'e2e:ventana:tamano', ancho, alto))
  await app.evaluate(
    ({ BrowserWindow }, [w, h]) => {
      const v = BrowserWindow.getAllWindows()[0]
      v.unmaximize()
      v.setSize(w, h)
    },
    [ancho, alto]
  )
}

/** Tamaño del contenido: lo que mide la página (`innerWidth` × `innerHeight`). */
export async function fijarTamanoDeContenido(app: ElectronApplication, ancho: number, alto: number): Promise<void> {
  if (enTauri) return void (await pedirARust(app, 'e2e:ventana:tamano', ancho, alto))
  await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setContentSize(w, h), [ancho, alto])
}

/** Toca la X de la ventana (lo mismo que hace Windows). */
export async function cerrarConX(app: ElectronApplication): Promise<void> {
  if (enTauri) return void (await pedirARust(app, 'e2e:ventana:cerrar'))
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close())
}

/** Otra ventana que abre una URL, como el celu: llega a `app.waitForEvent('window')`. */
export async function abrirVentana(app: ElectronApplication, url: string, ancho: number, alto: number): Promise<void> {
  if (enTauri) return void (await pedirARust(app, 'e2e:ventana:abrir', url, ancho, alto))
  await app.evaluate(
    ({ BrowserWindow }, [u, w, h]) => {
      const v = new BrowserWindow({ width: w, height: h, show: true, webPreferences: { sandbox: true, contextIsolation: true } })
      void v.loadURL(u)
    },
    [url, ancho, alto] as [string, number, number]
  )
}

/** Un evento del main a la interfaz, como `webContents.send`. */
export async function enviarALaUi(app: ElectronApplication, canal: string, ...args: unknown[]): Promise<void> {
  if (enTauri) return void (await pedirARust(app, 'e2e:ui:enviar', canal, ...args))
  await app.evaluate(({ BrowserWindow }, [c, a]) => BrowserWindow.getAllWindows()[0]!.webContents.send(c, ...a), [canal, args] as [string, unknown[]])
}

/** Cierra la app sin pasar por la X. */
export async function salir(app: ElectronApplication): Promise<void> {
  if (enTauri) return void (await pedirARust(app, 'e2e:salir', 0))
  await app.evaluate(({ app: a }) => a.exit(0))
}

/** Desde acá, los enlaces que la app mandaría al navegador se anotan y no se abren. */
export async function espiarNavegador(app: ElectronApplication): Promise<void> {
  if (enTauri) return void (await pedirARust(app, 'e2e:enlaces:espiar'))
  await app.evaluate(({ shell }) => {
    const g = globalThis as { __abiertos?: string[] }
    g.__abiertos = []
    shell.openExternal = async (u: string) => {
      g.__abiertos?.push(u)
    }
  })
}

export function enlacesAbiertos(app: ElectronApplication): Promise<string[]> {
  if (enTauri) return pedirARust(app, 'e2e:enlaces:abiertos') as Promise<string[]>
  return app.evaluate(() => (globalThis as { __abiertos?: string[] }).__abiertos ?? [])
}
