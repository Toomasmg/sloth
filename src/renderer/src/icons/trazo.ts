// Escalones del diseño: el trazo baja un poco al crecer el ícono.
export function trazoPorTamano(size: number): number {
  if (size <= 16) return 1.8
  if (size <= 20) return 1.6
  if (size <= 24) return 1.5
  return 1.4
}
