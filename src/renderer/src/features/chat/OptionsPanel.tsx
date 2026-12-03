import { useId, useState, type KeyboardEvent } from 'react'
import { Broom } from '@phosphor-icons/react'
import { CloseIcon } from '../../icons/SlothIcons'
import type { ChatConvRef, ChatRole, ChatTeam } from '../../../../shared/chat'
import { parseRetention } from '../../../../shared/chat-retention'
import { Button, IconButton, Select } from '../../ui'
import { NEVER, OPTIONS } from './ConvSettings'
import { optionsFor, type ChatModalKind } from './options-model'
import { errText, setRetention } from './store'
import { ConfirmInline } from './teams/shared'
import { Av } from './view-utils'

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

/** Opciones de la conversación: panel por la derecha dentro del hilo. */
export function OptionsPanel({ conv, team, title, subtitle, photo, initial, role, extras, onClose, onModal }: Props): React.JSX.Element {
  const shape = optionsFor({ kind: conv.kind, role, extras })
  const onKeyDown = (e: KeyboardEvent<HTMLElement>): void => {
    if (e.key !== 'Escape' || e.defaultPrevented || (e.target as HTMLElement).tagName === 'SELECT') return
    e.preventDefault()
    onClose()
  }

  return (
    <aside className="f-chat-opts" role="dialog" aria-label="Opciones de la conversación" onKeyDown={onKeyDown}>
      <header className="f-chat-opts-head">
        <h3>Opciones de la conversación</h3>
        <IconButton label="Cerrar opciones" size="sm" icon={<CloseIcon size={16} />} onClick={onClose} autoFocus />
      </header>
      <div className="f-chat-opts-body">
        <section className="f-chat-opts-id">
          <Av src={photo} initial={initial} color={team?.color} emoji={team?.emoji} size={96} />
          <strong className="f-chat-opts-name">{title}</strong>
          <span className="f-chat-subtitle">{subtitle}</span>
        </section>

        {team && shape.retention !== 'none' && <Retention team={team} editable={shape.retention === 'edit'} />}

        {shape.clear && (
          <section className="f-chat-opts-sec f-chat-opts-actions">
            <Button look="classic" variant="danger" onClick={() => onModal('clear')}>
              <Broom size={14} aria-hidden="true" />
              Vaciar conversación…
            </Button>
          </section>
        )}
      </div>
    </aside>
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
