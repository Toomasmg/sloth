import { useEffect, useRef, useState } from 'react'
import { cleanError } from '../../format'
import { Button } from '../../ui/Button'
import { useUi } from '../host'
import { useSettings } from '../settings/store'
import { parseRelevo, textoRelevo, type RelevoOffer } from './relevo'
import type { MoveRes } from './state'

export function RelevoCard({ paneId }: { paneId: string }): React.JSX.Element | null {
  const ui = useUi()
  const activo = useSettings().settings.relevoCupo
  const ws = ui.workspaces.find((w) => w.id === paneId)
  const state = ui.agents[paneId]?.state
  const accountId = ws?.accountId
  const libre = state === 'idle' || state === 'done' || state === 'sleeping'
  const [offer, setOffer] = useState<RelevoOffer | null>(null)
  const [descartada, setDescartada] = useState<string | null>(null)
  const [moviendo, setMoviendo] = useState(false)
  const [err, setErr] = useState('')
  const statuses = ui.statuses
  // ui.invoke es una flecha nueva en cada render de App: como dependencia pediría la oferta una vez por segundo.
  const invokeRef = useRef(ui.invoke)
  invokeRef.current = ui.invoke
  const ocupado = useRef(false)

  useEffect(() => {
    if (!activo || !accountId || paneId.startsWith('login:') || !libre) {
      setOffer(null)
      return
    }
    let vigente = true
    invokeRef.current<{ offer?: unknown } | null>('feat:move-account:relevo', paneId)
      .then((r) => {
        if (!vigente) return
        const nueva = parseRelevo(r?.offer)
        setOffer((vieja) => (vieja && nueva && JSON.stringify(vieja) === JSON.stringify(nueva) ? vieja : nueva))
      })
      .catch(() => {
        if (vigente) setOffer(null)
      })
    return () => {
      vigente = false
    }
  }, [paneId, libre, accountId, statuses, activo])

  if (!activo || !ws || paneId.startsWith('login:') || !libre || !offer || descartada === accountId) return null

  const mover = async (): Promise<void> => {
    if (ocupado.current) return
    ocupado.current = true
    setMoviendo(true)
    setErr('')
    try {
      const r = await invokeRef.current<MoveRes>('feat:move-account:move', paneId, offer.toId, offer.autoStart ? offer.text : null, true)
      if (r.ok) setOffer(null)
      else setErr(r.message)
    } catch (e) {
      setErr(cleanError(e))
    } finally {
      ocupado.current = false
      setMoviendo(false)
    }
  }

  return (
    <div className="relevo-card" role="status">
      <p className="relevo-title">{textoRelevo(offer)}</p>
      {!offer.autoStart && (
        <p className="relevo-note">Este espacio no arranca Claude solo: se mueve la cuenta, pero tenés que retomar a mano.</p>
      )}
      {err && <p className="relevo-err">{err}</p>}
      <div className="relevo-actions">
        <Button look="classic" size="sm" variant="primary" disabled={moviendo} onClick={() => void mover()}>
          Seguir en {offer.toLabel}
        </Button>
        <Button look="classic" size="sm" variant="ghost" disabled={moviendo} onClick={() => setDescartada(accountId ?? null)}>
          Ahora no
        </Button>
      </div>
    </div>
  )
}
