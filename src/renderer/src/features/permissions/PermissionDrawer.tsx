import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { Account, PermissionPrompt, Workspace } from '../../../../shared/types'
import { alwaysLabel, changesOf, destructivoDe, explanationOf, filesOf, kindOf, type FileChange } from '../../../../shared/permissions-core'
import { captureOpener } from '../../return-focus'
import { atraparTab, focusables } from '../../focus-trap'
import { LogoMark } from '../../Logo'
import { PermissionIcon, WarningIcon, CloseIcon } from '../../icons/SlothIcons'
import { cleanError } from '../../format'
import { Button, IconButton, Tabs, tabPanelProps } from '../../ui'
import { useExit } from '../../ui/useExit'
import { decidePermission, rejectAndTell } from './api'
import { comandoDe, elegirPedido, riesgoDe, siguiente, textoEtiquetaPendientes } from './cajon-core'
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
  onTab: (t: PermissionTab) => void
  onClose: () => void
}

type Vista = 'cmd' | 'cambios' | 'archivos'

const isText = (el: EventTarget | null): boolean => el instanceof HTMLElement && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT')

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

export function PermissionDrawer({ prompts, workspaces, accounts, tab, initialId, onTab, onClose }: Props): React.JSX.Element {
  const [currentId, setCurrentId] = useState<string | null>(initialId)
  const [vista, setVista] = useState<Vista>('cmd')
  const [msgOpen, setMsgOpen] = useState(false)
  const [msg, setMsg] = useState('')
  const [sending, setSending] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const titleId = useId()
  const idBase = useId()
  const rootRef = useRef<HTMLElement | null>(null)
  const msgRef = useRef<HTMLTextAreaElement>(null)
  const { data, error: loadError } = usePermissionsList()
  const chat = useChatSendAlways()
  const [restore] = useState(captureOpener)
  const [closing, leave] = useExit(onClose)

  const n = prompts.length
  const idx = elegirPedido(
    prompts.map((x) => x.id),
    currentId
  )
  const p = n ? prompts[idx] : null
  const ws = useMemo(() => (p ? workspaces.find((w) => w.id === p.workspaceId) : undefined), [p, workspaces])
  const acc = useMemo(() => (ws ? accounts.find((a) => a.id === ws.accountId) : undefined), [ws, accounts])

  const kind = p ? kindOf(p.tool) : 'other'
  const input = p?.input
  const changes = useMemo(() => (p && kind === 'edit' ? changesOf(p.tool, p.input) : []), [p, kind])
  const files = useMemo(() => (p && kind === 'edit' ? filesOf(p.tool, p.input) : []), [p, kind])
  const destructivo = useMemo(() => (input ? destructivoDe(kind, input) : null), [kind, input])
  const riesgo = riesgoDe(destructivo)
  const explanation = p ? explanationOf(p.input) : undefined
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
    if (root && !root.contains(document.activeElement)) (root.querySelector<HTMLElement>('[data-perm-primary]') ?? focusables(root)[0] ?? root).focus()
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
    if (msgOpen) msgRef.current?.focus()
  }, [msgOpen])

  const go = (delta: number): void => {
    if (n) setCurrentId(prompts[siguiente(n, idx, delta)].id)
  }

  const run = async (key: string, fn: () => Promise<void>): Promise<void> => {
    if (!p || sending) return
    setSending(key)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(cleanError(e))
    }
    setSending(null)
  }

  const onKey = (e: KeyboardEvent<HTMLElement>): void => {
    if (tab !== 'pedidos' || isText(e.target) || n < 2) return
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
              {prompts.map((q, i) => {
                const wsQ = workspaces.find((w) => w.id === q.workspaceId)
                const r = riesgoDe(destructivoDe(kindOf(q.tool), q.input))
                return (
                  <button
                    key={q.id}
                    type="button"
                    className={`pdr-card${i === idx ? ' is-on' : ''}`}
                    aria-current={i === idx}
                    onClick={() => setCurrentId(q.id)}
                  >
                    <span className={`pdr-card-ico ${r.cls}`} aria-hidden="true">
                      {r.cls === 'danger' ? <WarningIcon size={14} /> : <PermissionIcon size={14} />}
                    </span>
                    <span className="pdr-card-main">
                      <span className="pdr-card-ws">{wsQ?.name ?? 'Espacio borrado'}</span>
                      <span className="pdr-card-cmd mono">{comandoDe(q.tool, q.input)}</span>
                    </span>
                    <span className={`pdr-chip ${r.cls}`}>{r.label}</span>
                  </button>
                )
              })}
            </div>

            <section className="pdr-review" aria-label="Revisar el pedido">
              {!p ? (
                <div className="pdr-empty">
                  <span className="pdr-empty-logo">
                    <LogoMark size={64} />
                  </span>
                  <div className="pdr-empty-title">No hay pedidos pendientes</div>
                  <div className="pdr-empty-sub">Claude no espera nada de vos. Los pedidos nuevos aparecen acá.</div>
                </div>
              ) : (
                <>
                  <div className="pdr-review-head">
                    <span className="pdr-ws">{ws?.name ?? 'Espacio borrado'}</span>
                    <span className={`pdr-chip ${riesgo.cls}`}>{riesgo.label}</span>
                    <span className="pdr-acc">{acc?.label ?? 'Cuenta borrada'}</span>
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
                    <label className="pdr-msg">
                      <span className="pdr-cap">Decile a Claude qué hacer en cambio</span>
                      <textarea
                        ref={msgRef}
                        rows={2}
                        value={msg}
                        disabled={sending !== null}
                        placeholder="Ej.: usá la base de dev, no staging"
                        onChange={(e) => setMsg(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key !== 'Enter' || e.shiftKey) return
                          e.preventDefault()
                          const text = msg.trim()
                          if (!text) return
                          void run('text', async () => {
                            await rejectAndTell(p, text)
                            setMsg('')
                          })
                        }}
                      />
                      <span className="pdr-hint">Enter envía · Shift + Enter hace un salto de línea · Esc cierra</span>
                    </label>
                  )}

                  <div className="pdr-actions">
                    <Button
                      look="classic"
                      variant="primary"
                      data-perm-primary
                      disabled={sending !== null}
                      onClick={() => void run('allow', () => decidePermission(p, 'allow'))}
                    >
                      {sending === 'allow' ? 'Permitiendo…' : 'Permitir una vez'}
                    </Button>
                    <Button
                      look="classic"
                      className={destructivo ? 'pdr-off' : undefined}
                      disabled={sending !== null || !!destructivo}
                      aria-describedby={destructivo ? `${titleId}-nota` : undefined}
                      onClick={() => void run('always', () => decidePermission(p, 'allowAlways'))}
                    >
                      {alwaysLabel(kind)}
                    </Button>
                    <Button look="classic" variant="ghost" className="danger" disabled={sending !== null} onClick={() => void run('deny', () => decidePermission(p, 'deny'))}>
                      {sending === 'deny' ? 'Rechazando…' : 'Rechazar'}
                    </Button>
                    <Button look="classic" variant="ghost" aria-expanded={msgOpen} disabled={sending !== null} onClick={() => setMsgOpen((o) => !o)}>
                      Rechazar y decirle algo a Claude
                    </Button>
                    <span className="spacer" />
                    <Button
                      look="classic"
                      variant="ghost"
                      disabled={sending !== null}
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
