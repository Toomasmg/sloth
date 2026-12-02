import { useState } from 'react'
import { cleanError } from '../../format'
import { Button } from '../../ui'
import { undoDecision, type PermissionsList } from './api'
import { etiquetaDe } from './cajon-core'
import { hhmm } from './store'

export function DecisionsTab({ data, loadError }: { data: PermissionsList | null; loadError: string | null }): React.JSX.Element {
  const [err, setErr] = useState<string | null>(null)
  const deshacer = async (id: string): Promise<void> => {
    setErr(null)
    try {
      await undoDecision(id)
    } catch (e) {
      setErr(cleanError(e))
    }
  }

  return (
    <>
      {(err || loadError) && (
        <p className="pd-error" role="alert">
          {err ?? loadError}
        </p>
      )}
      <ol className="pd-list" aria-label="Decisiones de hoy">
        {(data?.history ?? []).map((h) => {
          const t = etiquetaDe(h.tag)
          const deshacible = h.tag === 'always' && !!h.ruleId && !h.undone
          return (
            <li key={h.id} className="pd-row">
              <span className="pd-time mono">{hhmm(h.at)}</span>
              <span className="pd-main">
                <span className="pd-tagline">
                  <span className={`pd-tag ${t.cls}`}>{t.label}</span>
                  <span className="pd-space">{data?.spaces[h.workspaceId]?.name ?? 'Espacio borrado'}</span>
                </span>
                <span className="pd-text mono">{h.label}</span>
              </span>
              {deshacible && (
                <Button look="classic" size="sm" onClick={() => void deshacer(h.id)}>
                  Deshacer
                </Button>
              )}
              {h.undone && <span className="pd-undone">Deshecho</span>}
            </li>
          )
        })}
        {data && data.history.length === 0 && <li className="pd-empty">Todavía no tomaste decisiones en esta sesión.</li>}
      </ol>
    </>
  )
}
