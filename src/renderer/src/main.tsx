import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@xterm/xterm/css/xterm.css'
import './fonts.css'
import './tokens.css'
import './styles.css'
import './themes.css'
import { iniciarPuenteTauri } from './tauri-bridge'
import { WindowControls } from './layout/WindowControls'
import { Button } from './ui/Button'
import { EmptyState } from './ui/EmptyState'
import { cleanError } from './format'

const quitarSplash = (): void => {
  const s = document.getElementById('splash')
  s?.classList.add('out')
  setTimeout(() => s?.remove(), 200)
}

// Si falla lo imprescindible (el puente con Rust o cargar la app), se dice en vez de dejar el splash para siempre.
function mostrarFalloDeArranque(e: unknown): void {
  console.error('[arranque]', e)
  createRoot(document.getElementById('root')!).render(
    <>
      <div role="alert" style={{ display: 'flex', height: '100vh', alignItems: 'center', justifyContent: 'center' }}>
        <EmptyState
          size="lg"
          title="Sloth no pudo arrancar"
          description={cleanError(e)}
          action={
            <Button variant="primary" onClick={() => location.reload()}>
              Reintentar
            </Button>
          }
        />
      </div>
      {/* La ventana no tiene marco: sin esto no habría cómo cerrarla. */}
      <WindowControls />
    </>
  )
  quitarSplash()
}

try {
  // window.sloth se arma acá y tiene que existir antes de que se evalúe cualquier módulo que lo use
  // (api.ts lo lee al importarse): por eso la app se importa después.
  await iniciarPuenteTauri()
  const { initSettings } = await import('./features/settings/store')
  const { App } = await import('./App')

  // Tema, densidad y letra: lo último conocido (localStorage) se aplica al instante y main lo confirma
  // después. No se espera a main ni a las fuentes: el texto cambia de letra cuando llega la webfont
  // (font-display: swap). Las terminales miden la letra al abrir: ver TerminalView.
  void initSettings()

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
      <WindowControls />
    </StrictMode>
  )

  // Pantalla de carga (index.html): se va después del primer frame con la app.
  requestAnimationFrame(quitarSplash)
} catch (e) {
  mostrarFalloDeArranque(e)
}
