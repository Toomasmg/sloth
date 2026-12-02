export type NivelPermiso = 'ver' | 'aprobar' | 'terminal'

interface Permisos {
  aprobar: boolean
  terminal: boolean
}

export interface Paso {
  op: 'aprobar' | 'terminal'
  on: boolean
}

// En Rust `terminal` no exige `aprobar`: (false, true) existe y se muestra como «terminal».
export function nivelDe(v: Permisos): NivelPermiso {
  if (v.terminal) return 'terminal'
  return v.aprobar ? 'aprobar' : 'ver'
}

// Primero se baja (terminal antes que aprobar) y después se sube (aprobar antes que terminal):
// ningún paso intermedio da más permiso que el de partida o el de llegada.
export function pasosPara(de: Permisos, a: NivelPermiso): Paso[] {
  const aprobar = a !== 'ver'
  const terminal = a === 'terminal'
  const pasos: Paso[] = []
  if (de.terminal && !terminal) pasos.push({ op: 'terminal', on: false })
  if (de.aprobar && !aprobar) pasos.push({ op: 'aprobar', on: false })
  if (!de.aprobar && aprobar) pasos.push({ op: 'aprobar', on: true })
  if (!de.terminal && terminal) pasos.push({ op: 'terminal', on: true })
  return pasos
}
