import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BranchIcon, CloseIcon } from '../../icons/SlothIcons'
import { EmptyState, Tabs, tabPanelProps } from '../../ui'
import { Button } from '../../ui/Button'
import { Skeleton } from '../../ui/Skeleton'
import { View } from '../../ui/View'
import { topViewId } from '../../ui/view-stack'
import { useVisiblePolling } from '../../visibility'
import { useUi } from '../host'
import { openDrawer } from '../git/store'
import { Cambios } from '../git/Cambios'
import { Historial } from '../git/Historial'
import { Ramas } from '../git/Ramas'
import { PrPanel } from '../git/Pr'
import { PrTab } from '../git/PrTab'
import { traerRama, useGit } from '../git/useGit'
import { ArrowDownGlyph, CheckGlyph, SpinGlyph } from '../git/glyphs'
import { errText, relTime } from '../git/util'
import { espacioFijado } from './espacio-git'
import { closeRamas, estaQuitando, openRamas, setPestana, useRamas, type PestanaGit } from './store'

const RamasAparte = lazy(() => import('./RamasPage').then((m) => ({ default: m.RamasPage })))

const IDS = 'f-gp'

/** La página «Ramas» del riel: la vista git del repo de un espacio, con «Ramas aparte» como pestaña. */
export function GitPage(): React.JSX.Element {
  const ui = useUi()
  const { tab, repoPath, gitWsId, nonce } = useRamas()
  const [fijado, setFijado] = useState<{ nonce: number; wsId: string | null }>({ nonce: -1, wsId: null })
  const wsId = espacioFijado(fijado.wsId, fijado.nonce === nonce, ui.focused, ui.openPanes, ui.workspaces, gitWsId, repoPath)
  if (fijado.nonce !== nonce || fijado.wsId !== wsId) setFijado({ nonce, wsId })
  const ws = ui.workspaces.find((w) => w.id === wsId)
  const cuenta = ws ? ui.accounts.find((a) => a.id === ws.accountId)?.label : undefined
  const [cabecera, setCabecera] = useState<HTMLDivElement | null>(null)
  /** Se cierra porque se va a otro lado: reabrir el cajón dejaría el repo anterior sobre el destino. */
  const navegando = useRef(false)

  const salir = (): void => {
    if (estaQuitando()) return
    closeRamas()
    if (gitWsId && !navegando.current) openDrawer(gitWsId)
  }

  return (
    <View
      labelId="f-wt-view-title"
      title={
        <>
          Ramas
          {ws && <span className="ui-view-tag">{cuenta ? `${ws.name} · ${cuenta}` : ws.name}</span>}
        </>
      }
      actions={<div ref={setCabecera} className="f-gp-cabecera" />}
      onClose={salir}
      isBusy={estaQuitando}
      onNavigate={() => {
        navegando.current = true
      }}
      backLabel={gitWsId ? 'Git' : undefined}
      className="f-wt-view"
    >
      <div className="f-gp">
        {/* Todo lo git se remonta al cambiar de espacio: ningún diálogo ni dato pasa de un repo a otro. */}
        <EspacioGit key={wsId ?? ''} wsId={wsId} tab={tab} cabecera={cabecera} />
        {tab === 'aparte' && (
          <div {...tabPanelProps(IDS, 'aparte')} className="f-gp-panel">
            <Suspense fallback={<Skeleton rows={4} />}>
              <RamasAparte />
            </Suspense>
          </div>
        )}
      </div>
    </View>
  )
}

