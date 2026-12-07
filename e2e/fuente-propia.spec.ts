import { test, expect } from './sloth'
import { shellReady } from './terminal'

// La fuente propia se pone a mano en features/settings.json (terminal.fuentePropia): no tiene campo en Ajustes.
test.describe('fuente propia de la terminal', () => {
  test.use({ seed: { settings: { terminal: { fuentePropia: 'Fuente Que No Existe' } }, workspaces: [{ id: 'ws-fuente', name: 'api-pagos', open: true }] } })

  test('la del archivo de ajustes va primero en la terminal y Ajustes no la muestra', async ({ sloth: { page } }) => {
    await shellReady(page)
    const host = page.locator('.terminal-host').first()
    const fuente = (): Promise<string> => host.evaluate((el) => (el as HTMLElement & { __xterm?: { options: { fontFamily: string } } }).__xterm?.options.fontFamily ?? '')
    expect(await fuente()).toMatch(/^"Fuente Que No Existe", "JetBrains Mono Variable"/)

    await page.getByRole('navigation', { name: 'Navegación' }).getByRole('button', { name: 'Configuración' }).click()
    await page.getByRole('button', { name: /^Terminal/ }).first().click()
    await expect(page.getByRole('heading', { name: 'Terminal' })).toBeVisible()
    await expect(page.getByLabel('Fuente propia')).toHaveCount(0)
  })
})
