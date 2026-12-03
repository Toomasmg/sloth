import { useEffect, useState, type ReactNode } from 'react'
import { useUi } from '../host'
import { BranchIcon, PlusIcon, PullRequestIcon } from '../../icons/SlothIcons'
import { Button } from '../../ui'
import type { RepoPrs } from '../../../../shared/prs'
import { esRamaLarga, estadoPr, resumenRamas } from '../worktrees/resumen-ramas'
import { ArrowDownGlyph, ArrowUpGlyph, CheckGlyph, SpinGlyph, WarnGlyph } from './glyphs'
import { prDeRama } from './pr-rama'
import { RAMAS_DE_A } from './ramas-filtro'
import { KIND, errText, plural, relTime, type BranchesRes, type GitShared, type LocalBranch, type LogEntry, type RemoteBranch, type StatusRes, type SyncRes } from './util'

type Ver = 'todas' | 'pr' | 'mergeadas'

const ARCHIVOS_A_LA_VISTA = 8
const COMMITS_A_LA_VISTA = 6

interface Props {
  g: GitShared
  st: StatusRes
  sync: SyncRes | null
  branches: BranchesRes | null
  mergeListas: boolean
  rev: number
  /** El repo del espacio en el snapshot de PRs; null = sin dato. */
  repos: RepoPrs[] | null
  ver: Ver
  onVer: (v: Ver) => void
  filtradas: LocalBranch[]
  remotas: RemoteBranch[]
  hayRemotas: boolean
  hayMergeadas: boolean
  faltan: number
  onMas: () => void
  q: string
  busy: string
  avisos: ReactNode
  buscador: ReactNode
  formNueva: ReactNode
  onNueva: () => void
  onLimpiar: () => void
  tituloLimpiar: string
  tituloMergeadas: string
  onCambiar: (nombre: string, remota: boolean) => void
  onTraer: () => void
  onSubir: () => void
  onCrearPr?: () => void
  onVerCambios: () => void
}

const hace = (ms: number): string => (ms ? relTime(new Date(ms).toISOString()) : '')

const autorYFecha = (b: { author: string; date: number }): string[] => [b.author, hace(b.date)].filter(Boolean)

