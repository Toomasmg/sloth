import { networkInterfaces } from 'node:os'
import { chromium, devices, webkit, type BrowserContext, type Page } from '@playwright/test'
import { test, expect } from './sloth'
import { shellReady } from './terminal'
import { abrirMas, claveQr, emparejar } from './celular-celu'
import { elegirIp } from './celu/red'

/**
 * La terminal desde el celu, de punta a punta con celus simulados (sin capturas). El Galaxy va en Chromium y el
 * iPhone en WebKit: no son un teléfono real (no prueban el teclado virtual de verdad ni el rendimiento de un celu lento).
 */
test.use({ seed: { workspaces: [{ id: 'ws-web', name: 'web', open: true }] } })

const ip = elegirIp(networkInterfaces())

const CELUS = [
  { nombre: 'Galaxy S9+', motor: chromium, ficha: devices['Galaxy S9+'] },
  { nombre: 'iPhone 13', motor: webkit, ficha: devices['iPhone 13'] }
]

interface Registro {
  consola: string[]
  fallos: string[]
  /** Pedidos de /api/terminal que la propia página cortó justo al cerrar la terminal: el «mirar» que tenía abierto. */
  cortados: string[]
  /** Cuándo se tocó «Volver a las sesiones» por última vez (Date.now()). */
  cierre: number
  estados: Record<string, number[]>
  mayor: number
}

function vigilar(p: Page): Registro {
  const r: Registro = { consola: [], fallos: [], cortados: [], cierre: 0, estados: {}, mayor: 0 }
  p.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') r.consola.push(`${m.type()}: ${m.text()}`)
  })
  p.on('pageerror', (e) => r.consola.push(`pageerror: ${e.message}`))
  p.on('requestfailed', (q) => {
    if (q.url().includes('fonts.g')) return
    const motivo = `${q.url()} ${q.failure()?.errorText}`
    // Al cerrar la terminal la página corta el «mirar» que la PC tiene abierto: no es un fallo. Un corte en otro momento
    // (el watchdog de un pedido colgado, por ejemplo) sí lo es.
    const alCerrar = Date.now() - r.cierre < 3000
    if (alCerrar && new URL(q.url()).pathname === '/api/terminal' && /ERR_ABORTED|cancel/i.test(q.failure()?.errorText ?? '')) r.cortados.push(motivo)
    else r.fallos.push(motivo)
  })
  p.on('response', (s) => {
    const ruta = new URL(s.url()).pathname
    ;(r.estados[ruta] ??= []).push(s.status())
    if (ruta === '/api/terminal') void s.body().then((b) => (r.mayor = Math.max(r.mayor, b.length)), () => undefined)
  })
  return r
}

// Chromium no deja cambiar el tamaño de la ventana en emulación móvil con setViewportSize: se hace por el protocolo.
async function medida(ctx: BrowserContext, p: Page, motor: string, width: number, height: number): Promise<void> {
  if (motor !== 'chromium') return p.setViewportSize({ width, height })
  const cdp = await ctx.newCDPSession(p)
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true })
}

