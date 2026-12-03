export type PhotoMode = 'keep' | 'none' | 'remove' | 'new'

/** Foto y estilo se excluyen. Si la foto se iba a borrar solo por haber elegido un estilo, al sacarlo vuelve. */
export function fotoAlElegirEstilo(modo: PhotoMode, quitadaPorEstilo: boolean, hayEstilo: boolean, tieneFoto: boolean): { modo: PhotoMode; quitadaPorEstilo: boolean } {
  if (!hayEstilo) return { modo: quitadaPorEstilo ? 'keep' : modo, quitadaPorEstilo: false }
  if (modo === 'keep' || modo === 'new') return { modo: tieneFoto ? 'remove' : 'none', quitadaPorEstilo: tieneFoto }
  return { modo, quitadaPorEstilo }
}

/** Emojis para el grupo. Main exige uno solo de hasta 8 bytes UTF-8: las secuencias unidas con ZWJ no entran. */
export const TEAM_EMOJIS: readonly string[] = ['🦥', '🚀', '⚡', '🔥', '🌱', '🎯', '🧪', '🛠️', '📦', '🎨', '🐛', '🤖', '🧠', '💡', '🔒', '📈', '🌙', '☕', '🎮', '⭐']
