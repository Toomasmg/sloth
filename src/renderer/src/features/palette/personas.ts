import type { ChatProfile, ChatSnapshot } from '../../../../shared/chat'

/** Cómo aparece una persona en la paleta. El @login va siempre a la vista: el nombre lo eligió ella. */
export const entradaDePersona = (p: ChatProfile): { id: string; title: string; subtitle: string } => ({ id: `palette:person:${p.id}`, title: p.name || p.login, subtitle: `@${p.login}` })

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
