import { defineConfig } from '@playwright/test'

/**
 * Pruebas visuales de Sloth con Playwright, sobre el ejecutable de Tauri (`src-tauri/target/release/sloth.exe`, o el
 * de SLOTH_TAURI_EXE). `npm run test:e2e` compila y corre; con el ejecutable ya armado alcanza `npx playwright test`.
 * `npm run test:e2e:update` rehace las capturas de referencia.
 */
export default defineConfig({
  testDir: 'e2e',
  // En la CI (runner de GitHub) las letras y la escala no son las de una PC: las capturas se comparan solo en local. El
  // celular desde la PC necesita una IP de red local y mide latencias, y el runner no tiene ni lo uno ni lo otro.
  ignoreSnapshots: Boolean(process.env.CI),
  testIgnore: process.env.CI ? ['**/celular.spec.ts', '**/celular-terminal*.spec.ts'] : undefined,
  // Estas pasan en una PC pero no en el runner: su pantalla no deja una ventana de 1920 px, ahí el diálogo de Nuevo
  // espacio y F6 cierran la página, y la inercia del touchpad depende de los tiempos. Se corren en local con
  // `npm run test:e2e`. En la CI, un reintento para los cortes de conexión con WebView2.
  grepInvert: process.env.CI ? /chips se ven completos a 1920 px|el riel marca el destino|Nuevo espacio: se cierra|Nuevo espacio: con la ruta escrita|F6 recorre las zonas|la inercia no vuela/ : undefined,
  retries: process.env.CI ? 1 : 0,
  globalTeardown: './e2e/global-teardown.ts',
  // Una app a la vez: cada test abre su propio Sloth y su ventana.
  workers: 1,
  timeout: 60_000,
  expect: {
    timeout: 10_000,
    // Margen chico para el suavizado de letras; un cambio de diseño real lo supera de lejos.
    toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: 'disabled', caret: 'hide' }
  },
  // Capturas por sistema (win32, darwin, linux): las letras y los controles nativos se ven distinto en cada uno.
  // En un sistema nuevo, la primera corrida con test:e2e:update arma las suyas.
  snapshotPathTemplate: '{testDir}/capturas/{platform}/{testFileName}/{arg}{ext}',
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' }
})
