export interface PasoRecorrido {
  titulo: string
  texto: string
}

export const PASOS_RECORRIDO: readonly PasoRecorrido[] = [
  {
    titulo: 'Tus cuentas, cada una en lo suyo',
    texto: 'Sumá la cuenta de trabajo y la personal. Cada una tiene su color, su cupo y sus espacios, así no se mezclan.'
  },
  {
    titulo: 'Una terminal por espacio',
    texto: 'Un espacio es la carpeta de un repo con su terminal. Podés ver hasta cuatro a la vez.'
  },
  {
    titulo: 'Todo lo que te necesita, a la vista',
    texto: 'Arriba ves cuántas sesiones esperan, cuántas trabajan y si hay un PR en rojo. Desde el celu también.'
  }
]

const TOTAL = PASOS_RECORRIDO.length

export function acotarPaso(n: number): number {
  if (!Number.isFinite(n)) return 1
  return Math.min(TOTAL, Math.max(1, Math.trunc(n)))
}

export function siguientePaso(n: number): number | null {
  const p = acotarPaso(n)
  return p >= TOTAL ? null : p + 1
}

export function etiquetaBoton(n: number): 'Siguiente' | 'Empezar' {
  return acotarPaso(n) >= TOTAL ? 'Empezar' : 'Siguiente'
}
