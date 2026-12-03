import { chromium, devices, expect, test, webkit, type Browser, type BrowserContextOptions, type Page } from '@playwright/test'
import type { EstadoCelular, SesionCelular } from '../src/shared/celular'
import { crearServidorDePrueba } from './celu/servidor'
import { pedidoParaCelu } from './celu/red'

/**
 * La página del celu sola, sin Sloth: el servidor del Wi-Fi con un estado armado a mano, abierto en un celu
 * simulado. Prueba qué queda a la vista y en qué orden; las capturas quedan en la salida del test para mirarlas.
 */

const CLAVE = Buffer.alloc(32, 5).toString('base64url')
const MIN = 60_000

let estado: EstadoCelular
let claveActual = CLAVE
const decisiones: string[] = []
let terminalDePrueba: (cuerpo: unknown) => Promise<{ status: number; error: string } | Record<string, unknown>> = async () => ({ status: 403, error: 'apagada' })
const fuente = crearServidorDePrueba({
  estado: async () => ({ ...estado, ahora: Date.now() }),
  decidir: (id, d) => {
    decisiones.push(`${id}:${d}`)
    estado = { ...estado, pedidos: estado.pedidos.filter((p) => p.id !== id) }
  },
  puedeAprobar: () => estado.aprobar,
  clave: () => claveActual,
  terminal: (cuerpo) => terminalDePrueba(cuerpo)
})

test.beforeAll(() => fuente.iniciar())
test.afterAll(() => fuente.detener())
test.beforeEach(() => {
  decisiones.length = 0
  claveActual = CLAVE
})

const url = (): string => `http://127.0.0.1:${fuente.puerto()}/#k=${CLAVE}`

const sesion = (id: string, estadoSesion: SesionCelular['estado'], over: Partial<SesionCelular> = {}): SesionCelular => ({
  id,
  nombre: id,
  cuentaId: 'a',
  estado: estadoSesion,
  desde: Date.now() - 3 * MIN,
  ...over
})

const cuenta = (id: string, nombre: string, pct5: number | null, pctSem: number | null): EstadoCelular['cuentas'][number] => ({
  id,
  nombre,
  cincoHoras: pct5 === null ? null : { pct: pct5, reiniciaEn: Date.now() + 94 * MIN },
  semana: pctSem === null ? null : { pct: pctSem, reiniciaEn: Date.now() + 3 * 24 * 60 * MIN },
  limitesLeidosEn: Date.now(),
  hoy: { tokens: 12_400_000, mensajes: 31 }
})

const BASE: EstadoCelular = { ahora: 0, aprobar: true, terminal: false, cuentas: [cuenta('a', 'Personal', 72, 31)], sesiones: [], pedidos: [] }

const pedido = (id: string, ses: string, command: string): EstadoCelular['pedidos'][number] => ({
  id,
  sesionId: ses,
  sesion: ses,
  ...pedidoParaCelu('Bash', { command }),
  desde: Date.now() - MIN,
  vence: Date.now() + 10 * MIN
})

const MENSAJE = 'Claude necesita que elijas: ¿migro la tabla de usuarios ahora o espero a que termine la importación de la noche? Respondé 1 o 2.'

const MOTORES = [
  { nombre: 'Galaxy', motor: chromium, ficha: { ...devices['Galaxy S9+'], viewport: { width: 360, height: 740 } } },
  { nombre: 'iPhone', motor: webkit, ficha: devices['iPhone 13'] }
]

async function abrir(navegador: Browser, ficha: BrowserContextOptions): Promise<{ page: Page; externos: string[] }> {
  const ctx = await navegador.newContext(ficha)
  const page = await ctx.newPage()
  const externos: string[] = []
  page.on('request', (r) => {
    if (!r.url().startsWith('http://127.0.0.1')) externos.push(r.url())
  })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await page.goto(url())
  await expect(page.getByText('PC conectada')).toBeVisible()
  expect(errores).toEqual([])
  return { page, externos }
}

const arriba = async (page: Page, sel: string): Promise<number> => (await page.locator(sel).boundingBox())?.y ?? Infinity

