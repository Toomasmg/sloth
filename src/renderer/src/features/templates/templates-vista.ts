export type EstadoLista = 'cargando' | 'vacia' | 'sin-resultados' | 'ok'

export function estadoLista(loaded: boolean, total: number, visibles: number, q: string): EstadoLista {
  if (!loaded) return 'cargando'
  if (total === 0) return 'vacia'
  if (visibles === 0 && q.trim() !== '') return 'sin-resultados'
  return 'ok'
}

export function textoVacio(estado: EstadoLista, q: string): string {
  if (estado === 'sin-resultados') return `Ninguna plantilla coincide con «${q.trim()}».`
  if (estado === 'vacia') return 'Todavía no hay plantillas. Creá una con «Nueva plantilla».'
  return ''
}

export function textoConteo(total: number, delEquipo: number): string {
  return `${total} ${total === 1 ? 'plantilla' : 'plantillas'} · ${delEquipo} del equipo`
}
