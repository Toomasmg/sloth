import { useSyncExternalStore } from 'react'
import { closeAllViews, getViews, subscribeViews, topViewId } from '../ui/view-stack'
import { setBoardOpen } from '../features/tickets/model'
import { setTeamOpen } from '../features/team/model'
import { openHistory } from '../features/history/index'
import { openPaginaGit } from '../features/worktrees/store'
import { openPrs } from '../features/prs/store'
import { openHelp } from '../features/help/bus'
import { dropAlVolver, openSettings } from '../features/settings/bus'
import { destOf, esPaginaPrincipal, type NavDest } from './nav-model'

/** Destino que se ve ahora (lo marca el riel). */
export const useNavDest = (): NavDest => destOf(useSyncExternalStore(subscribeViews, topViewId))

/**
 * Va a un destino del riel: cierra la Vista que esté abierta (si tiene cambios sin guardar pregunta y
 * no navega) y abre la del destino. Espacios es no tener ninguna Vista.
 */
export function goTo(dest: NavDest): void {
  if (destOf(topViewId()) === dest) return
  const montada = getViews().find((v) => esPaginaPrincipal(v.id) && destOf(v.id) === dest)
  if (!closeAllViews(montada?.id)) return
  // Configuración abierta desde Tickets vuelve a Tickets al cerrarse; si se eligió otro destino, no.
  // Se descarta antes de que React procese el cierre (los efectos corren después de este handler).
  dropAlVolver()
  if (dest === 'tickets') setBoardOpen(true)
  else if (dest === 'equipo') setTeamOpen(true)
  else if (dest === 'historial') openHistory()
  else if (dest === 'ramas') openPaginaGit()
  else if (dest === 'prs') openPrs()
  else if (dest === 'ayuda') openHelp('ayuda')
  else if (dest === 'ajustes') openSettings()
}
