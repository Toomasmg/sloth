import { GithubLogo, Key, SignIn, SignOut } from '@phosphor-icons/react'
import { RefreshIcon, CheckCircleIcon, SpinnerIcon, PlusIcon, TicketIcon, WarningIcon } from '../../icons/SlothIcons'
import type { ChatConnection, ChatLastMessage, ChatSnapshot, ChatTeam } from '../../../../shared/chat'
import type { UiCtx } from '../host'
import { openSettings } from '../settings/bus'
import { Button, Skeleton } from '../../ui'
import { InvitesList } from './teams'
import { closeChat, errText, openChat, openJoinInvite } from './store'
import { Av, dayLabel, sameDay, timeLabel } from './view-utils'
import { totalUnread, unreadLabel } from './drawer-layout'

export type ListModal = 'newTeam' | 'join'

/** Acción de chat: si falla, se muestra como aviso (no rompe la vista). */
const run = (ui: UiCtx, channel: string, ...args: unknown[]): void => {
  ui.invoke(channel, ...args).catch((e: unknown) => ui.notifyError(errText(e)))
}

const rowTime = (ms: number): string => (sameDay(ms, Date.now()) ? timeLabel(ms) : dayLabel(ms))

function Badge({ n }: { n: number }): React.JSX.Element {
  return (
    <span className="f-chat-badge">
      <span aria-hidden="true">{n > 99 ? '99+' : n}</span>
      <span className="sr-only">{n} sin leer</span>
    </span>
  )
}

const CONN: Record<ChatConnection, string> = {
  off: 'Sin conexión',
  connecting: 'Conectando…',
  live: 'Conectado',
  retrying: 'Reconectando…'
}

function ConnIcon({ c }: { c: ChatConnection }): React.JSX.Element {
  if (c === 'live') return <CheckCircleIcon size={12} />
  if (c === 'connecting' || c === 'retrying') return <RefreshIcon size={12} className="f-chat-spin" />
  return <WarningIcon size={12} />
}

/** Lista de conversaciones: sesión, invitaciones, equipos y mensajes directos. */
export function ConvList({
  snap,
  ui,
  activeKey,
  onModal
}: {
  snap: ChatSnapshot | null
  ui: UiCtx
  activeKey: string
  onModal(k: ListModal): void
}): React.JSX.Element {
  const unread = unreadLabel(totalUnread(snap))
  return (
    <nav aria-label="Conversaciones" className="f-chat-list-pane">
      <div className="f-chat-list-head">
        <h3>Chat</h3>
        {unread && <span className="f-chat-unread-tag">{unread}</span>}
      </div>
      <div className="f-chat-body">
        {!snap && <Skeleton rows={4} />}
        {snap && <ListBody snap={snap} activeKey={activeKey} ui={ui} />}
      </div>

      {snap?.auth.status === 'signedIn' && (
        <>
          <div className="f-chat-actions f-chat-list-actions">
            <Button look="classic" size="sm" onClick={() => onModal('newTeam')}>
              <PlusIcon size={14} />
              Nuevo equipo
            </Button>
            <Button look="classic" size="sm" variant="ghost" onClick={() => onModal('join')}>
              <Key size={14} aria-hidden="true" />
              Entrar con código
            </Button>
          </div>
          <footer className="f-chat-foot">
            <span className={`f-chat-conn ${snap.connection}`} role="status">
              <ConnIcon c={snap.connection} />
              {CONN[snap.connection]}
            </span>
            <Button look="classic" size="sm" variant="ghost" onClick={() => run(ui, 'feat:chat:signOut')}>
              <SignOut size={14} aria-hidden="true" />
              Cerrar sesión
            </Button>
          </footer>
        </>
      )}
    </nav>
  )
}