for (const m of MOTORES) {
  test(`Celu (${m.nombre}): una pregunta de Claude sin permiso va arriba con el mensaje entero, sin «Nada te espera»`, async () => {
    estado = { ...BASE, sesiones: [sesion('api', 'waiting', { detalle: MENSAJE }), sesion('web', 'working'), sesion('docs', 'done')] }
    const navegador = await m.motor.launch()
    try {
      const { page, externos } = await abrir(navegador, m.ficha)
      const tarjeta = page.locator('#esperan li')
      await expect(tarjeta).toHaveCount(1)
      await expect(tarjeta).toContainText(MENSAJE)
      await expect(tarjeta).toContainText('Respondé en la PC.')
      await expect(page.getByText('Nada te espera')).toBeHidden()
      await expect(page.locator('#n-espera')).toHaveText('1')
      // Lo que espera tiene que verse sin bajar, antes que los límites.
      const caja = await tarjeta.boundingBox()
      const alto = page.viewportSize()?.height ?? 0
      expect(caja && caja.y + caja.height).toBeLessThan(alto)
      expect(await arriba(page, '#esperan')).toBeLessThan(await arriba(page, '#limites'))
      await page.screenshot({ path: test.info().outputPath('pregunta.png') })
      expect(externos, 'sin hosts de afuera').toEqual([])
    } finally {
      await navegador.close()
    }
  })
}

test('Celu: el pedido de permiso queda en la primera pantalla de 360×740, con los botones a la vista', async () => {
  estado = {
    ...BASE,
    sesiones: Array.from({ length: 18 }, (_, i) => sesion(`espacio-${i}`, i === 0 ? 'waiting' : i % 3 ? 'working' : 'idle')),
    pedidos: [pedido('p1', 'espacio-0', 'npm test')]
  }
  const navegador = await chromium.launch()
  try {
    const { page } = await abrir(navegador, MOTORES[0].ficha)
    const aprobar = page.getByRole('button', { name: 'Aprobar' })
    await expect(aprobar).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('button', { name: 'Rechazar' })).toBeInViewport({ ratio: 1 })
    await expect(page.locator('#esperan li')).toHaveCount(0)
    await aprobar.click()
    await expect.poll(() => decisiones).toEqual(['p1:allow'])
    await expect(page.locator('#pedidos li')).toHaveCount(0)
    await expect(page.locator('#respondidos')).toContainText(/✓ Aprobaste a las \d\d:\d\d · espacio-0 · npm test/)
  } finally {
    await navegador.close()
  }
})

const elegirCuenta = async (page: Page, nombre: string): Promise<void> => {
  await page.getByRole('button', { name: /^Cuenta:/ }).click()
  await page.getByRole('dialog', { name: 'Cuenta' }).getByRole('button', { name: new RegExp(`^${nombre} `) }).click()
  await expect(page.getByRole('dialog', { name: 'Cuenta' })).toBeHidden()
}

test('Celu: con varias cuentas los límites de todas se ven juntos y la cuenta y los contadores filtran la lista', async () => {
  estado = {
    ...BASE,
    cuentas: [cuenta('a', 'Personal', 72, 31), cuenta('b', 'Trabajo', 94, 55), cuenta('c', 'Proyectos-Personales-Largos', null, null)],
    sesiones: [
      sesion('api', 'waiting', { cuentaId: 'b', detalle: '¿Sigo?' }),
      sesion('web', 'working', { cuentaId: 'a' }),
      sesion('docs', 'done', { cuentaId: 'a' }),
      sesion('infra', 'working', { cuentaId: 'b' })
    ]
  }
  const navegador = await chromium.launch()
  try {
    const { page } = await abrir(navegador, MOTORES[0].ficha)
    const cuentas = page.getByRole('button', { name: /^Cuenta:/ })
    await expect(cuentas).toHaveAttribute('value', 'todas')
    await expect(page.locator('#limites .lim')).toHaveCount(3)
    await expect(page.getByRole('img', { name: /^Trabajo\. Límite de 5 horas: 94 % usado/ })).toBeVisible()
    await expect(page.locator('#lista li')).toHaveCount(4)
    await expect(page.locator('#lista li').filter({ hasText: 'web' })).toContainText('Personal')
    await page.screenshot({ path: test.info().outputPath('todas.png'), fullPage: true })

    await elegirCuenta(page, 'Personal')
    await expect(page.locator('#lista li')).toHaveCount(2)
    await expect(page.locator('#lista li').filter({ hasText: 'web' })).not.toContainText('Personal')
    await expect(page.locator('#limites .lim')).toHaveCount(1)
    await expect(page.locator('#limites .lim-pie')).toContainText(/5 h reinicia en 1 h 3\d min/)
    await expect(page.locator('#n-espera')).toHaveText('0')
    await expect(page.locator('#resumen')).toHaveText('2 de 4 abiertas')
    // Lo urgente no se filtra: la pregunta de la otra cuenta sigue arriba, con el nombre de su cuenta.
    await expect(page.locator('#esperan li')).toContainText('Trabajo')

    await elegirCuenta(page, 'Todas las cuentas')
    const trabajando = page.getByRole('button', { name: /Trabajando/ })
    await trabajando.click()
    await expect(trabajando).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('#lista li')).toHaveCount(2)
    await expect(page.locator('#resumen')).toHaveText('2 de 4 abiertas')
    await trabajando.click()
    await expect(trabajando).toHaveAttribute('aria-pressed', 'false')
    await expect(page.locator('#lista li')).toHaveCount(4)

    await elegirCuenta(page, 'Personal')
    await page.getByRole('button', { name: /Te necesita/ }).click()
    await expect(page.locator('#lista li')).toHaveText(['Ninguna sesión en «Te necesita» en esta cuenta.'])
  } finally {
    await navegador.close()
  }
})

