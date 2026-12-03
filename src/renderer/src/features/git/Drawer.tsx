import { useCallback, useEffect, useRef, useState } from 'react'
import { CloseIcon, BranchIcon, WorktreeIcon } from '../../icons/SlothIcons'
import { SidePanel } from '../../ui/SidePanel'
import { Skeleton } from '../../ui/Skeleton'
import { CheckGlyph } from './glyphs'
import { useUi } from '../host'
import { closeDrawer, useDrawer } from './store'
import { useGit } from './useGit'
import { openRamas } from '../worktrees/store'
import { Cambios } from './Cambios'
import { Historial } from './Historial'
import { Ramas } from './Ramas'
import { PrPanel } from './Pr'
import { PrTab } from './PrTab'

type Tab = 'cambios' | 'historial' | 'pr' | 'ramas'

/** 600 px de siempre; en ventana angosta cede para que la terminal conserve ~400 px (unas 50 columnas) junto al riel. */
function drawerWidth(winW: number): number {
  return Math.max(440, Math.min(600, winW - 48 - 400))
}

export function Drawer(): React.JSX.Element | null {
  const ui = useUi()
  const [winW, setWinW] = useState(() => window.innerWidth)
  useEffect(() => {
    const onResize = (): void => setWinW(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  const { wsId, view, nonce } = useDrawer()
  const ws = wsId ? ui.workspaces.find((w) => w.id === wsId) : undefined
  const [tab, setTab] = useState<Tab>('cambios')
  const { st, sync, stash, branches, rev, loadErr, err, setErr, toast, say, shared, reload, prOpen, setPrOpen } = useGit(wsId, tab, nonce)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!wsId) return
    setTab('cambios')
    setPrOpen(view === 'pr')
    setTimeout(() => panelRef.current?.focus(), 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsId, nonce])

  const close = useCallback(() => closeDrawer(), [])

  useEffect(() => {
    if (!wsId) return
    const onKey = (e: KeyboardEvent): void => {
      // Panel no modal: con el foco en la terminal, Esc es de Claude.
      if (e.key !== 'Escape' || !panelRef.current?.contains(document.activeElement)) return
      e.preventDefault()
      e.stopPropagation()
      if (prOpen) setPrOpen(false)
      else close()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [wsId, prOpen, close])

  if (!wsId || !shared) return null

  const cur = st?.branch ?? (st ? 'HEAD separado' : '')
  const nFiles = st?.files.length ?? 0
  const tabs: { id: Tab; label: string; count?: string }[] = [
    { id: 'cambios', label: 'Cambios', count: String(nFiles) },
    { id: 'historial', label: 'Historial' },
    { id: 'pr', label: 'PR' },
    { id: 'ramas', label: 'Ramas' }
  ]

  return (
    <SidePanel labelId="f-git-title" title={`Git de ${ws?.name ?? 'espacio'}`} onClose={close} width={drawerWidth(winW)}>
      <div ref={panelRef} className="f-git-drawer" tabIndex={-1}>
        <header className="f-git-head">
          <div role="tablist" aria-label="Vista de Git" className="g-tabs">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`g-tab-${t.id}`}
                aria-selected={tab === t.id}
                aria-controls="g-panel"
                className="g-tab"
                onClick={() => setTab(t.id)}
              >
                {t.label}
                {t.count !== undefined && <span className="g-tab-n">{t.count}</span>}
              </button>
            ))}
            <button
              type="button"
              role="tab"
              aria-selected={false}
              className="g-tab g-tab-aparte"
              aria-label="Ramas aparte"
              title="Ramas aparte"
              onClick={() => {
                close()
                openRamas(null, ws?.repoPath ?? null, wsId)
              }}
            >
              <span className="g-tab-txt">Ramas aparte</span>
              <WorktreeIcon size={13} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </div>
          <span className="g-head-sp" />
          {cur && (
            <span className="g-branch mono" title={`Rama actual: ${cur}`}>
              <BranchIcon size={14} strokeWidth={1.8} aria-hidden="true" />
              <span className="g-branch-name">{cur}</span>
            </span>
          )}
        </header>

        {st && !st.isRepo && <p className="f-git-empty">La carpeta del espacio no es un repositorio git.</p>}
        {loadErr && !st && (
          <p className="form-error f-git-err" role="alert">
            {loadErr}
          </p>
        )}

        {st?.isRepo && (
          <div id="g-panel" role="tabpanel" aria-labelledby={`g-tab-${tab}`} className="g-body">
            {err && (
              <div role="alert" className="g-err">
                <span className="grow-min">{err}</span>
                <button type="button" className="icon-btn" onClick={() => setErr('')} aria-label="Cerrar aviso">
                  <CloseIcon size={12} aria-hidden="true" />
                </button>
              </div>
            )}
            {tab === 'cambios' && <Cambios g={shared} st={st} sync={sync} onOpenPr={() => setPrOpen(true)} />}
            {tab === 'historial' && <Historial g={shared} rev={rev} />}
            {tab === 'pr' && <PrTab wsId={wsId} branch={st.branch ?? ''} onCrear={() => setPrOpen(true)} />}
            {tab === 'ramas' && <Ramas g={shared} st={st} sync={sync} stash={stash} branches={branches} onGoCambios={() => setTab('cambios')} />}
          </div>
        )}
        {!st && !loadErr && <Skeleton rows={4} />}

        {toast && (
          <div role="status" className="g-toast">
            <CheckGlyph size={15} />
            {toast}
          </div>
        )}

        {prOpen && (
          <PrPanel
            key={wsId}
            wsId={wsId}
            base={st?.base ?? null}
            onClose={() => setPrOpen(false)}
            onPush={async (branch) => {
              await ui.invoke('feat:git:push', wsId, branch)
              say(`Subido a origin/${branch}`)
              await reload()
            }}
            onCreated={(pr) => {
              shared.addPr(pr)
              say(pr.number ? `PR #${pr.number} abierto` : 'PR abierto')
            }}
          />
        )}
      </div>
    </SidePanel>
  )
}

