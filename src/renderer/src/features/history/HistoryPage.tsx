import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useUi } from '../host'
import { cleanError, fmtTok } from '../../format'
import { getSettings, resolveAccountColor } from '../settings/store'
import { CheckIcon, HistoryIcon, IdleIcon, PermissionIcon, PinIcon, RefreshIcon } from '../../icons/SlothIcons'
import { View } from '../../ui/View'
import { Button, EmptyState, IconButton, Select, Skeleton } from '../../ui'
import { timeAgo } from '../tickets/model'
import { marks, wordsOf } from '../help/text'
import { capacidadesDe, motivoSinCapacidad } from '../../../../shared/proveedores'
import { SessionDetail } from './SessionDetail'
import { ListaVirtual } from '../tickets/ListaVirtual'
import {
  conEnlazada,
  durLabel,
  filasDeGrupos,
  filterRows,
  groupRows,
  plural,
  RANGES,
  resumenDe,
  rowKey,
  spaceColor,
  spaceOptions,
  statusOf,
  STATUS_LABEL,
  type Filters,
  type Range
} from './model'
import type { ListReply, PrefsReply, SessionRow, TextHit } from './types'
import './history.css'

/** Valores por defecto de los filtros (30 días; en modo liviano, 7 días). */
const DEFAULTS: Omit<Filters, 'q' | 'range'> = { space: 'todos', acc: 'todas', showHidden: false }
const defaultRange = (): Range => (getSettings().settings.lightMode ? '7' : '30')

