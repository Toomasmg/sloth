import { test, expect } from './sloth'
import { shellReady } from './terminal'

test.describe('barra de desplazamiento', () => {
  test.use({ seed: { workspaces: [{ id: 'ws-barra', name: 'api-pagos', open: true }] } })

  test('la terminal no la muestra aunque haya historial', async ({ sloth: { page } }) => {
    await shellReady(page)
    const host = page.locator('.terminal-host').first()
    await host.click()
    await page.keyboard.type('1..200')
    await page.keyboard.press('Enter')
    await expect(host.locator('.scrollbar.vertical')).toBeHidden()
  })
})
