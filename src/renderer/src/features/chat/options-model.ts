import type { ChatRole } from '../../../../shared/chat'
import { canManageConv } from '../../../../shared/chat-retention'

export type ChatModalKind = 'members' | 'invite' | 'editTeam' | 'clear'

export interface OptionsInput {
  kind: 'team' | 'dm'
  role?: ChatRole
  extras: boolean
}

export interface OptionsShape {
  /** Invitar y editar el equipo: van en la barra bajo el título, no en el panel. */
  manage: boolean
  retention: 'edit' | 'view' | 'none'
  clear: boolean
}

export function optionsFor(o: OptionsInput): OptionsShape {
  const team = o.kind === 'team'
  const manages = canManageConv(o.kind, o.role)
  return {
    manage: team && manages,
    retention: !team || !o.extras ? 'none' : manages ? 'edit' : 'view',
    clear: o.extras && manages
  }
}
