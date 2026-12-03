import { useCallback, useEffect, useRef, useState } from 'react'
import { CloseIcon, BranchIcon, WorktreeIcon } from '../../icons/SlothIcons'
import { SidePanel } from '../../ui/SidePanel'
import { Skeleton } from '../../ui/Skeleton'
import { CheckGlyph } from './glyphs'
import { useUi } from '../host'
import { isLoginPane } from '../../../../shared/types'
import { useDocumentVisible } from '../../visibility'
import { closeDrawer, onRefresh, openDrawer, requestRefresh, useDrawer } from './store'
import { openRamas } from '../worktrees/store'
import { Cambios } from './Cambios'
import { Historial } from './Historial'
import { Ramas } from './Ramas'
import { PrPanel } from './Pr'
import { PrTab } from './PrTab'
import { errText, type BranchesRes, type GitShared, type SessionPr, type StashRes, type StatusRes, type SyncRes } from './util'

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
  const [st, setSt] = useState<StatusRes | null>(null)
  const [sync, setSync] = useState<SyncRes | null>(null)
  const [stash, setStash] = useState<StashRes | null>(null)
  const [branches, setBranches] = useState<BranchesRes | null>(null)
  const [rev, setRev] = useState(0)
  const [loadErr, setLoadErr] = useState('')
  const [err, setErr] = useState('')
  const [toast, setToast] = useState('')
  const [prOpen, setPrOpen] = useState(false)
  const [prs, setPrs] = useState<SessionPr[]>([])
  const panelRef = useRef<HTMLDivElement>(null)
  const toastT = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const say = useCallback((m: string) => {
    setErr('')
    setToast(m)
    clearTimeout(toastT.current)
    toastT.current = setTimeout(() => setToast(''), 2600)
  }, [])

  const fail = useCallback((m: string) => setErr(m), [])

  /** Vuelve a leer todo lo del espacio. Lo llaman las pestañas después de cada operación. */
  const reload = useCallback(async (): Promise<void> => {
    if (!wsId) return
    try {
      const [s, y, t, b] = await Promise.all([
        ui.invoke<StatusRes>('feat:git:status', wsId),
        ui.invoke<SyncRes | null>('feat:git:sync', wsId),
        ui.invoke<StashRes | null>('feat:git:stashInfo', wsId),
        ui.invoke<BranchesRes>('feat:git:branches', wsId)
      ])
      setSt(s)
      setSync(y)
      setStash(t)
      setBranches(b)
      setLoadErr('')
      setRev((r) => r + 1)
      requestRefresh(wsId)
    } catch (e) {
      setLoadErr(errText(e))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsId])

  useEffect(() => {
    if (!wsId) return
    setSt(null)
    setSync(null)
    setStash(null)
    setBranches(null)
    setErr('')
    setToast('')
    setTab('cambios')
    setPrOpen(view === 'pr')
    void reload()
    setTimeout(() => panelRef.current?.focus(), 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsId, nonce])

  // Ver qué ramas entraron con squash o rebase tarda unos segundos: se pide aparte y solo con la pestaña a la vista.
  useEffect(() => {
    if (!wsId || tab !== 'ramas') return
    let vigente = true
    ui.invoke<BranchesRes>('feat:git:branches', wsId, true).then(
      (b) => {
        if (vigente) setBranches(b)
      },
      // La lista ya está en pantalla y un error real lo muestra `reload`: acá solo faltarían marcas.
      () => undefined
    )
    return () => {
      vigente = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsId, tab, rev])

  // Si Claude cambia archivos mientras el panel está abierto, se vuelve a leer.
  useEffect(() => {
    if (!wsId) return
    let t: ReturnType<typeof setTimeout> | undefined
    const off = ui.on('feat:git:changed', (id: string) => {
      if (id !== wsId) return
      clearTimeout(t)
      t = setTimeout(() => {
        if (document.visibilityState === 'visible') void reload()
      }, 400)
    })
    return () => {
      clearTimeout(t)
      off()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsId, reload])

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

  useEffect(() => () => clearTimeout(toastT.current), [])

  if (!wsId) return null

  const shared: GitShared = { wsId, reload, say, fail, addPr: (pr) => setPrs((p) => [...p, pr]), prs }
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
            {tab === 'pr' && <PrTab branch={st.branch ?? ''} onCrear={() => setPrOpen(true)} />}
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

        {prOpen && wsId && (
          <PrPanel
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

