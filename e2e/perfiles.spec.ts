import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { closeSloth, expect, launchSloth, test } from './sloth'

test.describe('avisos', () => {
  test.use({ seed: { archivos: { 'features/settings.json': '{roto' } } })

  test('un archivo de configuración dañado se avisa al abrir', async ({ sloth: { page } }) => {
    await expect(page.getByText(/^Encontré un archivo de configuración dañado \(settings\.json\); lo guardé como settings\.json\./)).toBeVisible()
  })
})

test('perfiles: crear, renombrar y borrar quedan en perfiles.json', async () => {
  const { app, page, userData } = await launchSloth()
  try {
    const indice = (): { activo: string; perfiles: { nombre: string }[] } => JSON.parse(readFileSync(join(userData, 'perfiles.json'), 'utf8'))
    await page.getByRole('navigation', { name: 'Navegación' }).getByRole('button', { name: 'Configuración' }).click()
    await page.getByRole('button', { name: /^Perfiles/ }).first().click()
    await expect(page.getByRole('button', { name: 'Renombrar Mi perfil' })).toBeVisible()

    const nuevo = page.getByLabel('Nombre del perfil nuevo')
    await nuevo.fill('Trabajo')
    await page.getByRole('button', { name: 'Crear perfil' }).click()
    await expect(page.getByRole('button', { name: 'Renombrar Trabajo' })).toBeVisible()
    await nuevo.fill('trabajo')
    await page.getByRole('button', { name: 'Crear perfil' }).click()
    await expect(page.getByText('Ya hay un perfil con ese nombre.')).toBeVisible()

    await page.getByRole('button', { name: 'Renombrar Trabajo' }).click()
    await page.getByLabel('Nombre nuevo para Trabajo').fill('Casa')
    await page.getByRole('button', { name: 'Guardar', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Renombrar Casa' })).toBeVisible()
    await expect.poll(() => indice().perfiles.map((p) => p.nombre)).toEqual(['Mi perfil', 'Casa'])
    expect(indice().activo).toBe('principal')

    await page.getByRole('button', { name: 'Borrar Casa' }).click()
    await page.getByRole('button', { name: 'Borrar perfil' }).click()
    await expect(page.getByRole('button', { name: 'Renombrar Casa' })).toBeHidden()
    expect(indice().perfiles.map((p) => p.nombre)).toEqual(['Mi perfil'])
  } finally {
    await closeSloth(app, userData)
  }
})
