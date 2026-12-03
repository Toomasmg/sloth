import { useEffect, useState } from 'react'
import { ArrowSquareOut, CircleDashed, LinkSimple, Prohibit, Robot, XCircle } from '@phosphor-icons/react'
import { useUi } from '../host'
import { PrChips } from '../PrChips'
import { View } from '../../ui/View'
import { topViewId } from '../../ui/view-stack'
import { Button, EmptyState, ErrorState, Menu, Select, Skeleton } from '../../ui'
import { ChatIcon, TeamIcon, RefreshIcon, SpinnerIcon, PullRequestIcon, PlayIcon, TicketIcon, WarningIcon, CloseIcon } from '../../icons/SlothIcons'
import { cleanError, fmtTok } from '../../format'
import { pedirFiltroPersonas, useSnapshot } from '../tickets/model'
import { openDmWithLogin, useChatAttach, useChatSnapshot } from '../chat/store'
import type { PrsSnapshot } from '../../../../shared/prs'
import type { Workspace } from '../../../../shared/types'
import { espacioDelTicket } from '../../../../shared/templates-shared'
import {
  age,
  initials,
  NADIE,
  personColor,
  PR_URL_RE,
  setTeamOpen,
  setTeamSnapshot,
  timeAgo,
  useTeamSnapshot,
  type Person,
  type TeamPr,
  type TeamSnapshot,
  type TeamTicket
} from './model'
import { actividad, repartirEquipo, type FiltroEquipo } from './filtro'
import { loginAjeno, misPrs } from './review'

const FILTROS: { id: FiltroEquipo; nombre: string }[] = [
  { id: 'todas', nombre: 'Todas' },
  { id: 'atender', nombre: 'Con algo para atender' },
  { id: 'ci', nombre: 'CI fallando' },
  { id: 'review', nombre: 'Esperan review' }
]

const ESTADO_CLS: Record<TeamTicket['categoria'], string> = { en_curso: 'run', revision: 'info', bloqueado: 'bad' }

