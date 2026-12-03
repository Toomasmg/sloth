import { useEffect, useId, useState, type KeyboardEvent } from 'react'
import { Broom, SignOut } from '@phosphor-icons/react'
import { RefreshIcon, CheckIcon, CopyIcon, TicketIcon, CloseIcon } from '../../icons/SlothIcons'
import type { ChatConvRef, ChatMember, ChatRole, ChatTeam } from '../../../../shared/chat'
import { parseRetention } from '../../../../shared/chat-retention'
import { useUi } from '../host'
import { Button, IconButton, Select, Skeleton } from '../../ui'
import { NEVER, OPTIONS } from './ConvSettings'
import { optionsFor, type ChatModalKind } from './options-model'
import { errText, setRetention } from './store'
import { useInviteActions } from './teams/invite-actions'
import { Avatar, ConfirmInline, roleLabel } from './teams/shared'
import { Av } from './view-utils'

const SHORT_LIST = 4

interface Props {
  conv: ChatConvRef
  team?: ChatTeam
  title: string
  subtitle: string
  photo?: string
  initial: string
  role?: ChatRole
  extras: boolean
  onClose(): void
  onModal(kind: ChatModalKind): void
}

/** Personas y opciones de la conversación: panel por la derecha dentro del hilo. */
export function OptionsPanel({ conv, team, title, subtitle, photo, initial, role, extras, onClose, onModal }: Props): React.JSX.Element {
  const shape = optionsFor({ kind: conv.kind, role, extras })
  const onKeyDown = (e: KeyboardEvent<HTMLElement>): void => {
    if (e.key !== 'Escape' || e.defaultPrevented || (e.target as HTMLElement).tagName === 'SELECT') return
    e.preventDefault()
    onClose()
  }

  return (
    <aside className="f-chat-opts" role="dialog" aria-label="Personas y opciones" onKeyDown={onKeyDown}>
      <header className="f-chat-opts-head">
        <h3>Personas y opciones</h3>
        <IconButton label="Cerrar opciones" size="sm" icon={<CloseIcon size={16} />} onClick={onClose} autoFocus />
      </header>
      <div className="f-chat-opts-body">
        <section className="f-chat-opts-id">
          <Av src={photo} initial={initial} color={team?.color} emoji={team?.emoji} size={96} />
          <strong className="f-chat-opts-name">{title}</strong>
          <span className="f-chat-subtitle">{subtitle}</span>
          {shape.editPhoto && (
            <Button look="classic" size="sm" className="f-chat-opt-btn" onClick={() => onModal('editTeam')}>
              Cambiar foto
            </Button>
          )}
        </section>

        {team && <People team={team} onAll={() => onModal('members')} />}
        {team && shape.invite && <Invite team={team} />}
        {team && shape.retention !== 'none' && <Retention team={team} editable={shape.retention === 'edit'} />}

        {(shape.clear || shape.leave) && (
          <section className="f-chat-opts-sec f-chat-opts-actions">
            {shape.clear && (
              <Button look="classic" variant="danger" onClick={() => onModal('clear')}>
                <Broom size={14} aria-hidden="true" />
                Vaciar conversación…
              </Button>
            )}
            {shape.leave && (
              <Button look="classic" variant="ghost" onClick={() => onModal('members')}>
                <SignOut size={14} aria-hidden="true" />
                Salir del equipo…
              </Button>
            )}
          </section>
        )}
      </div>
    </aside>
  )
}

function People({ team, onAll }: { team: ChatTeam; onAll(): void }): React.JSX.Element {
  const ui = useUi()
  const [members, setMembers] = useState<ChatMember[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    ui.invoke<ChatMember[]>('feat:chat:members', team.id)
      .then((m) => alive && setMembers(m))
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team.id])

  return (
    <section className="f-chat-opts-sec" aria-label="Personas">
      <h4>Personas</h4>
      {failed && <p className="f-chat-err">No se pudieron cargar las personas.</p>}
      {!failed && members === null && <Skeleton rows={3} />}
      {members && (
        <ul className="f-chat-opts-people">
          {members.slice(0, SHORT_LIST).map((m) => (
            <li key={m.profile.id}>
              <Avatar profile={m.profile} size={24} />
              <span className="f-chat-opts-login">{m.profile.login}</span>
              <span className="field-help">{roleLabel(m.role)}</span>
            </li>
          ))}
        </ul>
      )}
      <Button look="classic" size="sm" variant="ghost" onClick={onAll}>
        Ver todas ({team.memberCount})
      </Button>
    </section>
  )
}

