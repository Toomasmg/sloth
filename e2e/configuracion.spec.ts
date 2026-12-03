import { test, expect } from './sloth'

test('General muestra «Preguntar antes de cerrar» y «Dormir espacios inactivos»', async ({ sloth: { page } }) => {
  await page.getByRole('navigation', { name: 'Navegación' }).getByRole('button', { name: 'Configuración' }).click()
  await page.getByRole('button', { name: /^General/ }).first().click()

  await expect(page.getByText('Preguntar antes de cerrar Sloth')).toBeVisible()
  const sleep = page.getByRole('radiogroup', { name: 'Dormir espacios inactivos' })
  await expect(sleep.getByRole('radio')).toHaveText(['Nunca', '15 min', '30 min', '1 h', '2 h'])
  await expect(sleep.getByRole('radio', { name: 'Nunca' })).toBeChecked()

  await sleep.getByRole('radio', { name: '30 min' }).click()
  await expect(sleep.getByRole('radio', { name: '30 min' })).toBeChecked()
  await expect(page.getByText('Guardado', { exact: true })).toBeVisible()
  // Se tapa lo que cambia de PC a PC (la carpeta de proyectos) y el aviso «Guardado», que se va solo.
  await expect(page).toHaveScreenshot('configuracion-general.png', {
    mask: [page.locator('.mono').filter({ hasText: /^[A-Za-z]:\\/ }), page.getByText('Guardado', { exact: true })]
  })
})