export function TeamView(): React.JSX.Element {
  const ui = useUi()
  const snap = useTeamSnapshot()
  const [err, setErr] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [confirmar, setConfirmar] = useState(false)
  const [panel, setPanel] = useState<'none' | 'link'>('none')
  const [starting, setStarting] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [tarde, setTarde] = useState(false)
  const [filtro, setFiltro] = useState<FiltroEquipo>('todas')
  const tk = useSnapshot()
  useChatAttach(ui)
  const chat = useChatSnapshot()
  const chatMe = chat?.auth.status === 'signedIn' ? chat.auth.me.login : null
  const [prs, setPrs] = useState<PrsSnapshot | null>(null)
  const [prsErr, setPrsErr] = useState<string | null>(null)

  const accLabel = (id?: string): string => ui.accounts.find((a) => a.id === id)?.label ?? '—'
  const conector = snap?.tickets.conector ?? null
  const n = conector?.nombre ?? ''

  const close = (): void => setTeamOpen(false)
  useEffect(() => {
    let alive = true
    // Solo lo guardado: «Pedir review» no debería costar una llamada a GitHub.
    ui.invoke<PrsSnapshot>('feat:prs:peek').then(
      (s) => alive && setPrs(s),
      (e) => alive && setPrsErr(cleanError(e))
    )
    const off = ui.on('feat:prs:updated', (s: PrsSnapshot) => setPrs(s))
    return () => {
      alive = false
      off()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (snap) return
    const id = setTimeout(() => setTarde(true), 4000)
    return () => clearTimeout(id)
  }, [snap])
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      // Tapada por otra página, el Esc es de la que se ve.
      if (e.key !== 'Escape' || topViewId() !== 'f-team-title') return
      e.preventDefault()
      if (confirmar) setConfirmar(false)
      else if (starting) setStarting(null)
      else if (panel !== 'none') setPanel('none')
      else close()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [confirmar, starting, panel])

  const espacioDe = (t: TeamTicket): Workspace | undefined =>
    espacioDelTicket(ui.workspaces, t.id, snap?.tickets.carpetas?.[t.id], snap?.tickets.conector?.via === 'gh')

  const run = async <T,>(label: string, fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(label)
    setErr(null)
    try {
      return await fn()
    } catch (e) {
      setErr(cleanError(e))
      return undefined
    } finally {
      setBusy(null)
    }
  }
  const apply = (s: unknown): void => {
    if (s && typeof s === 'object' && 'people' in s) setTeamSnapshot(s as TeamSnapshot)
  }

  const refreshGithub = async (): Promise<void> => apply(await run('gh', () => ui.invoke('feat:team:refreshGithub')))
  const traer = async (): Promise<void> => {
    setConfirmar(false)
    setInfo(null)
    const r = await run('tickets', () => ui.invoke<{ count: number; tokens?: number }>('feat:tickets:refresh'))
    if (r) setInfo(`${n} trajo ${r.count} ${r.count === 1 ? 'ticket' : 'tickets'}${r.tokens ? ` · ~${fmtTok(r.tokens)} tokens` : ''}.`)
  }
  const pedirTraer = (): void => {
    if (conector?.via === 'mcp' && snap?.tickets.confirmar) setConfirmar(true)
    else void traer()
  }
  const elegirPersonas = (): void => {
    close()
    pedirFiltroPersonas()
  }
  const noPreguntar = (checked: boolean): void => {
    ui.invoke('feat:tickets:setConfig', { confirmRefresh: !checked }).catch((e) => setErr(cleanError(e)))
  }

  const openPr = (p: TeamPr): void => {
    if (!PR_URL_RE.test(p.url)) return setErr('Ese link no es de un PR de GitHub.')
    void run(`pr:${p.url}`, () => ui.invoke('feat:team:openPr', p.url))
  }
  /** Por qué no se puede asignar un ticket desde acá (null = sí se puede). Sale de lo que ya sabe Tickets. */
  const asignarmeWhy = (): string | null => {
    if (!tk) return 'Cargando Tickets…'
    if (!tk.conector.acciones.includes('tomar')) return `${tk.conector.nombre} no permite asignar desde Sloth.`
    if (!tk.me?.id) return 'Elegí tu usuario en Tickets'
    return null
  }
  const asignarme = async (t: TeamTicket): Promise<void> => {
    // El conector responde y Tickets avisa el cambio: Equipo se actualiza solo, sin releer GitHub.
    const r = await run(`tomar:${t.id}`, () => ui.invoke('feat:tickets:accion', 'tomar', t.id, {}))
    if (r !== undefined) setInfo(`${t.id} quedó asignado a vos.`)
  }
  const pedirReview = async (login: string, pr: { repo: string; number: number }): Promise<void> => {
    const r = await run(`review:${pr.repo}#${pr.number}`, () => ui.invoke('feat:prs:requestReview', { repo: pr.repo, number: pr.number }, login))
    if (r !== undefined) setInfo(`Le pediste review a @${login} en ${pr.repo.split('/')[1]}#${pr.number}.`)
  }
  const clickTicket = (t: TeamTicket): void => {
    const ws = espacioDe(t)
    if (ws) {
      ui.openPane(ws.id)
      close()
    } else setStarting((cur) => (cur === t.id ? null : t.id))
  }
  const start = async (id: string): Promise<void> => {
    // Crea el espacio del ticket con el conector activo.
    const r = await run(`start:${id}`, () => ui.invoke<{ id: string; created: boolean }>('feat:tickets:start', id))
    if (r) {
      setStarting(null)
      await ui.reload()
      close()
    }
  }

  if (!snap) {
    const reintentar = (): void => {
      setTarde(false)
      void ui.invoke<TeamSnapshot>('feat:team:state').then(apply, (e) => setErr(cleanError(e)))
    }
    return (
      <View labelId="f-team-title" title="Equipo" onClose={close} className="f-team-view" flush>
        <div className="f-team-drawer">
          {tarde ? (
            <div className="f-team-pad">
              <ErrorState size="md" title="No se pudo leer el equipo" cause={err ?? undefined} onRetry={reintentar} />
            </div>
          ) : (
            <div className="f-team-pad">
              <Skeleton rows={5} label="Cargando…" />
            </div>
          )}
        </div>
      </View>
    )
  }

  const ghRunning = snap.githubRunning || busy === 'gh'
  const ticketsRunning = snap.tickets.running || busy === 'tickets'
  const { active, idle, conteos, mostrarFiltros, nadiePendiente } = repartirEquipo(snap.people, filtro)
  const alternar = (f: FiltroEquipo): void => setFiltro((cur) => (cur === f ? 'todas' : f))
  const repoErrors = Object.entries(snap.github.errors)
  const sinRepos = !ghRunning && Boolean(snap.github.fetchedAt) && !snap.github.repos.length && !snap.github.fatal

  const ticketRow = (t: TeamTicket, asignable = false): React.JSX.Element => {
    const ws = espacioDe(t)
    const noAsignable = asignarmeWhy()
    const E = ESTADO_CLS[t.categoria]
    return (
      <li key={t.id} className="f-team-row">
        <button
          type="button"
          className="f-team-rowbtn"
          onClick={() => clickTicket(t)}
          aria-expanded={ws ? undefined : starting === t.id}
          title={ws ? `Abrir el espacio ${ws.name}` : `No hay espacio para ${t.id}: tocá para empezarlo`}
        >
          <span className={`f-team-chip ${E}`}>
            {t.categoria === 'bloqueado' ? <Prohibit size={11} weight="bold" aria-hidden="true" /> : <TicketIcon size={11} />}
            {t.estadoNombre}
          </span>
          <span className="mono f-team-id">{t.id}</span>
          <span className="f-team-title">{t.titulo}</span>
          {ws && (
            <span className="f-team-has">
              <ArrowSquareOut size={12} aria-hidden="true" /> espacio
            </span>
          )}
        </button>
        {asignable && (
          <Button
            look="classic"
            size="sm"
            disabled={Boolean(noAsignable) || Boolean(busy)}
            title={noAsignable ?? `Asignarte ${t.id} en ${n}`}
            onClick={() => void asignarme(t)}
          >
            {busy === `tomar:${t.id}` ? <SpinnerIcon size={14} className="spin" /> : null}
            Asignármelo
          </Button>
        )}
        {t.url && /^https?:\/\//.test(t.url) && (
          <a className="icon-btn f-team-ext" href={t.url} target="_blank" rel="noreferrer" aria-label={`Abrir ${t.id} en ${n}`} title={`Abrir en ${n}`}>
            <ArrowSquareOut size={14} aria-hidden="true" />
          </a>
        )}
        {starting === t.id && (
          <div className="f-team-start" role="group" aria-label={`Empezar ${t.id}`}>
            <span>
              Crea el espacio <b className="mono">{t.id}</b> y arranca Claude ahí.
            </span>
            <Button look="classic" size="sm" variant="primary" autoFocus disabled={Boolean(busy)} onClick={() => void start(t.id)}>
              {busy === `start:${t.id}` ? <SpinnerIcon size={14} className="spin" /> : <PlayIcon size={14} />}
              Empezar
            </Button>
            <Button look="classic" size="sm" variant="ghost" onClick={() => setStarting(null)}>
              Cancelar
            </Button>
          </div>
        )}
      </li>
    )
  }

  const prRow = (p: TeamPr): React.JSX.Element => {
    return (
      <li key={p.url} className="f-team-row">
        <button type="button" className="f-team-rowbtn" onClick={() => openPr(p)} title={`Abrir en GitHub: ${p.url}`}>
          <PrChips estado={{ ci: p.ci, review: p.review, isDraft: p.isDraft, conflicto: false, failing: p.failing ?? [] }} />
          <span className="f-team-title">{p.title}</span>
          <span className="mono f-team-repo">
            {p.repo.split('/')[1]}#{p.number}
          </span>
          {(p.createdAt ?? p.updatedAt) && (
            <span
              className="f-team-age"
              title={`${p.createdAt ? `Abierto ${timeAgo(p.createdAt)}` : ''}${p.updatedAt ? ` · actualizado ${timeAgo(p.updatedAt)}` : ''}`}
            >
              {age((p.createdAt ?? p.updatedAt)!)}
            </span>
          )}
        </button>
      </li>
    )
  }

  /** «Pedir review» sobre uno de mis PRs abiertos: a la persona de esta tarjeta. Solo si tiene un login válido que no soy yo. */
  const reviewMenu = (p: Person): React.JSX.Element | null => {
    const login = p.isBot ? null : loginAjeno(p.logins, prs?.login ?? null)
    if (!login) return null
    const mios = misPrs(prs)
    return (
      <Menu
        aria-label={`Pedirle review a @${login}`}
        align="end"
        trigger={(m) => (
          <Button {...m} look="classic" size="sm" variant="ghost" disabled={Boolean(busy)} title={prsErr ? `No pude leer tus PRs: ${prsErr}` : mios.length ? `Pedirle review a @${login} sobre uno de tus PRs` : 'No tenés PRs abiertos'}>
            Pedir review
          </Button>
        )}
        items={
          mios.length
            ? mios.map((pr) => ({ id: `${pr.repo}#${pr.number}`, label: `${pr.repo.split('/')[1]}#${pr.number} · ${pr.title}`, onSelect: () => void pedirReview(login, pr) }))
            : [{ id: 'ninguno', label: 'No tenés PRs abiertos', disabled: true, onSelect: () => undefined }]
        }
      />
    )
  }

  /** El chat se abre en el directo con esta persona. Sin sesión de chat no hay botón. */
  const dmButton = (p: Person): React.JSX.Element | null => {
    const login = chatMe === null || p.isBot ? null : loginAjeno(p.logins, chatMe)
    if (!login) return null
    const escribirle = async (): Promise<void> => {
      const ok = await run(`dm:${p.key}`, () => openDmWithLogin(login).then(() => true))
      if (ok) close()
    }
    return (
      <Button look="classic" size="sm" variant="ghost" disabled={Boolean(busy)} title={`Escribirle a @${login} en el chat`} onClick={() => void escribirle()}>
        {busy === `dm:${p.key}` ? <SpinnerIcon size={14} className="spin" /> : <ChatIcon size={14} />}
        Escribirle
      </Button>
    )
  }

  const card = (p: Person): React.JSX.Element => (
    <article key={p.key} className="f-team-card" aria-labelledby={`f-team-n-${p.key}`}>
      <header className="f-team-card-head">
        <span className="f-team-avatar" style={{ background: personColor(p.key) }} aria-hidden="true">
          {p.isBot ? <Robot size={14} weight="bold" /> : initials(p.nombre)}
        </span>
        <div className="f-team-who">
          <h3 id={`f-team-n-${p.key}`}>{p.nombre}</h3>
          <p className="f-team-sub">
            {p.logins.map((l) => `@${l}`).join(' · ')}
            {p.logins.length ? ' · ' : ''}
            {p.enConector ? (p.matchedBy === 'manual' ? `${n} (vinculado a mano)` : n) : p.isBot ? 'bot' : 'solo GitHub'}
          </p>
        </div>
        <span className="f-team-counts" aria-label={`${p.tickets.length} tickets activos, ${p.prs.length} PRs abiertos`}>
          <TicketIcon size={12} /> {p.tickets.length}
          <PullRequestIcon size={12} /> {p.prs.length}
        </span>
        {dmButton(p)}
        {reviewMenu(p)}
      </header>
      <p className="f-team-doing">{actividad(p)}</p>
      {p.tickets.length > 0 && (
        <section>
          <h4 className="f-team-h4">Trabajando en</h4>
          <ul className="f-team-list">{p.tickets.map((t) => ticketRow(t))}</ul>
        </section>
      )}
      {p.prs.length > 0 && (
        <section>
          <h4 className="f-team-h4">PRs abiertos</h4>
          <ul className="f-team-list">{p.prs.map(prRow)}</ul>
        </section>
      )}
      {!p.tickets.length && !p.prs.length && (
        <p className="hint f-team-none">
          {p.idConector && snap.tickets.filtro?.sinTraer.includes(p.idConector)
            ? `Todavía no se trajeron sus tickets: tocá «Traer de ${n}».`
            : 'Sin tickets activos ni PRs abiertos.'}
        </p>
      )}
    </article>
  )

  return (
    <View
      labelId="f-team-title"
      title="Equipo"
      onClose={close}
      className="f-team-view"
      flush
      actions={
        <>
          <span className="f-team-meta" aria-live="polite">
            {ghRunning ? (
              <>
                <SpinnerIcon size={12} className="spin" /> Leyendo GitHub…
              </>
            ) : snap.github.fetchedAt ? (
              `GitHub ${timeAgo(snap.github.fetchedAt)} · ${snap.github.repos.length} ${snap.github.repos.length === 1 ? 'repo' : 'repos'}`
            ) : (
              'GitHub sin leer'
            )}
            {conector && ' · '}
            {conector &&
              (ticketsRunning ? (
                <>
                  <SpinnerIcon size={12} className="spin" /> Consultando {n}…{conector.via === 'mcp' ? (snap.tickets.filtro ? ' (puede tardar hasta 5 min)' : ' (hasta 3 min)') : ''}
                </>
              ) : snap.tickets.fetchedAt ? (
                `${n} ${timeAgo(snap.tickets.fetchedAt)}${snap.tickets.fetchedBy ? ` con ${accLabel(snap.tickets.fetchedBy)}` : ''}${snap.tickets.lastRun?.tokens ? ` (~${fmtTok(snap.tickets.lastRun.tokens)} tokens)` : ''}`
              ) : (
                `${n} sin consultar`
              ))}
          </span>
          <div className="f-team-actions">
            <Button look="classic" size="sm" disabled={ghRunning} onClick={() => void refreshGithub()} title="Vuelve a leer los PRs abiertos con gh (no usa tokens)">
              <RefreshIcon size={14} className={ghRunning ? 'spin' : undefined} /> Actualizar
            </Button>
            {conector &&
              (ticketsRunning ? (
                <Button look="classic" size="sm" onClick={() => void ui.invoke('feat:tickets:cancel')}>
                  <CloseIcon size={14} /> Cancelar
                </Button>
              ) : (
                <Button
                  type="button"
                  look="classic"
                  size="sm"
                  onClick={pedirTraer}
                  title={conector.via === 'mcp' ? 'Usa tokens de la cuenta de Tickets' : 'Lee con GitHub CLI (no usa tokens)'}
                >
                  <TicketIcon size={14} /> Traer de {n}
                  {conector.via === 'mcp' && <span className="f-team-subbtn">usa tokens</span>}
                </Button>
              ))}
            {conector && (
              <Button look="classic" size="sm" variant="ghost" aria-expanded={panel === 'link'} onClick={() => setPanel(panel === 'link' ? 'none' : 'link')}>
                <LinkSimple size={14} aria-hidden="true" /> Vincular
              </Button>
            )}
          </div>
        </>
      }
    >
      <div className="f-team-drawer">
        {confirmar && conector?.via === 'mcp' && (
          <div className="f-team-bar f-team-confirm" role="alertdialog" aria-label={`Confirmar consulta a ${n}`}>
            <WarningIcon size={16} className="f-team-warn" />
            <span>
              Para leer {n} se abre Claude sin ventana con la cuenta de Tickets (modelo {snap.tickets.model}) y usa tokens de esa cuenta. {snap.tickets.filtro
                ? `Trae los tuyos${snap.tickets.filtro.personasElegidas ? ` y los de ${snap.tickets.filtro.personasElegidas === 1 ? 'la persona' : `las ${snap.tickets.filtro.personasElegidas} personas`} que elegiste en Tickets` : ''}; acá se ven los que están en curso, en revisión y bloqueados. Solo lee: no cambia nada en ${n}.`
                : `Trae los tickets de todo el equipo; acá se ven los que están en curso, en revisión y bloqueados. Solo lee: no cambia nada en ${n}.`}
            </span>
            <label className="check">
              <input type="checkbox" onChange={(e) => noPreguntar(e.target.checked)} />
              No volver a preguntar (también en Tickets)
            </label>
            <Button look="classic" size="sm" variant="primary" autoFocus onClick={() => void traer()}>
              Consultar
            </Button>
            <Button look="classic" size="sm" variant="ghost" onClick={() => setConfirmar(false)}>
              Cancelar
            </Button>
          </div>
        )}

        {panel === 'link' && conector && <LinkPanel snap={snap} n={n} apply={apply} onError={setErr} />}

        <div className="f-team-body">
          {err && (
            <p className="form-error f-team-msg" role="alert">
              {err}
            </p>
          )}
          {snap.github.fatal && !ghRunning && (
            <p className="form-error f-team-msg" role="alert">
              <WarningIcon size={14} /> {snap.github.fatal}
            </p>
          )}
          {snap.aviso && (
            <p className="form-error f-team-msg" role="alert">
              <WarningIcon size={14} /> {snap.aviso}
            </p>
          )}
          {snap.tickets.lastError && !ticketsRunning && (
            <p className="form-error f-team-msg" role="alert">
              {conector ? `${n}: ` : ''}
              {snap.tickets.lastError}
            </p>
          )}
          {!conector && !snap.tickets.lastError && snap.veniaDeGruv && (
            <p className="hint f-team-msg">Equipo usaba Gruv: elegí Gruv como conector en los ajustes de Tickets para volver a ver los tickets.</p>
          )}
          {info && !err && (
            <p className="f-team-msg f-team-ok" role="status">
              {info}
            </p>
          )}

          {conector && snap.tickets.filtro && (
            <p className="hint f-team-msg f-team-filtro">
              Tickets de {n}: los tuyos
              {snap.tickets.filtro.personasElegidas > 0 &&
                ` y los de ${snap.tickets.filtro.personasElegidas === 1 ? '1 persona elegida' : `${snap.tickets.filtro.personasElegidas} personas elegidas`}`}
              {snap.tickets.filtro.incluirSinAsignar && ', más los sin asignar'}. Se ve todo lo que tienen en curso, en revisión o bloqueado, sin importar cuándo se creó.{' '}
              <Button look="classic" size="sm" variant="ghost" onClick={elegirPersonas}>
                Elegir personas
              </Button>
            </p>
          )}

          <div className="f-team-summary" role="list" aria-label="Resumen del equipo">
            <Stat
              n={snap.summary.ciFailing}
              label={snap.summary.ciFailing === 1 ? 'PR con CI fallando' : 'PRs con CI fallando'}
              Icon={XCircle}
              tone="bad"
              pressed={filtro === 'ci'}
              onToggle={() => alternar('ci')}
            />
            <Stat
              n={snap.summary.waitingReview}
              label={snap.summary.waitingReview === 1 ? 'PR esperando revisión' : 'PRs esperando revisión'}
              Icon={CircleDashed}
              tone="warn"
              pressed={filtro === 'review'}
              onToggle={() => alternar('review')}
            />
            {conector && <Stat n={snap.summary.blocked} label={snap.summary.blocked === 1 ? 'ticket bloqueado' : 'tickets bloqueados'} Icon={Prohibit} tone="bad" />}
            <p className="f-team-tot hint">
              {snap.summary.prs} PRs abiertos
              {conector && ` · ${snap.tickets.fetchedAt ? `${snap.summary.tickets} tickets activos` : `tickets: tocá «Traer de ${n}»`}`}
            </p>
          </div>

          {mostrarFiltros && (
            <div className="f-team-filtros" role="radiogroup" aria-label="Qué personas ver">
              {FILTROS.map((f) => (
                <button key={f.id} type="button" role="radio" aria-checked={filtro === f.id} onClick={() => setFiltro(f.id)}>
                  {f.nombre} <span className="f-team-filtro-n">{conteos[f.id]}</span>
                </button>
              ))}
            </div>
          )}

          {sinRepos && (
            <EmptyState
              icon={<TeamIcon size={24} />}
              title="No hay PRs para mostrar"
              description="Ningún espacio tiene un repo con remoto de GitHub (origin). Creá un espacio en una carpeta con remoto de GitHub."
              action={
                <Button variant="primary" onClick={() => ui.openNewWorkspace('normal')}>
                  Nuevo espacio
                </Button>
              }
            />
          )}
          {repoErrors.length > 0 && (
            <details className="f-team-repoerr">
              <summary>
                <WarningIcon size={14} /> {repoErrors.length} {repoErrors.length === 1 ? 'repo no se pudo leer' : 'repos no se pudieron leer'}
              </summary>
              <ul>
                {repoErrors.map(([repo, msg]) => (
                  <li key={repo}>
                    <span className="mono">{repo}</span>: {msg}
                  </li>
                ))}
              </ul>
            </details>
          )}

          <div className="f-team-grid">
            {active.map(card)}
            {idle.map(card)}
          </div>
          {nadiePendiente && (
            <EmptyState
              icon={<TeamIcon size={24} />}
              title="Nadie tiene esto pendiente"
              action={<Button onClick={() => setFiltro('todas')}>Ver todas</Button>}
            />
          )}
          {filtro === 'todas' && snap.unassigned.length > 0 && (
            <section className="f-team-unassigned" aria-labelledby="f-team-n-unassigned">
              <h2 id="f-team-n-unassigned" className="f-team-h2">
                Sin asignar <span className="f-team-filtro-n">{snap.unassigned.length}</span>
              </h2>
              <p className="f-team-sub">Tickets activos sin responsable en {n}</p>
              <ul className="f-team-list">{snap.unassigned.map((t) => ticketRow(t, true))}</ul>
            </section>
          )}
          {!snap.people.length && !ghRunning && !sinRepos && (
            <EmptyState
              icon={<TeamIcon size={24} />}
              title="Todavía no hay nadie para mostrar"
              description={`Actualizá para leer los PRs abiertos de los repos de tus espacios.${conector ? ` Después «Traer de ${n}» muestra en qué ticket anda cada uno.` : ' Con un conector de tickets ves también en qué ticket anda cada uno.'}`}
              action={
                <Button variant="primary" onClick={() => void refreshGithub()} disabled={ghRunning}>
                  Actualizar
                </Button>
              }
            />
          )}
        </div>
      </div>
    </View>
  )
}

