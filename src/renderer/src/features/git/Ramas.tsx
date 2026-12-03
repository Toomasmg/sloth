import { useEffect, useMemo, useRef, useState } from 'react'
import { useUi } from '../host'
import { BranchIcon, SearchIcon } from '../../icons/SlothIcons'
import { ArrowDownGlyph, ArrowUpGlyph, CheckGlyph, SpinGlyph } from './glyphs'
import { errText, plural, type BranchesRes, type GitShared, type StashRes, type StatusRes, type SyncRes } from './util'
import { Button, Select } from '../../ui'
import { filtrarRamas, RAMAS_DE_A, soloConPr, soloMergeadas, UMBRAL_BUSCADOR } from './ramas-filtro'
import { openRamas } from '../worktrees/store'
import { reposDelEspacio } from '../worktrees/resumen-ramas'
import { RamasPagina } from './RamasPagina'
import { traerRama } from './useGit'
import type { PrsSnapshot } from '../../../../shared/prs'

interface Props {
  g: GitShared
  st: StatusRes
  sync: SyncRes | null
  stash: StashRes | null
  branches: BranchesRes | null
  onGoCambios: () => void
  /** El cajón es una columna; la página «Ramas» reparte las mismas operaciones en dos. */
  disposicion?: 'cajon' | 'pagina'
  /** La página comparte el «ocupado» con el botón de traer de su cabecera. */
  ocupacion?: [string, (v: string) => void]
  onLimpiar?: () => void
  onCrearPr?: () => void
  mergeListas?: boolean
  rev?: number
}

