import { useEffect, useRef, useState } from 'react'
import { AddAccountIcon, ChangesIcon, DoneIcon } from '../../icons/SlothIcons'
import { api } from '../../api'
import { Dialog } from './Dialog'
import { Button } from '../../ui'

/** Texto para mandarle a un compañero. El link de descarga es fijo. */
export const INVITE_TEXT =
  'Te paso Sloth, la app que uso para correr varias cuentas de Claude Code: https://github.com/Toomasmg/sloth/releases/latest — ' +
  '1) Bajá el instalador Sloth-Setup (.exe) de esa página y abrilo. ' +
  '2) Agregá tu cuenta de Claude y tocá Iniciar sesión. ' +
  '3) Creá un espacio con tu repo (o soltá la carpeta en la ventana).'

function useCopiarInvitacion(): { copied: 'ok' | 'error' | null; copy(): void } {
  const [copied, setCopied] = useState<'ok' | 'error' | null>(null)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const copy = (): void => {
    api
      .clipboardWrite(INVITE_TEXT)
      .then(() => 'ok' as const)
      .catch(() => 'error' as const)
      .then((r) => {
        setCopied(r)
        window.clearTimeout(timer.current)
        timer.current = window.setTimeout(() => setCopied(null), 2000)
      })
  }

  return { copied, copy }
}

function Estado({ copied }: { copied: 'ok' | 'error' | null }): React.JSX.Element {
  return (
    <span className="f-help-copied" role="status">
      {copied === 'ok' && (
        <>
          <DoneIcon size={14} /> Copiado
        </>
      )}
      {copied === 'error' && 'No se pudo copiar'}
    </span>
  )
}

function Mensaje(): React.JSX.Element {
  return (
    <>
      <p className="hint">Copiá este mensaje y mandáselo. Trae el link de descarga y los pasos para empezar.</p>
      <textarea
        className="f-help-invite-text"
        readOnly
        aria-label="Texto de invitación"
        value={INVITE_TEXT}
        onFocus={(e) => e.currentTarget.select()}
      />
    </>
  )
}

/** La invitación como sección de Ayuda. */
export function Invitacion(): React.JSX.Element {
  const { copied, copy } = useCopiarInvitacion()
  return (
    <>
      <Mensaje />
      <div className="ay-sec-head">
        <Estado copied={copied} />
        <Button look="classic" variant="primary" onClick={copy}>
          <ChangesIcon size={14} /> Copiar texto
        </Button>
      </div>
    </>
  )
}

export function InviteModal({ onClose }: { onClose: () => void }): React.JSX.Element {
  const { copied, copy } = useCopiarInvitacion()
  return (
    <Dialog
      title="Invitar a un compañero"
      icon={<AddAccountIcon size={18} />}
      onClose={onClose}
      footer={
        <>
          <Estado copied={copied} />
          <Button look="classic" onClick={onClose}>
            Cerrar
          </Button>
          <Button look="classic" variant="primary" onClick={copy}>
            <ChangesIcon size={14} /> Copiar texto
          </Button>
        </>
      }
    >
      <Mensaje />
    </Dialog>
  )
}
