import { useState } from 'react'
import type { DecisionEntry, PermissionRule } from '../../../../shared/permissions-core'
import { cleanError } from '../../format'
import { removeRule, setRule, undoDecision, type PermissionsList } from './api'
import { hhmm } from './store'
import { Button } from '../../ui'

const TAG: Record<DecisionEntry['tag'], { label: string; cls: string; text: (e: DecisionEntry) => string }> = {
  once: { label: 'Permitido', cls: 'ok', text: (e) => `Permitido una vez · ${e.label}` },
  always: { label: 'Siempre', cls: 'lila', text: (e) => `Permitido siempre · ${e.label}` },
  rule: { label: 'Regla', cls: 'lila', text: (e) => `Permitido por regla · ${e.label}` },
  deny: { label: 'Rechazado', cls: 'coral', text: (e) => `Rechazado · ${e.label}` },
  terminal: { label: 'Terminal', cls: 'muted', text: (e) => `Respondido en la terminal · ${e.label}` }
}

/** Historial de hoy o reglas guardadas, según `view`. Los datos los lee el cajón para no pedirlos dos veces. */
export function DecisionsPanelBody({ view, data, loadError }: { view: 'hist' | 'rules'; data: PermissionsList | null; loadError: string | null }): React.JSX.Element {
  const [err, setErr] = useState<string | null>(null)
  const act = async (fn: () => Promise<void>): Promise<void> => {
    setErr(null)
    try {
      await fn()
    } catch (e) {
      setErr(cleanError(e))
    }
  }
  const spaceName = (id: string): string => data?.spaces[id]?.name ?? 'Espacio borrado'
  const rules = data?.rules ?? []

  return (
    <>
      {(err || loadError) && (
        <p className="pd-error" role="alert">
          {err ?? loadError}
        </p>
      )}

      {view === 'hist' ? (
        <ol className="pd-list" aria-label="Decisiones de hoy">
          {(data?.history ?? []).map((h) => {
            const t = TAG[h.tag] ?? TAG.once
            const undoable = h.tag === 'always' && !!h.ruleId && !h.undone
            return (
              <li key={h.id} className="pd-row">
                <span className="pd-time mono">{hhmm(h.at)}</span>
                <span className="pd-main">
                  <span className="pd-tagline">
                    <span className={`pd-tag ${t.cls}`}>{t.label}</span>
                    <span className="pd-space">{spaceName(h.workspaceId)}</span>
                  </span>
                  <span className="pd-text">{t.text(h)}</span>
                </span>
                {undoable && (
                  <Button look="classic" size="sm" onClick={() => void act(() => undoDecision(h.id))}>
                    Deshacer
                  </Button>
                )}
                {h.undone && <span className="pd-undone">Deshecho</span>}
              </li>
            )
          })}
          {data && data.history.length === 0 && <li className="pd-empty">Todavía no tomaste decisiones en esta sesión.</li>}
        </ol>
      ) : (
        <div className="pd-list" aria-label="Reglas guardadas">
          <p className="pd-help">Estos comandos corren sin preguntar. Podés desactivarlos o quitarlos cuando quieras.</p>
          {rules.map((r: PermissionRule) => (
            <div key={r.id} className="pd-row">
              <span className="pd-main">
                <span className={`pd-text ${r.kind === 'cmd' ? 'mono' : ''}`}>{r.label}</span>
                <span className="pd-space">
                  {spaceName(r.workspaceId)} · {r.on ? 'Activo' : 'Desactivado'}
                </span>
              </span>
              <span className="switch">
                <input
                  type="checkbox"
                  checked={r.on}
                  aria-label={`Permitir siempre ${r.label} en ${spaceName(r.workspaceId)}`}
                  onChange={(e) => void act(() => setRule(r.id, e.target.checked))}
                />
                <span className="switch-track" aria-hidden="true" />
              </span>
              <Button look="classic" size="sm" aria-label={`Quitar la regla ${r.label}`} onClick={() => void act(() => removeRule(r.id))}>
                Quitar
              </Button>
            </div>
          ))}
          {data && rules.length === 0 && <p className="pd-empty">No hay comandos permitidos siempre.</p>}
        </div>
      )}
    </>
  )
}