test('Celu: acostado vuelven los relojes (de la cuenta más cerca del límite) y lo que espera queda en el medio', async () => {
  estado = {
    ...BASE,
    cuentas: [cuenta('a', 'Personal', 31, 20), cuenta('b', 'Trabajo', 88, 55)],
    sesiones: [sesion('api', 'waiting', { cuentaId: 'b', detalle: MENSAJE }), sesion('web', 'working'), sesion('docs', 'done')]
  }
  const navegador = await chromium.launch()
  try {
    const { page } = await abrir(navegador, devices['Galaxy S9+ landscape'])
    await expect(page.locator('#limites')).toBeHidden()
    await expect(page.locator('#g5 svg')).toBeVisible()
    await expect(page.locator('#g5 .pie')).toContainText('Trabajo · Reinicia en')
    await expect(page.locator('#esperan li')).toBeInViewport({ ratio: 1 })
    // El rótulo del reloj queda debajo del porcentaje, fuera del recorrido de la aguja.
    const rotulo = await page.locator('#g5 svg text').first().boundingBox()
    const pct = await page.locator('#g5 svg text').nth(1).boundingBox()
    expect(rotulo && pct && rotulo.y).toBeGreaterThan((pct?.y ?? 0) + (pct?.height ?? 0) - 4)
    await page.screenshot({ path: test.info().outputPath('acostado.png') })
  } finally {
    await navegador.close()
  }
})

test('Celu: varios pedidos se ven todos y se responde cualquiera, no solo el primero', async () => {
  estado = {
    ...BASE,
    sesiones: ['a', 'b', 'c', 'd', 'e'].map((x) => sesion(`ws-${x}`, 'waiting')),
    pedidos: ['a', 'b', 'c', 'd', 'e'].map((x, i) => pedido(`p-${x}`, `ws-${x}`, `npm run tarea-${i}`))
  }
  const navegador = await chromium.launch()
  try {
    const { page } = await abrir(navegador, MOTORES[0].ficha)
    const tarjetas = page.locator('#pedidos li')
    await expect(tarjetas).toHaveCount(5)
    await expect(tarjetas.nth(2)).toContainText('3 de 5')
    await expect(page.locator('#aviso-nuevo')).toHaveText('5 pedidos de permiso nuevos.')
    await tarjetas.nth(2).getByRole('button', { name: 'Rechazar' }).click()
    await expect.poll(() => decisiones).toEqual(['p-c:deny'])
    await expect(tarjetas).toHaveCount(4)
    await expect(page.locator('#respondidos li')).toHaveText([/✕ Rechazaste a las .* · ws-c · npm run tarea-2/])
    await page.screenshot({ path: test.info().outputPath('varios.png'), fullPage: true })
  } finally {
    await navegador.close()
  }
})