test('Celular movil: la terminal anda en un Galaxy y un iPhone simulados, con salida grande y teclado virtual', async ({ sloth: { app, page } }) => {
  test.skip(!ip, 'Esta PC no tiene una red privada: no hay dónde abrir el servidor.')
  test.setTimeout(300_000)
  await shellReady(page)
  await page.keyboard.press('Control+k')
  await page.getByRole('combobox').first().fill('Ver Sloth en el celular')
  await page.keyboard.press('Enter')
  const panel = page.getByRole('dialog', { name: 'Celular' })
  await abrirMas(panel)
  await panel.getByLabel('Puerto').fill('47391')
  await panel.getByRole('button', { name: 'Guardar' }).first().click()
  await panel.getByRole('switch', { name: 'Ver Sloth en el celu' }).click()
  await expect(panel.getByRole('img', { name: /Código QR/ })).toBeVisible()
  const clave = await emparejar(panel, `http://${ip}:47391`, await claveQr(app))
  const url = `http://${ip}:47391/#k=${clave}`

  // Sin la terminal prendida no hay botón; al prenderla aparece sola.
  const navegadorSin = await chromium.launch()
  try {
    const celSin = await (await navegadorSin.newContext(devices['Galaxy S9+'])).newPage()
    await celSin.goto(url)
    await expect(celSin.getByText('web', { exact: true })).toBeVisible()
    await expect(celSin.getByRole('button', { name: /terminal de web/i })).toHaveCount(0)
    await panel.getByRole('radio', { name: 'Con terminal', exact: true }).click()
    await expect(celSin.getByRole('button', { name: 'Abrir la terminal de web' })).toBeVisible()
  } finally {
    await navegadorSin.close()
  }

  for (const celu of CELUS) {
    const navegador = await celu.motor.launch()
    try {
      const ctx = await navegador.newContext(celu.ficha)
      const cel = await ctx.newPage()
      const reg = vigilar(cel)
      await cel.goto(url)
      await expect(cel.getByText('web', { exact: true })).toBeVisible()
      await cel.getByRole('button', { name: 'Abrir la terminal de web' }).click()
      const term = cel.getByRole('dialog', { name: 'web' })
      await expect(term).toBeVisible()
      const pantalla = term.locator('.xterm-rows')
      await expect(pantalla).toContainText(/shell-lista|fin-grande/, { timeout: 15_000 })

      // Se escribe en la propia terminal: el toque enfoca el textarea de xterm y lo tipeado sale por onData.
      const escribir = async (texto: string): Promise<void> => {
        await term.locator('.xterm-screen').click()
        await cel.keyboard.insertText(texto)
        await cel.keyboard.press('Enter')
      }
      const marca = `celu-escribe-${celu.nombre.length}`
      const veces = async (): Promise<number> => ((await pantalla.textContent()) ?? '').split(marca).length - 1
      await escribir(`Write-Output ('celu-' + 'escribe-' + '${celu.nombre.length}')`)
      await expect.poll(veces).toBe(1)

      // Las teclas llegan a la PC: ↑ trae el comando anterior y Enter lo corre; Ctrl C corta lo que está andando.
      await term.getByRole('button', { name: 'Flecha arriba' }).click()
      await term.getByRole('button', { name: 'Enter' }).click()
      await expect.poll(veces).toBe(2)
      await escribir('Start-Sleep 60')
      // Un Ctrl C que llega antes de que la shell arranque el comando se pierde: se repite hasta que aparece el prompt de nuevo.
      // El prompt depende del perfil de PowerShell de la PC: «❯» con uno armado, «PS C:\…>» sin perfil.
      const prompts = async (): Promise<number> => (((await pantalla.textContent()) ?? '').match(/❯|PS [^>\n]*>/g) ?? []).length
      const conSleep = await prompts()
      await expect
        .poll(
          async () => {
            await term.getByRole('button', { name: 'Control C' }).click()
            return (await prompts()) > conSleep
          },
          { intervals: [800], timeout: 20_000 }
        )
        .toBe(true)
      await escribir("Write-Output ('tras-' + 'cc')")
      await expect(pantalla).toContainText('tras-cc', { timeout: 10_000 })
      for (const tecla of ['Tab', 'Esc', 'Flecha izquierda', 'Flecha derecha', 'Flecha abajo']) await term.getByRole('button', { name: tecla, exact: true }).click()

      // El cuadro propio (el del dictado y el autocorrector) manda el texto y el Enter.
      const cuadro = term.getByRole('textbox', { name: 'Mensaje para la terminal' })
      await cuadro.fill("Write-Output ('desde-' + 'cuadro')")
      await term.getByRole('button', { name: 'Mandar' }).click()
      await expect(pantalla).toContainText('desde-cuadro', { timeout: 10_000 })
      await expect(cuadro).toHaveValue('')

      // Salida grande, como la de una sesión de Claude Code: un color distinto por letra, miles de ESC.
      // Una marca por celu: el «fin-grande» del celu anterior sigue en la misma terminal y no vale como fin de esta salida.
      const finGrande = `fin-grande-${celu.nombre.length}`
      await escribir(`$e=[char]27; 1..2000 | % { -join (1..20 | % { "$e[3$($_ % 7 + 1)mx" }) }; Write-Output ('fin-' + 'grande-${celu.nombre.length}')`)
      await expect(pantalla).toContainText(finGrande, { timeout: 30_000 })

      // Reabrir con ese historial: la foto inicial pesa lo que pesa el visor.
      reg.cierre = Date.now()
      await term.getByRole('button', { name: 'Volver a las sesiones' }).click()
      await expect(term).toBeHidden()
      await cel.getByRole('button', { name: 'Abrir la terminal de web' }).click()
      await expect(cel.getByRole('dialog', { name: 'web' }).locator('.xterm-rows')).toContainText(finGrande, { timeout: 15_000 })
      await expect(cel.locator('#term-aviso')).toBeHidden()
      expect(reg.mayor, `la respuesta más grande que vio ${celu.nombre}`).toBeLessThan(200_000)
      test.info().annotations.push({ type: `respuesta mayor de ${celu.nombre}`, description: String(reg.mayor) })

      // Teclado virtual: la ventana visible se achica a la mitad; después, el celu acostado.
      const teclas = cel.getByRole('dialog', { name: 'web' }).getByRole('button', { name: 'Control C' })
      await medida(ctx, cel, celu.motor.name(), celu.ficha.viewport.width, Math.round(celu.ficha.viewport.height / 2))
      await expect(teclas).toBeInViewport()
      await medida(ctx, cel, celu.motor.name(), celu.ficha.viewport.height, celu.ficha.viewport.width)
      await expect(teclas).toBeInViewport()

      // La vista se cambia sin tocar la terminal de la PC.
      await cel.getByRole('button', { name: /^Vista PC/ }).click()
      await expect(cel.getByRole('button', { name: /^Vista celu/ })).toBeVisible()
      reg.cierre = Date.now()
      await cel.getByRole('button', { name: 'Volver a las sesiones' }).click()
      await expect(cel.getByRole('dialog', { name: 'web' })).toBeHidden()

      expect(reg.consola, `consola de ${celu.nombre}`).toEqual([])
      expect(reg.fallos, `pedidos fallidos de ${celu.nombre}`).toEqual([])
      expect(reg.cortados.length, `«mirar» cortados de ${celu.nombre}: uno por cada vez que se cerró la terminal`).toBeLessThanOrEqual(2)
      expect(reg.estados['/xterm.js']).toEqual([200])
      expect(reg.estados['/xterm.css']).toEqual([200])
      await ctx.close()
    } finally {
      await navegador.close()
    }
  }

  // Con «Desde cualquier red» (la página remota define slothFetch) el botón está pero apagado, y la nota dice cómo.
  const navegador = await chromium.launch()
  try {
    const ctx = await navegador.newContext(devices['Galaxy S9+'])
    await ctx.addInitScript(() => {
      const ahora = Date.now()
      ;(window as unknown as { slothFetch: () => Promise<unknown> }).slothFetch = () =>
        Promise.resolve({
          status: 200,
          ok: true,
          json: () => Promise.resolve({ ahora, aprobar: false, terminal: false, terminalEnWifi: true, cuentas: [], pedidos: [], sesiones: [{ id: 'ws-web', nombre: 'web', cuentaId: 'x', estado: 'idle', desde: ahora }] })
        })
    })
    const cel = await ctx.newPage()
    const reg = vigilar(cel)
    await cel.goto(url)
    await expect(cel.getByText('web', { exact: true })).toBeVisible()
    await expect(cel.getByRole('button', { name: /Terminal de web: escaneá el QR del Wi-Fi/ })).toBeDisabled()
    await expect(cel.locator('#term-nota')).toContainText('Escaneá el QR del Wi-Fi de casa')
    expect(reg.consola).toEqual([])
  } finally {
    await navegador.close()
  }
})
