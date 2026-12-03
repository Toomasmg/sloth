import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  accountIdFromLoginPane,
  isLoginPane,
  loginPaneId,
  type Account,
  type AccountStatus,
  type AccountUsage,
  type AgentStatus,
  type PermissionPrompt,
  type RevealTarget,
  type Workspace,
  type WorkspacePatch
} from '../../shared/types'
import { api } from './api'
import { UiContext, type NewWorkspacePreset, type PaneGuard, type UiCtx } from './features/host'
import { FEATURE_UIS } from './features/registry'
import { resolveAccountColor, useSettings } from './features/settings/store'
import { closeChat, openChat, useChatAttach, useChatSnapshot, useDrawer } from './features/chat/store'
import { chatButtonLabel } from './features/chat/alerts'
import { Badge, Button, EmptyState as EmptyStateBase } from './ui'
import { dropAlVolver, openSettings } from './features/settings/bus'
import { openHelp } from './features/help/bus'
import { seAtiende } from './atajos-terminal'
import { captureOpener } from './return-focus'
import { comboLabel, isCapturingShortcut, keyTokenOf, matchShortcut } from './shortcuts'
import type { ShortcutId } from '../../shared/settings-model'
import { GlobalSlot, PaneBannerSlot, PaneHeaderSlot, TitlebarOnly } from './features/slots'
import { openPermissionReview } from './features/permissions/store'
import { openDrawer } from './features/git/store'
import { PanePermisoAcciones } from './layout/PanePermisoAcciones'
import { toolLabel } from './features/permissions/cajon-core'
import { PaletteBar } from './features/palette'
import { TerminalView } from './TerminalView'
import { NewWorkspaceDialog } from './NewWorkspaceDialog'
import { ConfirmDialog, type ConfirmRequest } from './ConfirmDialog'
import { EmptyState } from './EmptyState'
import { FirstRun } from './features/onboarding/FirstRun'
import { StateIcon } from './StateIcon'
import { resumenCuenta } from './layout/cuenta-resumen'
import { LogoApp } from './Logo'
import { useCupos } from './use-cupos'
import { setPaneVisible, useDocumentVisible, useVisiblePolling } from './visibility'
import {
  LAYOUT_CAP,
  LAYOUT_LABEL,
  TRES_WIDE_PX,
  cellRects,
  cycle,
  defaultSizes,
  shapeFor,
  loadSizes,
  modoReal,
  locatePane,
  movePane,
  sameOrder,
  saveSizes,
  shapeKey,
  shiftPane,
  shiftPaneRow,
  sizesAreEqual,
  type DropMode,
  type Rect,
  type Sizes,
  type ViewMode
} from './layout/logic'
import { onEqualize, requestPanesFit, safeStorage, setViewMode, useViewMode } from './layout/store'
import { useReorderDrag } from './layout/useReorderDrag'
import { Separators } from './layout/Separators'
import { SIDE_DEFAULT, SideResizer, clampSide, sideMax } from './layout/SideResizer'
import { SIDE_SHEET_BELOW_PX, avisoAncho, capForWidth, modoPanel, sideVisible } from './layout/ancho-minimo'
import { SleepingCard } from './SleepingCard'
import { openRamas } from './features/worktrees/store'
import { openHistory } from './features/history/index'
import { NavRail } from './layout/NavRail'
import { useNavDest } from './layout/nav'
import { NAV_LABEL, conPanel } from './layout/nav-model'
import { closeAllViews, getViews, subscribeViews, topViewId } from './ui/view-stack'
import { setPanelAlLado } from './ui/panel-lado'
import { sortPaneActions, type PaneAction } from './layout/pane-actions'
import { cartelFantasma, sigueFantasma, type Fantasma } from './layout/pane-ghost'
import { lineaCuenta, pildora, textoPermiso, tokensCorto } from './layout/pane-head-model'
import { inicial } from './layout/cuenta-estilo'
import { tokensCupo } from '../../shared/cupo'
import { WorkspaceContextMenu, WorkspaceMenuButton } from './layout/WorkspaceMenu'
import { RenameInput } from './layout/RenameInput'
import { Sidebar } from './layout/Sidebar'
import { readStorage, writeStorage } from './layout/storage'
import { TabBar, type TabInfo } from './layout/TabBar'
import { SOLTAR_MS, direccionDe, pasoSwipe, soltarSwipe, swipeInicial } from './layout/swipe'
import { zoomActual } from './tauri-bridge'
import { IconButton, Tag, ToastHost, Tooltip, toast } from './ui'
import './layout/layout.css'
import './layout/shell.css'
import { WorkspaceIconPicker } from './WorkspaceIconPicker'
import { Viborita } from './Viborita'
import { useFolderDrop } from './useFolderDrop'
import './workspace.css'
import { cleanError } from './format'
import {
  BranchIcon,
  ChatIcon,
  CloseIcon,
  EditorIcon,
  FolderIcon,
  HideIcon,
  GaugeIcon,
  HistoryIcon,
  MaximizeIcon,
  FourPanesIcon,
  OnePaneIcon,
  PencilIcon,
  ThreePanesIcon,
  TrashIcon,
  TwoPanesIcon,
  UpdateIcon,
  WaitingIcon,
  WarningIcon,
  WorkingIcon,
  WorktreeIcon
} from './icons/SlothIcons'

/* Íconos que SlothIcons todavía no tiene: mismo trazo (grilla 24, 1,6) que el resto. */
type GlyphProps = { size?: number; 'aria-hidden'?: boolean | 'true' | 'false' }
function Glyph({ size = 16, children }: GlyphProps & { children: React.ReactNode }): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" focusable="false" style={{ flex: 'none' }}>
      {children}
    </svg>
  )
}
const Equals = (p: GlyphProps): React.JSX.Element => <Glyph {...p}><path d="M5 9h14M5 15h14" /></Glyph>
const DotsSixVertical = (p: GlyphProps): React.JSX.Element => <Glyph {...p}><path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" strokeWidth={2.6} /></Glyph>
const ArrowsLeftRight = (p: GlyphProps): React.JSX.Element => <Glyph {...p}><path d="M4 8h15l-3-3M20 16H5l3 3" /></Glyph>
const Smiley = (p: GlyphProps): React.JSX.Element => <Glyph {...p}><circle cx="12" cy="12" r="8" /><path d="M9 10h.01M15 10h.01M9 14.5c.9 1 1.9 1.5 3 1.5s2.1-.5 3-1.5" /></Glyph>

/** Distribución por tecla de Ctrl+Alt+1–4. */
const LAYOUT_BY_DIGIT: Record<string, ViewMode> = { Digit1: 'uno', Digit2: 'dos', Digit3: 'tres', Digit4: 'cuatro' }

