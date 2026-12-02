import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { Account, PermissionPrompt, Workspace } from '../../../../shared/types'
import { alwaysLabel, changesOf, destructivoDe, explanationOf, filesOf, kindOf, type FileChange } from '../../../../shared/permissions-core'
import { captureOpener } from '../../return-focus'
import { atraparTab, focusables } from '../../focus-trap'
import { LogoMark } from '../../Logo'
import { PermissionIcon, WarningIcon, CloseIcon, WaitingIcon } from '../../icons/SlothIcons'
import { cleanError } from '../../format'
import { Button, IconButton, Tabs, tabPanelProps } from '../../ui'
import { useExit } from '../../ui/useExit'
import { useAhora } from '../../lib/reloj'
import { decidePermission } from './api'
import {
  comandoDe,
  detalleDe,
  esUrgente,
  riesgoDe,
  segundosRestantes,
  seleccionar,
  siguiente,
  siguienteTrasResponder,
  textoEtiquetaPendientes,
  type Avance
} from './cajon-core'
import { DecisionsTab } from './DecisionsTab'
import { RulesTab } from './RulesTab'
import { useChatSendAlways, usePermissionsList, type PermissionTab } from './store'

interface Props {
  /** Pedidos vivos de todos los espacios, en orden de llegada. */
  prompts: PermissionPrompt[]
  workspaces: Workspace[]
  accounts: Account[]
  tab: PermissionTab
  /** Pedido con el que se abre (por ejemplo, el de la barra superior). */
  initialId: string | null
  /** Cuenta de aperturas del store: cambia aunque se pida el mismo pedido otra vez. */
  seq: number
  onTab: (t: PermissionTab) => void
  onClose: () => void
}

type Vista = 'cmd' | 'cambios' | 'archivos'

const MAX_MOTIVO = 1000

const isText = (el: EventTarget | null): boolean => el instanceof HTMLElement && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')

function Cuenta({ expiresAt, now }: { expiresAt: number; now: number }): React.JSX.Element {
  const secs = segundosRestantes(expiresAt, now)
  return (
    <span
      className={`pdr-timer${esUrgente(secs) ? ' urgent' : ''}`}
      role="timer"
      title="Si no respondés antes, Claude pregunta en la terminal"
      aria-label={`Expira en ${secs} segundos`}
    >
      <WaitingIcon size={12} aria-hidden="true" />
      {secs} s
    </span>
  )
}

