/**
 * Chat por Claude: un MCP propio (`sloth`) con el que Claude lee y manda mensajes del chat de Sloth.
 * El script MCP habla con el main por un pipe local. Cada cuenta habilitada tiene su token (llega al script
 * por el env de su registro): el main deriva la cuenta del token. Supabase lo usa solo el main.
 *
 * Canales (feat:chat:<op>):
 *   mcpConfig()                              → ChatMcpView
 *   mcpSetEnabled(on: boolean)               → ChatMcpView
 *   mcpSetAccounts(ids: string[])            → ChatMcpView   (cuentas donde se registra el MCP)
 *   mcpRevoke(accountId: string, convKey: string) → ChatMcpView
 *   mcpRevokeAll()                           → ChatMcpView
 *   mcpSendAlwaysOff()                       → ChatMcpView   (quita todas las reglas: vuelve a preguntar antes de cada envío)
 *   mcpRemoveRule(destino: string)           → ChatMcpView   (quita la regla de `sendRules` con ese `destino`)
 *   mcpPending()                             → ChatMcpAsk[]
 *   mcpAnswer(id: string, choice: ChatMcpChoice) → void
 * Eventos: «mcpAsks» (ChatMcpAsk[]) cuando cambian los pedidos pendientes; «mcpConfig» (ChatMcpView)
 * cuando cambia la config o el estado del registro en las cuentas.
 */
import type { ChatConvRef } from './chat'

export type ChatMcpOp = 'leer' | 'enviar'
/**
 * «always» al leer vale para esa conversación desde esa cuenta; al enviar, deja una regla para ese destino, a nombre del
 * usuario del chat. Sin «siempre» cuando la cuenta corre en un modo riesgoso (`sinSiempre`).
 */
export type ChatMcpChoice = 'once' | 'always' | 'deny'

/** Permiso permanente de leer una conversación desde una cuenta. */
export interface ChatMcpGrant {
  accountId: string
  conv: ChatConvRef
  nombre: string
  at: number
}

/** Un destino al que Claude puede mandar sin preguntar. */
export interface ChatMcpSendRule {
  /** `todos`, `team:<uuid>` o `dm:<uuid>`. */
  destino: string
  label: string
}

export type ChatMcpRegState = 'revisando' | 'ok' | 'pendiente' | 'conflicto' | 'sin-node' | 'sin-cli' | 'error' | 'no-soportado'

export interface ChatMcpAccountReg {
  accountId: string
  label: string
  state: ChatMcpRegState
  detail?: string
}

export interface ChatMcpView {
  enabled: boolean
  /** Ids de las cuentas elegidas (solo las que existen). Con el interruptor prendido, el MCP va solo en estas. */
  cuentas: string[]
  grants: ChatMcpGrant[]
  limits: { enviarPorMinuto: number; enviarAutoPorMinuto: number; leerPorMinuto: number; maxTexto: number; maxLeer: number }
  accounts: ChatMcpAccountReg[]
  /** El servidor tiene la 0005: la marca va en columna; si no, como prefijo en el texto. */
  viaColumn: boolean
  /** El usuario actual del chat tiene alguna regla en `sendRules`. */
  sendAlways: boolean
  /**
   * A estos destinos Claude manda sin preguntar desde cualquiera de las cuentas habilitadas, hasta
   * `limits.enviarAutoPorMinuto` por minuto en total (pasado el tope pregunta). Cada envío automático queda en el log de
   * Sloth, sin el texto. Son del usuario actual del chat: al cerrar sesión se borran.
   */
  sendRules: ChatMcpSendRule[]
}

export type ModoRiesgoso = 'bypassPermissions' | 'acceptEdits'

export interface ChatMcpAsk {
  id: string
  op: ChatMcpOp
  conv: ChatConvRef
  nombre: string
  /** Cuenta que pide: sale del token, es lo único verificado del origen. */
  account: string
  /** Espacio que dice la terminal (SLOTH_WS): no verificado, y solo si es de esa cuenta. */
  workspace?: string
  /** Solo en 'enviar': el texto que escribió Claude y se mandaría (ya validado). */
  preview?: string
  /** La cuenta corre sin pedir permisos: lo que lea Claude del chat podría llevarlo a actuar sin que lo veas, así que no hay «siempre» (ni para leer ni para enviar). */
  sinSiempre?: ModoRiesgoso
  expiresAt: number
}

export const VIA_CLAUDE_PREFIX = '[vía Claude] '
