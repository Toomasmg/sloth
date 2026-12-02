import { useEffect, useState } from 'react'
import './window-controls.css'

const enTauri = (): boolean => '__TAURI_INTERNALS__' in window

/**
 * Minimizar, maximizar y cerrar de la ventana sin marco de Tauri. Fuera de Tauri (la interfaz abierta en un
 * navegador) no pinta nada.
 */
export function WindowControls(): React.JSX.Element | null {
  const [maximizada, setMaximizada] = useState(false)
  const tauri = enTauri()

  useEffect(() => {
    if (!tauri) return
    let baja: (() => void) | undefined
    let vivo = true
    void import('@tauri-apps/api/window').then(async ({ getCurrentWindow }) => {
      const w = getCurrentWindow()
      const leer = (): void => void w.isMaximized().then((m) => vivo && setMaximizada(m))
      leer()
      const off = await w.onResized(leer)
      if (vivo) baja = off
      else off()
    })
    return () => {
      vivo = false
      baja?.()
    }
  }, [tauri])

  if (!tauri) return null
  const accion = (fn: 'minimize' | 'toggleMaximize' | 'close') => (): void => {
    void import('@tauri-apps/api/window').then(({ getCurrentWindow }) => getCurrentWindow()[fn]())
  }
  return (
    <div className="wc" role="group" aria-label="Controles de la ventana">
      <button type="button" className="wc-btn" aria-label="Minimizar" onClick={accion('minimize')}>
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 12h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none" />
        </svg>
      </button>
      <button type="button" className="wc-btn" aria-label={maximizada ? 'Restaurar' : 'Maximizar'} onClick={accion('toggleMaximize')}>
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
          {maximizada ? (
            <path d="M8 8V5h11v11h-3M5 8h11v11H5z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" fill="none" />
          ) : (
            <rect x="5" y="5" width="14" height="14" rx="1.5" stroke="currentColor" strokeWidth="1.6" fill="none" />
          )}
        </svg>
      </button>
      <button type="button" className="wc-btn wc-close" aria-label="Cerrar" onClick={accion('close')}>
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none" />
        </svg>
      </button>
    </div>
  )
}