function Invite({ team }: { team: ChatTeam }): React.JSX.Element {
  const loginId = useId()
  const confirmId = useId()
  const a = useInviteActions(team)
  const busy = a.busy !== null

  return (
    <section className="f-chat-opts-sec" aria-label="Invitar">
      <h4>Invitar</h4>
      <form
        className="f-chat-opts-row"
        onSubmit={(e) => {
          e.preventDefault()
          if (!busy) void a.invite()
        }}
      >
        <label className="sr-only" htmlFor={loginId}>
          Usuario de GitHub
        </label>
        <input
          id={loginId}
          className="mono f-chat-opts-input"
          value={a.login}
          onChange={(e) => a.setLogin(e.target.value)}
          maxLength={39}
          autoComplete="off"
          spellCheck={false}
          disabled={busy}
          placeholder="usuario-de-github"
          aria-invalid={a.err ? true : undefined}
        />
        <Button type="submit" look="classic" size="sm" className="f-chat-opt-btn" disabled={busy || a.login.trim() === ''}>
          {a.busy === 'invite' ? 'Invitando…' : 'Invitar'}
        </Button>
      </form>

      <div className="f-chat-opts-code">
        {a.code ? <code className="f-chat-team-code mono">{a.code}</code> : <span className="field-help">Todavía no hay código.</span>}
        <Button look="classic" size="sm" className="f-chat-opt-btn" onClick={a.copyCode} disabled={!a.code || busy}>
          {a.copied === 'code' ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
          {a.copied === 'code' ? 'Copiado' : 'Copiar código'}
        </Button>
      </div>
      {a.expiryNote && <p className="field-help">{a.expiryNote}</p>}
      <div className="f-chat-opts-row">
        <Button look="classic" size="sm" variant="ghost" onClick={() => void a.copyFull()} disabled={!a.code || busy || a.confirmCode}>
          {a.copied === 'full' ? <CheckIcon size={14} /> : <TicketIcon size={14} />}
          {a.busy === 'full' ? 'Copiando…' : a.copied === 'full' ? 'Copiado' : 'Copiar invitación completa'}
        </Button>
        <Button look="classic" size="sm" variant="ghost" onClick={a.askRegenerate} disabled={busy || a.confirmCode}>
          <RefreshIcon size={14} />
          {a.busy === 'code' ? 'Cambiando…' : a.code ? 'Cambiar código' : 'Generar código'}
        </Button>
      </div>
      {a.confirmCode && (
        <ConfirmInline
          id={confirmId}
          message="El código viejo deja de andar. ¿Cambiarlo igual?"
          confirmLabel="Sí, cambiar código"
          busy={busy}
          onConfirm={() => void a.regenerate()}
          onCancel={() => a.setConfirmCode(false)}
        />
      )}
      {a.err && (
        <p className="f-chat-err" role="alert">
          {a.err}
        </p>
      )}
      {a.status && (
        <p className="f-chat-team-status" role="status">
          <CheckIcon size={14} /> {a.status}
        </p>
      )}
    </section>
  )
}

function Retention({ team, editable }: { team: ChatTeam; editable: boolean }): React.JSX.Element {
  const selectId = useId()
  const current = team.retentionHours === undefined ? NEVER : String(team.retentionHours)
  const [value, setValue] = useState(current)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string>()
  const label = OPTIONS.find((o) => o.value === current)?.label

  const [pending, setPending] = useState<string>()
  const confirmId = useId()

  const apply = async (next: string): Promise<void> => {
    setPending(undefined)
    setValue(next)
    setBusy(true)
    setErr(undefined)
    try {
      await setRetention(team.id, parseRetention(next === NEVER ? null : Number(next)))
    } catch (e) {
      setValue(current)
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }
  const choose = (next: string): void => {
    setErr(undefined)
    setPending(next === current ? undefined : next)
  }
  const pendingLabel = OPTIONS.find((o) => o.value === pending)?.label

  return (
    <section className="f-chat-opts-sec" aria-label="Borrar mensajes automáticamente">
      <h4 id={`${selectId}-t`}>Borrar mensajes automáticamente</h4>
      {editable ? (
        <Select id={selectId} aria-labelledby={`${selectId}-t`} options={OPTIONS} value={pending ?? value} disabled={busy} onChange={(e) => choose(e.target.value)} />
      ) : (
        <p id={selectId}>{label}</p>
      )}
      <p className="field-help">
        {editable ? 'Aplica a todo el equipo: los mensajes más viejos que el plazo desaparecen para todos y no se pueden recuperar.' : 'Solo owner o admin del equipo pueden cambiarlo.'}
      </p>
      {pending !== undefined && (
        <ConfirmInline
          id={confirmId}
          message={`Con «${pendingLabel}», los mensajes más viejos se borran para todo el equipo y no se pueden recuperar. ¿Aplicarlo?`}
          confirmLabel="Sí, aplicar"
          busy={busy}
          onConfirm={() => void apply(pending)}
          onCancel={() => setPending(undefined)}
        />
      )}
      {err && (
        <p className="f-chat-err" role="alert">
          {err}
        </p>
      )}
    </section>
  )
}
