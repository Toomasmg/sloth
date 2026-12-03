import { useUi } from '../../host'
import { Group, Row } from '../ui'
import { Button, Tag } from '../../../ui'
import { openDialog, useTemplates, usesTicket } from '../../templates/store'
import { colorHex } from '../../templates/catalog'
import { shortPath } from '../../../format'
/* ---------- Plantillas ---------- */

export function TemplatesSection(): React.JSX.Element {
  const ui = useUi()
  const { list, defaultId, loaded } = useTemplates()
  const accLabel = (id: string): string => (id === 'sugerida' ? 'Cuenta sugerida' : (ui.accounts.find((a) => a.id === id)?.label ?? 'cuenta borrada'))
  return (
    <Group id="g-plantillas" title="Tus plantillas">
      {loaded && list.length === 0 && (
        <Row title="Tus plantillas">
          <span className="f-set-hint">Todavía no hay plantillas</span>
        </Row>
      )}
      {list.map((t) => (
        <div key={t.id} className="f-set-row">
          <span className="f-set-swatch" style={{ background: colorHex(t.color) }} aria-hidden="true" />
          <div className="f-set-row-text">
            <span className="f-set-row-title">
              {t.name}
              {t.id === defaultId && <Tag>Predeterminada</Tag>}
              {t.team && <Tag>Del equipo</Tag>}
            </span>
            <span className="f-set-hint">
              {accLabel(t.accountId)}
              {usesTicket(t) ? ' · pide ticket' : ''}
              {t.useWorktree ? ` · rama ${t.useWorktree.branchPattern}` : t.repoPath ? ` · ${shortPath(t.repoPath)}` : ''}
            </span>
          </div>
          <div className="f-set-row-ctl">
            <Button size="sm" onClick={() => openDialog({ kind: 'manage', id: t.id })} aria-label={`Editar plantilla ${t.name}`}>
              Editar
            </Button>
          </div>
        </div>
      ))}
      <Row title="Plantillas de espacio" hint="Un punto de partida con cuenta, carpeta, rama y primer mensaje.">
        <Button size="sm" onClick={() => openDialog({ kind: 'manage' })}>
          Abrir plantillas
        </Button>
      </Row>
    </Group>
  )
}