function ListBody({ snap, activeKey, ui }: { snap: ChatSnapshot; activeKey: string; ui: UiCtx }): React.JSX.Element {
  const a = snap.auth
  if (a.status === 'unconfigured') {
    return (
      <div className="f-chat-block">
        <p>¿Te mandaron una invitación? Pegala y entrás al equipo en un paso.</p>
        <Button look="classic" size="sm" variant="primary" onClick={() => openJoinInvite()}>
          <TicketIcon size={14} />
          Unirme con una invitación
        </Button>
        <p className="hint">Si armás el chat de tu equipo, cargá la dirección y la clave de acceso del proyecto del chat.</p>
        <Button
          type="button"
          look="classic"
          size="sm"
          variant="ghost"
          onClick={() => {
            closeChat()
            openSettings('equipo')
          }}
        >
          Configurar a mano
        </Button>
      </div>
    )
  }
  if (a.status === 'signedOut') {
    return (
      <div className="f-chat-block">
        <p>Entrá con tu cuenta de GitHub para leer y escribir en los equipos.</p>
        <Button look="classic" variant="primary" onClick={() => run(ui, 'feat:chat:signIn')}>
          <SignIn size={14} aria-hidden="true" />
          Iniciar sesión con GitHub
        </Button>
        <Button look="classic" size="sm" variant="ghost" onClick={() => openJoinInvite()}>
          <TicketIcon size={14} />
          Unirme con una invitación
        </Button>
      </div>
    )
  }
  if (a.status === 'signingIn') {
    return (
      <div className="f-chat-block">
        <p role="status">
          <SpinnerIcon size={14} className="f-chat-spin" /> Esperando el navegador…
        </p>
        {a.aviso && (
          <p className="f-chat-err" role="alert">
            {a.aviso}
          </p>
        )}
        <Button look="classic" size="sm" variant="ghost" onClick={() => run(ui, 'feat:chat:cancelSignIn')}>
          Cancelar
        </Button>
      </div>
    )
  }
  if (a.status === 'error') {
    return (
      <div className="f-chat-block">
        <p className="f-chat-err" role="alert">
          {a.message}
        </p>
        <Button look="classic" size="sm" onClick={() => run(ui, 'feat:chat:signIn')}>
          Reintentar
        </Button>
      </div>
    )
  }

  return (
    <>
      {snap.invites.length > 0 && (
        <InvitesList invites={snap.invites} onJoined={(t: ChatTeam) => openChat({ kind: 'team', id: t.id })} />
      )}

      <section className="f-chat-section" aria-labelledby="f-chat-h-teams">
        <h4 id="f-chat-h-teams">Equipos</h4>
        {snap.teams.length === 0 ? (
          <p className="hint">Todavía no estás en ningún equipo.</p>
        ) : (
          <ul className="f-chat-rows">
            {snap.teams.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  className="f-chat-row"
                  aria-current={activeKey === `team:${t.id}` ? 'true' : undefined}
                  onClick={() => openChat({ kind: 'team', id: t.id })}
                >
                  <Av src={t.photo} initial={t.name} color={t.color} emoji={t.emoji} size={36} />
                  <span className="f-chat-row-main">
                    <strong>{t.name}</strong>
                    {t.lastMessage ? (
                      <LastLine m={t.lastMessage} />
                    ) : (
                      <span className="hint">{t.memberCount === 1 ? '1 miembro' : `${t.memberCount} miembros`}</span>
                    )}
                  </span>
                  <RowMeta at={t.lastMessageAt} unread={t.unread} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="f-chat-section" aria-labelledby="f-chat-h-dm">
        <h4 id="f-chat-h-dm">Mensajes directos</h4>
        {snap.threads.length === 0 ? (
          <p className="hint">Podés escribirle a alguien con quien compartís un equipo, desde «Miembros».</p>
        ) : (
          <ul className="f-chat-rows">
            {snap.threads.map((th) => (
              <li key={th.id}>
                <button
                  type="button"
                  className="f-chat-row"
                  aria-current={activeKey === `dm:${th.id}` ? 'true' : undefined}
                  onClick={() => openChat({ kind: 'dm', id: th.id })}
                >
                  <span className="f-chat-av-wrap">
                    <Av src={th.other.avatarUrl} initial={th.other.login} size={36} />
                    <span className="f-chat-gh-badge" aria-hidden="true">
                      <GithubLogo size={10} weight="fill" />
                    </span>
                  </span>
                  <span className="f-chat-row-main">
                    <strong>@{th.other.login}</strong>
                    {th.lastMessage && <LastLine m={th.lastMessage} />}
                  </span>
                  <RowMeta at={th.lastMessageAt} unread={th.unread} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

function LastLine({ m }: { m: ChatLastMessage }): React.JSX.Element {
  return (
    <span className="hint f-chat-row-last">
      {m.author}: {m.text}
    </span>
  )
}

function RowMeta({ at, unread }: { at?: number; unread: number }): React.JSX.Element | null {
  if (at === undefined && unread === 0) return null
  return (
    <span className="f-chat-row-meta">
      {at !== undefined && <span className="hint">{rowTime(at)}</span>}
      {unread > 0 && <Badge n={unread} />}
    </span>
  )
}
