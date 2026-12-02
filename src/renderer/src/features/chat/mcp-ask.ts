import type { ChatAuth } from '../../../../shared/chat'
import type { ChatMcpAsk, ChatMcpGrant } from '../../../../shared/chat-mcp'

export const segundosRestantes = (expiresAt: number, now: number): number => Math.max(0, Math.ceil((expiresAt - now) / 1000))

export const GRACIA_MS = 600

/** Un clic repetido sobre el pedido que acaba de aparecer no cuenta como respuesta. */
export const respondible = (desde: number, now: number): boolean => now - desde >= GRACIA_MS

export const vigentes = (asks: ChatMcpAsk[], now: number): ChatMcpAsk[] => asks.filter((a) => a.expiresAt > now)

export const ordenarGrants = (grants: ChatMcpGrant[]): ChatMcpGrant[] =>
  [...grants].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es') || a.accountId.localeCompare(b.accountId) || a.conv.id.localeCompare(b.conv.id))

export const alternarCuenta = (ids: readonly string[], id: string, on: boolean): string[] =>
  on ? (ids.includes(id) ? [...ids] : [...ids, id]) : ids.filter((x) => x !== id)

/** Cambia cuando entra, sale o cambia la persona del chat: el «sin preguntar» de Claude depende de quién es. */
export const claveSesion = (auth: ChatAuth): string => (auth.status === 'signedIn' ? `in:${auth.me.id}` : auth.status)
