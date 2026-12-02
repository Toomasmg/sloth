const GENERICO = 'Sugerida (con sesión y menos uso en 5 h)'

// Solo se muestra en pantalla: se acepta únicamente una etiqueta de texto corto.
export function etiquetaSugerida(respuesta: unknown): string | null {
  if (typeof respuesta !== 'object' || respuesta === null) return null
  const label = (respuesta as { label?: unknown }).label
  return typeof label === 'string' && label.trim() !== '' && label.length <= 80 ? label : null
}

export function textoSugerida(label: string | null): string {
  return label ? `Sugerida: ${label} (con sesión y menos uso en 5 h)` : GENERICO
}
