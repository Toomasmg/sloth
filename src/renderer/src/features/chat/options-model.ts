export type ChatModalKind = 'members' | 'editTeam' | 'clear'

export interface OptionsInput {
  kind: 'team' | 'dm'
  role?: string
  extras: boolean
}

export interface OptionsShape {
  invite: boolean
  retention: 'edit' | 'view' | 'none'
  clear: boolean
  leave: boolean
  editPhoto: boolean
}

export function optionsFor(o: OptionsInput): OptionsShape {
  const team = o.kind === 'team'
  const manages = team && (o.role === 'owner' || o.role === 'admin')
  return {
    invite: manages,
    retention: !team || !o.extras ? 'none' : manages ? 'edit' : 'view',
    clear: o.extras && (!team || manages),
    leave: team,
    editPhoto: manages
  }
}
