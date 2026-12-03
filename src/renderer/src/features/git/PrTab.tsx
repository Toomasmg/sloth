import { useEffect, useRef, useState } from 'react'
import { Button, EmptyState, Tag } from '../../ui'
import { PullRequestIcon } from '../../icons/SlothIcons'
import { useUi } from '../host'
import type { PrsSnapshot } from '../../../../shared/prs'
import { openPrs } from '../prs/store'
import { prDeRama, resumenPr } from './pr-rama'
import { reposDelEspacio } from '../worktrees/resumen-ramas'
import { errText } from './util'

/** Pestaña PR: el PR de la rama actual según el último snapshot de GitHub. */
export function PrTab({ wsId, branch, onCrear }: { wsId: string; branch: string; onCrear: () => void }): React.JSX.Element {
  const ui = useUi()
  const uiRef = useRef(ui)
  uiRef.current = ui
  const [snap, setSnap] = useState<PrsSnapshot | null>(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    const { invoke, on } = uiRef.current
    const off = on('feat:prs:updated', (s: PrsSnapshot) => setSnap(s))
    invoke<PrsSnapshot>('feat:prs:list').then(setSnap, (e) => setErr(errText(e)))
    return off
  }, [])

  const repos = reposDelEspacio(snap, ui.workspaces.find((w) => w.id === wsId))
  const pr = repos ? prDeRama(repos, branch) : null

  if (!pr) {
    if (snap?.problem) return <EmptyState size="sm" icon={<PullRequestIcon size={20} />} description="Conectá GitHub CLI para ver el PR" />
    if (!snap || snap.refreshing) return <p className="g-loading">{err || 'Buscando…'}</p>
    if (!repos) return <EmptyState size="sm" icon={<PullRequestIcon size={20} />} description="No hay datos de PRs de este repo." action={<Button look="git" onClick={onCrear}>Crear PR</Button>} />
    return (
      <EmptyState
        size="sm"
        icon={<PullRequestIcon size={20} />}
        title="Esta rama todavía no tiene PR"
        description={<span className="mono">{branch}</span>}
        action={
          <Button look="git" variant="primary" onClick={onCrear}>
            Crear PR
          </Button>
        }
      />
    )
  }

  const r = resumenPr(pr)
  const abrir = (): void => {
    ui.invoke('feat:prs:openUrl', { repo: pr.repo, number: pr.number }, pr.url).catch((e) => setErr(errText(e)))
  }

  return (
    <div className="g-pr">
      <div className="g-pr-head">
        <span className="g-pr-title">{pr.title}</span>
        <Tag>#{pr.number}</Tag>
      </div>
      <div className="g-pr-ramas mono">
        {pr.head} → {pr.base}
      </div>
      <div className="g-pr-chips">
        <Tag tone={pr.checks === 'ok' ? 'done' : pr.checks === 'fail' ? 'danger' : 'neutral'} mono={false}>
          {r.checks}
        </Tag>
        {r.revision && (
          <Tag tone={pr.review === 'approved' ? 'done' : 'waiting'} mono={false}>
            {r.revision}
          </Tag>
        )}
        {r.conflicto && (
          <Tag tone="danger" mono={false}>
            Conflictos
          </Tag>
        )}
      </div>
      {err && (
        <p role="alert" className="form-error">
          {err}
        </p>
      )}
      <div className="g-pr-actions">
        <Button look="git" variant="primary" onClick={abrir}>
          Abrir en GitHub
        </Button>
        <Button look="git" onClick={openPrs}>
          Ver en Pull requests
        </Button>
      </div>
    </div>
  )
}
