import { useEffect, useState } from 'react'
import type { PermissionPrompt } from '../../../shared/types'
import { decidePermission } from '../features/permissions/api'
import { openPermissionReview } from '../features/permissions/store'
import { cleanError } from '../format'
import { permisoInline } from './pane-head-model'

interface Props {
  perm: PermissionPrompt
  onError: (mensaje: string) => void
}

// Misma demora que el cajón: un pedido que aparece justo bajo el cursor no se responde de un clic suelto.
const DEMORA_MS = 600

export function PanePermisoAcciones({ perm, onError }: Props): React.JSX.Element {
  const [listo, setListo] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const { permitir } = permisoInline(perm.tool, perm.input)

  useEffect(() => {
    setListo(false)
    const t = setTimeout(() => setListo(true), DEMORA_MS)
    return () => clearTimeout(t)
  }, [perm.id])

  const responder = async (respuesta: 'allow' | 'deny'): Promise<void> => {
    if (!listo || enviando) return
    setEnviando(true)
    try {
      await decidePermission(perm, respuesta)
    } catch (e) {
      onError(cleanError(e))
    }
    setEnviando(false)
  }

  const bloqueado = !listo || enviando
  return (
    <>
      {permitir && (
        <button type="button" className="pane-perm-review" disabled={bloqueado} onClick={() => void responder('allow')}>
          Permitir
        </button>
      )}
      <button type="button" className="pane-perm-secondary" disabled={bloqueado} onClick={() => void responder('deny')}>
        Rechazar
      </button>
      <button type="button" className={permitir ? 'pane-perm-secondary' : 'pane-perm-review'} onClick={() => openPermissionReview(perm.id)}>
        Revisar pedido
      </button>
    </>
  )
}