function EspacioGit({ wsId, tab, cabecera }: { wsId: string | null; tab: PestanaGit; cabecera: HTMLElement | null }): React.JSX.Element {
  const ui = useUi()
  const { gitWsId } = useRamas()
  const { st, sync, stash, branches, mergeListas, rev, leidoAt, loadErr, err, setErr, toast, shared, reload, prOpen, setPrOpen, say } = useGit(wsId, tab)
  const ocupacion = useState('')
  const [ocupado, setOcupado] = ocupacion
  const [, setReloj] = useState(0)
  useVisiblePolling(() => setReloj((n) => n + 1), 30_000)

  // El diálogo de PR no atiende Esc solo: sin esto cerraría la página entera.
  useEffect(() => {
    if (!prOpen) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || topViewId() !== 'f-wt-view-title') return
      e.preventDefault()
      e.stopPropagation()
      setPrOpen(false)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [prOpen, setPrOpen])

  const repo = st?.isRepo && shared ? { st, g: shared } : null

  const traer = async (): Promise<void> => {
    if (!repo) return
    setOcupado('pull')
    try {
      await traerRama(ui.invoke, repo.g, repo.st.branch ?? null)
    } catch (e) {
      repo.g.fail(errText(e))
    } finally {
      setOcupado('')
    }
  }

  const pestanas: { id: PestanaGit; label: string; badge?: number }[] = [
    { id: 'cambios', label: 'Cambios', badge: repo?.st.files.length },
    { id: 'historial', label: 'Historial' },
    { id: 'ramas', label: 'Ramas' },
    { id: 'pr', label: 'PR' },
    { id: 'aparte', label: 'Ramas aparte' }
  ]

  const verAparte = (
    <Button look="git" onClick={() => setPestana('aparte')}>
      Ver ramas aparte
    </Button>
  )

  return (
    <>
      <div className="f-gp-tabs">
        <Tabs aria-label="Git del espacio" idBase={IDS} tabs={pestanas} value={tab} onChange={setPestana} />
      </div>

      {cabecera &&
        repo &&
        tab !== 'aparte' &&
        createPortal(
          <>
            <span className="f-gp-leido">{leidoAt ? `Actualizado ${relTime(new Date(leidoAt).toISOString())}` : ''}</span>
            <Button
              look="git"
              onClick={() => void traer()}
              disabled={ocupado !== '' || !repo.st.branch}
              aria-label="Traer novedades del remoto"
              title="Trae la rama actual de origin (git pull --ff-only)"
            >
              {ocupado === 'pull' ? <SpinGlyph /> : <ArrowDownGlyph />}
              Traer
            </Button>
          </>,
          cabecera
        )}

      {tab !== 'aparte' && (
        <div {...tabPanelProps(IDS, tab)} className={`f-gp-panel f-gp-${tab}`}>
          {!wsId && <EmptyState icon={<BranchIcon size={20} />} title="Abrí un espacio con un repo git" description="Acá se ven los cambios, el historial y las ramas del repo del espacio enfocado." action={verAparte} />}
          {wsId && !st && !loadErr && <Skeleton rows={4} />}
          {wsId && !st && loadErr && (
            <EmptyState
              icon={<BranchIcon size={20} />}
              title="No se pudo leer el repo"
              description={loadErr}
              action={
                <>
                  <Button look="git" onClick={() => void reload()}>
                    Reintentar
                  </Button>
                  {verAparte}
                </>
              }
            />
          )}
          {st && !st.isRepo && <EmptyState icon={<BranchIcon size={20} />} title="Abrí un espacio con un repo git" description="La carpeta de este espacio no es un repositorio git." action={verAparte} />}

          {repo && (
            <>
              {(err || loadErr) && (
                <div role="alert" className="g-err f-gp-err">
                  <span className="grow-min">{err || loadErr}</span>
                  {err && (
                    <button type="button" className="icon-btn" onClick={() => setErr('')} aria-label="Cerrar aviso">
                      <CloseIcon size={12} aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
              {tab === 'cambios' && <Cambios g={repo.g} st={repo.st} sync={sync} onOpenPr={() => setPrOpen(true)} />}
              {tab === 'historial' && <Historial g={repo.g} rev={rev} />}
              {tab === 'pr' && <PrTab wsId={repo.g.wsId} branch={repo.st.branch ?? ''} onCrear={() => setPrOpen(true)} />}
              {tab === 'ramas' && (
                <Ramas
                  disposicion="pagina"
                  g={repo.g}
                  st={repo.st}
                  sync={sync}
                  stash={stash}
                  branches={branches}
                  mergeListas={mergeListas}
                  rev={rev}
                  ocupacion={ocupacion}
                  onGoCambios={() => setPestana('cambios')}
                  onCrearPr={() => setPrOpen(true)}
                  onLimpiar={() => openRamas('limpiar', ui.workspaces.find((w) => w.id === wsId)?.repoPath ?? null, gitWsId)}
                />
              )}
            </>
          )}
        </div>
      )}

      {toast && (
        <div role="status" className="g-toast f-gp-toast">
          <CheckGlyph size={15} />
          {toast}
        </div>
      )}

      {prOpen && repo && (
        <PrPanel
          wsId={repo.g.wsId}
          base={repo.st.base ?? null}
          onClose={() => setPrOpen(false)}
          onPush={async (branch) => {
            await ui.invoke('feat:git:push', repo.g.wsId, branch)
            say(`Subido a origin/${branch}`)
            await reload()
          }}
          onCreated={(pr) => {
            repo.g.addPr(pr)
            say(pr.number ? `PR #${pr.number} abierto` : 'PR abierto')
          }}
        />
      )}
    </>
  )
}