function Stat({
  n,
  label,
  Icon,
  tone,
  pressed,
  onToggle
}: {
  n: number
  label: string
  Icon: typeof XCircle
  tone: 'bad' | 'warn'
  pressed?: boolean
  onToggle?: () => void
}): React.JSX.Element {
  const cls = `f-team-stat ${n ? tone : 'zero'}`
  const body = (
    <>
      <Icon size={16} weight="bold" aria-hidden="true" />
      <b>{n}</b>
      <span>{label}</span>
    </>
  )
  return (
    <div role="listitem">
      {onToggle ? (
        <button type="button" className={cls} aria-pressed={pressed} onClick={onToggle}>
          {body}
        </button>
      ) : (
        <div className={cls}>{body}</div>
      )}
    </div>
  )
}

function LinkPanel({ snap, n, apply, onError }: { snap: TeamSnapshot; n: string; apply: (s: unknown) => void; onError: (m: string) => void }): React.JSX.Element {
  const ui = useUi()
  const autoOf = (login: string): string | undefined =>
    snap.people.find((p) => p.enConector && p.matchedBy === 'auto' && p.logins.some((l) => l.toLowerCase() === login.toLowerCase()))?.nombre
  return (
    <div className="f-team-bar f-team-link" role="region" aria-label={`Vincular GitHub con ${n}`}>
      <p className="hint">
        Quién es quién: cada login de GitHub con su persona de {n}. «Automático» cruza por nombre cuando hay un solo parecido.
        {!snap.personasConector.length && ` Traé los tickets de ${n} para tener personas con quién vincular.`}
      </p>
      {snap.authors.length === 0 ? (
        <p className="hint">Todavía no hay autores de PRs.</p>
      ) : (
        <ul className="f-team-links">
          {snap.authors.map((a) => {
            const val = snap.mapping[a.login.toLowerCase()] ?? ''
            const auto = autoOf(a.login)
            return (
              <li key={a.login}>
                <span className="mono">@{a.login}</span>
                {a.name && <span className="f-team-sub">{a.name}</span>}
                <Select
                  size="sm"
                  className="f-team-select"
                  disabled={Boolean(snap.aviso)}
                  aria-label={`Persona de ${n} para @${a.login}`}
                  value={val}
                  onChange={(e) => ui.invoke('feat:team:setMapping', a.login, e.target.value || null).then(apply, (er) => onError(cleanError(er)))}
                >
                  <option value="">Automático{auto ? ` (${auto})` : ' (sin pareja)'}</option>
                  <option value={NADIE}>No es de {n}</option>
                  {snap.personasConector.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.nombre}
                    </option>
                  ))}
                  {val && val !== NADIE && !snap.personasConector.some((p) => p.key === val) && <option value={val}>(persona que {n} ya no trajo)</option>}
                </Select>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