/** Pestaña Ramas: subir/traer, cambiar (con stash si hay cambios), locales, remotas y rama nueva. */
export function Ramas({ g, st, sync, stash, branches, onGoCambios, disposicion = 'cajon', ocupacion, onLimpiar, onCrearPr, mergeListas = false, rev = 0 }: Props): React.JSX.Element {
  const ui = useUi()
  const cur = st.branch ?? 'HEAD separado'
  const curName = st.branch ?? null
  const nFiles = st.files.length
  const [ask, setAsk] = useState<{ name: string; remote: boolean } | null>(null)
  const [askErr, setAskErr] = useState('')
  const propia = useState('')
  const [busy, setBusy] = ocupacion ?? propia
  const [creando, setCreando] = useState(false)
  const avisoRef = useRef<HTMLDivElement>(null)
  const [newName, setNewName] = useState('')
  const [base, setBase] = useState(curName ?? '')
  const [brErr, setBrErr] = useState('')
  const [q, setQ] = useState('')
  const [cuantas, setCuantas] = useState(RAMAS_DE_A)
  const [ver, setVer] = useState<'todas' | 'pr' | 'mergeadas'>('todas')
  const [prs, setPrs] = useState<PrsSnapshot | null>(null)
  const uiRef = useRef(ui)
  uiRef.current = ui

  // En la página la lista es larga: el aviso de «tenés cambios» puede quedar fuera de la vista.
  useEffect(() => {
    if (ask) avisoRef.current?.scrollIntoView({ block: 'nearest' })
  }, [ask])

  useEffect(() => {
    const { invoke, on } = uiRef.current
    const off = on('feat:prs:updated', (s: PrsSnapshot) => setPrs(s))
    invoke<PrsSnapshot>('feat:prs:list').then(setPrs, () => setPrs(null))
    return off
  }, [])

  const ahead = sync?.ahead ?? 0
  const behind = sync?.behind ?? 0
  const upstream = sync?.upstream ?? null
  const locals = branches?.local ?? []
  const enPagina = disposicion === 'pagina'
  const ws = ui.workspaces.find((w) => w.id === g.wsId)
  const repos = reposDelEspacio(prs, ws)
  const entraEnLocales = (b: { current: boolean }): boolean => enPagina || !b.current
  const entraEnRemotas = (b: { hasLocal: boolean }): boolean => !enPagina || !b.hasLocal
  const todasLasOtras = locals.filter(entraEnLocales)
  const todasLasRemotas = (branches?.remote ?? []).filter(entraEnRemotas)
  const conBuscador = todasLasOtras.length + todasLasRemotas.length > UMBRAL_BUSCADOR
  const conPr = repos !== null
  const soloPr = ver === 'pr' && conPr
  const hayMergeadas = todasLasOtras.some((b) => b.merged) || todasLasRemotas.some((b) => b.merged)
  const mergeadas = ver === 'mergeadas' && hayMergeadas
  const others = useMemo(() => {
    const l = filtrarRamas((branches?.local ?? []).filter(entraEnLocales), q)
    if (mergeadas) return soloMergeadas(l)
    return soloPr && repos ? soloConPr(l, repos) : l
  }, [branches, q, soloPr, mergeadas, prs, ws, enPagina])
  const remotasFiltradas = useMemo(() => {
    const l = filtrarRamas((branches?.remote ?? []).filter(entraEnRemotas), q)
    if (mergeadas) return soloMergeadas(l)
    return soloPr && repos ? soloConPr(l, repos) : l
  }, [branches, q, soloPr, mergeadas, prs, ws, enPagina])
  const remotes = remotasFiltradas.slice(0, cuantas)
  const faltan = remotasFiltradas.length - remotes.length
  const buscar = (v: string): void => {
    setQ(v)
    setCuantas(RAMAS_DE_A)
  }
  const syncTxt = `${plural(ahead, 'commit por subir', 'commits por subir')} · ${behind} por bajar`

  /** Corre una acción: marca ocupado; el error va al banner del panel. */
  const act = async (key: string, fn: () => Promise<void>): Promise<void> => {
    setBusy(key)
    try {
      await fn()
    } catch (e) {
      g.fail(errText(e))
    } finally {
      setBusy('')
    }
  }

  const doSwitch = async (name: string, remote: boolean): Promise<void> => {
    await ui.invoke('feat:git:switch', g.wsId, name, remote)
    g.say(`Cambiaste a ${name}`)
    await g.reload()
  }

  const goBranch = (name: string, remote: boolean): void => {
    if (name === curName) return
    if (nFiles > 0) {
      setAskErr('')
      return setAsk({ name, remote })
    }
    void act(`go:${name}`, () => doSwitch(name, remote))
  }

  /** Guarda los cambios en el stash de Sloth y cambia. Si el cambio falla, los cambios quedan en el stash. */
  const stashAndSwitch = async (): Promise<void> => {
    if (!ask) return
    const { name, remote } = ask
    setBusy('stash')
    setAskErr('')
    try {
      await ui.invoke('feat:git:stashPush', g.wsId)
    } catch (e) {
      setAskErr(errText(e))
      setBusy('')
      return
    }
    try {
      setAsk(null)
      await doSwitch(name, remote)
      g.say(`Cambios guardados en el stash · cambiaste a ${name}`)
    } catch (e) {
      setAsk(null)
      g.fail(`${errText(e)} Tus cambios quedaron guardados en el stash: restauralos desde acá.`)
      await g.reload()
    } finally {
      setBusy('')
    }
  }

  const restore = (): void =>
    void act('restore', async () => {
      await ui.invoke('feat:git:stashRestore', g.wsId)
      g.say('Cambios restaurados desde el stash')
      await g.reload()
    })

  const pull = (): void => void act('pull', () => traerRama(ui.invoke, g, curName))

  const push = (): void =>
    void act('push', async () => {
      if (!curName) return
      await ui.invoke('feat:git:push', g.wsId, curName)
      g.say(`Subido a origin/${curName}`)
      await g.reload()
    })

  const createBranch = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    const name = newName.trim().replace(/\s+/g, '-')
    if (!name) return setBrErr('Ponele un nombre a la rama nueva.')
    if (!/^[\w./-]+$/.test(name)) return setBrErr('Usá letras sin acento, números, guiones, puntos o barras.')
    if (locals.some((b) => b.name === name)) return setBrErr(`Ya existe una rama llamada «${name}».`)
    if (!base) return setBrErr('Elegí desde qué rama crearla.')
    setBrErr('')
    setBusy('new')
    try {
      await ui.invoke('feat:git:createBranch', g.wsId, name, base)
      setNewName('')
      setCreando(false)
      g.say(`Rama nueva «${name}» desde ${base} · ahora estás en ella`)
      await g.reload()
    } catch (err) {
      setBrErr(errText(err))
    } finally {
      setBusy('')
    }
  }

  const bsy = busy !== ''
  const limpiar = onLimpiar ?? (() => openRamas('limpiar', ws?.repoPath ?? null, g.wsId))
  const tituloLimpiar = 'Borra las ramas ya mergeadas o borradas en origin que no tienen espacio ni cambios'
  const tituloMergeadas = 'Sus cambios ya están en la rama base, también si entraron con squash o rebase. Ante la duda, una rama no aparece. «Limpiar mergeadas» arma su propia lista.'

  const avisos = (
    <>
      {g.prs.map((p) => (
        <div key={p.url} role="status" className="g-banner ok">
          <CheckGlyph />
          <div className="g-banner-body">
            <div className="g-banner-t">PR #{p.number} abierto hacia {p.to}</div>
            <div className="g-banner-s">
              {p.from} → {p.to} · esperando revisión
            </div>
          </div>
          <Button look="git" onClick={() => void ui.invoke('feat:git:openUrl', p.url).catch((e) => g.fail(errText(e)))}>
            Ver PR
          </Button>
        </div>
      ))}

      {ask && (
        <div ref={avisoRef} role="status" className="g-banner warn">
          <div className="g-banner-body">
            <div className="g-banner-t">
              Tenés {plural(nFiles, 'archivo sin confirmar', 'archivos sin confirmar')}.
            </div>
            <div className="g-banner-s">Confirmalos o guardalos antes de cambiar a «{ask.name}».</div>
            {askErr && (
              <div role="alert" className="form-error">
                {askErr}
              </div>
            )}
            <div className="g-banner-actions">
              <Button look="git" variant="primary" onClick={() => void stashAndSwitch()} disabled={bsy}>
                {busy === 'stash' ? <SpinGlyph /> : null}
                Guardar aparte (stash) y cambiar
              </Button>
              <Button look="git" onClick={onGoCambios} disabled={bsy}>
                Ir a Cambios
              </Button>
              <Button look="git" variant="ghost" onClick={() => setAsk(null)} disabled={bsy}>
                Cancelar
              </Button>
            </div>
          </div>
        </div>
      )}

      {stash && (
        <div className="g-card">
          <div className="g-card-body">
            <div className="g-card-t">Cambios guardados aparte (stash)</div>
            <div className="g-card-s">
              {plural(stash.files, 'archivo', 'archivos')} de {stash.branch}
            </div>
          </div>
          <Button look="git" onClick={restore} disabled={bsy}>
            {busy === 'restore' ? <SpinGlyph /> : null}
            Restaurar
          </Button>
        </div>
      )}
    </>
  )

  const buscador = conBuscador && (
    <div className="g-hist-top">
      <label className="g-search">
        <SearchIcon size={14} aria-hidden="true" />
        <input type="search" value={q} onChange={(e) => buscar(e.target.value)} placeholder="Buscar una rama" aria-label="Buscar ramas por nombre o commit" />
      </label>
      {q.trim() && <span className="g-info">{plural(others.length + remotasFiltradas.length, 'rama', 'ramas')}</span>}
    </div>
  )

  const formNueva = (
    <form className="g-newbranch" onSubmit={(e) => void createBranch(e)}>
      <div className="g-newbranch-t">Nueva rama desde…</div>
      <div className="g-newbranch-row">
        <label className="g-field">
          <span>Nombre</span>
          <input className="mono" autoFocus={enPagina} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Ej.: fix/tabla-vacia" autoComplete="off" spellCheck={false} />
        </label>
        <label className="g-field">
          <span>Desde</span>
          <Select value={base} onChange={(e) => setBase(e.target.value)}>
            {locals.map((b) => (
              <option key={b.name} value={b.name}>
                {b.name}
              </option>
            ))}
          </Select>
        </label>
      </div>
      {brErr && (
        <div role="alert" className="form-error">
          {brErr}
        </div>
      )}
      <div className="g-newbranch-actions">
        <Button type="submit" look="git" variant="primary" disabled={bsy || locals.length === 0}>
          {busy === 'new' ? <SpinGlyph /> : null}
          Crear y cambiar
        </Button>
      </div>
    </form>
  )

  if (enPagina) {
    return (
      <RamasPagina
        g={g}
        st={st}
        sync={sync}
        branches={branches}
        mergeListas={mergeListas}
        rev={rev}
        repos={repos}
        ver={soloPr ? 'pr' : mergeadas ? 'mergeadas' : 'todas'}
        onVer={setVer}
        filtradas={others}
        remotas={remotes}
        hayRemotas={todasLasRemotas.length > 0}
        hayMergeadas={hayMergeadas}
        faltan={faltan}
        onMas={() => setCuantas((n) => n + RAMAS_DE_A)}
        q={q}
        busy={busy}
        avisos={avisos}
        buscador={buscador}
        formNueva={creando ? formNueva : null}
        onNueva={() => setCreando((v) => !v)}
        onLimpiar={limpiar}
        tituloLimpiar={tituloLimpiar}
        tituloMergeadas={tituloMergeadas}
        onCambiar={goBranch}
        onTraer={pull}
        onSubir={push}
        onCrearPr={onCrearPr}
        onVerCambios={onGoCambios}
      />
    )
  }

  return (
    <div className="g-branches">
      {avisos}

      <section aria-labelledby="g-rm-cur" className="g-section">
        <h2 id="g-rm-cur" className="g-section-t">
          Rama actual
        </h2>
        <div className="g-current">
          <span className="g-current-ico" aria-hidden="true">
            <BranchIcon size={18} strokeWidth={1.8} />
          </span>
          <div className="g-current-body">
            <div className="g-current-name">
              <span className="mono">{cur}</span>
              <span className="g-pill">Actual</span>
            </div>
            <div className="g-card-s">
              {upstream ? `Sigue a ${upstream} · ${syncTxt}` : `Todavía no está en origin · ${plural(ahead, 'commit por subir', 'commits por subir')}`}
            </div>
          </div>
          <div className="g-current-actions">
            <Button look="git" onClick={push} disabled={bsy || !curName}>
              {busy === 'push' ? <SpinGlyph /> : <ArrowUpGlyph />}
              Subir
            </Button>
            <Button look="git" onClick={pull} disabled={bsy || !curName}>
              {busy === 'pull' ? <SpinGlyph /> : <ArrowDownGlyph />}
              Traer
            </Button>
          </div>
        </div>
      </section>

      <div className="g-hist-top">
        {(conPr || hayMergeadas) && (
          <div className="g-seg" role="group" aria-label="Qué ramas ver">
            <button type="button" aria-pressed={!soloPr && !mergeadas} onClick={() => setVer('todas')}>
              Todas
            </button>
            {conPr && (
              <button type="button" aria-pressed={ver === 'pr'} onClick={() => setVer('pr')}>
                Con PR
              </button>
            )}
            {hayMergeadas && (
              <button type="button" aria-pressed={mergeadas} onClick={() => setVer('mergeadas')} title={tituloMergeadas}>
                Mergeadas
              </button>
            )}
          </div>
        )}
        <Button look="git" onClick={limpiar} title={tituloLimpiar}>
          Limpiar mergeadas
        </Button>
      </div>

      {buscador}

      {others.length > 0 && (
        <section aria-labelledby="g-rm-loc" className="g-section">
          <h2 id="g-rm-loc" className="g-section-t">
            Otras ramas locales
          </h2>
          <div className="g-table">
            {others.map((b) => (
              <div key={b.name} className="g-trow">
                <div className="g-trow-body">
                  <div className="g-trow-name mono">{b.name}</div>
                  <div className="g-trow-sub">{b.subject}</div>
                </div>
                <span className="g-trow-meta">{b.upstream ? `sigue a ${b.upstream}` : 'sin remoto'}</span>
                <Button look="git" onClick={() => goBranch(b.name, false)} aria-label={`Cambiar a ${b.name}`} disabled={bsy}>
                  Cambiar
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="g-rm-rem" className="g-section">
        <h2 id="g-rm-rem" className="g-section-t">
          Remotas en origin{todasLasRemotas.length > RAMAS_DE_A ? ` · las más recientes primero` : ''}
        </h2>
        <div className="g-table">
          {todasLasRemotas.length === 0 && <div className="g-sec-hint">No hay ramas remotas conocidas. Usá «Subir» para publicar la actual.</div>}
          {todasLasRemotas.length > 0 && remotes.length === 0 && <div className="g-sec-hint">{q.trim() ? `Ninguna rama remota coincide con «${q.trim()}».` : 'Ninguna rama remota entra en este filtro.'}</div>}
          {remotes.map((r) => {
            const isCur = r.name === curName
            return (
              <div key={r.name} className="g-trow">
                <div className="g-trow-body">
                  <div className="g-trow-name mono">origin/{r.name}</div>
                  <div className="g-trow-sub">{r.subject}</div>
                </div>
                <span className="g-trow-meta">{isCur ? 'es la actual' : r.hasLocal ? 'con copia local' : 'solo en remoto'}</span>
                <Button
                  type="button"
                  look="git"
                  onClick={() => goBranch(r.name, true)}
                  aria-label={`${r.hasLocal ? 'Cambiar' : 'Traer y cambiar'} a origin/${r.name}`}
                  disabled={bsy || isCur}
                >
                  {r.hasLocal ? 'Cambiar' : 'Traer y cambiar'}
                </Button>
              </div>
            )
          })}
          {faltan > 0 && (
            <div className="g-trow">
              <Button look="git" variant="ghost" onClick={() => setCuantas((n) => n + RAMAS_DE_A)}>
                Mostrar {Math.min(faltan, RAMAS_DE_A)} más (quedan {faltan})
              </Button>
            </div>
          )}
        </div>
      </section>

      {formNueva}
    </div>
  )
}
