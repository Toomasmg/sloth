/** Cuántas ventanas tienen algo escrito sin guardar: mientras haya, Sloth no se reinicia solo. */
let abiertas = 0

export function marcarSinGuardar(): () => void {
  abiertas++
  return () => {
    abiertas--
  }
}

export const haySinGuardar = (): boolean => abiertas > 0
