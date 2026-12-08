import { test, expect } from './sloth'
import { shellReady } from './terminal'

// La última fila (la statusline de Claude) tiene que entrar entera en el panel, con una o con cuatro terminales.
test.describe('la terminal entra entera en su panel', () => {
  test.use({ seed: { workspaces: [{ id: 'ws-alto-1', name: 'api-pagos', open: true }, { id: 'ws-alto-2', name: 'front', open: true }] } })

  test('ni filas ni columnas quedan cortadas abajo o a la derecha', async ({ sloth: { page } }) => {
    await shellReady(page)
    const hosts = page.locator('.terminal-host')
    await expect(hosts.first()).toBeVisible()
    const sobra = (): Promise<{ abajo: number; derecha: number }[]> =>
      hosts.evaluateAll((els) =>
        els
          .filter((el) => (el as HTMLElement).offsetParent !== null)
          .map((el) => {
            const h = el.getBoundingClientRect()
            const s = el.querySelector('.xterm-screen')!.getBoundingClientRect()
            return { abajo: Math.round(s.bottom - h.bottom), derecha: Math.round(s.right - h.right) }
          })
      )
    for (const r of await sobra()) {
      expect(r.abajo).toBeLessThanOrEqual(0)
      expect(r.derecha).toBeLessThanOrEqual(0)
    }
  })
})
