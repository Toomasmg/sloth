import type { TipoActividad } from '../../../../shared/tickets'

const ETIQUETAS: Record<TipoActividad, string> = { comentario: 'Comentario', estado: 'Estado', creado: 'Creado', horas: 'Horas' }

/** El tipo viene de main, pero un valor que no se conoce no rompe la lista. */
export function etiquetaActividad(tipo: string): string {
  return Object.hasOwn(ETIQUETAS, tipo) ? ETIQUETAS[tipo as TipoActividad] : 'Actividad'
}
