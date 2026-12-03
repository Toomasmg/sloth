import { useEffect, type ReactNode } from 'react'
import { HelpIcon, HistoryIcon, SettingsIcon, SidebarIcon, TeamIcon, TerminalIcon, PullRequestIcon, TicketIcon, WorktreeIcon } from '../icons/SlothIcons'
import { Tooltip } from '../ui'
import { comboLabel, isCapturingShortcut } from '../shortcuts'
import { isMine, useSnapshot } from '../features/tickets/model'
import { useTeamSnapshot } from '../features/team/model'
import { usePrsPendientes } from '../features/prs/store'
import { goTo, useNavDest } from './nav'
import { insigniaEquipo, insigniaPrs, resumenParaRiel, type Insignia } from './pendientes'
import { NAV_FOOT, NAV_LABEL, NAV_MAIN, NAV_RAIL_LABEL, navDestForKey, type NavDest } from './nav-model'

const ICON: Record<NavDest, ReactNode> = {
  espacios: <TerminalIcon size={20} />,
  tickets: <TicketIcon size={20} />,
  equipo: <TeamIcon size={20} />,
  historial: <HistoryIcon size={20} />,
  ramas: <WorktreeIcon size={20} />,
  prs: <PullRequestIcon size={20} />,
  ayuda: <HelpIcon size={20} />,
  ajustes: <SettingsIcon size={20} />
}

function RailButton({ dest, active, shortcut, badge }: { dest: NavDest; active: boolean; shortcut?: string; badge?: { n: number; label: string; tono?: Insignia['tono'] } }): React.JSX.Element {
  const label = NAV_LABEL[dest]
  const n = badge?.n ?? 0
  return (
    <Tooltip text={label} shortcut={shortcut} placement="right">
      <button
        type="button"
        className={`sl-rail-btn${active ? ' is-on' : ''}`}
        aria-label={n > 0 && badge ? `${label}, ${badge.label}` : label}
        aria-current={active ? 'page' : undefined}
        data-nav={dest}
        onClick={() => goTo(dest)}
      >
        {ICON[dest]}
        <span className="sl-rail-lbl">{NAV_RAIL_LABEL[dest]}</span>
        {n > 0 && (
          <span className={`sl-rail-badge${badge?.tono === 'danger' ? ' is-danger' : ''}`} aria-hidden="true">
            {n > 99 ? '99+' : n}
          </span>
        )}
      </button>
    </Tooltip>
  )
}

/**
 * Riel de navegación: un destino por función y siempre se ve dónde estás. Ctrl+Shift+1…6 va a cada
 * destino desde cualquier lado, también con el foco en la terminal (no son teclas de la shell).
 */
export function NavRail({ sideShown, sideDisabled, onToggleSide }: { sideShown: boolean; sideDisabled: boolean; onToggleSide(): void }): React.JSX.Element {
  const current = useNavDest()
  const snap = useSnapshot()
  const team = useTeamSnapshot()
  const pend = usePrsPendientes()
  const equipo = insigniaEquipo(resumenParaRiel(team ? { ...team.summary, leyoGithub: Boolean(team.github.fetchedAt) } : null, pend))
  const prs = insigniaPrs(pend)
  const mine = snap ? snap.tickets.filter((t) => isMine(t, snap.me)).length : 0

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (isCapturingShortcut()) return
      const dest = navDestForKey(e)
      // Con un diálogo abierto no se navega por detrás.
      // Las páginas son `dialog`: las que son modales no cuentan, se sale de ellas navegando.
      if (!dest || document.querySelector('.modal-backdrop, [aria-modal="true"]:not(.ui-view)')) return
      e.preventDefault()
      e.stopImmediatePropagation()
      goTo(dest)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  return (
    <nav className="sl-rail" aria-label="Navegación">
      <Tooltip text={sideShown ? 'Ocultar la barra lateral' : 'Mostrar la barra lateral'} shortcut={comboLabel('sidebar')} placement="right">
        <button
          type="button"
          className="sl-rail-btn is-toggle"
          aria-label={sideShown ? 'Ocultar la barra lateral' : 'Mostrar la barra lateral'}
          aria-pressed={sideShown}
          disabled={sideDisabled}
          onClick={onToggleSide}
        >
          <SidebarIcon size={20} />
        </button>
      </Tooltip>
      <span className="sl-rail-sep" aria-hidden="true" />
      {NAV_MAIN.map((d, i) => (
        <RailButton
          key={d}
          dest={d}
          active={current === d}
          shortcut={`Ctrl+Shift+${i + 1}`}
          badge={d === 'tickets' ? { n: mine, label: `${mine} ${mine === 1 ? 'ticket tuyo' : 'tickets tuyos'}` } : d === 'equipo' ? equipo ?? undefined : d === 'prs' ? prs ?? undefined : undefined}
        />
      ))}
      <span className="sl-rail-grow" />
      {NAV_FOOT.map((d) => (
        <RailButton key={d} dest={d} active={current === d} shortcut={d === 'ajustes' ? comboLabel('settings') : comboLabel('help')} />
      ))}
    </nav>
  )
}
