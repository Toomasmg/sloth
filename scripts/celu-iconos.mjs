// Genera los PNG de la PWA del celu desde build/icon.svg con el Chromium de Playwright. Se corre a mano:
// `node scripts/celu-iconos.mjs` (la primera vez, `npx playwright install chromium`). Los PNG quedan versionados en
// src/celu-web/iconos/: la app los embebe y la página de GitHub Pages los copia.
import { chromium } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const salida = join(root, 'src', 'celu-web', 'iconos')
const FONDO = '#08090B'
const svg = readFileSync(join(root, 'build', 'icon.svg'), 'utf8')
const logo = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`

// `ancho` es la parte del lado que ocupa el logo; el resto es fondo (maskable usa 0.8: zona segura).
const ICONOS = [
  ['icono-192.png', 192, 1, false],
  ['icono-512.png', 512, 1, false],
  ['icono-maskable-512.png', 512, 0.8, true],
  ['apple-touch-icon.png', 180, 0.9, true],
  ['favicon-32.png', 32, 1, false]
]

const html = (lado, ancho, fondo) => `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;width:${lado}px;height:${lado}px;overflow:hidden;background:${fondo ? FONDO : 'transparent'}}
body{display:grid;place-items:center}img{width:${Math.round(lado * ancho)}px;height:${Math.round(lado * ancho)}px;display:block}</style><img src="${logo}">`

const browser = await chromium.launch()
try {
  mkdirSync(salida, { recursive: true })
  for (const [nombre, lado, ancho, fondo] of ICONOS) {
    const page = await browser.newPage({ viewport: { width: lado, height: lado }, deviceScaleFactor: 1 })
    await page.setContent(html(lado, ancho, fondo))
    await page.locator('img').evaluate((img) => img.decode())
    writeFileSync(join(salida, nombre), await page.screenshot({ omitBackground: !fondo }))
    await page.close()
  }
} finally {
  await browser.close()
}
