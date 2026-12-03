import { useEffect, useRef, useState, type ReactNode } from 'react'
import { DiscardConfirm } from '../Modal'
import { captureOpener } from '../return-focus'
import { FOCUSABLE, nextFocusIndex } from '../focus-trap'
import { conPanel, destOf, esPaginaPrincipal } from '../layout/nav-model'
import { usePanelAlLado } from './panel-lado'
import { isTopView, pushView, subscribeViews, viewDepth, type ViewEntry } from './view-stack'
import { useExit } from './useExit'
import { marcarSinGuardar } from './sin-guardar'
import './View.css'

export interface ViewProps {
  /** id del título: la Vista se nombra con él (`aria-labelledby`). */
  labelId: string
  title: ReactNode
  /** Vuelve a Espacios. Lo llaman el botón de volver y Esc. */
  onClose: () => void
  /** Acciones de la cabecera, a la derecha del título. */
  actions?: ReactNode
  /** Texto del botón de volver (por defecto «Espacios»). */
  backLabel?: string
  /** Con cambios sin guardar, volver pregunta antes de descartar. */
  dirty?: boolean
  /** Mientras devuelva true no se navega a otro lado. */
  isBusy?: () => boolean
  /** Corre antes de `onClose` cuando el cierre es porque se navega a otro lado. */
  onNavigate?: () => void
  /** El cuerpo no scrollea ni se apila: el contenido arma su propio layout (p. ej. Ajustes). */
  flush?: boolean
  className?: string
  children: ReactNode
}

/**
 * Destino a la derecha del riel y debajo de la barra superior: cabecera con volver, título y acciones;
 * Esc vuelve; el foco entra al abrir y regresa a donde estaba al salir. Con el panel «Espacios» fijo
 * al lado no es modal y las páginas principales no llevan volver; si no, Tab queda adentro.
 * Las terminales siguen vivas detrás.
 */
export function View({ labelId, title, onClose, actions, backLabel = 'Espacios', dirty, isBusy, onNavigate, flush, className, children }: ViewProps): React.JSX.Element {
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  const dirtyRef = useRef(false)
  dirtyRef.current = !!dirty
  useEffect(() => (dirty ? marcarSinGuardar() : undefined), [dirty])
  const [asking, setAsking] = useState(false)
  const [closing, leave] = useExit(() => closeRef.current())
  const request = (): void => {
    if (dirtyRef.current) setAsking(true)
    else leave()
  }
  const requestRef = useRef(request)
  requestRef.current = request
  const navRef = useRef({ isBusy, onNavigate })
  navRef.current = { isBusy, onNavigate }
  const closingRef = useRef(closing)
  closingRef.current = closing
  const rootRef = useRef<HTMLDivElement>(null)
  // En la limpieza al desmontar React ya soltó rootRef: se guarda el nodo para saber cuál era la capa propia.
  const lastRoot = useRef<HTMLDivElement | null>(null)
  const backRef = useRef<HTMLButtonElement>(null)
  const panelFijo = usePanelAlLado()
  const alLado = panelFijo && conPanel(destOf(labelId))
  const sinVolver = alLado && esPaginaPrincipal(labelId) && backLabel === 'Espacios'

  const trapTab = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (alLado || e.key !== 'Tab' || e.defaultPrevented || !rootRef.current) return
    const list = [...rootRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0)
    const i = nextFocusIndex(list.length, list.indexOf(document.activeElement as HTMLElement), e.shiftKey)
    if (i < 0) return
    e.preventDefault()
    list[i].focus()
  }

  const entryRef = useRef<ViewEntry | null>(null)
  useEffect(() => {
    const entry: ViewEntry = {
      id: labelId,
      request: () => requestRef.current(),
      isDirty: () => dirtyRef.current,
      isBusy: () => !!navRef.current.isBusy?.(),
      onNavigate: () => navRef.current.onNavigate?.(),
      // Diferido: quien la pidió (un menú, la paleta) todavía está devolviendo el foco.
      onRaise: () =>
        requestAnimationFrame(() => {
          if (!rootRef.current?.contains(document.activeElement)) (backRef.current ?? rootRef.current)?.focus()
        })
    }
    entryRef.current = entry
    // Se pintan según la pila y no según el DOM, y las tapadas quedan inertes. Imperativo: al cerrarse la de
    // arriba, la de abajo tiene que poder recibir el foco en esa misma limpieza.
    const apilar = (): void => {
      const el = rootRef.current
      if (!el) return
      const encima = viewDepth(entry)
      el.style.zIndex = encima ? `calc(var(--z-panel) - ${encima})` : ''
      el.inert = encima > 0 || closingRef.current
    }
    const soltar = subscribeViews(apilar)
    const sacar = pushView(entry)
    return () => {
      soltar()
      sacar()
    }
  }, [labelId])

  // Se toma en el render: en los efectos el contenido (Ajustes, Historial) ya movió el foco adentro.
  const [restore] = useState(() => captureOpener(() => rootRef.current ?? lastRoot.current))
  useEffect(() => {
    // Si el contenido ya tomó el foco al montarse (p. ej. el título de Ajustes), se respeta.
    lastRoot.current = rootRef.current
    if (!rootRef.current?.contains(document.activeElement)) (backRef.current ?? rootRef.current)?.focus()
    const onKey = (e: KeyboardEvent): void => {
      // Con Vistas apiladas cada una escucha, pero solo cierra la de arriba (la que se ve).
      if (e.key === 'Escape' && !e.defaultPrevented && entryRef.current && isTopView(entryRef.current)) {
        e.preventDefault()
        requestRef.current()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      restore()
    }
  }, [restore])

  // Si el botón de volver se va teniendo el foco (el panel pasa a fijo), el foco no queda en el body.
  useEffect(() => {
    if (sinVolver && document.activeElement === document.body) rootRef.current?.focus()
  }, [sinVolver])

  return (
    <div ref={rootRef} className={`ui-view${alLado ? ' al-lado' : ''}${closing ? ' is-closing' : ''} ${className ?? ''}`} inert={closing} role="dialog" aria-modal={!alLado} aria-labelledby={labelId} tabIndex={-1} onKeyDown={trapTab}>
      <header className="ui-view-head">
        {!sinVolver && (
          <>
            <button ref={backRef} type="button" className="ui-view-back" title="Volver (Esc)" aria-label={backLabel === 'Espacios' ? 'Volver a los espacios' : `Volver a ${backLabel}`} onClick={request}>
              <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 5l-7 7 7 7" />
              </svg>
              {backLabel}
            </button>
            <span className="ui-view-sep" aria-hidden="true" />
          </>
        )}
        <span className="ui-view-title" id={labelId}>
          {title}
        </span>
        <span className="ui-view-grow" />
        {actions && <div className="ui-view-actions">{actions}</div>}
      </header>
      <div className={`ui-view-body ${flush ? 'flush' : ''}`}>{children}</div>
      {asking && <DiscardConfirm onKeep={() => setAsking(false)} onDiscard={leave} />}
    </div>
  )
}
