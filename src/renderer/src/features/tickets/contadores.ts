import { categoriaDe, type Categoria, type Estado, type Ticket } from '../../../../shared/tickets'

export const SEMANA_MS = 7 * 24 * 60 * 60 * 1000

export type ColumnaId = 'por_hacer' | 'en_curso' | 'revision' | 'hecho'

export interface Columna {
  id: ColumnaId
  nombre: string
  tickets: Ticket[]
}

const COLUMNAS: readonly { id: ColumnaId; nombre: string }[] = [
  { id: 'por_hacer', nombre: 'Por hacer' },
  { id: 'en_curso', nombre: 'En curso' },
  { id: 'revision', nombre: 'Revisión' },
  { id: 'hecho', nombre: 'Hecho' }
]

// Un ticket bloqueado sigue siendo trabajo empezado: queda en «En curso» con el aviso de su chip.
const COLUMNA_DE: Record<Categoria, ColumnaId> = { pendiente: 'por_hacer', en_curso: 'en_curso', bloqueado: 'en_curso', revision: 'revision', hecho: 'hecho' }

export function columnasDe(tickets: readonly Ticket[], ...estados: readonly (readonly Estado[])[]): Columna[] {
  const cols = COLUMNAS.map((c): Columna => ({ ...c, tickets: [] }))
  for (const t of tickets) cols.find((c) => c.id === COLUMNA_DE[categoriaDe(t.estado, ...estados)])?.tickets.push(t)
  return cols
}

export interface Contadores {
  enCurso: number
  /** null = el conector no trae fecha de vencimiento: no se inventa un cero. */
  vencenPronto: number | null
  /** null = el conector no trae las horas cargadas en la lista. */
  horasSemanaMin: number | null
  hechosSemana: number
}

/** Cuenta sobre los tickets que le pasen (los de la persona): en curso hoy y terminados en los últimos 7 días. */
export function contadores(tickets: readonly Ticket[], estados: readonly (readonly Estado[])[], ahora: number): Contadores {
  let enCurso = 0
  let hechosSemana = 0
  for (const t of tickets) {
    const cat = categoriaDe(t.estado, ...estados)
    if (cat === 'en_curso') enCurso++
    if (cat === 'hecho' && cerradoEnLaSemana(t.fecha, ahora)) hechosSemana++
  }
  return { enCurso, vencenPronto: null, horasSemanaMin: null, hechosSemana }
}

function cerradoEnLaSemana(fecha: string | undefined, ahora: number): boolean {
  if (!fecha) return false
  const ms = Date.parse(fecha)
  return Number.isFinite(ms) && ms <= ahora && ahora - ms <= SEMANA_MS
}

/** Urgente y alta: lo que el diseño llama «alta prioridad». Recibe el rango de `prioRank`. */
export const esAltaPrioridad = (rango: number): boolean => rango <= 1
