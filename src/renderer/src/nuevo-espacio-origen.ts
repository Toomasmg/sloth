export type Pestana = 'carpeta' | 'ticket'
export type Origen = 'carpeta' | 'ticket' | 'plantilla'

export const MAX_RAMAS_SEGMENTADO = 3

export function origenEfectivo(pestana: Pestana, plantillaId: string, existe: (id: string) => boolean): Origen {
  if (pestana === 'ticket') return 'ticket'
  return plantillaId && existe(plantillaId) ? 'plantilla' : 'carpeta'
}

export function ramasEnSegmentado(ramas: readonly string[]): boolean {
  return ramas.length > 0 && ramas.length <= MAX_RAMAS_SEGMENTADO
}
