import { defineConfig } from '@playwright/test'

/**
 * Pruebas visuales de Sloth con Playwright, sobre el ejecutable de Tauri (`src-tauri/target/release/sloth.exe`, o el
 * de SLOTH_TAURI_EXE). `npm run test:e2e` compila y corre; con el ejecutable ya armado alcanza `npx playwright test`.
 * `npm run test:e2e:update` rehace las capturas de referencia.
 */
export default defineConfig({
  testDir: 'e2e',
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
