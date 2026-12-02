export type Fantasma = { id: string; nombre: string; tipo: 'oculto' | 'cerrado' }

export interface CartelFantasma {
  titulo: string
  detalle: string
  boton: string
}

export function cartelFantasma(f: Fantasma): CartelFantasma {
  return f.tipo === 'oculto'
    ? { titulo: 'Panel oculto', detalle: `La terminal de ${f.nombre} sigue corriendo.`, boton: `Mostrar ${f.nombre}` }
    : { titulo: 'Panel cerrado', detalle: `Se cortó la terminal de ${f.nombre}.`, boton: `Abrir ${f.nombre}` }
}

export function sigueFantasma(f: Fantasma | null, abiertos: readonly string[], existe: (id: string) => boolean): Fantasma | null {
  if (!f || abiertos.includes(f.id) || !existe(f.id)) return null
  return f
}
