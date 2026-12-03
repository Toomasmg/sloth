import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import type { ChatMcpSendRule, ChatMcpView } from '../../../../shared/chat-mcp'
import { chatSendRules, listPermissions, type PermissionsList } from './api'
import { cleanError } from '../../format'

export type PermissionTab = 'pedidos' | 'reglas' | 'decisiones'

/** Estado del cajón de Permisos: si está abierto, en qué pestaña y con qué pedido (solo en «pedidos»). */
export interface PermissionUiState {
  open: boolean
  tab: PermissionTab
  id: string | null
  /** Sube con cada pedido de abrir el cajón, aunque ya esté abierto: así el cajón reacciona al mismo id dos veces. */
  seq: number
}

let uiState: PermissionUiState = { open: false, tab: 'pedidos', id: null, seq: 0 }
const uiListeners = new Set<() => void>()

const setUi = (next: PermissionUiState): void => {
  uiState = next
  uiListeners.forEach((l) => l())
}

export const openPermissionDrawer = (tab: PermissionTab, id?: string | null): void => setUi({ open: true, tab, id: id ?? null, seq: uiState.seq + 1 })
export const openPermissionReview = (id?: string | null): void => openPermissionDrawer('pedidos', id)
export const openPermissionDecisions = (): void => openPermissionDrawer('decisiones')
export const setPermissionTab = (tab: PermissionTab): void => setUi({ ...uiState, tab })
export const closePermissionUi = (): void => setUi({ open: false, tab: 'pedidos', id: null, seq: uiState.seq })

export function usePermissionUi(): PermissionUiState {
  return useSyncExternalStore(
    (l) => {
      uiListeners.add(l)
      return () => {
        uiListeners.delete(l)
      }
    },
    () => uiState,
    () => uiState
  )
}

/** Lista de la función (reglas y decisiones de hoy). Se vuelve a leer cuando main avisa un cambio. */
export function usePermissionsList(): { data: PermissionsList | null; refresh: () => void; error: string | null } {
  const [data, setData] = useState<PermissionsList | null>(null)
  const [error, setError] = useState<string | null>(null)
  const refresh = useCallback(() => {
    listPermissions()
      .then((d) => {
        setData(d)
        setError(null)
      })
      .catch((e: unknown) => setError(cleanError(e) || 'No se pudo leer.'))
  }, [])
  useEffect(() => {
    refresh()
    return window.sloth.feat.on('feat:permissions:changed', refresh)
  }, [refresh])
  return { data, refresh, error }
}

/** A quién manda el chat sin preguntar. main avisa cuando cambia la config; la sesión del chat no avisa, por eso también se relee con el snapshot. */
export function useChatSendRules(): { rules: ChatMcpSendRule[]; refresh: () => void } {
  const [rules, setRules] = useState<ChatMcpSendRule[]>([])
  const refresh = useCallback(() => {
    chatSendRules().then(setRules, () => setRules([]))
  }, [])
  useEffect(() => {
    refresh()
    const offCfg = window.sloth.feat.on('feat:chat:mcpConfig', (v: ChatMcpView) => setRules(v.sendRules))
    const offSnap = window.sloth.feat.on('feat:chat:snapshot', refresh)
    return () => {
      offCfg()
      offSnap()
    }
  }, [refresh])
  return { rules, refresh }
}

/** Hora HH:MM en español (local). */
export const hhmm = (ms: number): string => new Date(ms).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
