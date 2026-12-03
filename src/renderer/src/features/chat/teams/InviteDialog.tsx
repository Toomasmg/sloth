import { useId } from 'react'
import { CheckIcon, CopyIcon, RefreshIcon, TeamIcon, TicketIcon } from '../../../icons/SlothIcons'
import type { ChatTeam } from '../../../../../shared/chat'
import { Button } from '../../../ui'
import { useInviteActions } from './invite-actions'
import { ConfirmInline, TeamModal } from './shared'

/** Invitar al equipo: por usuario de GitHub, con código o con la invitación completa. */
export function InviteDialog({ team, onClose }: { team: ChatTeam; onClose(): void }): React.JSX.Element {
  const titleId = useId()
  const loginId = useId()
  const confirmId = useId()
  const a = useInviteActions(team)
  const busy = a.busy !== null

  return (
    <TeamModal titleId={titleId} title={`Invitar a ${team.name}`} icon={<TeamIcon size={18} />} busy={busy} onClose={onClose}>
      <div className="f-chat-opts-sec f-chat-invite">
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
      </div>
    </TeamModal>
  )
}