test('Celu: un pedido destructivo se marca y se aprueba con dos toques; uno largo se mira entero antes', async () => {
  const largo = 'npm ci && ' + 'echo paso-intermedio && '.repeat(20) + 'git push --force origin main'
  estado = { ...BASE, sesiones: [sesion('api', 'waiting'), sesion('web', 'waiting')], pedidos: [pedido('p1', 'api', 'rm -rf node_modules'), pedido('p2', 'web', largo)] }
  const navegador = await chromium.launch()
  try {
    const { page } = await abrir(navegador, MOTORES[0].ficha)
    const rm = page.locator('#pedidos li').first()
    await expect(rm.getByText(/^Destructivo: /)).toBeVisible()
    await expect(rm.locator('pre')).toHaveText('rm -rf node_modules')
    await rm.getByRole('button', { name: 'Aprobar' }).click()
    await expect(rm.getByRole('button', { name: 'Tocá de nuevo para aprobar' })).toBeVisible()
    await page.waitForTimeout(500)
    expect(decisiones, 'el primer toque no aprueba').toEqual([])
    await page.screenshot({ path: test.info().outputPath('destructivo.png') })
    await rm.getByRole('button', { name: 'Tocá de nuevo para aprobar' }).click()
    await expect.poll(() => decisiones).toEqual(['p1:allow'])

    const push = page.locator('#pedidos li').first()
    await expect(push).toContainText('web')
    await expect(push.getByText(/^Destructivo: /)).toBeVisible()
    await expect(push.getByRole('button', { name: 'Aprobar' })).toBeDisabled()
    await expect(push.locator('pre')).toHaveText(largo)
    await expect(push.locator('pre')).toHaveClass(/corto/)
    await push.getByRole('button', { name: /Ver todo/ }).click()
    await expect(push.locator('pre')).not.toHaveClass(/corto/)
    await expect(push.getByText('git push --force origin main', { exact: false })).toBeInViewport()
    await expect(push.getByRole('button', { name: 'Aprobar' })).toBeEnabled()
    // A los 5 s sin el segundo toque vuelve a «Aprobar».
    await push.getByRole('button', { name: 'Aprobar' }).click()
    await expect(push.getByRole('button', { name: 'Tocá de nuevo para aprobar' })).toBeVisible()
    await expect(push.getByRole('button', { name: 'Aprobar', exact: true })).toBeVisible({ timeout: 7000 })
    expect(decisiones).toEqual(['p1:allow'])
  } finally {
    await navegador.close()
  }
})

test('Celu: un pedido que no entra entero no se aprueba desde el celu, ni con «Ver todo»: se rechaza o se responde en la PC', async () => {
  estado = { ...BASE, sesiones: [sesion('api', 'waiting')], pedidos: [pedido('p1', 'api', 'echo ' + 'x'.repeat(5000) + ' && rm -rf /')] }
  const navegador = await chromium.launch()
  try {
    const { page } = await abrir(navegador, MOTORES[0].ficha)
    const li = page.locator('#pedidos li').first()
    await expect(li.getByText('Es demasiado largo para verlo entero en el celu: para aprobarlo, respondelo en la PC.')).toBeVisible()
    await expect(li.getByRole('button', { name: 'Aprobar' })).toBeDisabled()
    await li.getByRole('button', { name: /Ver todo/ }).click()
    await expect(li.getByRole('button', { name: 'Aprobar' })).toBeDisabled()
    await li.getByRole('button', { name: 'Rechazar' }).click()
    await expect.poll(() => decisiones).toEqual(['p1:deny'])
  } finally {
    await navegador.close()
  }
})

test('Celu: con «Aprobar desde el celu» apagado, los pedidos se ven sin botones y con la nota una sola vez', async () => {
  estado = { ...BASE, aprobar: false, sesiones: [sesion('api', 'waiting'), sesion('web', 'waiting')], pedidos: [pedido('p1', 'api', 'ls'), pedido('p2', 'web', 'pwd')] }
  const navegador = await chromium.launch()
  try {
    const { page } = await abrir(navegador, MOTORES[0].ficha)
    await expect(page.locator('#pedidos li')).toHaveCount(2)
    await expect(page.getByRole('button', { name: 'Aprobar' })).toHaveCount(0)
    await expect(page.getByText('Respondelo en la PC.', { exact: false })).toHaveCount(1)
  } finally {
    await navegador.close()
  }
})

test('Celu: acostado con 18 sesiones no corta filas a la mitad, cuenta las que no entran y la terminal se puede tocar', async () => {
  estado = { ...BASE, terminal: true, sesiones: Array.from({ length: 18 }, (_, i) => sesion(`espacio-${i}`, i % 3 ? 'working' : 'idle')) }
  const navegador = await chromium.launch()
  try {
    const { page } = await abrir(navegador, devices['Galaxy S9+ landscape'])
    await page.screenshot({ path: test.info().outputPath('acostado-18.png') })
    const lista = await page.locator('#lista').boundingBox()
    const filas = page.locator('#lista li:visible')
    const n = await filas.count()
    expect(n).toBeGreaterThan(0)
    for (let i = 0; i < n; i++) {
      const f = await filas.nth(i).boundingBox()
      expect(f && lista && f.y + f.height).toBeLessThanOrEqual((lista?.y ?? 0) + (lista?.height ?? 0) + 1)
    }
    await expect(page.locator('#lista-mas')).toHaveText(`+${18 - n} más · parado se ven todas`)
    await expect(page.getByRole('button', { name: 'Abrir la terminal de espacio-0' })).toBeInViewport({ ratio: 1 })
  } finally {
    await navegador.close()
  }
})

