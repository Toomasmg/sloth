export type FaseBusqueda = 'idle' | 'buscando' | 'nueva' | 'bajando' | 'al-dia' | 'error'

export function textoBusqueda(fase: FaseBusqueda, version?: string): string | null {
  switch (fase) {
    case 'idle':
      return null
    case 'buscando':
      return 'Buscando actualizaciones…'
    case 'nueva':
      return version ? `Hay una versión nueva (${version}).` : 'Hay una versión nueva.'
    case 'bajando':
      return version ? `Descargando ${version}…` : 'Descargando…'
    case 'al-dia':
      return 'Tenés la última versión.'
    case 'error':
      return 'No se pudo buscar. Probá de nuevo.'
  }
}

export function faseDeEstado(estado: 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'error', alDia?: boolean): FaseBusqueda {
  switch (estado) {
    case 'checking':
      return 'buscando'
    case 'available':
    case 'ready':
      return 'nueva'
    case 'downloading':
      return 'bajando'
    case 'error':
      return 'error'
    case 'idle':
      return alDia ? 'al-dia' : 'idle'
  }
}
