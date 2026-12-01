import { test, expect } from './sloth'

test.use({ seed: { workspaces: [{ id: 'ws-web', name: 'web', open: true }, { id: 'ws-api', name: 'api-pagos', open: true }] } })

test('Nuevo espacio toma el foco, lo atrapa y lo devuelve al cerrar', async ({ sloth: { page } }) => {
  const opener = page.getByRole('tab').first()
  await opener.focus()
  await page.keyboard.press('Control+N')
  const dlg = page.getByRole('dialog', { name: 'Nuevo espacio' })
  await expect(dlg).toBeVisible()
  expect(await dlg.evaluate((el) => el.contains(document.activeElement))).toBe(true)

  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab')
    expect(await dlg.evaluate((el) => el.contains(document.activeElement)), `Tab ${i}`).toBe(true)
  }
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Shift+Tab')
    expect(await dlg.evaluate((el) => el.contains(document.activeElement)), `Shift+Tab ${i}`).toBe(true)
  }

  await page.keyboard.press('Escape')
  await expect(dlg).toBeHidden()
  await expect(opener).toBeFocused()
})
