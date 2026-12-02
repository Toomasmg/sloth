import { SidePanel } from '../../ui/SidePanel'
import { useEffect, useState, useSyncExternalStore, type KeyboardEvent } from 'react'
import { ChatsCircle } from '@phosphor-icons/react'
import type { ChatThread } from '../../../../shared/chat'
import { convKey } from '../../../../shared/chat'
import { useUi } from '../host'
import { Conversation, type ChatModalKind } from './Conversation'
import { ConvList, type ListModal } from './ConvList'
import { ClearDialog, RetentionDialog } from './ConvSettings'
import { composeIntent } from './type-to-compose'
import { InviteDialog, JoinByCode, MembersPanel, TeamEditor } from './teams'
import { LIST_W, THREAD_W, drawerWidth, isNarrow, personasLabel } from './drawer-layout'
import {
  closeChat,
  openChat,
  sendView,
  showChatList,
  teamOf,
  threadOf,
  useChatAttach,
  useChatSnapshot,
  useDrawer
} from './store'
import { CloseChatButton } from './view-utils'
import { EmptyState } from '../../ui'

type Modal = ListModal | ChatModalKind | null

const subscribeResize = (cb: () => void): (() => void) => {
  window.addEventListener('resize', cb)
  return () => window.removeEventListener('resize', cb)
}
const useWinW = (): number => useSyncExternalStore(subscribeResize, () => window.innerWidth)

/** Drawer lateral del chat. Se monta solo mientras está abierto (sin costo cuando está cerrado). */
export function ChatDrawer(): React.JSX.Element {
  const ui = useUi()
  useChatAttach(ui)
  const d = useDrawer()
  const snap = useChatSnapshot()
  const [modal, setModal] = useState<Modal>(null)
  const [listOpen, setListOpen] = useState(true)
  const key = d.conv ? convKey(d.conv) : 'list'

  // Qué mira el usuario (para no leídos y avisos en main). Al cerrar: open false.
  useEffect(() => {
    sendView(d.conv ? { open: true, conv: d.conv } : { open: true })
    return () => sendView({ open: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const team = d.conv?.kind === 'team' ? teamOf(snap, d.conv.id) : undefined
  const thread = d.conv?.kind === 'dm' ? threadOf(snap, d.conv.id) : undefined
  const close = (): void => setModal(null)

  const showConv = !!d.conv && (!!team || !!thread)

  // Con un modal abierto, Esc cierra el modal; si no, lo cierra el SidePanel. Con una conversación
  // abierta, escribir (o pegar) con el foco en el panel pero fuera de un campo va a la caja de mensaje.
  // El listener vive acá y no en window: la terminal y los demás paneles no pierden sus teclas.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    if (modal) {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      setModal(null)
      return
    }
    if (!showConv || e.defaultPrevented) return
    const t = e.target as HTMLElement
    const tag = t.tagName.toLowerCase()
    const intent = composeIntent({
      key: e.key,
      ctrlKey: e.ctrlKey,
      altKey: e.altKey,
      metaKey: e.metaKey,
      isComposing: e.nativeEvent.isComposing,
      target: {
        tag,
        editable: t.isContentEditable || tag === 'input' || tag === 'textarea' || tag === 'select',
        popup: !!t.closest('[role="menu"], [role="listbox"], [role="alertdialog"], .modal')
      }
    })
    if (intent) e.currentTarget.querySelector<HTMLTextAreaElement>('textarea[data-chat-composer]')?.focus()
  }

  const winW = useWinW()
  const narrow = isNarrow(winW)
  const showList = !narrow || !showConv
  const showThread = !narrow || showConv
  const listVisible = narrow || listOpen
  const activeKey = d.conv ? convKey(d.conv) : ''

  const conversation =
    showConv && d.conv ? (
      <Conversation
        key={convKey(d.conv)}
        conv={d.conv}
        title={team ? team.name : `@${thread!.other.login}`}
        subtitle={team ? personasLabel(team.memberCount) : (thread!.other.name ?? 'Mensaje directo')}
        photo={team ? team.photo : thread!.other.avatarUrl}
        initial={team ? team.name : thread!.other.login}
        role={team?.role}
        me={snap?.auth.status === 'signedIn' ? { id: snap.auth.me.id, login: snap.auth.me.login } : undefined}
        otherReadAt={thread?.otherReadAt}
        retentionHours={team?.retentionHours}
        narrow={narrow}
        listOpen={listOpen}
        onToggleList={() => setListOpen((v) => !v)}
        onBack={() => showChatList()}
        onClose={closeChat}
        onModal={(k) => setModal(k)}
      />
    ) : (
      <>
        <header className="f-chat-head f-chat-head-bare">
          <CloseChatButton onClick={closeChat} />
        </header>
        <EmptyState size="sm" as="h3" icon={<ChatsCircle size={28} />} title="Elegí una conversación" />
      </>
    )

  return (
    <SidePanel
      labelId="f-chat-title"
      bare
      onClose={closeChat}
      width={drawerWidth(listVisible, winW)}
      className="f-chat-side"
    >
      <div className="f-chat-drawer" onKeyDown={onKeyDown}>
        <h2 className="sr-only" id="f-chat-title">
          Chat del equipo
        </h2>
        {showList && (
          <div className="f-chat-list-wrap" style={{ width: narrow ? '100%' : listOpen ? LIST_W : 0 }} inert={!listVisible} data-open={listVisible}>
            {narrow && (
              <header className="f-chat-head f-chat-head-bare">
                <CloseChatButton onClick={closeChat} />
              </header>
            )}
            <ConvList snap={snap} ui={ui} activeKey={activeKey} onModal={(k) => setModal(k)} />
          </div>
        )}
        {showThread && (
          <section className="f-chat-thread" style={{ width: narrow ? '100%' : THREAD_W }}>
            {conversation}
          </section>
        )}

        {modal === 'newTeam' && (
          <TeamEditor
            onClose={close}
            onSaved={(t) => {
              close()
              openChat({ kind: 'team', id: t.id })
            }}
          />
        )}
        {modal === 'editTeam' && team && <TeamEditor team={team} onClose={close} onSaved={close} />}
        {modal === 'join' && (
          <JoinByCode
            onClose={close}
            onJoined={(t) => {
              close()
              openChat({ kind: 'team', id: t.id })
            }}
          />
        )}
        {modal === 'invite' && team && <InviteDialog team={team} onClose={close} />}
        {modal === 'retention' && team && <RetentionDialog team={team} onClose={close} />}
        {modal === 'clear' && d.conv && (team || thread) && (
          <ClearDialog conv={d.conv} title={team ? team.name : `@${thread!.other.login}`} onClose={close} />
        )}
        {modal === 'members' && team && (
          <MembersPanel
            team={team}
            onClose={close}
            onOpenDm={(th: ChatThread) => {
              close()
              openChat({ kind: 'dm', id: th.id })
            }}
            onLeft={() => {
              close()
              showChatList()
            }}
          />
        )}
      </div>
    </SidePanel>
  )
}
