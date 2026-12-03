import { categoriaDe, type Categoria, type Estado, type Ticket } from '../../../../shared/tickets'

export const SEMANA_MS = 7 * 24 * 60 * 60 * 1000
const DIA_MS = 24 * 60 * 60 * 1000
/** «Vence pronto»: dentro de estos días, contando lo ya vencido. */
export const DIAS_PRONTO = 3

/** Días de calendario (locales) hasta la fecha AAAA-MM-DD: 0 = hoy, negativo = vencida, NaN si no se lee. */
export function venceEnDias(vence: string, ahora: number): number {
  const [a, m, d] = vence.split('-').map(Number)
  const hoy = new Date(ahora)
  return Math.round((new Date(a, m - 1, d).getTime() - new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()).getTime()) / DIA_MS)
}

export function textoVence(vence: string, ahora: number): string {
  const dias = venceEnDias(vence, ahora)
  if (dias === 0) return 'Vence hoy'
  if (dias === 1) return 'Vence mañana'
  const [, m, d] = vence.split('-').map(Number)
  return `${dias < 0 ? 'Venció' : 'Vence'} el ${d}/${m}`
}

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
  // Una categoría que no se reconoce no puede hacer desaparecer el ticket del tablero.
  for (const t of tickets) cols.find((c) => c.id === (COLUMNA_DE[categoriaDe(t.estado, ...estados)] ?? 'por_hacer'))!.tickets.push(t)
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
  let vencenPronto: number | null = null
  let horasSemanaMin: number | null = null
  for (const t of tickets) {
    const cat = categoriaDe(t.estado, ...estados)
    if (t.vence) vencenPronto = (vencenPronto ?? 0) + (cat !== 'hecho' && venceEnDias(t.vence, ahora) <= DIAS_PRONTO ? 1 : 0)
    if (t.minutosSemana !== undefined) horasSemanaMin = (horasSemanaMin ?? 0) + t.minutosSemana
    if (cat === 'en_curso') enCurso++
    if (cat === 'hecho' && cerradoEnLaSemana(t.fecha, ahora)) hechosSemana++
  }
  return { enCurso, vencenPronto, horasSemanaMin, hechosSemana }
}

function cerradoEnLaSemana(fecha: string | undefined, ahora: number): boolean {
  if (!fecha) return false
  const ms = Date.parse(fecha)
  return Number.isFinite(ms) && ms <= ahora && ahora - ms <= SEMANA_MS
}

/** Urgente y alta: lo que el diseño llama «alta prioridad». Recibe el rango de `prioRank`. */
export const esAltaPrioridad = (rango: number): boolean => rango <= 1

export type Pertenencia = 'mios' | 'equipo' | 'sin'
export type Pestana = Pertenencia | 'todos'

export const enPestana = (p: Pestana, de: Pertenencia): boolean => p === 'todos' || p === de

/** Las pestañas con su contador; «Sin asignar» solo existe si hay alguno. */
export function pestanasDe(tickets: readonly Pertenencia[]): { id: Pestana; nombre: string; n: number }[] {
  const n = (p: Pestana): number => tickets.filter((t) => enPestana(p, t)).length
  const todas: { id: Pestana; nombre: string; n: number }[] = [
    { id: 'mios', nombre: 'Míos', n: n('mios') },
    { id: 'equipo', nombre: 'Del equipo', n: n('equipo') },
    { id: 'todos', nombre: 'Todos', n: n('todos') },
    { id: 'sin', nombre: 'Sin asignar', n: n('sin') }
  ]
  return todas.filter((p) => p.id !== 'sin' || p.n > 0)
}

/** La fecha límite para una fila que ya dice «Vence». */
export function fechaVence(vence: string, ahora: number): string {
  const dias = venceEnDias(vence, ahora)
  if (dias === 0) return 'Hoy'
  if (dias === 1) return 'Mañana'
  const [, m, d] = vence.split('-').map(Number)
  return dias < 0 ? `${d}/${m} (vencido)` : `${d}/${m}`
}