/** Pestaña «Ramas» de la página: la rama actual, el resumen, las listas y lo que hay sin guardar. */
export function RamasPagina(p: Props): React.JSX.Element {
  const { g, st, sync, branches, repos, busy } = p
  const locales = branches?.local ?? []
  const actual = st.branch ?? null
  const ultimo = locales.find((b) => b.current)?.subject
  const resumen = resumenRamas(locales, repos)
  const mergeadas = p.mergeListas ? resumen.mergeadas : null
  const bsy = busy !== ''

  const cifras: { n: number | null; texto: string; tono: string; icono: ReactNode; ayuda: string }[] = [
    { n: branches ? resumen.conPr : null, texto: 'Con PR abierto', tono: 'info', icono: <PullRequestIcon size={16} />, ayuda: 'Ramas locales con un PR abierto, según el último dato de GitHub' },
    { n: branches ? resumen.prError : null, texto: 'PR con error', tono: 'err', icono: <WarnGlyph size={16} />, ayuda: 'Ramas locales cuyo PR tiene checks fallando' },
    { n: branches ? resumen.porBajar : null, texto: 'Ramas por actualizar', tono: 'warn', icono: <ArrowDownGlyph />, ayuda: 'Ramas locales con commits por traer, según lo último que se leyó de origin' },
    { n: mergeadas, texto: 'Mergeadas para limpiar', tono: 'ok', icono: <CheckGlyph size={16} />, ayuda: p.tituloMergeadas }
  ]
  const filtros: { id: Ver; texto: string; n: number | null; ayuda?: string; apagado?: boolean }[] = [
    { id: 'todas', texto: 'Todas', n: locales.length },
    { id: 'pr', texto: 'Con PR', n: resumen.conPr, apagado: !repos, ayuda: repos ? undefined : 'No hay datos de PRs de este repo' },
    { id: 'mergeadas', texto: 'Mergeadas', n: mergeadas, apagado: !p.hayMergeadas, ayuda: p.tituloMergeadas }
  ]

  return (
    <div className="g-pg">
      {p.avisos}

      <section aria-label="Rama actual" className="g-pg-card g-pg-actual">
        <span className="g-pg-ico ok" aria-hidden="true">
          <BranchIcon size={20} />
        </span>
        <div className="g-pg-actual-body">
          <h2 className="g-pg-rot">Rama actual</h2>
          <div className="g-pg-actual-nombre mono">{actual ?? 'HEAD separado'}</div>
          <div className="g-card-s">
            {!actual ? 'Cambiá a una rama para subir, traer o abrir un PR.' : ultimo ? <>Último commit: <span className="g-pg-fuerte">{ultimo}</span></> : null}
          </div>
        </div>
        {actual && sync && (
          <>
            <span className="g-pg-tag ok">
              <ArrowUpGlyph />
              {sync.ahead} por subir
            </span>
            {sync.upstream ? (
              <span className="g-pg-tag warn">
                <ArrowDownGlyph />
                {sync.behind} por traer
              </span>
            ) : (
              <span className="g-pg-tag">Todavía no está en origin</span>
            )}
          </>
        )}
        <div className="g-pg-actions">
          <Button look="git" onClick={p.onTraer} disabled={bsy || !actual}>
            {busy === 'pull' ? <SpinGlyph /> : null}
            Traer
          </Button>
          <Button look="git" variant="primary" onClick={p.onSubir} disabled={bsy || !actual}>
            {busy === 'push' ? <SpinGlyph /> : null}
            Subir cambios
          </Button>
          <Button look="git" onClick={p.onCrearPr} disabled={bsy || !actual}>
            Crear PR
          </Button>
        </div>
      </section>

      <div className="g-pg-cifras" role="group" aria-label="Resumen de ramas">
        {cifras.map((c) => (
          <div key={c.texto} className="g-pg-card g-pg-cifra" title={c.ayuda}>
            <span className={`g-pg-ico ${c.tono}`} aria-hidden="true">
              {c.icono}
            </span>
            <span>
              <span className={`g-pg-n mono ${c.tono === 'err' && c.n ? 'err' : ''}`}>{c.n ?? '—'}</span>
              <span className="g-card-s">{c.texto}</span>
            </span>
          </div>
        ))}
      </div>

      <div className="g-pg-cols">
        <div className="g-pg-col">
          <section aria-labelledby="g-pg-loc" className="g-pg-sec">
            <div className="g-pg-barra">
              <div className="g-seg" role="group" aria-label="Qué ramas ver">
                {filtros.map((f) => (
                  <button key={f.id} type="button" aria-pressed={p.ver === f.id} onClick={() => p.onVer(f.id)} disabled={f.apagado} title={f.ayuda}>
                    {f.texto} <span className="mono">{f.n ?? '—'}</span>
                  </button>
                ))}
              </div>
              <div className="g-pg-actions">
                <Button look="git" onClick={p.onLimpiar} title={p.tituloLimpiar}>
                  Limpiar mergeadas
                </Button>
                <Button look="git" variant="primary" onClick={p.onNueva} aria-expanded={p.formNueva !== null}>
                  <PlusIcon size={14} /> Nueva rama
                </Button>
              </div>
            </div>
            {p.formNueva}
            {p.buscador}
            <h2 id="g-pg-loc" className="g-pg-rot">
              Ramas locales
            </h2>
            {p.filtradas.length > 0 ? (
              <ul className="g-pg-card g-pg-lista">
                {p.filtradas.map((b) => {
                  const pr = repos ? prDeRama(repos, b.name) : null
                  const estado = pr ? estadoPr(pr) : null
                  const detalle = [...(esRamaLarga(b.name) ? ['protegida'] : []), ...autorYFecha(b)]
                  return (
                    <li key={b.name} className="g-pg-fila">
                      <div className="g-trow-body" title={b.subject}>
                        <div className="g-trow-name mono">{b.name}</div>
                        <div className="g-trow-sub">{detalle.join(' · ')}</div>
                      </div>
                      {pr && estado && <span className={`g-pg-tag ${estado.tono}`}>#{pr.number} · {estado.texto}</span>}
                      {b.merged && <span className="g-pg-tag">mergeada</span>}
                      {b.upstream && !b.gone ? (
                        <span className="g-pg-dif mono" title={`${b.ahead} por subir y ${b.behind} por traer contra ${b.upstream}`}>
                          ↑{b.ahead} ↓{b.behind}
                        </span>
                      ) : (
                        <span className="g-pg-dif">{b.gone ? 'borrada en origin' : 'sin remoto'}</span>
                      )}
                      {b.current ? (
                        <span className="g-pg-tag ok">Actual</span>
                      ) : (
                        <Button look="git" onClick={() => p.onCambiar(b.name, false)} aria-label={`Cambiar a ${b.name}`} disabled={bsy}>
                          Cambiar a
                        </Button>
                      )}
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="g-pg-card g-pg-vacio">{!branches ? 'Leyendo las ramas…' : p.q.trim() ? `Ninguna rama local coincide con «${p.q.trim()}».` : 'No hay ramas para mostrar con este filtro.'}</p>
            )}
          </section>

          {p.hayRemotas && (
            <section aria-labelledby="g-pg-rem" className="g-pg-sec">
              <h2 id="g-pg-rem" className="g-pg-rot">
                Solo en el remoto · origin
              </h2>
              {p.remotas.length > 0 ? (
                <ul className="g-pg-card g-pg-lista">
                  {p.remotas.map((r) => {
                    const pr = repos ? prDeRama(repos, r.name) : null
                    const estado = pr ? estadoPr(pr) : null
                    return (
                      <li key={r.name} className="g-pg-fila">
                        <div className="g-trow-body" title={r.subject}>
                          <div className="g-trow-name mono">origin/{r.name}</div>
                          <div className="g-trow-sub">{autorYFecha(r).join(' · ')}</div>
                        </div>
                        {pr && estado && <span className={`g-pg-tag ${estado.tono}`}>#{pr.number} · {estado.texto}</span>}
                        {r.merged && <span className="g-pg-tag">mergeada</span>}
                        <Button look="git" onClick={() => p.onCambiar(r.name, true)} aria-label={`Traer y cambiar a origin/${r.name}`} disabled={bsy}>
                          Traer y cambiar
                        </Button>
                      </li>
                    )
                  })}
                  {p.faltan > 0 && (
                    <li className="g-pg-fila">
                      <Button look="git" variant="ghost" onClick={p.onMas}>
                        Mostrar {Math.min(p.faltan, RAMAS_DE_A)} más (quedan {p.faltan})
                      </Button>
                    </li>
                  )}
                </ul>
              ) : (
                <p className="g-pg-card g-pg-vacio">{p.q.trim() ? `Ninguna rama remota coincide con «${p.q.trim()}».` : 'Ninguna rama remota entra en este filtro.'}</p>
              )}
            </section>
          )}
        </div>

        <div className="g-pg-lado">
          <aside aria-label="Cambios sin guardar" className="g-pg-card g-pg-caja">
            <div className="g-pg-barra">
              <h2 className="g-pg-rot">Sin guardar</h2>
              <span className="g-card-s mono">{plural(st.files.length, 'archivo', 'archivos')}</span>
            </div>
            {st.files.length === 0 && <p className="g-card-s">No hay cambios sin guardar.</p>}
            <ul className="g-pg-archivos mono">
              {st.files.slice(0, ARCHIVOS_A_LA_VISTA).map((f) => (
                <li key={f.path} title={`${KIND[f.code].label}: ${f.path}`}>
                  <span className={`g-kind g-kind-${KIND[f.code].cls}`}>{KIND[f.code].letter}</span>
                  <span className="g-path">{f.path}</span>
                </li>
              ))}
            </ul>
            {st.files.length > ARCHIVOS_A_LA_VISTA && <p className="g-card-s">y {st.files.length - ARCHIVOS_A_LA_VISTA} más</p>}
            {st.files.length > 0 && (
              <Button look="git" onClick={p.onVerCambios}>
                Ver los cambios
              </Button>
            )}
          </aside>
          <CommitsRama wsId={g.wsId} rev={p.rev} rama={actual ?? 'HEAD separado'} />
        </div>
      </div>
    </div>
  )
}

function CommitsRama({ wsId, rev, rama }: { wsId: string; rev: number; rama: string }): React.JSX.Element {
  const ui = useUi()
  const [log, setLog] = useState<LogEntry[] | null>(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    let vigente = true
    ui.invoke<LogEntry[]>('feat:git:log', wsId).then(
      (l) => {
        if (!vigente) return
        setLog(l)
        setErr('')
      },
      (e) => vigente && setErr(errText(e))
    )
    return () => {
      vigente = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wsId, rev])

  return (
    <aside aria-label="Commits de la rama actual" className="g-pg-card g-pg-caja">
      <h2 className="g-pg-rot">
        Commits de <span className="mono g-pg-rama">{rama}</span>
      </h2>
      {err && (
        <p role="alert" className="form-error">
          {err}
        </p>
      )}
      {!log && !err && <p className="g-card-s">Leyendo los commits…</p>}
      {log?.length === 0 && <p className="g-card-s">Todavía no hay commits en esta rama.</p>}
      <ul className="g-pg-commits">
        {log?.slice(0, COMMITS_A_LA_VISTA).map((c) => (
          <li key={c.hash}>
            <span className="g-hash mono">{c.short}</span>
            <span className="g-pg-commit-t" title={c.title}>
              {c.title}
            </span>
            <span className="g-card-s">
              {c.author} · {relTime(c.date)}
            </span>
          </li>
        ))}
      </ul>
    </aside>
  )
}
