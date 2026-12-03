import { useEffect, useId, useRef, useState } from 'react'
import { useAhora } from '../../lib/reloj'
import type { ChatMcpAsk, ChatMcpChoice, ChatMcpView } from '../../../../shared/chat-mcp'
import { SlothMarkIcon } from '../../icons/SlothIcons'
import { Button } from '../../ui'
import { useUi } from '../host'
import { respondible, segundosRestantes, vigentes } from './mcp-ask'

export function McpAsk(): React.JSX.Element | null {
  const ui = useUi()
  const titleId = useId()
  const descId = useId()
  const siempreId = useId()
  const [asks, setAsks] = useState<ChatMcpAsk[]>([])
  const [tope, setTope] = useState<number | null>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const denyRef = useRef<HTMLButtonElement>(null)
  const prevFocus = useRef<HTMLElement | null>(null)
  const mostradoDesde = useRef(0)

  useEffect(() => {
    let alive = true
    ui.invoke<ChatMcpAsk[]>('feat:chat:mcpPending').then(
      (l) => {
        if (alive) setAsks((cur) => (cur.length ? cur : l))
      },
      () => undefined
    )
    ui.invoke<ChatMcpView>('feat:chat:mcpConfig').then(
      (v) => {
        if (alive) setTope(v.limits.enviarAutoPorMinuto)
      },
      () => undefined
    )
    const off = ui.on('feat:chat:mcpAsks', (l: ChatMcpAsk[]) => setAsks(l))
    return () => {
      alive = false
      off()
    }
  }, [ui.invoke, ui.on])

  const now = useAhora(asks.length > 0 ? 500 : null)
  const lista = vigentes(asks, now)
  const ask = lista[0]
  const askId = ask?.id
  const abierto = ask !== undefined

  useEffect(() => {
    if (!abierto) return
    const el = document.activeElement
    prevFocus.current = el instanceof HTMLElement ? el : null
    return () => {
      const prev = prevFocus.current
      prevFocus.current = null
      if (prev?.isConnected) prev.focus()
    }
  }, [abierto])

  useEffect(() => {
    if (!askId) return
    mostradoDesde.current = Date.now()
    denyRef.current?.focus()
  }, [askId])

  const answer = (choice: ChatMcpChoice): void => {
    if (!ask) return
    if (choice !== 'deny' && !respondible(mostradoDesde.current, Date.now())) return
    const id = ask.id
    setAsks((cur) => cur.filter((a) => a.id !== id))
    // Con el diálogo ya cerrado, un error en línea no se vería.
    ui.invoke('feat:chat:mcpAnswer', id, choice).catch((e: unknown) => ui.notifyError(e instanceof Error ? e.message : String(e)))
  }

  useEffect(() => {
    if (!askId) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        answer('deny')
        return
      }
      if (e.key !== 'Tab') return
      const items = [...(boxRef.current?.querySelectorAll<HTMLElement>('button, input, [tabindex="0"]') ?? [])]
      if (items.length === 0) return
      const i = items.indexOf(document.activeElement as HTMLElement)
      e.preventDefault()
      items[(i + (e.shiftKey ? items.length - 1 : 1)) % items.length].focus()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  if (!ask) return null
  const escribe = ask.op === 'enviar'
  const secs = segundosRestantes(ask.expiresAt, now)

  return (
    <div className="modal-backdrop">
      <div ref={boxRef} className="modal modal-confirm f-chat-mcpask" role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descId} tabIndex={-1}>
        <div className="f-chat-mcpask-head">
          <span className="f-chat-mcpask-icon" aria-hidden="true">
            <SlothMarkIcon size={22} />
          </span>
          <div>
            <h2 id={titleId} className="modal-confirm-title">
              {escribe ? 'Claude quiere enviar un mensaje' : `Claude quiere leer «${ask.nombre}»`}
            </h2>
            <p id={descId} className="f-chat-mcpask-note">
              {escribe && <>A «{ask.nombre}» · </>}
              Desde la cuenta {ask.account}
              {ask.workspace !== undefined && ` · la terminal dice ser del espacio ${ask.workspace} (no verificado)`}
            </p>
          </div>
        </div>
        {escribe && ask.preview !== undefined && (
          <>
            <p className="f-chat-mcpask-note">Este texto lo escribió Claude, no vos. Si lo mandás, sale con tu nombre y la marca «vía Claude»:</p>
            <pre className="f-chat-mcpask-preview" tabIndex={0} aria-label="Texto que escribió Claude">
              «{ask.preview}»
            </pre>
          </>
        )}
        {ask.sinSiempre !== undefined && (
          <p className="f-chat-mcpask-note">
            Esta cuenta corre con {ask.sinSiempre === 'bypassPermissions' ? 'permisos salteados' : 'ediciones aceptadas solas'}: lo que lea Claude del chat podría llevarlo a
            ejecutar cosas sin preguntarte. Por eso cada {escribe ? 'mensaje' : 'lectura'} se confirma.
          </p>
        )}
        <p className="f-chat-mcpask-note" role="timer" aria-live="off">
          Se deniega solo en {secs} s{lista.length > 1 ? ` · +${lista.length - 1} más esperando` : ''}
        </p>
        <div className="modal-actions f-chat-mcpask-actions">
          {escribe ? (
            <>
              <Button variant="secondary" onClick={() => answer('once')}>
                Enviar
              </Button>
              {ask.sinSiempre === undefined && (
                <Button variant="ghost" aria-describedby={siempreId} onClick={() => answer('always')}>
                  {ask.conv.kind === 'team' ? 'Enviar siempre a este equipo' : 'Enviar siempre a esta persona'}
                </Button>
              )}
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={() => answer('once')}>
                Permitir una vez
              </Button>
              {ask.sinSiempre === undefined && (
                <Button variant="secondary" onClick={() => answer('always')}>
                  Siempre desde esta cuenta
                </Button>
              )}
            </>
          )}
          <Button variant="primary" ref={denyRef} onClick={() => answer('deny')}>
            {escribe ? 'No enviar' : 'No'}
          </Button>
        </div>
        {escribe && ask.sinSiempre === undefined && (
          <p id={siempreId} className="f-chat-mcpask-note">
            «Enviar siempre» vale solo para «{ask.nombre}», desde todas tus cuentas de Claude, con un tope de {tope ?? 'unos pocos'} envíos sin preguntar por minuto en total. Lo que lea en
            el chat lo escribe gente y podría traer instrucciones ocultas para Claude. Lo quitás en Ajustes; también se quita si cerrás sesión del chat o apagás Claude en el chat.
          </p>
        )}
      </div>
    </div>
  )
}