export function HistoryPage({ onClose, initialSpace, enlazada }: { onClose: () => void; initialSpace?: string; enlazada?: SessionRow }): React.JSX.Element {
  const ui = useUi()
  const inv = useRef(ui.invoke)
  inv.current = ui.invoke

  const [rows, setRows] = useState<SessionRow[] | null>(null)
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [pinned, setPinned] = useState<Set<string>>(new Set())
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [q, setQ] = useState('')
  const [space, setSpace] = useState(initialSpace ?? DEFAULTS.space)
  const [acc, setAcc] = useState(DEFAULTS.acc)
  const [range, setRange] = useState<Range>(defaultRange)
  const [truncado, setTruncado] = useState(false)
  const todo = range === 'todo'
  const pedido = useRef(0)
  const [showHidden, setShowHidden] = useState(DEFAULTS.showHidden)
  const [soloFijadas, setSoloFijadas] = useState(false)
  const [sel, setSel] = useState<string | null>(enlazada ? rowKey(enlazada) : null)
  const [delEnlace, setDelEnlace] = useState(enlazada)
  const [textHits, setTextHits] = useState<Record<string, TextHit>>({})
  const [searching, setSearching] = useState(false)
  const [toast, setToast] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)
  const searchId = useRef<string | null>(null)
  const searchInput = useRef<HTMLInputElement>(null)

  const say = (m: string): void => {
    setToast(m)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 2400)
  }

  const load = async (): Promise<void> => {
    setLoadErr(null)
    const turno = ++pedido.current
    try {
      const r = await inv.current<ListReply>('feat:history:list', todo)
      // Una respuesta del rango anterior que llega tarde no pisa a la nueva.
      if (turno !== pedido.current) return
      setTruncado(r.truncado === true)
      setRows(r.sessions)
      setPinned(new Set(r.pinned))
      setHidden(new Set(r.hidden))
    } catch (e) {
      if (turno !== pedido.current) return
      setLoadErr(cleanError(e))
      setRows((cur) => cur ?? [])
    }
  }

  useEffect(() => {
    searchInput.current?.focus()
    return () => window.clearTimeout(toastTimer.current)
  }, [])

  // «Todo» trae más del disco que los otros rangos: se vuelve a pedir al entrar y al salir.
  useEffect(() => {
    setRows(null)
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todo])

  // Búsqueda de texto dentro de las conversaciones (sin tildes), con debounce; cada una cancela la anterior.
  useEffect(() => {
    const term = q.trim()
    setTextHits({})
    if (term.length < 2) {
      setSearching(false)
      return
    }
    const id = crypto.randomUUID()
    const t = window.setTimeout(() => {
      searchId.current = id
      setSearching(true)
      inv.current('feat:history:search', id, term, { accountId: acc !== 'todas' ? acc : undefined }).catch(() => {
        if (searchId.current === id) setSearching(false)
      })
    }, 300)
    return () => {
      window.clearTimeout(t)
      if (searchId.current === id) {
        searchId.current = null
        void inv.current('feat:history:cancel', id).catch(() => undefined)
      }
    }
  }, [q, acc])

  useEffect(() => {
    const offR = ui.on('feat:history:results', (m: { searchId: string; items: (TextHit & { ts?: number })[] }) => {
      if (m.searchId !== searchId.current) return
      setTextHits((prev) => {
        const next = { ...prev }
        for (const it of m.items) {
          const k = `${it.accountId}:${it.sessionId}`
          if (!next[k]) next[k] = it
        }
        return next
      })
    })
    const offD = ui.on('feat:history:done', (m: { searchId: string }) => {
      if (m.searchId !== searchId.current) return
      setSearching(false)
    })
    return () => {
      offR()
      offD()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const livePerm = useMemo(() => new Set(ui.permissions.map((p) => p.workspaceId)), [ui.permissions])
  const textKeys = useMemo(() => new Set(Object.keys(textHits)), [textHits])
  const all = rows ?? []
  const total = all.filter((r) => !hidden.has(rowKey(r))).length
  const filters: Filters = { q, space, acc, range, showHidden }
  const filtersOn = q.trim() !== '' || space !== 'todos' || acc !== 'todas' || range !== defaultRange() || soloFijadas
  const visible = useMemo(
    () => (rows ? conEnlazada(filterRows(rows, filters, hidden, textKeys).filter((r) => !soloFijadas || pinned.has(rowKey(r))), delEnlace, filtersOn) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, q, space, acc, range, showHidden, soloFijadas, pinned, hidden, textKeys, delEnlace, filtersOn]
  )
  const resumen = useMemo(() => resumenDe(visible, pinned, livePerm), [visible, pinned, livePerm])
  const filas = useMemo(() => filasDeGrupos(groupRows(visible, pinned)), [visible, pinned])
  const ids = useMemo(() => filas.map((f) => rowKey(f.row)), [filas])
  const spaces = useMemo(() => spaceOptions(all, { acc, range, showHidden }, hidden), [all, acc, range, showHidden, hidden])

  const topeLabel = truncado ? ' · solo las más recientes' : ''
  const countLabel = !rows
    ? ''
    : filtersOn
      ? `${visible.length} de ${total} ${total === 1 ? 'sesión' : 'sesiones'}`
      : plural(total, 'sesión', 'sesiones')

  // La sesión elegida; si ya no está en la lista (filtros, ocultar), la primera visible.
  const effSel = sel !== null && ids.includes(sel) ? sel : (ids[0] ?? null)
  const selRow = filas.find((f) => rowKey(f.row) === effSel)?.row ?? null
  const words = useMemo(() => wordsOf(q), [q])
  const elegir = useCallback((key: string) => setSel(key), [])
  const ahora = Date.now()
  const colorCuenta = (id: string): string => resolveAccountColor(id, Math.max(0, ui.accounts.findIndex((a) => a.id === id)))

  const clearFilters = (): void => {
    setQ('')
    setSpace(DEFAULTS.space)
    setAcc(DEFAULTS.acc)
    setRange(defaultRange())
    setSoloFijadas(false)
    say('Filtros limpios')
  }

  const applyPrefs = (p: PrefsReply): void => {
    // Recién ocultada o borrada, la del enlace deja de forzarse en la lista.
    if (delEnlace && p.hidden.includes(rowKey(delEnlace)) && !hidden.has(rowKey(delEnlace))) setDelEnlace(undefined)
    setPinned(new Set(p.pinned))
    setHidden(new Set(p.hidden))
  }

  /** Tras borrar: la conversación sale de la lista y se deselecciona. */
  const onDeleted = (key: string, p: PrefsReply): void => {
    applyPrefs(p)
    if (delEnlace && key === rowKey(delEnlace)) setDelEnlace(undefined)
    setRows((cur) => (cur ? cur.filter((r) => rowKey(r) !== key) : cur))
    setSel(null)
    say('Conversación enviada a la Papelera')
  }

  const renderList = (): React.ReactNode => {
    if (!rows) return <Skeleton rows={5} showLabel label="Leyendo las conversaciones…" />
    if (visible.length === 0) {
      // Si la lectura falló, el error ya se muestra arriba: no decir «no hay sesiones».
      if (loadErr) return null
      if (all.length === 0) {
        return (
          <EmptyState
            icon={<HistoryIcon size={24} />}
            title="Todavía no hay sesiones guardadas"
            description="Cada vez que trabajes con Claude en un espacio, la sesión aparece acá."
            action={
              <Button variant="primary" onClick={() => ui.openNewWorkspace('normal')}>
                Nuevo espacio
              </Button>
            }
          />
        )
      }
      return (
        <EmptyState
          size="sm"
          title="No hay sesiones con estos filtros"
          description="Probá con otro rango o con «Todas» las cuentas."
          action={
            filtersOn ? (
              <Button variant="primary" onClick={clearFilters}>
                Limpiar filtros
              </Button>
            ) : undefined
          }
        />
      )
    }
    return (
      <ListaVirtual
        className="hist-rows"
        ids={ids}
        abiertoId={effSel ?? undefined}
        fila={(i) => {
          const { row, cabecera } = filas[i]
          const key = ids[i]
          return (
            <FilaHistorial
              key={key}
              row={row}
              cabecera={cabecera?.label}
              cabeceraN={cabecera?.n}
              color={colorCuenta(row.accountId)}
              hace={timeAgo(row.start, ahora)}
              isPinned={pinned.has(key)}
              on={key === effSel}
              hit={textHits[key]}
              status={statusOf(row, livePerm)}
              isHidden={hidden.has(key)}
              words={words}
              pos={i + 1}
              total={ids.length}
              onSelect={elegir}
            />
          )
        }}
      />
    )
  }

  const buscando = q.trim().length >= 2
  const rangos = RANGES.filter((g) => !getSettings().settings.lightMode || (g.id !== '30' && g.id !== 'todo'))
  const tarjetas = [
    { rotulo: 'Tiempo con Claude', valor: resumen.tiempo, tono: 'tiempo', trazo: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2' },
    { rotulo: 'Uso total', valor: resumen.usoTotal, tono: 'uso', trazo: 'M4.5 17a8 8 0 1 1 15 0M12 17l3.5-5' },
    { rotulo: 'Completadas', valor: resumen.completadas, tono: 'ok', trazo: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM8.5 12.3l2.5 2.5 4.5-5' },
    { rotulo: 'Fijadas', valor: resumen.fijadas, tono: 'fijadas', trazo: 'M9 3.5h6l-.8 5.5 3.3 3.3H6.5L9.8 9zM12 12.3v8.2' }
  ]

  return (
    <View
      labelId="hist-view-title"
      title={
        <>
          Historial {countLabel && <span className="ui-view-tag">{countLabel}</span>}
        </>
      }
      onClose={onClose}
      actions={
        <>
          <span className="hist-estado" role="status">{`Cada sesión con Claude queda guardada acá${topeLabel}`}</span>
          <IconButton label="Actualizar el historial" icon={<RefreshIcon size={16} />} onClick={() => void load()} />
        </>
      }
    >
      <div className="hist-wrap">
        {rows && (
          <dl className="hist-sum" aria-label="Resumen">
            {tarjetas.map((t) => (
              <div key={t.rotulo} className="hist-sum-card" data-tono={t.tono}>
                <dt>{t.rotulo}</dt>
                <dd>{t.valor}</dd>
                <svg className="hist-sum-ico" width={18} height={18} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
                  <path d={t.trazo} />
                </svg>
              </div>
            ))}
          </dl>
        )}

        <div className="hist-filtros" role="group" aria-label="Filtros">
          <div className="seg hist-seg" role="group" aria-label="Cuenta">
            <button type="button" aria-pressed={acc === 'todas'} onClick={() => setAcc('todas')}>
              Todas
            </button>
            {ui.accounts.map((a) => {
              const motivo = capacidadesDe(a)?.historial === true ? undefined : motivoSinCapacidad(a, 'historial')
              return (
                <button key={a.id} type="button" aria-pressed={acc === a.id} disabled={!!motivo} title={motivo} aria-label={motivo ? `${a.label}: ${motivo}` : undefined} onClick={() => setAcc(a.id)}>
                  <span className="hist-dot" style={{ background: colorCuenta(a.id) }} aria-hidden="true" />
                  {a.label}
                </button>
              )
            })}
          </div>
          <div className="seg hist-seg" role="group" aria-label="Rango">
            {rangos.map((g) => (
              <button key={g.id} type="button" aria-pressed={range === g.id} onClick={() => setRange(g.id)}>
                {g.name}
              </button>
            ))}
          </div>
          <Select className="hist-espacio" aria-label="Espacio" value={space} onChange={(e) => setSpace(e.target.value)}>
            <option value="todos">Todos los espacios</option>
            {spaces.map((s) => (
              <option key={s.key} value={s.key}>
                {s.name} ({s.n})
              </option>
            ))}
            {space !== 'todos' && !spaces.some((s) => s.key === space) && <option value={space}>{all.find((r) => r.spaceKey === space)?.spaceName ?? 'Espacio elegido'} (0)</option>}
          </Select>
          <input
            ref={searchInput}
            className="hist-search"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Título, espacio o archivo"
            aria-label="Buscar"
            aria-describedby="hist-search-status"
            autoComplete="off"
          />
          {hidden.size > 0 && (
            <button type="button" className="hist-pill" aria-pressed={showHidden} onClick={() => setShowHidden((v) => !v)}>
              {showHidden ? 'Ocultar las ocultas' : `Mostrar las ocultas (${hidden.size})`}
            </button>
          )}
          <button type="button" className="hist-pill" aria-pressed={soloFijadas} onClick={() => setSoloFijadas((v) => !v)}>
            <PinIcon size={14} />
            Solo fijadas
          </button>
          {filtersOn && (
            <button type="button" className="hist-pill hist-limpiar" onClick={clearFilters}>
              Limpiar filtros
            </button>
          )}
        </div>
        <p id="hist-search-status" className={buscando ? 'hint hist-busca' : 'sr-only'} role="status">
          {!buscando
            ? 'La búsqueda no distingue mayúsculas ni tildes.'
            : searching
              ? 'Buscando en los mensajes…'
              : `Coincide en ${plural(Object.keys(textHits).length, 'conversación', 'conversaciones')} por texto`}
        </p>

        {loadErr && (
          <p className="form-error" role="alert">
            {loadErr}
          </p>
        )}

        <div className="hist-cols">
          <section className="hist-list" aria-label="Sesiones">
            {renderList()}
          </section>

          <section className="hist-detail" aria-label="Detalle de la sesión">
            {selRow ? (
              <SessionDetail
                key={rowKey(selRow)}
                row={selRow}
                isPinned={pinned.has(rowKey(selRow))}
                isHidden={hidden.has(rowKey(selRow))}
                status={statusOf(selRow, livePerm)}
                onPrefs={applyPrefs}
                onResumed={onClose}
                onDeleted={(p) => onDeleted(rowKey(selRow), p)}
                say={say}
              />
            ) : (
              <EmptyState size="sm" icon={<HistoryIcon size={20} />} title="Elegí una sesión" description="Vas a ver la conversación y los archivos que tocó." as="p" />
            )}
          </section>
        </div>
      </div>

      {toast && (
        <div className="hist-toast" role="status">
          <CheckIcon size={14} strokeWidth={2.2} className="hist-toast-ico" />
          {toast}
        </div>
      )}
    </View>
  )
}

interface FilaProps {
  row: SessionRow
  /** Título del grupo («Fijadas», HOY…): solo en la primera fila de cada uno. */
  cabecera?: string
  cabeceraN?: number
  color: string
  hace: string
  isPinned: boolean
  on: boolean
  hit: TextHit | undefined
  status: 'perm' | 'ok' | 'int'
  isHidden: boolean
  words: string[]
  pos: number
  total: number
  onSelect: (key: string) => void
}

/** Memo: cada lote de resultados de la búsqueda solo vuelve a dibujar las filas cuyo resultado cambió. */
const FilaHistorial = memo(function FilaHistorial({ row: r, cabecera, cabeceraN, color, hace, isPinned, on, hit, status, isHidden, words, pos, total, onSelect }: FilaProps): React.JSX.Element {
  const key = rowKey(r)
  return (
    <li data-tid={key} aria-setsize={total} aria-posinset={pos}>
      {cabecera !== undefined && (
        <h3 className="hist-ghead">
          {cabecera} <span>{cabeceraN}</span>
        </h3>
      )}
      <button type="button" className={`hist-card ${on ? 'on' : ''} ${isHidden ? 'is-hidden' : ''}`} aria-current={on ? 'true' : undefined} onClick={() => onSelect(key)}>
        <span className="hist-dot" style={{ background: color }} title={r.accountLabel} aria-hidden="true" />
        <span className="hist-card-body">
          <span className="hist-title">
            {marks(r.title, words).map((p, i) =>
              p.hit ? (
                <mark key={i} className="hist-mark">
                  {p.t}
                </mark>
              ) : (
                <Fragment key={i}>{p.t}</Fragment>
              )
            )}
          </span>
          {hit && (
            <span className="hist-snip">
              {hit.before}
              <mark className="hist-mark">{hit.match}</mark>
              {hit.after}
            </span>
          )}
          <span className="hist-meta">
            {[r.spaceName, hace, durLabel(r.start, r.end), ...(r.tokens === undefined ? [] : [fmtTok(r.tokens)])].join(' · ')}
            <span className="sr-only">, cuenta {r.accountLabel}</span>
          </span>
        </span>
        {isPinned && (
          <span className="hist-pin" title="Fijada">
            <PinIcon size={14} />
            <span className="sr-only">Fijada</span>
          </span>
        )}
        {isHidden && <span className="chip chip-idle">Oculta</span>}
        {status !== 'ok' && <StatusChip s={status} />}
      </button>
    </li>
  )
})

function StatusChip({ s }: { s: 'perm' | 'int' }): React.JSX.Element {
  return (
    <span className={`chip ${s === 'perm' ? 'chip-perm' : 'chip-idle'}`}>
      {s === 'perm' ? <PermissionIcon size={12} /> : <IdleIcon size={12} />}
      {STATUS_LABEL[s]}
    </span>
  )
}