/** Barra lateral visible y su ancho (preferencias de esta PC). */
const SIDEBAR_KEY = 'sloth.sidebar.shown'
const SIDE_W_KEY = 'sloth.sidebar.width'
export function App(): React.JSX.Element {
  const [accounts, setAccounts] = useState<Account[]>([])
  const [statuses, setStatuses] = useState<Record<string, AccountStatus>>({})
  const [usage, setUsage] = useState<Record<string, AccountUsage>>({})
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [openPanes, setOpenPanesState] = useState<string[]>([])
  const [agents, setAgents] = useState<Record<string, AgentStatus>>({})
  const [generations, setGenerations] = useState<Record<string, number>>({})
  const [focused, setFocused] = useState<string | null>(null)
  const [fantasma, setFantasma] = useState<Fantasma | null>(null)
  const [maximized, setMaximized] = useState<string | null>(null)
  const [confirmReq, setConfirmReq] = useState<ConfirmRequest | null>(null)
  const askConfirm = (o: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> => new Promise((resolve) => setConfirmReq({ ...o, resolve }))
  const [newWsMode, setNewWsMode] = useState<null | 'normal' | 'ticket'>(null)
  const [newWsPreset, setNewWsPreset] = useState<NewWorkspacePreset | undefined>(undefined)
  const [loaded, setLoaded] = useState(false)
  const [perms, setPerms] = useState<PermissionPrompt[]>([])
  const [now, setNow] = useState(() => Date.now())
  const [announceId, setAnnounceId] = useState<string | null>(null)
  // Renombrar un espacio desde el sidebar o desde el header de su panel (uno a la vez).
  const [renaming, setRenaming] = useState<{ id: string; from: 'side' | 'pane' } | null>(null)
  // Picker de ícono y menú del espacio en un punto (clic derecho): `back` devuelve el foco a quien los abrió.
  const [iconPick, setIconPick] = useState<{ wsId: string; x: number; y: number; back: () => void } | null>(null)
  const [ctxMenu, setCtxMenu] = useState<{ paneId: string; from: 'side' | 'pane'; x: number; y: number; back: () => void } | null>(null)
  // Barra lateral: visible o no.
  const [sideShownPref, setSideShown] = useState(() => readStorage(SIDEBAR_KEY) !== '0')
  // En ventana angosta el panel arranca plegado: abrirlo vale para esta sesión y no pisa la preferencia.
  const [sideNarrowOpen, setSideNarrowOpen] = useState(false)
  // Ancho de la barra lateral (tirador): lo guardado o el por defecto; se acota a la ventana al mostrarlo.
  const [sideW, setSideW] = useState(() => {
    const n = Number.parseInt(readStorage(SIDE_W_KEY) ?? '', 10)
    return Number.isFinite(n) ? n : SIDE_DEFAULT
  })
  const [winW, setWinW] = useState(() => window.innerWidth)
  useEffect(() => {
    const onResize = (): void => setWinW(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  const sideWidth = clampSide(sideW, winW)
  const sideShown = sideVisible(sideShownPref, sideNarrowOpen, winW)
  const sideMode = modoPanel(winW, sideShown)
  const eligioEspacio = useRef(false)
  useEffect(() => {
    document.body.classList.add('is-animating-side')
    const t = setTimeout(() => {
      document.body.classList.remove('is-animating-side')
      requestPanesFit()
    }, 280)
    return () => {
      clearTimeout(t)
      document.body.classList.remove('is-animating-side')
    }
  }, [sideMode])
  useEffect(() => {
    if (sideMode !== 'hoja') return
    eligioEspacio.current = false
    const restore = captureOpener()
    document.querySelector<HTMLElement>('.sl-side [data-nav][tabindex="0"]')?.focus()
    return () => {
      if (!eligioEspacio.current) {
        restore()
        return
      }
      eligioEspacio.current = false
      setTimeout(() => document.querySelector<HTMLElement>('.pane.focused .xterm-helper-textarea')?.focus(), 0)
    }
  }, [sideMode])
  // Va después del efecto que marca is-animating-side: así la página acompaña a la columna.
  useEffect(() => {
    const root = document.documentElement.style
    if (sideMode === 'fijo') root.setProperty('--side-view-w', `${sideWidth}px`)
    else root.removeProperty('--side-view-w')
    setPanelAlLado(sideMode === 'fijo')
  }, [sideMode, sideWidth])
  // Imperativo y no por estado: al cerrarse una página el foco vuelve a la terminal en la misma limpieza.
  useEffect(() => {
    const sync = (): void => {
      const main = document.querySelector<HTMLElement>('.sl-main')
      if (main) main.inert = getViews().length > 0
    }
    sync()
    return subscribeViews(sync)
  }, [])
  // onKeyDown de React y no un listener global: corre después de renombrar y del filtro, y antes que el Esc de las páginas.
  const escDeLaHoja = (e: React.KeyboardEvent): void => {
    // Con el foco en la terminal, Esc es de la shell: solo cierra si el foco está en la hoja.
    if (sideMode !== 'hoja' || e.key !== 'Escape' || e.defaultPrevented || !(e.target as Element).closest('.sl-side')) return
    e.preventDefault()
    e.stopPropagation()
    setSideNarrowOpen(false)
  }
  const sideBodyRef = useRef<HTMLDivElement>(null)
  const pidioDesdePanel = useRef(false)
  const setSideWidth = (w: number): void => {
    const v = clampSide(w, window.innerWidth)
    setSideW(v)
    writeStorage(SIDE_W_KEY, String(v))
  }
  // Al cambiar «Ancho de la lista de espacios» en Ajustes la lista toma ese ancho; arrastrar el tirador sigue mandando después.
  const anchoLista = useSettings().settings.ui.listWidth
  const anchoListaPrev = useRef(anchoLista)
  useEffect(() => {
    if (anchoListaPrev.current === anchoLista) return
    anchoListaPrev.current = anchoLista
    setSideWidth(anchoLista)
  })
  const docVisible = useDocumentVisible()
  const navDest = useNavDest()
  // La hoja no se queda tapando el destino nuevo, y su cierre no le saca el foco.
  useEffect(() => {
    eligioEspacio.current = true
    setSideNarrowOpen(false)
  }, [navDest])
  // Un solo lugar para los avisos de error: la cola de ui/Toast (se quedan hasta que se cierran).
  const notifyError = useCallback((m: string): void => void toast({ tone: 'danger', message: m, duration: 0 }), [])

  // Si falla, el próximo sondeo vuelve a probar: un aviso cada 15 s solo taparía la pantalla.
  const refreshStatuses = useCallback(() => void api.accountStatuses().then(setStatuses).catch(() => undefined), [])

  const [loadError, setLoadError] = useState<string | null>(null)
  const loadState = useCallback(() => {
    setLoadError(null)
    api
      .getState()
      .then((s) => {
        setAccounts(s.accounts)
        setWorkspaces(s.workspaces)
        const valid = new Set([...s.workspaces.map((w) => w.id), ...s.accounts.map((a) => loginPaneId(a.id))])
        setOpenPanesState(s.openPanes.filter((p) => valid.has(p)))
        setAgents(s.agents)
        setLoaded(true)
      })
      .catch((e: unknown) => setLoadError(cleanError(e)))
  }, [])
  useEffect(() => {
    loadState()
    return api.onAgentStatus((id, st) => setAgents((a) => ({ ...a, [id]: st })))
  }, [loadState])

  // Polling liviano y solo con la ventana visible (al volver se refresca una vez).
  useVisiblePolling(refreshStatuses, 15_000)
  useVisiblePolling(() => void api.accountUsage().then(setUsage).catch(() => undefined), 60_000, [accounts.length])

  // Permisos: lo que ya estaba pendiente + los que llegan; se descartan los vencidos.
  useEffect(() => {
    let alive = true
    const add = (list: PermissionPrompt[]): void =>
      setPerms((prev) => {
        const t = Date.now()
        const seen = new Set(prev.map((p) => p.id))
        const fresh = list.filter((p) => !seen.has(p.id) && p.expiresAt > t)
        return fresh.length ? [...prev, ...fresh].sort((a, b) => a.at - b.at) : prev
      })
    const offNew = api.onPermission((p) => {
      add([p])
      setNow(Date.now())
      setAnnounceId(p.id)
    })
    const offRes = api.onPermissionResolved((id) => setPerms((prev) => prev.filter((p) => p.id !== id)))
    void api
      .pendingPermissions()
      .then((list) => {
        if (alive) add(list)
      })
      .catch(() => undefined)
    return () => {
      alive = false
      offNew()
      offRes()
    }
  }, [])

  // La cuenta regresiva se pinta dentro del cajón (con su propio reloj); acá solo se despierta
  // cuando vence el próximo permiso, así App no se vuelve a pintar entera cada segundo.
  useEffect(() => {
    if (perms.length === 0) return
    const next = Math.min(...perms.map((p) => p.expiresAt))
    const t = setTimeout(() => {
      const n = Date.now()
      setNow(n)
      setPerms((prev) => (prev.some((p) => p.expiresAt <= n) ? prev.filter((p) => p.expiresAt > n) : prev))
    }, Math.max(0, next - Date.now()) + 50)
    return () => clearTimeout(t)
  }, [perms, now])

  // Se guarda después de pintar (no dentro del updater, que React puede correr dos veces) y solo
  // cuando el usuario cambió los paneles: lo que llega de main no se le devuelve.
  const panesDirty = useRef(false)
  const setOpenPanes = useCallback((updater: (prev: string[]) => string[]) => {
    panesDirty.current = true
    setOpenPanesState(updater)
  }, [])
  useEffect(() => {
    if (!panesDirty.current) return
    panesDirty.current = false
    api.setOpenPanes(openPanes).catch((e: unknown) => notifyError(`No pude guardar los paneles abiertos: ${cleanError(e)}`))
  }, [openPanes, notifyError])

  const openPane = (id: string): void => {
    setOpenPanes((p) => (p.includes(id) ? p : [...p, id]))
    setFocused(id)
    if (maximized && maximized !== id) setMaximized(id)
  }
  /** Desde el panel «Espacios» con una página abierta: la cierra (si pregunta, no navega) y va a la terminal. */
  const irAlEspacio = (id: string): void => {
    if (navDest === 'espacios') return openPane(id)
    if (!closeAllViews()) return
    dropAlVolver()
    openPane(id)
    // La salida anima: los paneles siguen inertes hasta que la última página se desmonta.
    const enfocar = (): void => {
      if (topViewId() !== null) return
      soltar()
      // Un cuadro después: Ramas y PRs devuelven el foco a quien las abrió en el suyo, y gana la terminal.
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.pane.focused .xterm-helper-textarea')?.focus())
    }
    const soltar = subscribeViews(enfocar)
    enfocar()
  }
  const closePane = (id: string): void => {
    setOpenPanes((p) => p.filter((x) => x !== id))
    if (maximized === id) setMaximized(null)
  }
  const restartPane = async (id: string): Promise<void> => {
    await api.ptyKill(id)
    setGenerations((g) => ({ ...g, [id]: (g[id] ?? 0) + 1 }))
  }

  /** Relee cuentas y espacios de main (las funciones crean o editan espacios). */
  const reload = useCallback(async (): Promise<void> => {
    const s = await api.getState()
    setAccounts(s.accounts)
    setWorkspaces(s.workspaces)
    setAgents((a) => ({ ...a, ...s.agents }))
    const valid = new Set([...s.workspaces.map((w) => w.id), ...s.accounts.map((a) => loginPaneId(a.id))])
    setOpenPanesState((prev) => prev.filter((x) => valid.has(x)))
  }, [])

  // Órdenes de main (de las funciones): recargar, abrir o reiniciar un panel.
  const openPaneRef = useRef(openPane)
  openPaneRef.current = openPane
  useEffect(
    () =>
      api.onUi((cmd) => {
        if (cmd.type === 'reload') reload().catch((e: unknown) => notifyError(cleanError(e)))
        else if (cmd.type === 'open-pane')
          reload()
            .then(() => openPaneRef.current(cmd.id))
            .catch((e: unknown) => notifyError(cleanError(e)))
        else if (cmd.type === 'restart-pane') setGenerations((g) => ({ ...g, [cmd.id]: (g[cmd.id] ?? 0) + 1 }))
      }),
    [reload, notifyError]
  )

  const accountIndex = useMemo(() => new Map(accounts.map((a, i) => [a.id, i])), [accounts])
  const accountById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts])
  const wsById = useMemo(() => new Map(workspaces.map((w) => [w.id, w])), [workspaces])
  const cartel = sigueFantasma(fantasma, openPanes, (id) => wsById.has(id))
  const livePerms = useMemo(() => perms.filter((p) => wsById.has(p.workspaceId) && p.expiresAt > now), [perms, wsById, now])
  const permsByWs = useMemo(() => {
    const m = new Map<string, PermissionPrompt[]>()
    for (const p of livePerms) {
      const list = m.get(p.workspaceId)
      if (list) list.push(p)
      else m.set(p.workspaceId, [p])
    }
    return m
  }, [livePerms])
  const announced = announceId ? livePerms.find((p) => p.id === announceId) : undefined

  // Color de cuenta: el elegido en Configuración o el automático (se re-renderiza al cambiarlo).
  const appSettings = useSettings()
  const { cupos, ahora } = useCupos(accounts, usage, appSettings.settings.accountPlans, appSettings.settings.accountCupos)
  const colorOf = (accountId?: string): string =>
    resolveAccountColor(accountId, accountId ? (accountIndex.get(accountId) ?? 0) : 0, appSettings)

  // Guardas antes de ocultar/reiniciar desde el header o la pestaña (ver UiCtx.onBeforeClosePane).
  const paneGuards = useRef(new Set<PaneGuard>())
  const onBeforeClosePane = useCallback((g: PaneGuard): (() => void) => {
    paneGuards.current.add(g)
    return () => void paneGuards.current.delete(g)
  }, [])
  const allowPaneAction = async (id: string, action: 'hide' | 'restart'): Promise<boolean> => {
    for (const g of [...paneGuards.current]) {
      try {
        if ((await g(id, action)) === false) return false
      } catch (e) {
        console.error('[guarda de panel]', e)
      }
    }
    return true
  }
  const dejarFantasma = (id: string, tipo: Fantasma['tipo']): void => {
    const ws = wsById.get(id)
    if (ws) setFantasma({ id, nombre: ws.name, tipo })
  }
  const requestHidePane = async (id: string): Promise<void> => {
    if (!(await allowPaneAction(id, 'hide'))) return
    dejarFantasma(id, 'oculto')
    closePane(id)
  }
  const requestClosePane = async (id: string): Promise<void> => {
    if (agents[id]?.state === 'working' && !(await askConfirm({ title: '¿Cerrar el panel?', body: 'Claude está trabajando en este panel. Si lo cerrás, se corta la terminal y lo que está haciendo.', yes: 'Cerrar panel', no: 'Seguir trabajando' }))) return
    if (!(await allowPaneAction(id, 'hide'))) return
    dejarFantasma(id, 'cerrado')
    closePane(id)
    try {
      await api.ptyKill(id)
    } catch (e) {
      notifyError(cleanError(e))
    }
  }
  const requestRestartPane = async (id: string): Promise<void> => {
    if (await allowPaneAction(id, 'restart')) await restartPane(id)
  }


  const removeAccount = async (acc: Account): Promise<void> => {
    const n = workspaces.filter((w) => w.accountId === acc.id).length
    const body = n === 0 ? 'Se saca de Sloth. Podés volver a agregarla cuando quieras.' : `Sus ${n === 1 ? '1 espacio queda' : `${n} espacios quedan`} sin cuenta: podés moverlos a otra cuenta o quitarlos.`
    if (!(await askConfirm({ title: `¿Quitar la cuenta «${acc.label}»?`, body, yes: 'Quitar cuenta' }))) return
    try {
      await api.removeAccount(acc.id)
      setAccounts((a) => a.filter((x) => x.id !== acc.id))
      closePane(loginPaneId(acc.id))
    } catch (e) {
      notifyError(cleanError(e))
    }
  }

  const toggleShare = async (acc: Account): Promise<void> => {
    const next = acc.shareSetup === false
    try {
      await api.setShareSetup(acc.id, next)
      setAccounts((list) => list.map((a) => (a.id === acc.id ? { ...a, shareSetup: next } : a)))
    } catch (e) {
      notifyError(cleanError(e))
    }
  }

  const removeWorkspace = async (ws: Workspace): Promise<void> => {
    if (workspaces.length <= 1) return
    const files = ws.branch ? `El worktree en ${ws.cwd} queda en disco.` : 'Los archivos de la carpeta no se tocan.'
    const working = agents[ws.id]?.state === 'working' ? ' Claude está trabajando ahí: se corta lo que hace.' : ''
    if (!(await askConfirm({ title: `¿Quitar el espacio «${ws.name}»?`, body: `Se cierra su terminal. ${files}${working}`, yes: 'Quitar espacio' }))) return
    try {
      await api.removeWorkspace(ws.id)
      setWorkspaces((w) => w.filter((x) => x.id !== ws.id))
      setOpenPanesState((p) => p.filter((x) => x !== ws.id))
    } catch (e) {
      notifyError(cleanError(e))
    }
  }

  // v0.5 · espacios: cambios por IPC (validados en main), abrir en VS Code / carpeta, soltar carpeta.
  const patchWorkspace = async (ws: Workspace, patch: WorkspacePatch): Promise<void> => {
    try {
      const updated = await api.updateWorkspace(ws.id, patch)
      setWorkspaces((list) => list.map((w) => (w.id === ws.id ? updated : w)))
    } catch (e) {
      notifyError(cleanError(e))
    }
  }
  const revealWs = async (ws: Workspace, target: RevealTarget): Promise<void> => {
    try {
      await api.revealWorkspace(ws.id, target)
    } catch (e) {
      notifyError(cleanError(e))
    }
  }
  /** Cierra la edición y devuelve el foco. `next` null = cancelar. */
  const endRename = (ws: Workspace, from: 'side' | 'pane', next: string | null): void => {
    setRenaming(null)
    if (next !== null && next !== ws.name) void patchWorkspace(ws, { name: next })
    requestAnimationFrame(() => {
      if (from === 'side') document.querySelector<HTMLElement>(`[data-ws-btn="${CSS.escape(ws.id)}"]`)?.focus()
      else focusTerminal(ws.id)
    })
  }
  const openIconPicker = (wsId: string, x: number, y: number, back: () => void): void => setIconPick({ wsId, x, y, back })
  const dropActive = useFolderDrop({
    canCreate: accounts.length > 0,
    onFolder: (repoPath, name) => {
      setNewWsPreset({ repoPath, name })
      setNewWsMode('normal')
    },
    onError: (m) => notifyError(m)
  })

  const onTermError = notifyError

  // ---------- Layout de paneles: distribución (Uno/Dos/Cuatro), proporciones y orden ----------
  const viewMode = useViewMode()
  const areaRef = useRef<HTMLDivElement>(null)
  const [areaW, setAreaW] = useState(0)
  // El ancho real de la grilla (ya sin el panel lateral ni el cajón de Git) decide cuántos paneles entran.
  useEffect(() => {
    const el = areaRef.current
    if (!el) return
    const ro = new ResizeObserver(() => setAreaW(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const cap = capForWidth(LAYOUT_CAP[viewMode], areaW)
  const modoVisto = modoReal(viewMode, cap, openPanes.length)
  const anchoAviso = avisoAncho(LAYOUT_CAP[viewMode], cap, openPanes.length)
  const tabsRef = useRef<HTMLDivElement>(null)
  const ghostRef = useRef<HTMLDivElement>(null)
  const [layoutMsg, setLayoutMsg] = useState('')
  const maxId = maximized && cap > 1 && openPanes.includes(maximized) ? maximized : null
  // El panel activo siempre está a la vista. Con más paneles que la distribución, se ven `cap` seguidos
  // que incluyen al activo; los demás quedan en la barra de pestañas (y montados, con display:none).
  const activeId = maxId ?? (focused && openPanes.includes(focused) ? focused : (openPanes[0] ?? null))
  const winStart =
    openPanes.length <= cap || !activeId
      ? 0
      : Math.max(0, Math.min(openPanes.indexOf(activeId) - (cap - 1), openPanes.length - cap))
  const visiblePanes = maxId ? [maxId] : openPanes.slice(winStart, winStart + cap)
  const nVisible = visiblePanes.length
  const shape = useMemo(() => shapeFor(viewMode, nVisible, winW >= TRES_WIDE_PX), [viewMode, nVisible, winW])
  const shapeK = shapeKey(shape)
  const [sizeOverrides, setSizeOverrides] = useState<Record<string, Sizes>>({})
  const sizes = useMemo(() => sizeOverrides[shapeK] ?? loadSizes(safeStorage(), shape), [sizeOverrides, shapeK, shape])
  const rects = useMemo(() => cellRects(shape, sizes), [shape, sizes])
  const rectOf = new Map(visiblePanes.map((id, i) => [id, rects[i]]))
  // Qué paneles se ven en la grilla (los de pestañas quedan ocultos): lo miran terminales y el botón de Git.
  useEffect(() => {
    for (const id of openPanes) setPaneVisible(id, rectOf.has(id))
  })
  const commitSizes = useCallback(
    (next: Sizes) => {
      setSizeOverrides((o) => ({ ...o, [shapeK]: next }))
      saveSizes(safeStorage(), shape, next)
    },
    [shapeK, shape]
  )
  const equalizeRef = useRef(() => {})
  equalizeRef.current = () => commitSizes(defaultSizes(shape))
  useEffect(() => onEqualize(() => equalizeRef.current()), [])

  const paneName = (id: string): string =>
    isLoginPane(id) ? `Terminal de ${accountById.get(accountIdFromLoginPane(id))?.label ?? 'cuenta'}` : (wsById.get(id)?.name ?? 'Panel')

  /** Elige un panel: lo enfoca y, si había uno maximizado (o en pestañas), pasa a mostrar ese. */
  const selectPane = (id: string, focusTerm: boolean): void => {
    setFocused(id)
    if (maxId && maxId !== id) setMaximized(id)
    if (focusTerm) focusTerminal(id)
  }

  const announceOrder = (id: string, list: string[]): void => {
    setLayoutMsg(`«${paneName(id)}» quedó en la posición ${list.indexOf(id) + 1} de ${list.length}.`)
  }

  const dropPane = (id: string, target: string, mode: DropMode): void => {
    const next = movePane(openPanes, id, target, mode)
    if (sameOrder(next, openPanes)) return
    setOpenPanes(() => next)
    setFocused(id)
    if (mode === 'swap') setLayoutMsg(`«${paneName(id)}» intercambiado con «${paneName(target)}».`)
    else announceOrder(id, next)
  }

  const paneDrag = useReorderDrag({
    kind: 'pane',
    attr: 'data-pane-id',
    scope: areaRef,
    ghost: ghostRef,
    ignore: 'button:not(.pane-focus), a, input, textarea, select, [role="button"]',
    onDrop: dropPane
  })
  const tabDrag = useReorderDrag({ kind: 'tab', attr: 'data-tab-id', scope: tabsRef, ghost: ghostRef, onDrop: dropPane })
  const dragging = paneDrag.drag ?? tabDrag.drag
  const canDragPanes = cap > 1 && nVisible > 1

  const hideTab = async (id: string): Promise<void> => {
    if (!(await allowPaneAction(id, 'hide'))) return
    const i = openPanes.indexOf(id)
    const neighbor = openPanes[i + 1] ?? openPanes[i - 1]
    dejarFantasma(id, 'oculto')
    closePane(id)
    if (id === activeId && neighbor) setFocused(neighbor)
  }

  // Atajos: Ctrl+Tab / Ctrl+Shift+Tab cambian de panel; Ctrl+Alt+← / → mueven el panel enfocado.
  const kbRef = useRef({
    count: 0,
    cycleBy: (_d: 1 | -1): void => {},
    shiftBy: (_id: string, _d: number, _tab: boolean): void => {},
    shiftRowBy: (_id: string, _d: -1 | 1): void => {}
  })
  kbRef.current = {
    shiftRowBy: (id, d) => {
      if (cap < 2 || maxId) {
        setLayoutMsg('Cambiar de fila funciona con los paneles en grilla, sin maximizar.')
        return
      }
      const shape = shapeFor(viewMode, openPanes.length, winW >= TRES_WIDE_PX)
      const next = shiftPaneRow(openPanes, id, d, shape)
      if (sameOrder(next, openPanes)) {
        setLayoutMsg(`«${paneName(id)}» no tiene fila ${d < 0 ? 'arriba' : 'abajo'} a donde moverse.`)
        return
      }
      setOpenPanes(() => next)
      const at = locatePane(next, id, shape)
      setLayoutMsg(at ? `«${paneName(id)}» quedó en la fila ${at.row + 1}, columna ${at.col + 1}.` : `«${paneName(id)}» cambió de fila.`)
      requestAnimationFrame(() => focusTerminal(id))
    },
    count: openPanes.length,
    cycleBy: (d) => {
      const next = cycle(openPanes, activeId, d)
      if (!next) return
      selectPane(next, true)
      setLayoutMsg(`${paneName(next)}, ${openPanes.indexOf(next) + 1} de ${openPanes.length}.`)
    },
    shiftBy: (id, d, fromTab) => {
      const next = shiftPane(openPanes, id, d)
      if (sameOrder(next, openPanes)) {
        setLayoutMsg(`«${paneName(id)}» ya está ${d < 0 ? 'primero' : 'último'}.`)
        return
      }
      setOpenPanes(() => next)
      announceOrder(id, next)
      // React movió el nodo en el DOM: devolverle el foco a donde estaba.
      requestAnimationFrame(() => {
        if (fromTab) tabsRef.current?.querySelector<HTMLElement>(`[data-tab-id="${CSS.escape(id)}"]`)?.focus()
        else focusTerminal(id)
      })
    }
  }

  // Vista de uno: el panel que entra se desliza desde el lado al que se fue (pestaña, Ctrl+Tab o touchpad).
  const [slide, setSlide] = useState<{ id: string; dir: 1 | -1 } | null>(null)
  const prevActive = useRef<string | null>(activeId)
  const pedida = useRef<1 | -1 | undefined>(undefined)
  useEffect(() => {
    const prev = prevActive.current
    prevActive.current = activeId
    const dir = pedida.current
    pedida.current = undefined
    if (cap !== 1 || !prev || !activeId || prev === activeId) return
    setSlide({ id: activeId, dir: direccionDe(openPanes, prev, activeId, dir) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId])

  // Dos dedos de costado en el touchpad: el panel acompaña un poco y, pasado el umbral, cambia al vecino.
  const swipe = useRef(swipeInicial())
  useEffect(() => {
    const area = areaRef.current
    if (!area || cap !== 1 || openPanes.length < 2) return
    let soltar: ReturnType<typeof setTimeout> | undefined
    let movido: HTMLElement | null = null
    const quieto = (): void => {
      movido?.removeAttribute('data-swiping')
      movido?.style.removeProperty('translate')
      movido = null
    }
    const onWheel = (e: WheelEvent): void => {
      // Ctrl = pellizco (zoom) y Shift = rueda del mouse puesta de costado: no son el gesto.
      if (e.ctrlKey || e.shiftKey) return
      // Los umbrales del gesto están en px de pantalla: con el zoom de la interfaz el mismo movimiento llega más grande.
      const z = zoomActual()
      const r = pasoSwipe(swipe.current, e.deltaX * z, e.deltaY * z, e.timeStamp)
      swipe.current = r.estado
      if (r.cambio) {
        quieto()
        pedida.current = r.cambio
        kbRef.current.cycleBy(r.cambio)
      } else if (r.arrastre) {
        movido = area.querySelector<HTMLElement>(':scope > .pane:not(.hidden)')
        movido?.setAttribute('data-swiping', 'true')
        movido?.style.setProperty('translate', `${r.arrastre}px 0`)
      }
      clearTimeout(soltar)
      // Al soltar: casi en el umbral cambia; si no, vuelve a su lugar (con la transición de layout.css).
      soltar = setTimeout(() => {
        quieto()
        const s = soltarSwipe(swipe.current, performance.now())
        swipe.current = s.estado
        if (s.cambio) {
          pedida.current = s.cambio
          kbRef.current.cycleBy(s.cambio)
        }
      }, SOLTAR_MS)
    }
    // En captura: xterm corta la propagación de la rueda cuando la usa para el historial.
    area.addEventListener('wheel', onWheel, { passive: true, capture: true })
    return () => {
      area.removeEventListener('wheel', onWheel, { capture: true })
      clearTimeout(soltar)
      quieto()
    }
  }, [cap, openPanes.length])

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.metaKey) return
      const k = kbRef.current
      const ae = document.activeElement
      if (e.ctrlKey && !e.altKey && e.key === 'Tab') {
        // Solo desde los paneles (o sin foco): no pisar el Tab de modales y paletas.
        if (ae && ae !== document.body && !ae.closest('.panes')) return
        if (k.count < 2) return
        e.preventDefault()
        e.stopPropagation()
        k.cycleBy(e.shiftKey ? -1 : 1)
        return
      }
      if (e.ctrlKey && e.altKey && !e.shiftKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        const host = ae?.closest<HTMLElement>('[data-pane-id], [data-tab-id]')
        const id = host?.getAttribute('data-pane-id') ?? host?.getAttribute('data-tab-id')
        if (!host || !id) return
        e.preventDefault()
        e.stopPropagation()
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') k.shiftRowBy(id, e.key === 'ArrowUp' ? -1 : 1)
        else k.shiftBy(id, e.key === 'ArrowLeft' ? -1 : 1, host.hasAttribute('data-tab-id'))
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  // Atajos de la ventana, todos configurables (matchShortcut). Con una terminal enfocada solo andan las que
  // la shell no usa (ver atajos-terminal.ts). Ctrl+K y Ctrl+, están en su propio componente.
  const toggleSide = (): void => {
    if (!conPanel(navDest)) return
    const next = !sideShown
    if (window.innerWidth < SIDE_SHEET_BELOW_PX) return setSideNarrowOpen(next)
    setSideShown(next)
    writeStorage(SIDEBAR_KEY, next ? '1' : '0')
  }
  const accountsRef = useRef(accounts)
  accountsRef.current = accounts
  const winKeys = useRef({
    side: () => {},
    newWs: () => {},
    rename: (): boolean => false,
    layout: (_m: ViewMode) => {},
    chat: () => {}
  })
  winKeys.current = {
    side: toggleSide,
    newWs: () => setNewWsMode('normal'),
    rename: () => {
      // Renombra el panel activo (no un terminal de cuenta ni un espacio ya borrado, ni uno tapado por una página).
      if (topViewId() !== null || !focused || isLoginPane(focused) || !wsById.has(focused)) return false
      setRenaming({ id: focused, from: 'pane' })
      return true
    },
    layout: (m) => pickLayout(m),
    chat: () => openChat()
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.metaKey || isCapturingShortcut()) return
      const k = winKeys.current
      const ae = document.activeElement
      const enTerminal = !!ae?.closest('.terminal-host')
      // Qué atajos andan con la terminal enfocada (y que AltGr o una composición no los disparen) lo decide atajos-terminal.ts.
      if (!seAtiende({ ctrlKey: e.ctrlKey, altKey: e.altKey, shiftKey: e.shiftKey, altGraph: e.getModifierState('AltGraph'), isComposing: e.isComposing, key: keyTokenOf(e) }, enTerminal)) return
      // Con la terminal enfocada la tecla no tiene que llegar a xterm (la shell recibiría ^N, un CR…); afuera no se corta
      // la propagación para no pisar los onKeyDown de React de los diálogos.
      const swallow = (ev: KeyboardEvent): void => {
        ev.preventDefault()
        if (enTerminal) ev.stopPropagation()
      }
      const typing = !!ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || (ae as HTMLElement).isContentEditable)
      const focusN = FOCUS_IDS.findIndex((id) => matchShortcut(id, e))
      if (focusN >= 0) {
        swallow(e)
        focusVisiblePane(focusN + 1)
      } else if (matchShortcut('help', e)) {
        e.preventDefault()
        openHelp('ayuda')
      } else if (matchShortcut('sidebar', e)) {
        e.preventDefault()
        k.side()
      } else if (matchShortcut('new', e)) {
        if (accountsRef.current.length === 0) return
        swallow(e)
        k.newWs()
      } else if (matchShortcut('rename', e)) {
        // En la lista de espacios, F2 lo maneja la fila (su propio botón). Escribiendo, no se toca.
        if (typing || ae?.closest('.sl-side')) return
        if (k.rename()) e.preventDefault()
      } else if (matchShortcut('chat', e)) {
        swallow(e)
        k.chat()
      } else if (e.ctrlKey && e.altKey && !e.shiftKey && LAYOUT_BY_DIGIT[e.code]) {
        // Distribución fija (Ctrl+Alt+1–4): no se graba en Configuración.
        swallow(e)
        k.layout(LAYOUT_BY_DIGIT[e.code])
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const tabs: TabInfo[] = openPanes.map((id) => {
    const login = isLoginPane(id)
    const accId = login ? accountIdFromLoginPane(id) : wsById.get(id)?.accountId
    return {
      id,
      title: login ? 'Terminal de cuenta' : (wsById.get(id)?.name ?? 'Panel'),
      account: (accId && accountById.get(accId)?.label) || 'cuenta borrada',
      state: login ? undefined : agents[id]?.state,
      perms: permsByWs.get(id)?.length ?? 0,
      icon: login ? undefined : wsById.get(id)?.icon,
      onScreen: rectOf.has(id)
    }
  })
  const countBy = (s: AgentStatus['state']): number => workspaces.filter((w) => agents[w.id]?.state === s).length
  const done = countBy('done')
  /** Pedidos de permiso vivos (uno o más por espacio): se cuentan dentro de «esperan», no aparte. */
  const pendingPerms = [...permsByWs.values()].reduce((n, q) => n + q.length, 0)
  const { esperan: needsYou, trabajando: working } = resumenCuenta(
    workspaces.map((w) => w.id),
    (id) => agents[id]?.state,
    (id) => permsByWs.get(id)?.length ?? 0
  )
  const waitingLabel = `${needsYou} ${needsYou === 1 ? 'sesión te espera' : 'sesiones te esperan'}`
  const workingLabel = `${working} trabajando`
  const doneLabel = `${done} ${done === 1 ? 'terminó' : 'terminaron'}`
  /** Primer espacio con ese estado (para ir al tocar un resumen). */
  const firstWs = (s: AgentStatus['state']): Workspace | undefined => workspaces.find((w) => agents[w.id]?.state === s)
  const irAlQueEspera = (): void => {
    if (pendingPerms > 0) return openPermissionReview()
    const w = firstWs('waiting')
    if (w) openPane(w.id)
  }

  const editorName = appSettings.settings.editor
  const editorLabel = editorName === 'Bloc de notas' ? 'carpeta' : editorName

  /** Picker de ícono al lado de la fila de la barra lateral o del título del panel. */
  const pickIconFor = (wsId: string, from: 'side' | 'pane'): void => {
    if (from === 'pane') openPane(wsId)
    requestAnimationFrame(() => {
      const sel = from === 'side' ? `[data-ws-btn="${CSS.escape(wsId)}"]` : `[data-pane-id="${CSS.escape(wsId)}"] .pane-title`
      const r = document.querySelector<HTMLElement>(sel)?.getBoundingClientRect()
      const back = (): void => {
        if (from === 'side') document.querySelector<HTMLElement>(`[data-ws-btn="${CSS.escape(wsId)}"]`)?.focus()
        else focusTerminal(wsId)
      }
      openIconPicker(wsId, r?.left ?? 120, (r?.bottom ?? 120) + 6, back)
    })
  }

  /**
   * Acciones del núcleo para un panel o espacio. `from` dice dónde se pidió: renombrar y el ícono se
   * hacen ahí mismo (en la fila de la barra lateral o en la cabecera del panel).
   */
  const coreActions = (paneId: string, from: 'side' | 'pane'): PaneAction[] => {
    const ws = isLoginPane(paneId) ? undefined : wsById.get(paneId)
    const list: PaneAction[] = []
    if (ws) {
      list.push(
        {
          id: 'rename',
          label: 'Renombrar',
          group: 'editar',
          order: 10,
          shortcut: 'F2',
          icon: <PencilIcon size={15} />,
          run: () => {
            if (from === 'pane') openPane(ws.id)
            setRenaming({ id: ws.id, from })
          }
        },
        { id: 'icon', label: 'Cambiar ícono', group: 'editar', order: 20, icon: <Smiley size={15} />, run: () => pickIconFor(ws.id, from) },
        { id: 'historial', label: 'Historial de este espacio', group: 'ver', order: 20, icon: <HistoryIcon size={15} />, run: () => openHistory(ws.id) },
        { id: 'ramas', label: 'Ramas aparte de este repo', group: 'ver', order: 30, icon: <WorktreeIcon size={15} />, run: () => openRamas(null, ws.repoPath) },
        ...(editorLabel === 'carpeta'
          ? []
          : [{ id: 'vscode', label: `Abrir en ${editorLabel}`, group: 'abrir' as const, order: 10, icon: <EditorIcon size={15} />, run: () => void revealWs(ws, 'vscode') }]),
        { id: 'folder', label: 'Abrir carpeta', group: 'abrir', order: 20, icon: <FolderIcon size={15} />, run: () => void revealWs(ws, 'folder') },
        { id: 'remove', label: 'Quitar espacio', hint: workspaces.length <= 1 ? 'no se puede quitar el último' : undefined, disabled: workspaces.length <= 1, group: 'quitar', order: 10, danger: true, icon: <TrashIcon size={15} />, run: () => void removeWorkspace(ws) }
      )
    }
    if (openPanes.includes(paneId)) {
      list.push(
        { id: 'restart', label: 'Reiniciar terminal', hint: 'cierra el proceso', group: 'panel', order: 10, icon: <UpdateIcon size={15} />, run: () => void requestRestartPane(paneId) },
        { id: 'hide', label: 'Ocultar panel', hint: 'la terminal sigue', group: 'panel', order: 20, icon: <HideIcon size={15} />, run: () => void requestHidePane(paneId) },
        { id: 'close', label: 'Cerrar panel', hint: 'corta la terminal', group: 'panel', order: 30, icon: <CloseIcon size={15} />, run: () => void requestClosePane(paneId) }
      )
    }
    return list
  }

  // Las funciones del contexto son siempre las mismas (llaman a la versión de este render): así los
  // efectos de las funciones que dependen de `ui.invoke`/`ui.on` no repiten su IPC en cada render.
  const latest = useRef({ openPane, closePane, restartPane, askConfirm, actionsFor })
  latest.current = { openPane, closePane, restartPane, askConfirm, actionsFor }
  const stableCtx = useMemo(
    () => ({
      openPane: (id: string) => latest.current.openPane(id),
      closePane: (id: string) => latest.current.closePane(id),
      restartPane: (id: string) => latest.current.restartPane(id),
      askConfirm: (o: Omit<ConfirmRequest, 'resolve'>) => latest.current.askConfirm(o),
      paneActions: (paneId: string) => latest.current.actionsFor(paneId, 'pane'),
      openNewWorkspace: (mode: 'normal' | 'ticket', preset?: NewWorkspacePreset) => {
        setNewWsPreset(preset)
        setNewWsMode(mode)
      },
      invoke: <T,>(channel: string, ...args: unknown[]) => api.feat.invoke<T>(channel, ...args),
      on: (channel: string, cb: Parameters<UiCtx['on']>[1]) => api.feat.on(channel, cb)
    }),
    []
  )
  const uiCtx: UiCtx = useMemo(
    () => ({
      ...stableCtx,
      accounts,
      workspaces,
      statuses,
      usage,
      agents,
      permissions: perms,
      openPanes,
      focused,
      maximized,
      setMaximized,
      reload,
      onBeforeClosePane,
      notifyError
    }),
    [stableCtx, accounts, workspaces, statuses, usage, agents, perms, openPanes, focused, maximized, reload, onBeforeClosePane, notifyError]
  )
  /** Lo que muestra el menú del espacio: lo del núcleo más lo que suma cada función, en un solo orden. */
  function actionsFor(paneId: string, from: 'side' | 'pane'): PaneAction[] {
    const extra: PaneAction[] = []
    for (const f of FEATURE_UIS) {
      if (!f.paneActions) continue
      try {
        extra.push(...f.paneActions(uiCtx, paneId))
      } catch (e) {
        console.error(`[función ${f.name}]`, e)
      }
    }
    return sortPaneActions([...coreActions(paneId, from), ...extra])
  }
  // Chat del equipo: el botón de la barra muestra los no leídos (useChatAttach conecta la función).
  useChatAttach(uiCtx)
  const chatUnread = useChatSnapshot()?.unreadTotal ?? 0
  const chatOpen = useDrawer().open

  // Distribución elegida (se guarda en esta PC). Uno = 1 a la vista; Dos = 2; Tres = 3; Cuatro = 4.
  const pickLayout = (k: ViewMode): void => {
    setViewMode(k)
    if (maximized) setMaximized(null)
    setLayoutMsg(`Distribución ${LAYOUT_LABEL[k]}: hasta ${LAYOUT_CAP[k]} ${LAYOUT_CAP[k] === 1 ? 'panel' : 'paneles'} a la vista. El resto queda en pestañas.`)
  }

  // Ubicación corta en la barra superior: el destino, o «cuenta › espacio» del panel enfocado.
  const focusedAccId = focused ? (isLoginPane(focused) ? accountIdFromLoginPane(focused) : wsById.get(focused)?.accountId) : undefined
  const crumbAccount = focusedAccId ? (accountById.get(focusedAccId)?.label ?? 'cuenta borrada') : null

  const openSideMenu = (ws: Workspace, x: number, y: number): void =>
    setCtxMenu({ paneId: ws.id, from: 'side', x, y, back: () => document.querySelector<HTMLElement>(`[data-ws-btn="${CSS.escape(ws.id)}"]`)?.focus() })

  const menuWs = ctxMenu ? wsById.get(ctxMenu.paneId) : undefined

  return (
    <UiContext.Provider value={uiCtx}>
      <div className={`sl-shell ${docVisible ? '' : 'doc-hidden'}`}>
        <header className="sl-top">
          <h1 className="sr-only">Sloth</h1>
          <div className="sl-top-left">
            <LogoApp size={36} />
          </div>
          <nav className="sl-where sr-only" aria-label="Ubicación">
            {navDest !== 'espacios' ? (
              <strong>{NAV_LABEL[navDest]}</strong>
            ) : focused && openPanes.includes(focused) ? (
              <>
                {crumbAccount && <span className="sl-where-acc">{crumbAccount}</span>}
                {crumbAccount && <span aria-hidden="true">›</span>}
                <strong>{paneName(focused)}</strong>
              </>
            ) : (
              <strong>Espacios</strong>
            )}
          </nav>
          <div className="sl-top-search">
            <PaletteBar />
          </div>
          <div className="sl-top-right">
            <TitlebarOnly name="perfiles" />
            <div className="sl-top-status" role="status" aria-live="polite">
              {needsYou > 0 && (
                <button type="button" className="sl-sum is-waiting" onClick={irAlQueEspera} aria-label={waitingLabel} title={`${waitingLabel}. ${pendingPerms > 0 ? 'Revisar los pedidos de permiso' : 'Ir al que te espera'}`}>
                  <WaitingIcon size={18} strokeWidth={1.6} />
                  <b className="sl-sum-n">{needsYou}</b>
                  <span className="sl-sum-t">{needsYou === 1 ? 'espera' : 'esperan'}</span>
                </button>
              )}
              {working > 0 && (
                <button type="button" className="sl-sum is-working" onClick={() => { const w = firstWs('working'); if (w) openPane(w.id) }} aria-label={workingLabel} title={`${workingLabel}. Ir al primero que está trabajando`}>
                  <WorkingIcon size={18} strokeWidth={1.6} />
                  <b className="sl-sum-n">{working}</b>
                  <span className="sl-sum-t">trabajando</span>
                </button>
              )}
              {done > 0 && (
                <button type="button" className="sl-sum is-done" onClick={() => { const w = firstWs('done'); if (w) openPane(w.id) }} aria-label={doneLabel} title={`${doneLabel}. Ir al que terminó`}>
                  <StateIcon state="done" size={18} />
                  <b className="sl-sum-n">{done}</b>
                  <span className="sl-sum-t">{done === 1 ? 'terminó' : 'terminaron'}</span>
                </button>
              )}
              <TitlebarOnly name="prs" />
            </div>
            <span className="sl-top-sep" aria-hidden="true" />
            <div className="sl-upd">
              <TitlebarOnly name="updater" />
            </div>
            <TitlebarOnly name="celular" />
            <Tooltip text="Chat del equipo" shortcut={comboLabel('chat')}>
              <button type="button" className="sl-chat" onClick={() => (chatOpen ? closeChat() : openChat())} aria-expanded={chatOpen} aria-label={chatButtonLabel(chatUnread)}>
                <ChatIcon size={18} aria-hidden="true" />
                {chatUnread > 0 && (
                  <span className="sl-chat-badge" aria-hidden="true">
                    <Badge count={chatUnread} tone="team" />
                  </span>
                )}
              </button>
            </Tooltip>
          </div>
          <div className="sr-only" role="alert">
            {announced
              ? `${wsById.get(announced.workspaceId)?.name ?? 'Un espacio'}: Claude quiere usar ${toolLabel(announced.tool)}. Respondé desde «Revisar pedido», en su panel.`
              : ''}
          </div>
        </header>

        <NavRail sideShown={sideShown} sideDisabled={!conPanel(navDest)} onToggleSide={toggleSide} />

        <div ref={sideBodyRef} onKeyDown={escDeLaHoja} className={`sl-body ${sideMode === 'oculto' ? 'no-side' : sideMode === 'hoja' ? 'is-sheet' : ''}`} style={{ '--side-w': `${sideWidth}px` } as CSSProperties}>
          <Sidebar
            oculto={sideMode === 'oculto'}
            accounts={accounts}
            workspaces={workspaces}
            statuses={statuses}
            agents={agents}
            plans={appSettings.settings.accountPlans}
            categorias={appSettings.settings.accountCategorias}
            cupos={cupos}
            ahora={ahora}
            openIds={openPanes}
            focusedId={focused}
            editingId={renaming?.from === 'side' ? renaming.id : null}
            permisos={(id) => permsByWs.get(id)?.length ?? 0}
            colorOf={colorOf}
            onOpen={(id) => {
              irAlEspacio(id)
              if (sideMode === 'hoja') {
                eligioEspacio.current = true
                setSideNarrowOpen(false)
              }
            }}
            onStartRename={(id) => setRenaming({ id, from: 'side' })}
            onRenameDone={(ws, next) => endRename(ws, 'side', next)}
            onMenu={openSideMenu}
            onNewWorkspace={(accountId) => {
              pidioDesdePanel.current = true
              if (accountId) setNewWsPreset({ accountId })
              setNewWsMode('normal')
            }}
          />

          <main className={`panes sl-main view-${viewMode} ${openPanes.length === 0 ? 'is-empty' : ''}`} aria-label="Paneles">
            {loadError && (
              <div className="sl-empty">
                <EmptyStateBase
                  size="lg"
                  title="No pude leer tus cuentas y espacios"
                  description={loadError}
                  action={
                    <Button variant="primary" onClick={loadState}>
                      Reintentar
                    </Button>
                  }
                />
              </div>
            )}
            {loaded && openPanes.length === 0 && cartel && (
              <div className="pane-ghost" role="status">
                <strong>{cartelFantasma(cartel).titulo}</strong>
                <p>{cartelFantasma(cartel).detalle}</p>
                <Button look="classic" variant="primary" onClick={() => openPane(cartel.id)}>
                  {cartelFantasma(cartel).boton}
                </Button>
              </div>
            )}
            {loaded && openPanes.length === 0 && !cartel && (workspaces.length === 0 ? <FirstRun /> : <EmptyState onCreate={() => (accounts.length ? setNewWsMode('normal') : openSettings('cuentas'))} />)}
            {openPanes.length > 0 && (
              <div className="sl-tabbar">
                <TabBar
                  tabs={tabs}
                  active={activeId}
                  drag={tabDrag.drag}
                  scope={tabsRef}
                  onSelect={selectPane}
                  onHide={hideTab}
                  onClose={hideTab}
                  onNew={() => (accounts.length ? setNewWsMode('normal') : openSettings('cuentas'))}
                  onPointerDown={tabDrag.onPointerDown}
                  onMenu={(id, x, y) =>
                    setCtxMenu({ paneId: id, from: 'pane', x, y, back: () => tabsRef.current?.querySelector<HTMLElement>(`[data-tab-id="${CSS.escape(id)}"]`)?.focus() })
                  }
                />
                <div className="sl-tabbar-tools">
                  {cap > 1 && nVisible > 1 && !sizesAreEqual(sizes) && (
                    <IconButton
                      label="Repartir los paneles por igual"
                      icon={<Equals size={14} />}
                      size="sm"
                      onClick={() => {
                        commitSizes(defaultSizes(shape))
                        setLayoutMsg('Paneles repartidos por igual.')
                      }}
                    />
                  )}
                  {anchoAviso && (
                    <span className="sl-layout-aviso" role="status" title={anchoAviso}>
                      <WarningIcon size={14} />
                      <span className="sl-tabbar-texto">{anchoAviso.split(':')[0]}</span>
                    </span>
                  )}
                  <div className="sl-layout" role="group" aria-label="Distribución de paneles">
                    {(['uno', 'dos', 'tres', 'cuatro'] as const).map((k, i) => {
                      const LayoutIcon = [OnePaneIcon, TwoPanesIcon, ThreePanesIcon, FourPanesIcon][i]
                      return (
                      <Tooltip key={k} text={`${LAYOUT_LABEL[k]}: ${LAYOUT_CAP[k] === 1 ? '1 panel' : `hasta ${LAYOUT_CAP[k]} paneles`} a la vista${viewMode === k && modoVisto !== k ? ` (elegida; ahora se ven ${LAYOUT_CAP[modoVisto]})` : ''}${viewMode === k && anchoAviso ? `. ${anchoAviso}` : ''}`} shortcut={`Ctrl+Alt+${i + 1}`}>
                        <button type="button" aria-pressed={modoVisto === k} aria-label={`${LAYOUT_LABEL[k]}: ${LAYOUT_CAP[k] === 1 ? '1 panel' : `hasta ${LAYOUT_CAP[k]} paneles`} a la vista`} onClick={() => pickLayout(k)}>
                          <LayoutIcon size={18} aria-hidden="true" />
                        </button>
                      </Tooltip>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}
            {cap > 1 && maxId && (
              <div className="sl-maxnote">
                <MaximizeIcon size={13} aria-hidden="true" />
                Maximizado: <strong>{paneName(maxId)}</strong>
                <button type="button" onClick={() => setMaximized(null)}>
                  Volver a la grilla
                </button>
              </div>
            )}
            <div ref={areaRef} className="panes-area">
              {openPanes.map((paneId) => {
                const login = isLoginPane(paneId)
                const ws = login ? undefined : wsById.get(paneId)
                const accId = login ? accountIdFromLoginPane(paneId) : ws?.accountId
                const acc = accId ? accountById.get(accId) : undefined
                const ag = ws ? agents[ws.id] : undefined
                const rect = rectOf.get(paneId)
                const hidden = !rect
                const paneQueue = ws ? permsByWs.get(ws.id) : undefined
                const perm = paneQueue?.[0]
                const permiso = textoPermiso(typeof perm?.input.command === 'string' ? perm.input.command : undefined)
                const title = login ? 'Terminal de cuenta' : (ws?.name ?? '')
                const estado = pildora(ag?.state, paneQueue?.length ?? 0)
                const compacto = nVisible > 1 && !(ws && renaming?.id === ws.id && renaming.from === 'pane')
                const linea = lineaCuenta(acc?.label, accId ? appSettings.settings.accountPlans[accId] : undefined)
                const usoHoy = accId && usage[accId] ? tokensCupo(usage[accId].today) : 0
                return (
                  <section
                    key={paneId}
                    data-pane-id={paneId}
                    data-account-id={accId}
                    className={`pane ${focused === paneId ? 'focused' : ''} ${ag ? `pane-${ag.state}` : ''} ${perm ? 'pane-perm' : ''} ${hidden ? 'hidden' : ''} ${paneDrag.drag?.id === paneId ? 'dragging' : ''} ${slide?.id === paneId && !hidden ? (slide.dir > 0 ? 'slide-in-next' : 'slide-in-prev') : ''}`}
                    onAnimationEnd={(e) => {
                      if (e.target === e.currentTarget && e.animationName.startsWith('pane-in-')) setSlide(null)
                    }}
                    style={{ '--acc': colorOf(accId), ...rectVars(rect) } as CSSProperties}
                    onMouseDown={() => setFocused(paneId)}
                    onFocus={() => setFocused(paneId)}
                    aria-describedby={canDragPanes ? 'pane-move-hint' : undefined}
                    aria-label={login ? `Terminal de la cuenta ${acc?.label}` : `${ws?.name} con ${acc?.label}`}
                  >
                    <header
                      className={`pane-head ${canDragPanes ? 'draggable' : ''} ${compacto ? 'is-compact' : ''}`}
                      onPointerDown={canDragPanes ? (e) => paneDrag.onPointerDown(e, paneId) : undefined}
                    >
                      {compacto ? (
                        <button
                          type="button"
                          className="pane-focus"
                          aria-label={`Enfocar ${title}`}
                          onClick={() => {
                            setFocused(paneId)
                            focusTerminal(paneId)
                          }}
                        >
                          <span className="pane-avatar" aria-hidden="true">
                            {inicial(acc?.label ?? '?')}
                          </span>
                          <span className="pane-id-col">
                            <span className="pane-title">{title}</span>
                            <span className="pane-account">{linea}</span>
                          </span>
                          {estado && (
                            <span className={`pane-state is-${estado.tono}`}>
                              <StateIcon state={estado.tono} size={12} />
                              {estado.texto}
                            </span>
                          )}
                        </button>
                      ) : (
                        <>
                          <span className="pane-id-col">
                            <span className="pane-id">
                              {ws?.icon && (
                                <span className="pane-emoji" aria-hidden="true">
                                  {ws.icon}
                                </span>
                              )}
                              {ws && renaming?.id === ws.id && renaming.from === 'pane' ? (
                                <RenameInput className="pane-title-input" initial={ws.name} label={`Nuevo nombre de ${ws.name}`} onDone={(next) => endRename(ws, 'pane', next)} />
                              ) : (
                                <span className="pane-title" title={login ? acc?.label : `${ws?.name ?? ''} · ${acc?.label ?? 'cuenta borrada'}`} onDoubleClick={ws ? () => setRenaming({ id: ws.id, from: 'pane' }) : undefined}>
                                  {title}
                                </span>
                              )}
                              {ws?.branch && (
                                <span className="pane-branch" title={`Rama ${ws.branch}`}>
                                  <BranchIcon size={12} aria-hidden="true" />
                                  <span className="pane-branch-text">{ws.branch}</span>
                                </span>
                              )}
                              {ws?.ticket && <Tag>{ws.ticket}</Tag>}
                            </span>
                            <span className="pane-account">{linea}</span>
                          </span>
                          {estado && (
                            <span className={`pane-state is-${estado.tono}`} role="status" title={ag?.detail}>
                              <StateIcon state={estado.tono} size={14} />
                              <span className="pane-state-label">{estado.texto}</span>
                            </span>
                          )}
                        </>
                      )}
                      {perm && (
                        <span className="pane-perm-ask">
                          <span className="pane-perm-text">
                            {permiso.texto}
                            {permiso.comando && <code className="pane-perm-cmd">{permiso.comando}</code>}
                          </span>
                          <PanePermisoAcciones perm={perm} onError={notifyError} />
                        </span>
                      )}
                      {!perm && estado?.tono === 'working' && (
                        <span className="pane-perm-ask">
                          <button type="button" className="pane-perm-secondary" title="Interrumpe a Claude (Esc)" onClick={() => api.ptyWrite(paneId, '')}>
                            Detener
                          </button>
                        </span>
                      )}
                      {!perm && estado?.tono === 'done' && ws && (
                        <span className="pane-perm-ask">
                          <button type="button" className="pane-perm-review" onClick={() => openDrawer(ws.id, 'changes')}>
                            Ver cambios
                          </button>
                        </span>
                      )}
                      <span className="pane-actions">
                        {usoHoy > 0 && (
                          <button type="button" className="pane-chip" title="Tokens de hoy en esta cuenta. Abre Ajustes › Cuentas" onClick={() => openSettings('cuentas')}>
                            <GaugeIcon size={18} aria-hidden="true" />
                            <span>
                              <b className="mono">{tokensCorto(usoHoy)}</b> hoy
                            </span>
                          </button>
                        )}
                        <PaneHeaderSlot paneId={paneId} />
                        {cap > 1 && (
                          <IconButton
                            label={maximized === paneId ? 'Volver a la grilla' : 'Maximizar'}
                            icon={maximized === paneId ? <ArrowsInIcon /> : <MaximizeIcon size={18} />}
                            className="pane-max"
                            onClick={() => setMaximized(maximized === paneId ? null : paneId)}
                          />
                        )}
                        <WorkspaceMenuButton name={title} actions={actionsFor(paneId, 'pane')} />
                      </span>
                    </header>
                    <PaneBannerSlot paneId={paneId} />
                    {agents[paneId]?.state === 'sleeping' ? (
                      <SleepingCard paneId={paneId} name={title} onError={onTermError} />
                    ) : (
                      <TerminalView id={paneId} label={isLoginPane(paneId) ? 'Terminal de cuenta' : (wsById.get(paneId)?.name ?? 'Panel')} generation={generations[paneId] ?? 0} onError={onTermError} />
                    )}
                    {focused === paneId && !hidden && <Viborita />}
                  </section>
                )
              })}
              {cap > 1 && nVisible > 1 && (
                <Separators shape={shape} sizes={sizes} names={visiblePanes.map(paneName)} area={areaRef} onCommit={commitSizes} />
              )}
              {paneDrag.drag?.target && paneDrag.drag.mode && rectOf.has(paneDrag.drag.target) && (
                <div className={`pane-drop ${paneDrag.drag.mode}`} style={rectVars(rectOf.get(paneDrag.drag.target)) as CSSProperties} aria-hidden="true">
                  <span className="pane-drop-label">
                    <ArrowsLeftRight size={14} aria-hidden="true" />
                    {paneDrag.drag.mode === 'swap' ? 'Intercambiar' : paneDrag.drag.mode === 'before' ? 'Mover antes' : 'Mover después'}
                  </span>
                </div>
              )}
            </div>
            <div ref={ghostRef} className="drag-ghost" hidden={!dragging} aria-hidden="true">
              <DotsSixVertical size={14} aria-hidden="true" />
              {dragging && <span>{paneName(dragging.id)}</span>}
            </div>
            <span id="pane-move-hint" className="sr-only">
              Ctrl+Alt+flecha izquierda o derecha mueve este panel de lugar. Ctrl+Alt+flecha arriba o abajo lo pasa a otra fila. Ctrl+Tab pasa al siguiente.
            </span>
            <div className="sr-only" role="status" aria-live="polite">
              {layoutMsg}
            </div>
          </main>
          {sideMode === 'hoja' && <div className="sl-scrim" aria-hidden="true" onClick={() => setSideNarrowOpen(false)} />}
          {sideMode === 'fijo' && navDest === 'espacios' && <SideResizer width={sideWidth} max={sideMax(winW)} bodyRef={sideBodyRef} onChange={setSideWidth} />}
        </div>

        <GlobalSlot />
        <ToastHost />

        {newWsMode && (
          <NewWorkspaceDialog
            mode={newWsMode}
            accounts={accounts}
            statuses={statuses}
            usage={usage}
            cupos={cupos}
            ahora={ahora}
            defaultRepo={newWsPreset?.repoPath ?? workspaces[workspaces.length - 1]?.repoPath ?? ''}
            preset={newWsPreset}
            onClose={() => {
              pidioDesdePanel.current = false
              setNewWsMode(null)
              setNewWsPreset(undefined)
            }}
            onCreated={(ws) => {
              setWorkspaces((w) => [...w, ws])
              setNewWsMode(null)
              setNewWsPreset(undefined)
              if (pidioDesdePanel.current) irAlEspacio(ws.id)
              else openPane(ws.id)
              pidioDesdePanel.current = false
            }}
          />
        )}

        {dropActive && (
          <div className="folder-drop" role="status" aria-live="polite">
            <div className="folder-drop-card">Soltá la carpeta para crear un espacio</div>
          </div>
        )}

        {ctxMenu && (menuWs || openPanes.includes(ctxMenu.paneId)) && (
          <WorkspaceContextMenu
            name={menuWs?.name ?? paneName(ctxMenu.paneId)}
            x={ctxMenu.x}
            y={ctxMenu.y}
            actions={actionsFor(ctxMenu.paneId, ctxMenu.from)}
            onClose={(returnFocus) => {
              const back = ctxMenu.back
              setCtxMenu(null)
              if (returnFocus) back()
            }}
          />
        )}

        {iconPick && wsById.get(iconPick.wsId) && (
          <WorkspaceIconPicker
            name={wsById.get(iconPick.wsId)!.name}
            current={wsById.get(iconPick.wsId)!.icon}
            x={iconPick.x}
            y={iconPick.y}
            onClose={() => {
              const back = iconPick.back
              setIconPick(null)
              requestAnimationFrame(back)
            }}
            onPick={(icon) => {
              const ws = wsById.get(iconPick.wsId)!
              const back = iconPick.back
              setIconPick(null)
              requestAnimationFrame(back)
              void patchWorkspace(ws, { icon })
            }}
          />
        )}

        {confirmReq && (
          <ConfirmDialog
            req={confirmReq}
            onDone={(ok) => {
              confirmReq.resolve(ok)
              setConfirmReq(null)
            }}
          />
        )}
      </div>
    </UiContext.Provider>
  )
}

/** Ícono de «maximizado → volver» (flechas hacia adentro). */
function ArrowsInIcon(): React.JSX.Element {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 4v5H4M15 20v-5h5M4 9l5-5M20 15l-5 5" />
    </svg>
  )
}

/** Fracciones del rectángulo como variables CSS (las usa layout/layout.css). */
function rectVars(r: Rect | undefined): Record<string, number> {
  return r ? { '--x': r.x, '--y': r.y, '--w': r.w, '--h': r.h } : {}
}

const FOCUS_IDS: readonly ShortcutId[] = ['focus1', 'focus2', 'focus3', 'focus4']

/**
 * Enfoca la terminal del panel visible N (1–4), leyendo de izquierda a derecha y de arriba abajo.
 * Si no hay tantos paneles visibles, no hace nada.
 */
function focusVisiblePane(n: number): void {
  const panes = [...document.querySelectorAll<HTMLElement>('.panes .pane[data-pane-id]:not(.hidden)')]
    .map((el) => ({ el, r: el.getBoundingClientRect() }))
    .sort((a, b) => (Math.abs(a.r.top - b.r.top) > 8 ? a.r.top - b.r.top : a.r.left - b.r.left))
  panes[n - 1]?.el.querySelector<HTMLElement>('.xterm-helper-textarea')?.focus()
}

/** Enfoca la terminal de un panel; si recién se muestra, reintenta un par de cuadros. */
function focusTerminal(id: string, tries = 8): void {
  const ta = document.querySelector<HTMLElement>(`[data-pane-id="${CSS.escape(id)}"] .xterm-helper-textarea`)
  if (ta && ta.closest<HTMLElement>('.pane')?.offsetParent !== null) ta.focus()
  else if (tries > 0) requestAnimationFrame(() => focusTerminal(id, tries - 1))
}
