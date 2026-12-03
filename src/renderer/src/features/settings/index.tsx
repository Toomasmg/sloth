import { useEffect, useLayoutEffect, useRef, useState, lazy, Suspense } from 'react'
import { SettingsIcon } from '../../icons/SlothIcons'
import type { FeatureUi } from '../host'
import { useUi } from '../host'
import { bindingOf, matchShortcut, isCapturingShortcut } from '../../shortcuts'
import { UpdateDot } from '../updater'
import { raiseView, topViewId } from '../../ui/view-stack'
import { onOpenSettings, openSettings, takeAlVolver, type SettingsTab } from './bus'
import { getSettings } from './store'
const SettingsModal = lazy(() => import('./SettingsModal').then((m) => ({ default: m.SettingsModal })))
import './settings-page.css'

/** «Ctrl Shift K» → «Ctrl+Shift+K» para mostrar. */
const showCombo = (c: string): string => c.split(' ').join('+')

/** Engranaje en la barra de título. Lleva el punto de «versión pendiente» (updater). */
function GearButton(): React.JSX.Element {
  const label = showCombo(bindingOf('settings'))
  return (
    <button type="button" className="icon-btn f-settings-gear" onClick={() => openSettings()} aria-label="Configuración" title={`Configuración (${label})`}>
      <SettingsIcon size={16} />
      <UpdateDot />
    </button>
  )
}

/**
 * «Confirmar al cerrar paneles con agentes trabajando»: guarda del núcleo (UiCtx.onBeforeClosePane),
 * se consulta antes de reiniciar desde el header o la pestaña (ocultar no pregunta).
 */
function useCloseGuard(): void {
  const ui = useUi()
  const ref = useRef(ui)
  ref.current = ui
  const { onBeforeClosePane } = ui
  useEffect(
    () =>
      onBeforeClosePane((id, action) => {
        // Ocultar no destruye nada (la terminal sigue y el panel vuelve con «Mostrar»): no se pregunta.
        if (action !== 'restart') return true
        if (!getSettings().settings.confirmClosePanes) return true
        if (ref.current.agents[id]?.state !== 'working') return true
        const name = ref.current.workspaces.find((w) => w.id === id)?.name ?? 'Este espacio'
        return ref.current.askConfirm({
          title: '¿Reiniciar la terminal?',
          body: `«${name}» tiene a Claude trabajando. Reiniciar corta lo que está haciendo.`,
          yes: 'Reiniciar',
          no: 'Seguir trabajando'
        })
      }),
    [onBeforeClosePane]
  )
}

function Global(): React.JSX.Element {
  const [tab, setTab] = useState<SettingsTab | null>(null)
  const prevFocus = useRef<HTMLElement | null>(null)
  useCloseGuard()

  useEffect(() => onOpenSettings((t) => setTab(t ?? 'apariencia')), [])

  // El atajo de Configuración (por defecto Ctrl+,) en captura: anda aunque la terminal tenga el foco.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (isCapturingShortcut() || !matchShortcut('settings', e)) return
      e.preventDefault()
      e.stopPropagation()
      const tapada = topViewId() !== 'f-set-view-title'
      setTab((t) => (t && !tapada ? null : (t ?? 'apariencia')))
      raiseView('f-set-view-title')
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  // Al cerrar, el foco vuelve a donde estaba (la terminal, el botón…).
  useLayoutEffect(() => {
    if (tab) {
      if (!prevFocus.current) {
        const a = document.activeElement
        prevFocus.current = a instanceof HTMLElement && a !== document.body ? a : null
      }
    } else {
      const el = prevFocus.current
      prevFocus.current = null
      if (el?.isConnected) el.focus()
      takeAlVolver()?.()
    }
  }, [tab])

  return (
    <Suspense fallback={null}>{tab && <SettingsModal initialTab={tab} onClose={() => setTab(null)} />}</Suspense>
  )
}

const ui: FeatureUi = {
  name: 'settings',
  Titlebar: GearButton,
  Global,
  commands: () => [
    {
      id: 'settings:open',
      title: 'Configuración',
      subtitle: 'Tema, cuentas, terminal, atajos y notificaciones',
      group: 'Sloth',
      keywords: 'settings ajustes preferencias opciones configurar',
      shortcut: showCombo(bindingOf('settings')),
      run: () => openSettings()
    },
    {
      id: 'settings:theme',
      title: 'Cambiar el tema',
      subtitle: 'Oscuro, más oscuro o según Windows',
      group: 'Sloth',
      keywords: 'tema theme claro oscuro dark light modo',
      run: () => openSettings('apariencia')
    },
    {
      id: 'settings:terminal',
      title: 'Configuración de la terminal',
      subtitle: 'Fuente, tamaño, cursor y shell',
      group: 'Sloth',
      keywords: 'terminal fuente font cursor letra shell',
      run: () => openSettings('terminal')
    },
    {
      id: 'settings:shortcuts',
      title: 'Atajos de teclado',
      group: 'Sloth',
      keywords: 'atajos teclas shortcuts keyboard',
      run: () => openSettings('atajos')
    }
  ]
}

export default ui
