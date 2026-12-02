import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { View } from '../../ui/View'
import { Button, EmptyState, IconButton, InlineAlert, Menu, Segmented, Skeleton, Tag, toast } from '../../ui'
import { ChevronDownIcon, ChevronRightIcon, MoreIcon, PullRequestIcon, RefreshIcon } from '../../icons/SlothIcons'
import { useAhora } from '../../lib/reloj'
import { useVisiblePolling } from '../../visibility'
import { useUi } from '../host'
import { rebaseBlocker } from '../../../../shared/prs'
import type { ConflictFilesResult, OpenBranchMode, OpenBranchResult, PrRow, PrsProblem, PrsSnapshot, PrTarget, RepoPrs } from '../../../../shared/prs'
import { DivergedDialog, MergeDialog, RebaseDialog } from './MergeDialog'
import { PrChips } from '../PrChips'
import { estadoDeRow } from '../pr-chips'
import { ago, checkStateLabel, checksLabel, counts, diffLabel, filterPrs, formatDuration, mergeBlocker, reviewLabel, type PrFilter } from './model'
import { accionPrimaria, filtrarPorGrupo, resumen, type Grupo } from './resumen'
import { closePrs } from './store'

const FILTER_KEY = 'sloth.prs.filter'
const EMPTY: PrsSnapshot = { problem: null, login: null, repos: [], at: 0, refreshing: true }

function readFilter(): PrFilter {
  try {
    const v = localStorage.getItem(FILTER_KEY)
    if (v === 'mine' || v === 'review' || v === 'all') return v
  } catch {
    // sin almacenamiento: queda el filtro por defecto
  }
  return 'mine'
}

const GRUPOS: { id: Grupo; label: string }[] = [
  { id: 'atencion', label: 'Necesitan atención' },
  { id: 'listos', label: 'Listos para mergear' },
  { id: 'corriendo', label: 'Corriendo checks' },
  { id: 'revision', label: 'Esperando revisión' }
]

const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e))

type Dialog =
  | { kind: 'merge' | 'rebase'; repo: RepoPrs; pr: PrRow }
  | { kind: 'diverged'; repo: RepoPrs; pr: PrRow; info: Extract<OpenBranchResult, { kind: 'diverged' }> }
  | null

