import type { ChatProfile, ChatSnapshot } from '../../../../shared/chat'

/** La gente que el chat ya conoce: primero los directos, después los miembros. Sin vos ni repetidos; sin sesión, nadie. */
export function knownPeople(snap: ChatSnapshot | null, members: readonly ChatProfile[]): ChatProfile[] {
  if (snap?.auth.status !== 'signedIn') return []
  const me = snap.auth.me.id
  const byId = new Map<string, ChatProfile>()
  for (const p of [...snap.threads.map((t) => t.other), ...members]) {
    if (p.id !== me && !byId.has(p.id)) byId.set(p.id, p)
  }
  return [...byId.values()]
}
