import { useEffect, useRef, useSyncExternalStore, lazy, Suspense } from 'react'
import { HistoryIcon } from '../../icons/SlothIcons'
import { cleanError } from '../../format'
import { comboLabel, isCapturingShortcut, matchShortcut } from '../../shortcuts'
import { raiseView, topViewId } from '../../ui/view-stack'
import { useUi, type FeatureUi } from '../host'
import type { SessionRow } from './types'
const HistoryPage = lazy(() => import('./HistoryPage').then((m) => ({ default: m.HistoryPage })))
import './history.css'


const VISTA = 'hist-view-title'

// Abierta o cerrada, compartido entre el botón, el atajo y la paleta.
let isOpen = false
// Espacio con el que se abre (menú «más» del panel): la página lo toma como filtro inicial.
let initialSpace: string | undefined
// La conversación de un enlace de Windows. El contador rearma la página con cada enlace, aunque ya esté abierta.
let enlazada: SessionRow | undefined
let enlaces = 0
const listeners = new Set<() => void>()
const setOpen = (v: boolean): void => {
  isOpen = v
  for (const l of listeners) l()
}

/** Abre el historial; `spaceKey` (id del espacio) lo deja filtrado por ese espacio. */
export function openHistory(spaceKey?: string): void {
  initialSpace = spaceKey
  enlazada = undefined
  setOpen(true)
  raiseView(VISTA)
}
function mostrarEnlazada(fila: SessionRow): void {
  initialSpace = undefined
  enlazada = fila
  enlaces++
  setOpen(true)
  raiseView(VISTA)
}
/** -1 con la página cerrada. */
const useVista = (): number =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => (isOpen ? enlaces : -1)
  )

/** Global: la página del historial (a pantalla completa), el atajo Ctrl+Shift+F y los enlaces `sloth://` de Windows. */
function Global(): React.JSX.Element | null {
  const vista = useVista()
  const ui = useUi()
  const uiRef = useRef(ui)
  uiRef.current = ui
  // El enlace puede venir de cualquier web: solo muestra la conversación, nunca la retoma (eso es `abrirEnlace`, para el
  // que la persona pega en la paleta).
  useEffect(() => {
    const tomar = (): void => {
      uiRef.current
        .invoke<SessionRow | null>('feat:history:enlacePendiente')
        .then((fila) => {
          if (fila) mostrarEnlazada(fila)
        })
        .catch((e) => uiRef.current.notifyError(cleanError(e)))
    }
    const off = uiRef.current.on('feat:history:enlace', tomar)
    // El de arranque llegó antes de que hubiera quien escuche.
    tomar()
    return off
  }, [])
  // Fase de captura: funciona aunque la terminal (xterm) tenga el foco.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!isCapturingShortcut() && matchShortcut('history', e)) {
        e.preventDefault()
        e.stopPropagation()
        // Tapada por otra página, el atajo la trae en vez de cerrar algo que no se ve.
        if (isOpen && topViewId() === VISTA) setOpen(false)
        else openHistory()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  return vista >= 0 ? (
    <Suspense fallback={null}>
      <HistoryPage key={`${vista}:${initialSpace ?? 'todos'}`} initialSpace={initialSpace} enlazada={enlazada} onClose={() => setOpen(false)} />
    </Suspense>
  ) : null
}

function TitlebarButton(): React.JSX.Element {
  return (
    <button
      type="button"
      className="icon-btn f-history-tb"
      onClick={() => openHistory()}
      aria-label="Historial de sesiones"
      title={`Historial de sesiones (${comboLabel('history')})`}
    >
      <HistoryIcon size={15} />
    </button>
  )
}

const ui: FeatureUi = {
  name: 'history',
  Titlebar: TitlebarButton,
  Global,
  commands() {
    return [
      {
        id: 'history:search',
        title: 'Historial de sesiones',
        subtitle: 'Conversaciones de Claude de todas las cuentas: retomar, buscar, exportar',
        group: 'Historial',
        keywords: 'historial buscar conversaciones transcript sesion resume retomar exportar markdown fijar',
        shortcut: comboLabel('history'),
        icon: <HistoryIcon size={16} />,
        run: () => openHistory()
      }
    ]
  }
}

export default ui