export function PrsPage(): React.JSX.Element {
  const ui = useUi()
  const [snap, setSnap] = useState<PrsSnapshot>(EMPTY)
  const [filter, setFilter] = useState<PrFilter>(readFilter)
  const [grupo, setGrupo] = useState<Grupo | null>(null)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [opening, setOpening] = useState<string | null>(null)
  const now = useAhora(30_000)
  const uiRef = useRef(ui)
  uiRef.current = ui

  useEffect(() => {
    const { invoke, on } = uiRef.current
    const off = on('feat:prs:updated', (s: PrsSnapshot) => setSnap(s))
    void invoke('feat:prs:setOpen', true)
    invoke<PrsSnapshot>('feat:prs:list').then(setSnap, (e) => toast({ tone: 'danger', message: msg(e) }))
    return () => {
      off()
      void invoke('feat:prs:setOpen', false)
    }
  }, [])

  const first = useRef(true)
  const refresh = useCallback(async (): Promise<void> => {
    try {
      setSnap(await uiRef.current.invoke<PrsSnapshot>('feat:prs:refresh'))
    } catch (e) {
      toast({ tone: 'danger', message: msg(e) })
    }
  }, [])
  // El primer tick corre al montar y ya lo cubre `list`, que dispara su propio refresco.
  useVisiblePolling(() => {
    if (first.current) {
      first.current = false
      return
    }
    void refresh()
  }, 5 * 60_000)

  const pick = (f: PrFilter): void => {
    setFilter(f)
    try {
      localStorage.setItem(FILTER_KEY, f)
    } catch {
      // el filtro solo dura esta sesión
    }
  }

  const n = counts(snap.repos)
  const byFilter = filterPrs(snap.repos, filter)
  const stats = resumen(byFilter.flatMap((r) => r.prs))
  const shown = grupo
    ? byFilter.map((repo) => ({ ...repo, prs: filtrarPorGrupo(repo.prs, grupo) })).filter((repo) => repo.prs.length > 0)
    : byFilter
  const loading = snap.at === 0 && snap.refreshing && !snap.problem

  // El main abre el panel del espacio (open-pane); acá solo se cierra la vista.
  const openBranch = async (repo: RepoPrs, pr: PrRow, mode?: OpenBranchMode): Promise<void> => {
    setOpening(`${repo.repo}#${pr.number}`)
    try {
      const r = await ui.invoke<OpenBranchResult>('feat:prs:openBranch', { repo: repo.repo, number: pr.number }, mode)
      if (r.kind === 'diverged') {
        setDialog({ kind: 'diverged', repo, pr, info: r })
        return
      }
      setDialog(null)
      closePrs()
    } catch (e) {
      toast({ tone: 'danger', message: msg(e) })
    } finally {
      setOpening(null)
    }
  }

  const live = dialog ? (snap.repos.find((r) => r.repo === dialog.repo.repo)?.prs.find((p) => p.number === dialog.pr.number) ?? null) : null
  const liveRepo = (repo: RepoPrs): RepoPrs => snap.repos.find((r) => r.repo === repo.repo) ?? repo

  const openUrl = (t: PrTarget, url: string): void => {
    ui.invoke('feat:prs:openUrl', t, url).catch((e) => toast({ tone: 'danger', message: msg(e) }))
  }

  const actions = (
    <>
      <span className="f-prs-updated" role="status">
        {snap.refreshing ? 'Actualizando…' : snap.at ? `Actualizado ${ago(snap.at, now)}` : ''}
      </span>
      <IconButton label="Refrescar" icon={<RefreshIcon size={16} />} disabled={snap.refreshing} onClick={() => void refresh()} />
    </>
  )

  return (
    <View labelId="f-prs-view-title" title="PRs" onClose={closePrs} actions={actions} className="f-prs-view">
      <div className="f-prs-body">
        {loading ? (
          <Skeleton rows={4} showLabel label="Buscando PRs abiertos…" />
        ) : snap.problem ? (
          <Problem problem={snap.problem} refreshing={snap.refreshing} onRefresh={() => void refresh()} />
        ) : (
          <>
            <div className="f-prs-grid">
              {GRUPOS.map((g) => (
                <button key={g.id} type="button" className="f-prs-stat" aria-pressed={grupo === g.id} onClick={() => setGrupo(grupo === g.id ? null : g.id)}>
                  <span className="f-prs-stat-n">{stats[g.id]}</span>
                  <span>{g.label}</span>
                </button>
              ))}
            </div>
            <div className="f-prs-filter">
              <Segmented<PrFilter>
                aria-label="Filtrar PRs"
                size="sm"
                value={filter}
                onChange={pick}
                options={[
                  { value: 'mine', label: `Míos (${n.mine})` },
                  { value: 'review', label: `Me piden revisión (${n.review})` },
                  { value: 'all', label: `Todos (${n.all})` }
                ]}
              />
            </div>
            {shown.length === 0 && grupo ? (
              <EmptyState
                icon={<PullRequestIcon size={28} />}
                title="No hay PRs en este grupo"
                action={
                  <Button variant="secondary" onClick={() => setGrupo(null)}>
                    Ver todos
                  </Button>
                }
              />
            ) : shown.length === 0 ? (
              <EmptyState
                icon={<PullRequestIcon size={28} />}
                title="No hay PRs abiertos acá"
                description={filter !== 'all' && n.all > 0 ? 'Probá con «Todos» para ver los PRs de otras personas.' : 'Cuando haya PRs abiertos en los repos de tus espacios, aparecen en esta lista.'}
                action={
                  filter !== 'all' && n.all > 0 ? (
                    <Button variant="secondary" onClick={() => pick('all')}>
                      Ver todos
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              shown.map((repo) => (
                <section key={repo.repo} className="f-prs-repo" aria-label={repo.repo}>
                  <h2 className="f-prs-repo-name">{repo.repo}</h2>
                  {repo.error && <InlineAlert tone="danger">{repo.error}</InlineAlert>}
                  {repo.prs.length > 0 && (
                    <ul className="f-prs-list">
                      {repo.prs.map((pr) => (
                        <PrItem
                          key={pr.number}
                          pr={pr}
                          repo={repo.repo}
                          rebaseBlocked={rebaseBlocker(pr, liveRepo(repo))}
                          canMerge={repo.mergeMethods.length > 0}
                          loading={opening === `${repo.repo}#${pr.number}`}
                          onUrl={(url) => openUrl({ repo: repo.repo, number: pr.number }, url)}
                          onBranch={() => void openBranch(repo, pr)}
                          onRebase={() => setDialog({ kind: 'rebase', repo, pr })}
                          onMerge={() => setDialog({ kind: 'merge', repo, pr })}
                          onRefresh={() => void refresh()}
                        />
                      ))}
                    </ul>
                  )}
                </section>
              ))
            )}
          </>
        )}
      </div>
      {dialog?.kind === 'merge' && <MergeDialog repo={liveRepo(dialog.repo)} pr={dialog.pr} live={live} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'rebase' && <RebaseDialog repo={dialog.repo} pr={dialog.pr} live={live} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'diverged' && (
        <DivergedDialog info={dialog.info} onPick={(mode) => openBranch(dialog.repo, dialog.pr, mode)} onClose={() => setDialog(null)} />
      )}
    </View>
  )
}

function Problem({ problem, refreshing, onRefresh }: { problem: NonNullable<PrsProblem>; refreshing: boolean; onRefresh: () => void }): React.JSX.Element {
  const icon = <PullRequestIcon size={28} />
  if (problem === 'no-gh') {
    return <EmptyState icon={icon} title="Necesitás GitHub CLI" description="Instalalo desde cli.github.com y volvé a abrir esta vista." />
  }
  if (problem === 'no-login') {
    return (
      <EmptyState
        icon={icon}
        title="Iniciá sesión en GitHub CLI"
        description={
          <>
            Corré <code>gh auth login</code> en una terminal y tocá Refrescar.
          </>
        }
        action={
          <Button variant="primary" loading={refreshing} onClick={onRefresh}>
            Refrescar
          </Button>
        }
      />
    )
  }
  return <EmptyState icon={icon} title="Ningún espacio apunta a un repo de GitHub" description="Creá un espacio con la carpeta de un repo que tenga remoto en GitHub y van a aparecer sus PRs." />
}

const SIN_ARCHIVOS: Record<ConflictFilesResult['motivo'], string> = {
  'sin-clon': 'No hay un clon local de este repo para comparar: abrí un espacio en el repo.',
  'limpio-local': 'Según tu clon local no hay conflictos, pero GitHub los ve: puede que tu copia de la base esté vieja. Hacé fetch y volvé a mirar.',
  'no-se-pudo': 'No pude comparar con tu clon local: falta la base o el commit del PR, o tu git es viejo.',
  'sin-conflicto': 'GitHub ya no ve conflictos en este PR.',
  conflicto: 'Git marcó conflicto pero no dijo en qué archivos.'
}

/** Se pide recién cuando la persona lo quiere ver: lee el clon local, no GitHub. Con `key` del sha, un push nuevo la descarta. */
function ConflictFiles({ target }: { target: PrTarget }): React.JSX.Element {
  const ui = useUi()
  const [res, setRes] = useState<ConflictFilesResult | null>(null)
  const [loading, setLoading] = useState(false)
  const load = async (): Promise<void> => {
    setLoading(true)
    try {
      setRes(await ui.invoke<ConflictFilesResult>('feat:prs:conflictFiles', target))
    } catch (e) {
      toast({ tone: 'danger', message: msg(e) })
    } finally {
      setLoading(false)
    }
  }
  return (
    <section>
      <h3>ARCHIVOS EN CONFLICTO</h3>
      {res === null ? (
        <Button variant="ghost" size="sm" loading={loading} onClick={() => void load()}>
          Ver archivos en conflicto
        </Button>
      ) : res.files.length === 0 ? (
        <p>{SIN_ARCHIVOS[res.motivo] ?? SIN_ARCHIVOS['no-se-pudo']}</p>
      ) : (
        <>
          <ul>
            {res.files.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
          <p>Según tu clon local, sin hacer fetch.</p>
        </>
      )}
    </section>
  )
}

interface PrItemProps {
  pr: PrRow
  repo: string
  rebaseBlocked: string | null
  canMerge: boolean
  loading: boolean
  onUrl: (url: string) => void
  onBranch: () => void
  onRebase: () => void
  onMerge: () => void
  onRefresh: () => void
}

function PrItem({ pr, repo, rebaseBlocked, canMerge, loading, onUrl, onBranch, onRebase, onMerge, onRefresh }: PrItemProps): React.JSX.Element {
  const failUrl = pr.failing[0]?.url ?? null
  const [abierto, setAbierto] = useState(false)
  const detailId = useId()
  const accion = accionPrimaria(pr)
  const blocker = mergeBlocker(pr)
  const review = reviewLabel(pr.review)
  const diff = diffLabel(pr)
  const mergeDisabled = pr.isDraft || !canMerge
  const mergeMotivo = pr.isDraft ? 'Es un borrador' : canMerge ? undefined : 'El repo no tiene métodos de merge habilitados'
  const queHacer =
    pr.mergeable === 'conflict'
      ? 'Abrí el espacio en esta rama, resolvé los conflictos y volvé a correr los tests.'
      : pr.checks === 'fail'
        ? 'Mirá el check fallido y corregilo en la rama.'
        : accion === 'mergear'
          ? 'Está listo: revisá el método y mergeá.'
          : null
  return (
    <li className="f-prs-row">
      <div className="f-prs-main">
        <button type="button" className="f-prs-title" onClick={() => onUrl(pr.url)}>
          {pr.title}
        </button>
        <div className="f-prs-meta">
          <span className="f-prs-num">#{pr.number}</span>
          <span>{pr.author}</span>
          <Tag>
            {pr.base} ← {pr.head}
          </Tag>
          {diff && <span className="f-prs-diff">{diff}</span>}
        </div>
      </div>
      <div className="f-prs-state">
        <PrChips estado={estadoDeRow(pr)} />
        {pr.checks === 'fail' && failUrl && (
          <button type="button" className="f-prs-link" onClick={() => onUrl(failUrl)}>
            Ver check fallido
          </button>
        )}
        {pr.reviewRequestedFromMe && (
          <Tag mono={false} tone="accent">
            Te piden revisión
          </Tag>
        )}
        {accion === 'resolver' && (
          <Button variant="secondary" size="sm" loading={loading} disabled={pr.crossRepo} title={pr.crossRepo ? 'PR de un fork' : undefined} onClick={onBranch}>
            Resolver en el espacio
          </Button>
        )}
        {accion === 'mergear' && (
          <Button variant="secondary" size="sm" disabled={mergeDisabled} title={mergeMotivo} onClick={onMerge}>
            Mergear…
          </Button>
        )}
        <IconButton
          label={`Mostrar u ocultar el detalle de #${pr.number}`}
          aria-expanded={abierto}
          aria-controls={detailId}
          icon={abierto ? <ChevronDownIcon size={16} /> : <ChevronRightIcon size={16} />}
          onClick={() => setAbierto(!abierto)}
        />
        <Menu
          aria-label={`Acciones de #${pr.number}`}
          align="end"
          trigger={(p) => <IconButton {...p} label="Acciones" icon={<MoreIcon size={16} />} loading={loading} />}
          items={[
            { id: 'url', label: 'Abrir en GitHub', onSelect: () => onUrl(pr.url) },
            { id: 'branch', label: 'Abrir espacio en esta rama', hint: pr.crossRepo ? 'PR de un fork' : undefined, disabled: pr.crossRepo || loading, onSelect: onBranch },
            { id: 'rebase', label: `Rebase sobre ${pr.base}`, hint: rebaseBlocked ?? undefined, disabled: !!rebaseBlocked, onSelect: onRebase },
            {
              id: 'merge',
              label: 'Mergear…',
              danger: true,
              hint: mergeMotivo,
              disabled: mergeDisabled,
              onSelect: onMerge
            },
            { id: 'refresh', label: 'Refrescar', onSelect: onRefresh }
          ]}
        />
      </div>
      {abierto && (
        <div id={detailId} className="f-prs-detail" role="region" aria-label={`Detalle de #${pr.number}`}>
          <section>
            <h3>CHECKS</h3>
            <p>{checksLabel(pr)}</p>
            {pr.checkList.length > 0 ? (
              <ul>
                {pr.checkList.map((c, i) => (
                  <li key={i} className="f-prs-check">
                    <span className={`f-prs-check-state is-${c.state}`}>{checkStateLabel(c.state)}</span>
                    <span className="f-prs-check-name">{c.name}</span>
                    {formatDuration(c.durationMs) && <span className="f-prs-check-time">{formatDuration(c.durationMs)}</span>}
                    {c.url && (
                      <button type="button" className="f-prs-link" onClick={() => onUrl(c.url!)}>
                        Ver
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              pr.failing.length > 0 && (
                <ul>
                  {pr.failing.map((f, i) => (
                    <li key={i}>
                      <span>{f.name}</span>
                      {f.url && (
                        <button type="button" className="f-prs-link" onClick={() => onUrl(f.url!)}>
                          Ver el fallo
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )
            )}
          </section>
          {diff && (
            <section>
              <h3>CAMBIOS</h3>
              <p>{diff}</p>
            </section>
          )}
          {pr.mergeable === 'conflict' && <ConflictFiles key={pr.headSha} target={{ repo, number: pr.number }} />}
          <section>
            <h3>ESTADO</h3>
            {review && <p>{review}</p>}
            {blocker && <p>{blocker}</p>}
            {!review && !blocker && <p>Sin pendientes.</p>}
          </section>
          {queHacer && (
            <section>
              <h3>QUÉ HACER</h3>
              <p>{queHacer}</p>
            </section>
          )}
          <div>
            <Button variant="ghost" size="sm" onClick={() => onUrl(pr.url)}>
              Abrir en GitHub
            </Button>
          </div>
        </div>
      )}
    </li>
  )
}