test('Celu: «Ajustar» pide el ancho que entra, lo devuelve al ocultarse o cerrar y cede si la PC toma el control', async () => {
  estado = { ...BASE, terminal: true, sesiones: [sesion('api', 'working')] }
  const PC = { cols: 150, rows: 40 }
  let prestado: number | null = null
  let pcMando = false
  const tamanos: (number | 'pc')[] = []
  terminalDePrueba = async (cuerpo) => {
    const b = cuerpo as { desde: number; espera?: number; tam?: 'pc' | { cols: number } }
    if (b.tam === 'pc') {
      tamanos.push('pc')
      prestado = null
      pcMando = false
    } else if (b.tam) {
      tamanos.push(b.tam.cols)
      if (!pcMando) prestado = b.tam.cols
    }
    if (b.espera) await new Promise((listo) => setTimeout(listo, 200))
    const datos = b.desde < 0 && !b.tam ? 'hola desde la PC\r\n' : ''
    return { reinicio: !!datos, datos, hasta: 1, mas: false, viva: true, cols: prestado ?? PC.cols, rows: PC.rows, ajustado: prestado !== null, pcMando }
  }
  const navegador = await chromium.launch()
  try {
    const { page } = await abrir(navegador, MOTORES[0].ficha)
    const abrirTerm = page.getByRole('button', { name: 'Abrir la terminal de api' })
    await abrirTerm.click()
    await expect(page.locator('.xterm-rows')).toContainText('hola desde la PC')
    const ajustar = page.getByRole('button', { name: /^Ajustar/ })
    const vista = page.locator('#term-vista')
    await expect(ajustar).toHaveAttribute('aria-pressed', 'false')
    expect(tamanos, 'apagado de fábrica').toEqual([])

    await ajustar.click()
    await expect(ajustar).toHaveAttribute('aria-pressed', 'true')
    await expect(vista).toBeHidden()
    await expect.poll(() => tamanos.length).toBeGreaterThan(0)
    const parado = tamanos[0] as number
    expect(parado).toBeGreaterThanOrEqual(30)
    expect(parado).toBeLessThanOrEqual(55)
    const sobra = (): Promise<number> =>
      page.locator('#term-pantalla').evaluate((p) => p.clientWidth - 16 - (p.querySelector('.xterm-screen') as HTMLElement).offsetWidth)
    await expect.poll(sobra, { message: 'entra sin deslizar y casi no sobra' }).toBeLessThan(30)
    expect(await sobra()).toBeGreaterThanOrEqual(13)
    await page.screenshot({ path: test.info().outputPath('ajustada.png') })

    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 740, height: 360, deviceScaleFactor: 1, mobile: true })
    await expect.poll(() => tamanos.at(-1), { message: 'girar recalcula' }).toBeGreaterThan(parado + 20)
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 740, deviceScaleFactor: 1, mobile: true })
    await expect.poll(() => tamanos.at(-1)).toBe(parado)

    const ocultar = (si: boolean): Promise<void> =>
      page.evaluate((oculta) => {
        Object.defineProperty(document, 'hidden', { value: oculta, configurable: true })
        document.dispatchEvent(new Event('visibilitychange'))
      }, si)
    await ocultar(true)
    await expect.poll(() => tamanos.at(-1), { message: 'al ocultarse se devuelve' }).toBe('pc')
    await ocultar(false)
    await expect.poll(() => tamanos.at(-1), { message: 'al volver se repide' }).toBe(parado)

    prestado = null
    pcMando = true
    await expect(ajustar).toHaveAttribute('aria-pressed', 'false')
    await expect(page.locator('#term-aviso')).toContainText('La PC cambió el tamaño')
    await expect(vista).toBeVisible()
    await expect.poll(() => tamanos.at(-1)).toBe('pc')
    const hasta = tamanos.length
    await page.waitForTimeout(1500)
    expect(tamanos.slice(hasta), 'sin pelearle a la PC').toEqual([])

    await ajustar.click()
    await expect.poll(() => tamanos.at(-1)).toBe(parado)
    await page.getByRole('button', { name: 'Volver a las sesiones' }).click()
    await expect.poll(() => tamanos.at(-1), { message: 'al cerrar se devuelve' }).toBe('pc')
    await abrirTerm.click()
    await expect(ajustar, 'se recuerda').toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => tamanos.at(-1)).toBe(parado)
    await ajustar.click()
    await expect.poll(() => tamanos.at(-1), { message: 'al apagarlo se devuelve' }).toBe('pc')
    await expect(vista).toBeVisible()
  } finally {
    terminalDePrueba = async () => ({ status: 403, error: 'apagada' })
    await navegador.close()
  }
})

