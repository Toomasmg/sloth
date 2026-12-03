import { memo, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { ArrowBendUpLeft } from '@phosphor-icons/react'
import { RefreshIcon, SpinnerIcon, CopyIcon, MoreIcon, PencilIcon, TrashIcon, WarningIcon } from '../../icons/SlothIcons'
import { CHAT_REACTIONS, type ChatMessage, type ChatReactionEmoji } from '../../../../shared/chat'
import { IconButton, Tooltip, toast } from '../../ui'
import { Av, LinkedText, timeLabel } from './view-utils'
import { ConfirmInline } from './teams/shared'
import { menuActions, menuPlacement, menuSide, type MsgAction } from './message-menu'
import { removeMessage, retrySend, errText, toggleReaction } from './store'

const REACTION_NAMES: Record<ChatReactionEmoji, string> = {
  '👍': 'Me gusta',
  '❤️': 'Me encanta',
  '😂': 'Jajaja',
  '🎉': 'Festejo',
  '😮': 'Sorpresa',
  '😢': 'Tristeza',
  '🙏': 'Gracias',
  '👀': 'Lo estoy mirando'
}

interface Props {
  msg: ChatMessage
  mine: boolean
  me?: { id: string; login: string }
  /** Primer mensaje de una tanda del mismo autor: lleva avatar y nombre. */
  head: boolean
  /** El servidor tiene la 0004: editar, borrar, responder y reaccionar. */
  extras: boolean
  /** «Visto» va debajo de este mensaje (solo en directos). */
  seen: boolean
  flash: boolean
  onReply(m: ChatMessage): void
  onEdit(m: ChatMessage): void
  onJump(id: string): void
}

const MENU_EMOJIS = CHAT_REACTIONS.slice(0, 6)

const ACTION_LABEL: Record<MsgAction, string> = {
  reply: 'Responder',
  copy: 'Copiar texto',
  edit: 'Editar mensaje',
  delete: 'Eliminar mensaje'
}

const ACTION_ICON: Record<MsgAction, React.JSX.Element> = {
  reply: <ArrowBendUpLeft size={14} />,
  copy: <CopyIcon size={14} />,
  edit: <PencilIcon size={14} />,
  delete: <TrashIcon size={14} />
}

export const MessageItem = memo(function MessageItem({ msg, mine, me, head, extras, seen, flash, onReply, onEdit, onJump }: Props): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [below, setBelow] = useState(false)
  const liRef = useRef<HTMLLIElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const moreRef = useRef<HTMLButtonElement>(null)
  const menuId = useId()
  const deleted = msg.deletedAt !== undefined
  const sent = msg.status === 'sent'
  const name = msg.author.login === 'ex-miembro' ? 'Ex miembro' : msg.author.name || msg.author.login
  // El nombre lo elige cada uno y puede repetir el de otro: el login es lo único que lo identifica.
  const showLogin = msg.author.login !== 'ex-miembro' && !!msg.author.name && msg.author.name.toLowerCase() !== msg.author.login.toLowerCase()
  const menuOpen = open && !deleted
  const canAct = extras && sent && !deleted && !!me
  const quote = deleted ? undefined : msg.replyTo

  const copy = (): void => {
    window.sloth.clipboardWrite(msg.body).then(
      () => toast({ tone: 'success', message: 'Copiado' }),
      (e: unknown) => toast({ tone: 'danger', message: errText(e) })
    )
  }
  const react = (e: ChatReactionEmoji): void => {
    if (me) toggleReaction(msg, e, me)
  }
  const doRemove = (): void => {
    setConfirming(false)
    removeMessage(msg).catch((e: unknown) => toast({ tone: 'danger', message: errText(e) }))
  }

  const actions = menuActions({ mine, canAct, failed: msg.status === 'failed' })
  const side = menuSide(mine)

  useLayoutEffect(() => {
    if (!menuOpen) return
    const view = liRef.current?.closest('.f-chat-scroll')?.getBoundingClientRect()
    const anchor = moreRef.current?.getBoundingClientRect()
    if (view && anchor) setBelow(menuPlacement(anchor.top, anchor.bottom, view.top, view.bottom, menuRef.current?.offsetHeight ?? 160) === 'below')
    menuRef.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus()
  }, [menuOpen])

  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: PointerEvent): void => {
      if (!(e.target as Element).closest(`[data-menu="${CSS.escape(menuId)}"]`)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [menuOpen, menuId])

  const closeMenu = (back: boolean): void => {
    setOpen(false)
    if (back) moreRef.current?.focus()
  }

  const run = (a: MsgAction): void => {
    closeMenu(a === 'copy')
    if (a === 'reply') onReply(msg)
    else if (a === 'copy') copy()
    else if (a === 'edit') onEdit(msg)
    else setConfirming(true)
  }

  const onMenuKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      closeMenu(true)
      return
    }
    if (e.key === 'Tab') {
      closeMenu(true)
      return
    }
    const keys: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])]
    if (e.key === 'Home' || e.key === 'End' || e.key in keys) {
      e.preventDefault()
      const at = items.indexOf(document.activeElement as HTMLElement)
      const to = e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : (at + keys[e.key] + items.length) % items.length
      items[to]?.focus()
    }
  }

  const openMenu = (e: MouseEvent): void => {
    if (deleted) return
    e.preventDefault()
    setOpen(true)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLLIElement>): void => {
    if (e.target !== e.currentTarget || deleted) return
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
      e.preventDefault()
      setOpen(true)
    }
  }

  const cls = ['f-chat-msg', mine && 'mine', menuOpen && 'menu-open', head && 'head', flash && 'flash', msg.status === 'failed' && 'failed', deleted && 'deleted']
    .filter(Boolean)
    .join(' ')

  return (
    <li
      className={cls}
      data-mid={msg.id}
      ref={liRef}
      tabIndex={0}
      aria-haspopup={deleted ? undefined : 'menu'}
      aria-expanded={deleted ? undefined : menuOpen}
      aria-controls={menuOpen ? menuId : undefined}
      onContextMenu={openMenu}
      onKeyDown={onKeyDown}
    >
      {!mine && (head ? <Av src={msg.author.avatarUrl} initial={msg.author.login} size={28} /> : <span className="f-chat-av-gap" aria-hidden="true" />)}
      <div className="f-chat-msg-body">
        {head && (
          <div className="f-chat-msg-head">
            {!mine && <strong>{name}</strong>}
            {!mine && showLogin && <span className="f-chat-msg-login">@{msg.author.login}</span>}
            {msg.via === 'claude' && (
              <span className="f-chat-via" title={`Lo mandó Claude Code en nombre de ${name}`}>
                vía Claude
              </span>
            )}
            <time dateTime={new Date(msg.createdAt).toISOString()}>{timeLabel(msg.createdAt)}</time>
          </div>
        )}
        <div className="f-chat-bubble-wrap">
          <div className="f-chat-bubble">
            {(!head || mine) && <span className="sr-only">{name}: </span>}
            {quote && (
              <button type="button" className="f-chat-quote" onClick={() => onJump(quote.id)} aria-label={`Ir al mensaje citado de ${quote.authorLogin}`}>
                <strong>@{quote.authorLogin}</strong>
                <span>{quote.deleted ? 'Mensaje eliminado' : quote.excerpt}</span>
              </button>
            )}
            {deleted ? (
              <p className="f-chat-text f-chat-text-gone">Mensaje eliminado</p>
            ) : (
              <p className="f-chat-text">
                <LinkedText text={msg.body} meLogin={me?.login} />
                {msg.editedAt !== undefined && (
                  <span className="f-chat-edited" title={`Editado ${new Date(msg.editedAt).toLocaleString('es-AR')}`}>
                    {' '}
                    (editado)
                  </span>
                )}
              </p>
            )}
          </div>
          {!deleted && (
            <div className={`f-chat-msg-more ${side}`} data-menu={menuId}>
              <IconButton
                ref={moreRef}
                label="Acciones del mensaje"
                size="sm"
                icon={<MoreIcon size={14} />}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-controls={menuOpen ? menuId : undefined}
                onClick={() => setOpen((v) => !v)}
              />
              {menuOpen && (
                <div
                  className={`f-chat-menu ${side}${below ? ' below' : ''}`}
                  id={menuId}
                  ref={menuRef}
                  role="menu"
                  aria-label="Acciones del mensaje"
                  onKeyDown={onMenuKey}
                >
                  {canAct && (
                    <div className="f-chat-menu-emojis" role="group" aria-label="Reaccionar">
                      {MENU_EMOJIS.map((e) => {
                        const own = !!me && !!msg.reactions?.find((r) => r.emoji === e)?.userIds.includes(me.id)
                        return (
                          <button
                            key={e}
                            type="button"
                            role="menuitemcheckbox"
                            aria-checked={own}
                            aria-label={REACTION_NAMES[e]}
                            className="f-chat-menu-emoji"
                            onClick={() => {
                              closeMenu(false)
                              react(e)
                            }}
                          >
                            {e}
                          </button>
                        )
                      })}
                    </div>
                  )}
                  {actions.map((a) => (
                    <button key={a} type="button" role="menuitem" className={`f-chat-menu-item${a === 'delete' ? ' danger' : ''}`} onClick={() => run(a)}>
                      {ACTION_ICON[a]}
                      {ACTION_LABEL[a]}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {!deleted && msg.reactions && msg.reactions.length > 0 && (
          <div className="f-chat-reacts">
            {msg.reactions.map((r) => {
              const own = !!me && r.userIds.includes(me.id)
              return (
                <Tooltip key={r.emoji} text={r.logins.join(', ')} placement="top">
                  <button
                    type="button"
                    className="f-chat-react"
                    aria-pressed={own}
                    aria-label={`${r.emoji} ${r.userIds.length}, ${REACTION_NAMES[r.emoji]}`}
                    disabled={!canAct}
                    onClick={() => react(r.emoji)}
                  >
                    <span aria-hidden="true">{r.emoji}</span>
                    <span aria-hidden="true">{r.userIds.length}</span>
                  </button>
                </Tooltip>
              )
            })}
          </div>
        )}

        {msg.status === 'sending' && (
          <span className="f-chat-state">
            <SpinnerIcon size={12} className="f-chat-spin" />
            Enviando…
          </span>
        )}
        {msg.status === 'failed' && (
          <span className="f-chat-state err">
            <WarningIcon size={12} />
            No se envió ·{' '}
            <button type="button" className="f-chat-retry" onClick={() => void retrySend(msg)}>
              <RefreshIcon size={12} />
              Reintentar
            </button>
          </span>
        )}
        {msg.status === 'failed' && msg.error && <span className="hint f-chat-errline">{msg.error}</span>}
        {seen && <span className="f-chat-seen">Visto</span>}

        {confirming && (
          <ConfirmInline
            id={`del-${msg.id}`}
            message="¿Eliminar el mensaje? Lo deja de ver todo el equipo."
            confirmLabel="Eliminar"
            onConfirm={doRemove}
            onCancel={() => setConfirming(false)}
          />
        )}
      </div>

    </li>
  )
})
