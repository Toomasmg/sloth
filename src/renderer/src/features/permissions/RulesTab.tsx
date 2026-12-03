import { useState } from 'react'
import type { ChatMcpSendRule } from '../../../../shared/chat-mcp'
import { cleanError } from '../../format'
import { Button } from '../../ui'
import { quitarChatSendRule, removeRule, setRule, type PermissionsList } from './api'
import { filasDeReglas } from './cajon-core'

interface Props {
  data: PermissionsList | null
  loadError: string | null
  chatRules: ChatMcpSendRule[]
  onChatChanged: () => void
}

export function RulesTab({ data, loadError, chatRules, onChatChanged }: Props): React.JSX.Element {
  const [err, setErr] = useState<string | null>(null)
  const act = async (fn: () => Promise<void>): Promise<void> => {
    setErr(null)
    try {
      await fn()
    } catch (e) {
      setErr(cleanError(e))
    }
  }
  const filas = filasDeReglas(data?.rules ?? [], data?.spaces ?? {}, chatRules)

  return (
    <>
      {(err || loadError) && (
        <p className="pd-error" role="alert">
          {err ?? loadError}
        </p>
      )}
      <div className="pd-list" role="group" aria-label="Reglas guardadas">
        <p className="pd-help">Estos comandos corren sin preguntar. Podés desactivarlos o quitarlos cuando quieras.</p>
        {filas.map((f) => (
          <div key={f.clave} className="pd-row">
            <span className="pd-main">
              <span className={`pd-text${f.mono ? ' mono' : ''}`}>{f.label}</span>
              <span className="pd-space">
                {f.espacio}
                {f.on !== null && ` · ${f.on ? 'Activo' : 'Desactivado'}`}
              </span>
            </span>
            {f.on !== null && (
              <span className="switch">
                <input
                  type="checkbox"
                  checked={f.on}
                  aria-label={`Permitir siempre ${f.label} en ${f.espacio}`}
                  onChange={(e) => void act(() => setRule(f.clave, e.target.checked))}
                />
                <span className="switch-track" aria-hidden="true" />
              </span>
            )}
            <Button
              look="classic"
              size="sm"
              aria-label={`Quitar la regla ${f.label}`}
              onClick={() =>
                void act(async () => {
                  if (f.destino) {
                    await quitarChatSendRule(f.destino)
                    onChatChanged()
                  } else await removeRule(f.clave)
                })
              }
            >
              Quitar
            </Button>
          </div>
        ))}
        {data && filas.length === 0 && <p className="pd-empty">No hay comandos permitidos siempre.</p>}
      </div>
    </>
  )
}