function Cambios({ changes }: { changes: FileChange[] }): React.JSX.Element {
  return (
    <ul className="pdr-files" aria-label="Archivos que va a cambiar">
      {changes.map((c) => (
        <li key={c.path} className="pdr-file">
          <div className="pdr-file-head">
            <span className="pdr-file-path mono">{c.path}</span>
            {c.isNew && <span className="pdr-new">nuevo</span>}
            <span className="pdr-add mono">+{c.add}</span>
            <span className="pdr-del mono">−{c.del}</span>
          </div>
          {c.lines.length > 0 && (
            <div className="pdr-diff mono">
              {c.lines.map((l, i) => (
                <div key={i} className={`pdr-diff-line ${l.t === '+' ? 'add' : 'del'}`}>
                  {l.t} {l.text}
                </div>
              ))}
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}

export function PermissionDrawer({ prompts, workspaces, accounts, tab, initialId, seq, onTab, onClose }: Props): React.JSX.Element {
  const [currentId, setCurrentId] = useState<string | null>(initialId)
  const [avance, setAvance] = useState<Avance | null>(null)
  const [respondidos, setRespondidos] = useState<string[]>([])
  const [bloqueado, setBloqueado] = useState(true)
  const [vista, setVista] = useState<Vista>('cmd')
  const [msgOpen, setMsgOpen] = useState(false)
  const [msg, setMsg] = useState('')
  const [sending, setSending] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const titleId = useId()
  const idBase = useId()
  const rootRef = useRef<HTMLElement | null>(null)
  const msgRef = useRef<HTMLTextAreaElement>(null)
  const reviewRef = useRef<HTMLElement | null>(null)
  const manualRef = useRef(false)
  const now = useAhora(1000)
  const { data, error: loadError } = usePermissionsList()
  const chat = useChatSendAlways()
  const [restore] = useState(captureOpener)
  const [closing, leave] = useExit(onClose)

  const vivos = useMemo(() => prompts.filter((x) => x.expiresAt > now && !respondidos.includes(x.id)), [prompts, now, respondidos])
  const ids = useMemo(() => vivos.map((x) => x.id), [vivos])
  const idsRef = useRef(ids)
  idsRef.current = ids
  const n = vivos.length
  const sel = seleccionar(ids, currentId, avance)
  const idx = sel.idx
  const p = idx >= 0 ? vivos[idx] : null
  const ocupado = sending !== null || bloqueado
  const ws = useMemo(() => (p ? workspaces.find((w) => w.id === p.workspaceId) : undefined), [p, workspaces])
  const acc = useMemo(() => (ws ? accounts.find((a) => a.id === ws.accountId) : undefined), [ws, accounts])

  const kind = p ? kindOf(p.tool) : 'other'
  const input = p?.input
  const changes = useMemo(() => (p && kind === 'edit' ? changesOf(p.tool, p.input) : []), [p, kind])
  const files = useMemo(() => (p && kind === 'edit' ? filesOf(p.tool, p.input) : []), [p, kind])
  const destructivo = useMemo(() => (input ? destructivoDe(kind, input) : null), [kind, input])
  const riesgo = riesgoDe(destructivo)
  const explanation = p ? explanationOf(p.input) : undefined
  const detalle = useMemo(() => (p && kind === 'other' ? detalleDe(p.input) : { texto: '', error: false }), [p, kind])
  const vistas: { id: Vista; label: string }[] = [{ id: 'cmd', label: 'Comando' }]
  if (changes.length > 0) vistas.push({ id: 'cambios', label: 'Cambios' })
  if (files.length > 0) vistas.push({ id: 'archivos', label: 'Archivos' })
  const vistaActual = vistas.some((v) => v.id === vista) ? vista : 'cmd'

  const closeRef = useRef(leave)
  closeRef.current = leave
  const msgOpenRef = useRef(msgOpen)
  msgOpenRef.current = msgOpen

  useLayoutEffect(() => {
    const root = rootRef.current
    if (root && !root.contains(document.activeElement)) (root.querySelector<HTMLElement>('[data-perm-focus]') ?? focusables(root)[0] ?? root).focus()
    return restore
  }, [restore])

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        if (msgOpenRef.current) setMsgOpen(false)
        else closeRef.current()
        return
      }
      atraparTab(e, rootRef.current)
    }
    const onFocusIn = (e: FocusEvent): void => {
      const root = rootRef.current
      if (root && e.target instanceof Node && !root.contains(e.target)) (focusables(root)[0] ?? root).focus()
    }
    window.addEventListener('keydown', onKey, true)
    document.addEventListener('focusin', onFocusIn)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      document.removeEventListener('focusin', onFocusIn)
    }
  }, [])

  useEffect(() => {
    setMsgOpen(false)
    setMsg('')
    setError(null)
    setVista('cmd')
  }, [p?.id])

  useEffect(() => {
    if (p && p.id !== currentId) setCurrentId(p.id)
  }, [p, currentId])

  useEffect(() => {
    const manual = manualRef.current
    manualRef.current = false
    if (!p || manual) {
      setBloqueado(false)
      return
    }
    setBloqueado(true)
    const t = setTimeout(() => setBloqueado(false), 600)
    return () => clearTimeout(t)
  }, [p?.id])

  useEffect(() => {
    const a = document.activeElement
    if (tab === 'pedidos' && (!a || a === document.body || !rootRef.current?.contains(a))) reviewRef.current?.focus()
  }, [p?.id, sel.perdido, tab])

  useEffect(() => {
    if (initialId) elegir(initialId)
  }, [seq])

  useEffect(() => {
    if (msgOpen) msgRef.current?.focus()
  }, [msgOpen])

  const elegir = (id: string): void => {
    if (id === p?.id) return
    manualRef.current = true
    setCurrentId(id)
  }

  const go = (delta: number): void => {
    if (n) elegir(vivos[siguiente(n, idx, delta)].id)
  }

  const run = async (key: string, fn: () => Promise<void>): Promise<void> => {
    if (!p || ocupado) return
    const de = p.id
    setSending(key)
    setError(null)
    try {
      await fn()
      const a = siguienteTrasResponder(idsRef.current, de)
      if (a) {
        setAvance({ de, a })
        setCurrentId(a)
      }
      setRespondidos((r) => [...r, de])
    } catch (e) {
      setError(cleanError(e))
    }
    setSending(null)
  }

  const motivo = msgOpen ? msg.trim() : ''
  const rechazar = (): void => {
    if (p) void run('deny', () => decidePermission(p, 'deny', motivo || undefined))
  }

  const onKey = (e: KeyboardEvent<HTMLElement>): void => {
    if (tab !== 'pedidos' || e.defaultPrevented || isText(e.target) || n < 2) return
    if (e.target instanceof Element && e.target.closest('[role="tablist"]')) return
    if (e.key === 'ArrowLeft') go(-1)
    if (e.key === 'ArrowRight') go(1)
  }

  const tabs = [
    { id: 'pedidos' as const, label: 'Pedidos', badge: n },
    { id: 'reglas' as const, label: 'Reglas guardadas', badge: (data?.rules.length ?? 0) + (chat.on ? 1 : 0) },
    { id: 'decisiones' as const, label: 'Decisiones de hoy', badge: data?.history.length ?? 0 }
  ]

  return (
    <aside
      ref={rootRef}
      className={`pdr${closing ? ' is-closing' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Permisos"
      tabIndex={-1}
      inert={closing}
      onKeyDown={onKey}
    >
      <header className="pdr-head">
        <h2 className="pdr-title">
          Permisos
        </h2>
        {n > 0 && <span className="pdr-pending">{textoEtiquetaPendientes(n)}</span>}
        <span className="spacer" />
        <IconButton label="Cerrar" icon={<CloseIcon size={16} />} onClick={leave} />
      </header>
      <Tabs tabs={tabs} value={tab} onChange={onTab} aria-label="Secciones de permisos" idBase={idBase} />

      <div className="pdr-panel" {...tabPanelProps(idBase, tab)}>
        {tab === 'reglas' ? (
          <RulesTab data={data} loadError={loadError} chatSendAlways={chat.on} onChatChanged={chat.refresh} />
        ) : tab === 'decisiones' ? (
          <DecisionsTab data={data} loadError={loadError} />
        ) : (
          <div className="pdr-cols">
            <div className="pdr-queue" role="group" aria-label="Cola de pedidos">
              <h3 className="pdr-cap">Cola de pedidos</h3>
              {n === 0 && <p className="pdr-none">No hay pedidos pendientes.</p>}
              {vivos.map((q, i) => {
                const wsQ = workspaces.find((w) => w.id === q.workspaceId)
                const r = riesgoDe(destructivoDe(kindOf(q.tool), q.input))
                return (
                  <button
                    key={q.id}
                    type="button"
                    className={`pdr-card${i === idx ? ' is-on' : ''}`}
                    aria-current={i === idx}
                    onClick={() => elegir(q.id)}
                  >
                    <span className={`pdr-card-ico ${r.cls}`} aria-hidden="true">
                      {r.cls === 'danger' ? <WarningIcon size={14} /> : <PermissionIcon size={14} />}
                    </span>
                    <span className="pdr-card-main">
                      <span className="pdr-card-ws">{wsQ?.name ?? 'Espacio borrado'}</span>
                      <span className="pdr-card-cmd mono">{comandoDe(q.tool, q.input)}</span>
                    </span>
                    <span className={`pdr-chip ${r.cls}`}>{r.label}</span>
                    <Cuenta expiresAt={q.expiresAt} now={now} />
                  </button>
                )
              })}
            </div>

            <section key={p?.id ?? 'ninguno'} ref={reviewRef} className="pdr-review" aria-label="Revisar el pedido" tabIndex={-1} data-perm-focus>
              {!p ? (
                <div className="pdr-empty">
                  <span className="pdr-empty-logo">
                    <LogoMark size={64} />
                  </span>
                  <div className="pdr-empty-title">{sel.perdido ? 'Ese pedido ya no está' : 'No hay pedidos pendientes'}</div>
                  <div className="pdr-empty-sub">
                    {sel.perdido
                      ? 'Se respondió o venció. Elegí otro de la cola para seguir.'
                      : 'Claude no espera nada de vos. Los pedidos nuevos aparecen acá.'}
                  </div>
                </div>
              ) : (
                <>
                  <div className="pdr-review-head">
                    <span className="pdr-ws">{ws?.name ?? 'Espacio borrado'}</span>
                    <span className={`pdr-chip ${riesgo.cls}`}>{riesgo.label}</span>
                    <span className="pdr-acc">{acc?.label ?? 'Cuenta borrada'}</span>
                    <Cuenta expiresAt={p.expiresAt} now={now} />
                    <span className="spacer" />
                    <IconButton label="Pedido anterior" icon={<span aria-hidden="true">‹</span>} size="sm" onClick={() => go(-1)} disabled={n < 2} />
                    <span className="pdr-count" aria-live="polite">
                      {idx + 1} de {n}
                    </span>
                    <IconButton label="Pedido siguiente" icon={<span aria-hidden="true">›</span>} size="sm" onClick={() => go(1)} disabled={n < 2} />
                  </div>

                  {vistas.length > 1 && (
                    <div className="seg" role="group" aria-label="Vista del pedido">
                      {vistas.map((v) => (
                        <button key={v.id} type="button" aria-pressed={vistaActual === v.id} onClick={() => setVista(v.id)}>
                          {v.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {vistaActual === 'cmd' && (
                    <>
                      <code className="pdr-code mono">
                        <span aria-hidden="true">❯ </span>
                        {comandoDe(p.tool, p.input) || 'Sin detalle'}
                      </code>
                      {destructivo && <p className="pdr-danger">Destructivo: {destructivo}</p>}
                      {kind === 'other' && detalle.texto && (
                        <>
                          <h3 className="pdr-cap">Argumentos</h3>
                          <pre className={`pdr-code mono${detalle.error ? ' pdr-code-error' : ''}`}>{detalle.texto}</pre>
                        </>
                      )}
                      <h3 className="pdr-cap">Qué va a hacer (lo cuenta Claude)</h3>
                      <p className="pdr-expl">{explanation ?? 'Claude no dejó una explicación en este pedido.'}</p>
                      <dl className="pdr-tiles">
                        <div>
                          <dt>Carpeta</dt>
                          <dd className="mono">{ws?.cwd ?? '—'}</dd>
                        </div>
                        <div>
                          <dt>Cuenta</dt>
                          <dd>{acc?.label ?? 'Cuenta borrada'}</dd>
                        </div>
                        <div>
                          <dt>Espacio</dt>
                          <dd>{ws?.name ?? 'Espacio borrado'}</dd>
                        </div>
                      </dl>
                    </>
                  )}
                  {vistaActual === 'cambios' && <Cambios changes={changes} />}
                  {vistaActual === 'archivos' && (
                    <ul className="pdr-files" aria-label="Archivos que va a cambiar">
                      {files.map((f) => (
                        <li key={f} className="pdr-file">
                          <span className="pdr-file-path mono">{f}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {msgOpen && (
                    <div className="pdr-msg">
                      <label className="pdr-cap" htmlFor={`${idBase}-motivo`}>
                        Decile a Claude qué hacer en cambio
                      </label>
                      <textarea
                        id={`${idBase}-motivo`}
                        ref={msgRef}
                        rows={2}
                        maxLength={MAX_MOTIVO}
                        value={msg}
                        disabled={sending !== null}
                        placeholder="Ej.: usá la base de dev, no staging"
                        onChange={(e) => setMsg(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key !== 'Enter' || e.shiftKey) return
                          e.preventDefault()
                          if (motivo) rechazar()
                        }}
                      />
                      <div className="pdr-msg-row">
                        <span className="pdr-hint">Enter envía · Shift + Enter hace un salto de línea · Esc cierra</span>
                        <Button look="classic" size="sm" variant="danger" disabled={ocupado || !motivo} onClick={rechazar}>
                          Rechazar con este motivo
                        </Button>
                      </div>
                    </div>
                  )}

                  <div className="pdr-actions">
                    <Button
                      look="classic"
                      variant="primary"
                      disabled={ocupado}
                      onClick={() => void run('allow', () => decidePermission(p, 'allow'))}
                    >
                      {sending === 'allow' ? 'Permitiendo…' : 'Permitir una vez'}
                    </Button>
                    <Button
                      look="classic"
                      className={destructivo ? 'pdr-off' : undefined}
                      disabled={ocupado || !!destructivo}
                      aria-describedby={destructivo ? `${titleId}-nota` : undefined}
                      onClick={() => void run('always', () => decidePermission(p, 'allowAlways'))}
                    >
                      {alwaysLabel(kind)}
                    </Button>
                    <Button look="classic" variant="ghost" className="danger" disabled={ocupado} onClick={rechazar}>
                      {sending === 'deny' ? 'Rechazando…' : motivo ? 'Rechazar con motivo' : 'Rechazar'}
                    </Button>
                    <Button look="classic" variant="ghost" aria-expanded={msgOpen} disabled={ocupado} onClick={() => setMsgOpen((o) => !o)}>
                      Rechazar y decirle algo a Claude
                    </Button>
                    <span className="spacer" />
                    <Button
                      look="classic"
                      variant="ghost"
                      disabled={ocupado}
                      onClick={() =>
                        void run('terminal', async () => {
                          await decidePermission(p, 'terminal')
                          leave()
                        })
                      }
                    >
                      Responder en la terminal
                    </Button>
                  </div>
                  {destructivo ? (
                    <p id={`${titleId}-nota`} className="pdr-nota">
                      «Permitir siempre» no está disponible para comandos destructivos: siempre vas a tener que decidirlo.
                    </p>
                  ) : (
                    <p className="pdr-hint">«{alwaysLabel(kind)}» crea una regla en este espacio: los pedidos iguales se aprueban solos. Se quita desde Reglas guardadas.</p>
                  )}
                  {error && (
                    <p className="pdr-error" role="alert">
                      No se pudo enviar la respuesta: {error}
                    </p>
                  )}
                </>
              )}
            </section>
          </div>
        )}
      </div>
    </aside>
  )
}