test('Celu: en tablet van dos columnas (lo que espera a la izquierda, la lista a la derecha) y no se estira de lado a lado', async () => {
  estado = { ...BASE, sesiones: [sesion('api', 'waiting', { detalle: MENSAJE }), ...Array.from({ length: 8 }, (_, i) => sesion(`espacio-${i}`, 'working'))] }
  const navegador = await chromium.launch()
  try {
    const { page } = await abrir(navegador, { viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
    const espera = await page.locator('#esperan li').boundingBox()
    const lista = await page.locator('#lista').boundingBox()
    expect(espera && lista && espera.x + espera.width).toBeLessThan(lista?.x ?? 0)
    expect(espera?.y ?? 999).toBeLessThan(200)
    expect(lista?.y ?? 999).toBeLessThan(300)
    await page.screenshot({ path: test.info().outputPath('tablet.png') })
    await page.setViewportSize({ width: 1600, height: 1000 })
    const app = await page.locator('#app').boundingBox()
    expect(app?.width ?? 0).toBeLessThanOrEqual(1100)
  } finally {
    await navegador.close()
  }
})

test('Celu: sin conectar dice qué hacer; con el código regenerado, por qué quedó afuera', async () => {
  estado = { ...BASE }
  const navegador = await chromium.launch()
  try {
    const ctx = await navegador.newContext(MOTORES[0].ficha)
    const page = await ctx.newPage()
    await page.goto(`http://127.0.0.1:${fuente.puerto()}/`)
    await expect(page.getByRole('heading', { level: 1, name: 'Conectá este celu' })).toBeVisible()
    await expect(page.getByRole('listitem').filter({ hasText: 'tocá el ícono del celular' })).toBeVisible()
    await page.screenshot({ path: test.info().outputPath('sin-conectar.png') })

    // Cambiar solo el # no recarga la página.
    await page.goto(url())
    await page.reload()
    await expect(page.getByText('PC conectada')).toBeVisible()
    await expect(page.getByRole('heading', { level: 1, name: 'Sloth' })).toBeVisible()
    claveActual = Buffer.alloc(32, 6).toString('base64url')
    await expect(page.getByRole('heading', { level: 1, name: 'Este celu ya no tiene acceso' })).toBeVisible()
    await expect(page.getByText(/Escaneá el QR de Sloth para pedir entrar de nuevo\.$/)).toBeVisible()
  } finally {
    await navegador.close()
  }
})

test('Celu: un dedo de costado pasa a la cuenta de al lado y da la vuelta; uno corto o vertical no hace nada', async () => {
  estado = { ...BASE, cuentas: [cuenta('a', 'Personal', 10, 10), cuenta('b', 'Trabajo', 10, 10)] }
  const navegador = await chromium.launch()
  try {
    const { page } = await abrir(navegador, MOTORES[0].ficha)
    const cuentas = page.getByRole('button', { name: /^Cuenta:/ })
    await expect(cuentas).toHaveAttribute('value', 'todas')
    const deslizar = (dx: number, dy = 0): Promise<void> =>
      page.evaluate(
        ([x, y]) => {
          const toque = (cx: number, cy: number): Touch => new Touch({ identifier: 1, target: document.body, clientX: cx, clientY: cy })
          const app = document.getElementById('app') as HTMLElement
          app.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [toque(200, 300)], changedTouches: [toque(200, 300)] }))
          app.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [toque(200 + x, 300 + y)] }))
        },
        [dx, dy]
      )
    await deslizar(-120)
    await expect(cuentas).toHaveAttribute('value', 'a')
    await deslizar(-120)
    await expect(cuentas).toHaveAttribute('value', 'b')
    await deslizar(-120)
    await expect(cuentas).toHaveAttribute('value', 'todas')
    await deslizar(120)
    await expect(cuentas).toHaveAttribute('value', 'b')
    await deslizar(-30)
    await deslizar(-120, 150)
    await expect(cuentas).toHaveAttribute('value', 'b')
  } finally {
    await navegador.close()
  }
})
