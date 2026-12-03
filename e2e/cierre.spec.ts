import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { test, expect, launchSloth, closeSloth, cerrarConX, estadoDeVentana, pedirARust, type SlothApp } from './sloth'

/**
 * Aviso al cerrar con la X. El diálogo es nativo (Playwright no lo ve) y es de Rust (src-tauri/src/handlers/tray.rs):
 * con SLOTH_E2E no lo abre, contesta lo que se le fija con `e2e:dialogos:responder` y anota lo que habría mostrado.
 */

interface Answer {
  response: number
  checkboxChecked?: boolean
}

async function stubDialog(app: SlothApp, answer: Answer): Promise<void> {
  await pedirARust(app, 'e2e:dialogos:responder', answer)
}

type Shown = { message: string; detail: string; buttons: string[]; type: string; checkboxLabel: string }
const shownDialogs = (app: SlothApp): Promise<Shown[]> => pedirARust(app, 'e2e:dialogos:vistos') as Promise<Shown[]>

/** Espera a que la terminal del espacio esté corriendo: el panel de espacios dice su estado (ni cerrada ni dormida). */
async function terminalRunning(page: Page): Promise<void> {
  await expect(page.locator('.xterm')).toHaveCount(1)
  await expect(page.getByRole('button', { name: /^web, .*, (Listo|Trabajando|Te necesita|Terminó)(,|$)/ })).toBeVisible()
}

const conTerminal = { workspaces: [{ id: 'ws-cierre', name: 'web', open: true }] }

test.describe('con una terminal abierta', () => {
  test.use({ seed: conTerminal })

  test('pregunta antes de cerrar y Cancelar deja Sloth abierto', async ({ sloth: { app, page } }) => {
    await terminalRunning(page)
    await stubDialog(app, { response: 2 })
    await cerrarConX(app)

    await expect.poll(async () => (await shownDialogs(app)).length).toBe(1)
    const [d] = await shownDialogs(app)
    expect(d.message).toBe('¿Cerrar Sloth?')
    expect(d.detail).toContain('Tenés 1 terminal abierta.')
    expect(d.detail).toContain('Siguen corriendo en segundo plano')
    expect(d.buttons).toEqual(['Cerrar Sloth', 'Ocultar en la bandeja', 'Cancelar'])
    expect(d.checkboxLabel).toBe('No volver a preguntar')

    expect(await estadoDeVentana(app)).toEqual({ count: 1, visible: true })
  })

  test('Ocultar en la bandeja esconde la ventana sin cerrar', async ({ sloth: { app, page } }) => {
    await terminalRunning(page)
    await stubDialog(app, { response: 1 })
    await cerrarConX(app)
    await expect.poll(() => estadoDeVentana(app)).toEqual({ count: 1, visible: false })
  })

  test('Cerrar Sloth cierra la app', async ({ sloth: { app, page } }) => {
    await terminalRunning(page)
    await stubDialog(app, { response: 0 })
    const exited = new Promise<void>((r) => app.process().once('exit', () => r()))
    await cerrarConX(app)
    await exited
  })
})

test('«No volver a preguntar» + Cerrar apaga el aviso en Configuración', async () => {
  const { app, page, userData } = await launchSloth(conTerminal)
  try {
    await terminalRunning(page)
    await stubDialog(app, { response: 0, checkboxChecked: true })
    const exited = new Promise<void>((r) => app.process().once('exit', () => r()))
    await cerrarConX(app)
    await exited
    const saved = JSON.parse(readFileSync(join(userData, 'perfiles', 'principal', 'features', 'settings.json'), 'utf8')) as { confirmQuit?: boolean }
    expect(saved.confirmQuit).toBe(false)
  } finally {
    await closeSloth(app, userData)
  }
})

test.describe('con «Dejar las terminales vivas» apagado', () => {
  test.use({ seed: { ...conTerminal, settings: { keepTerminalsAlive: false } } })

  test('avisa que las terminales se cortan', async ({ sloth: { app, page } }) => {
    await terminalRunning(page)
    await stubDialog(app, { response: 2 })
    await cerrarConX(app)
    await expect.poll(async () => (await shownDialogs(app)).length).toBe(1)
    const [d] = await shownDialogs(app)
    expect(d.type).toBe('warning')
    expect(d.detail).toContain('Se van a cerrar junto con el Claude de cada una')
  })
})

test.describe('sin terminales abiertas', () => {
  test('cierra directo, sin preguntar', async ({ sloth: { app } }) => {
    await stubDialog(app, { response: 2 })
    const exited = new Promise<void>((r) => app.process().once('exit', () => r()))
    await cerrarConX(app)
    // Si hubiera preguntado, la respuesta «Cancelar» lo habría dejado abierto.
    await exited
  })
})

test.describe('con «Preguntar antes de cerrar» apagado', () => {
  test.use({ seed: { ...conTerminal, settings: { confirmQuit: false } } })

  test('cierra directo aunque haya terminales', async ({ sloth: { app, page } }) => {
    await terminalRunning(page)
    await stubDialog(app, { response: 2 })
    const exited = new Promise<void>((r) => app.process().once('exit', () => r()))
    await cerrarConX(app)
    await exited
  })
})
