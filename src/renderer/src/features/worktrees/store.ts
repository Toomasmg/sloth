import { useSyncExternalStore } from 'react'
import { closeDrawer } from '../git/store'

/** Estado compartido entre la sección del sidebar, la paleta y la página «Ramas». */
export type RamasDialog = null | 'nueva' | 'limpiar'

export type PestanaGit = 'cambios' | 'historial' | 'ramas' | 'pr' | 'aparte'

interface RamasState {
  open: boolean
  tab: PestanaGit
  /** Diálogo que se abre encima del panel (Nueva rama aparte / Limpiar). */
  dialog: RamasDialog
  /** Sube cada vez que se abre: el panel vuelve a escanear. */
  nonce: number
  /** Ramas aparte que se pueden limpiar, según el último escaneo. null = todavía no hubo escaneo. */
  candidates: number | null
  /** Carpeta del repo para filtrar al abrir (menú «más» de un espacio). null = todos los repos. */
  repoPath: string | null
  /** Espacio cuyo cajón de Git abrió el panel: «Volver a Git» lo reabre. null = no se llegó desde Git. */
  gitWsId: string | null
}

/** Lo que tenía el foco al abrir: vuelve a tenerlo al cerrar. */
let returnFocus: HTMLElement | null = null
let state: RamasState = { open: false, tab: 'ramas', dialog: null, nonce: 0, candidates: null, repoPath: null, gitWsId: null }
const listeners = new Set<() => void>()

function set(next: Partial<RamasState>): void {
  state = { ...state, ...next }
  for (const l of listeners) l()
}

function abrir(next: Pick<RamasState, 'tab' | 'dialog' | 'repoPath' | 'gitWsId'>): void {
  if (!state.open) returnFocus = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null
  // La página y el cajón son la misma vista git: quedan uno por vez.
  closeDrawer()
  set({ open: true, nonce: state.nonce + 1, ...next })
}

/** Abre la página en «Ramas aparte». `repoPath` (carpeta de un espacio) deja filtrado el repo de ese espacio. */
export function openRamas(dialog: RamasDialog = null, repoPath: string | null = null, gitWsId: string | null = null): void {
  abrir({ tab: 'aparte', dialog, repoPath, gitWsId })
}

/** Abre la página en las ramas del espacio enfocado (el riel). */
export function openPaginaGit(): void {
  abrir({ tab: 'ramas', dialog: null, repoPath: null, gitWsId: null })
}

export function setPestana(tab: PestanaGit): void {
  set({ tab, dialog: null })
}

export function closeRamas(): void {
  set({ open: false, dialog: null, gitWsId: null })
  const back = returnFocus
  returnFocus = null
  requestAnimationFrame(() => {
    if (back?.isConnected) back.focus()
  })
}

export function setRamasDialog(dialog: RamasDialog): void {
  set({ dialog })
}

/** Lo publica el panel al terminar cada escaneo; la barra lateral muestra el número como badge. */
export function setRamasCandidates(candidates: number): void {
  if (state.candidates !== candidates) set({ candidates })
}

export function useRamas(): RamasState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    () => state
  )
}
