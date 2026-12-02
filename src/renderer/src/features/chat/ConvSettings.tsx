import { useState } from 'react'
import { Broom } from '@phosphor-icons/react'
import { CHAT_RETENTION_HOURS, type ChatConvRef } from '../../../../shared/chat'
import { retentionLabel } from '../../../../shared/chat-retention'
import { Modal } from '../../Modal'
import { Button, InlineAlert } from '../../ui'
import { clearConversation, errText, useDmClearForMe } from './store'

export const NEVER = 'off'
export const OPTIONS = [
  { value: NEVER, label: retentionLabel(null) },
  ...CHAT_RETENTION_HOURS.map((h) => ({ value: String(h), label: retentionLabel(h) }))
]

/** Confirmación de «Vaciar conversación»: en un equipo se borra para todos; en un DM, solo de tu lado si el servidor tiene la 0008. */
export function ClearDialog({ conv, title, onClose }: { conv: ChatConvRef; title: string; onClose(): void }): React.JSX.Element {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string>()
  const forMe = useDmClearForMe() && conv.kind === 'dm'

  const clear = async (): Promise<void> => {
    setBusy(true)
    setErr(undefined)
    try {
      await clearConversation(conv, forMe)
      onClose()
    } catch (e) {
      setErr(errText(e))
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Vaciar conversación"
      icon={<Broom size={18} weight="duotone" aria-hidden="true" />}
      size="sm"
      locked={busy}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy} data-autofocus>
            Cancelar
          </Button>
          <Button variant="danger" onClick={() => void clear()} loading={busy}>
            {forMe ? 'Vaciar para mí' : 'Vaciar para todos'}
          </Button>
        </>
      }
    >
      <div className="f-chat-settings">
        {forMe ? (
          <p>
            Se borran los mensajes de <strong>{title}</strong> de tu lado. La otra persona los sigue viendo. No se puede deshacer.
          </p>
        ) : (
          <p>
            Se borran todos los mensajes de <strong>{title}</strong> para todos los participantes. No se puede deshacer.
          </p>
        )}
        {err && <InlineAlert tone="danger">{err}</InlineAlert>}
      </div>
    </Modal>
  )
}
