import { test, expect } from './sloth'
import { shellReady } from './terminal'

test.describe('fuente propia de la terminal', () => {
  test.use({ seed: { workspaces: [{ id: 'ws-fuente', name: 'api-pagos', open: true }] } })

  test('va primero en la terminal, avisa si no está instalada y vacía vuelve a la de la lista', async ({ sloth: { page } }) => {
    await shellReady(page)
    const host = page.locator('.terminal-host').first()
    const fuente = (): Promise<string> => host.evaluate((el) => (el as HTMLElement & { __xterm?: { options: { fontFamily: string } } }).__xterm?.options.fontFamily ?? '')
    expect(await fuente()).toMatch(/^"JetBrains Mono Variable"/)

    await page.getByRole('navigation', { name: 'Navegación' }).getByRole('button', { name: 'Configuración' }).click()
    await page.getByRole('button', { name: /^Terminal/ }).first().click()
    const campo = page.getByLabel('Fuente propia')
    await campo.fill('Fuente Que No Existe')
    await campo.press('Enter')
    await expect(page.getByText('«Fuente Que No Existe» no está instalada en Windows', { exact: false })).toBeVisible()
    await expect.poll(fuente).toMatch(/^"Fuente Que No Existe", "JetBrains Mono Variable"/)

    // Comillas o llaves no pasan: van dentro del font-family.
    await campo.fill('Mala"; }')
    await campo.press('Enter')
    await expect(page.getByText('Solo letras, números, espacios, guiones y puntos.')).toBeVisible()
    await expect.poll(fuente).toMatch(/^"Fuente Que No Existe"/)

    await campo.fill('')
    await campo.press('Enter')
    await expect.poll(fuente).toMatch(/^"JetBrains Mono Variable"/)
  })
})
