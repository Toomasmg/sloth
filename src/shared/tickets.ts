/**
 * Tickets sin atarse a un sistema: el modelo que comparten main y la interfaz.
 * Módulo puro (lo corre `node --test` con type stripping): sin enums, namespaces ni parameter
 * properties, y los tipos se importan con `type`.
 */

export const ACCIONES = ['estado', 'tomar', 'soltar', 'comentar', 'criterio', 'horas'] as const
export type Accion = (typeof ACCIONES)[number]

/** Qué significa un estado para la app (color, si va al tablero), sea cual sea su nombre. */
export const CATEGORIAS = ['pendiente', 'en_curso', 'revision', 'bloqueado', 'hecho'] as const
export type Categoria = (typeof CATEGORIAS)[number]

export const MODELOS = ['haiku', 'sonnet', 'opus'] as const
export type Modelo = (typeof MODELOS)[number]

export interface EstadoBase {
  clave: string
  nombre: string
}

export interface Estado extends EstadoBase {
  categoria: Categoria
}

export interface Persona {
  id?: string
  nombre: string
}

/** La persona dueña de la cuenta que consultó. */
export type Yo = Persona

export interface Criterio {
  /** Solo viene con el detalle; hace falta para tildarlo. */
  id?: string
  texto: string
  hecho: boolean
}

export interface Comentario {
  autor: string
  cuerpo: string
  fecha?: string
}

export type TipoActividad = 'comentario' | 'estado' | 'creado' | 'horas'

/** Un hecho del ticket: comentario, creación o cierre, o algo hecho desde Sloth. El conector no da el historial de estados. */
export interface ActividadEvento {
  tipo: TipoActividad
  autor: string | null
  /** ISO; null si el origen no la trae. */
  fecha: string | null
  texto: string
}

export interface Detalle {
  criterios: Criterio[]
  comentarios: Comentario[]
  /** null = sin registro (no es cero). */
  minutos: number | null
  /** Solo con un conector que la trae en el detalle: texto plano, con saltos de línea y acotado. */
  descripcion?: string
  /** Del más nuevo al más viejo, hasta 30. Se arma en main con lo que hay; sin red. */
  actividad?: ActividadEvento[]
}

export interface Ticket {
  id: string
  titulo: string
  estado?: string
  prioridad?: string
  proyecto?: string
  url?: string
  responsable?: string
  responsableId?: string
  descripcion?: string
  criterios?: Criterio[]
  /** ISO: cuándo se creó, o cuándo se cerró si el estado es de categoría 'hecho'. Sin valor = el conector no la dio o no era una fecha. */
  fecha?: string
  /** AAAA-MM-DD: fecha límite. Sin valor = el conector no la trae en la lista. */
  vence?: string
  /** Minutos cargados en los últimos 7 días, solo si la lista del conector los trae. */
  minutosSemana?: number
}

/** Una persona del equipo, solo para elegir a quién filtrar: id y nombre, nunca mails ni teléfonos. */
export interface PersonaEquipo {
  id: string
  nombre: string
}

/** Lo que ya se leyó: «Actualizar» y cambiar el filtro piden solo lo que falta. */
export interface AlcanceLeido {
  personas: string[]
  sinAsignar: boolean
  /** Si se pidieron también los de categoría 'hecho'. */
  hechos: boolean
  /** La ventana más corta con la que se leyeron los terminados. */
  ventanaDias: number
  /** Cuántos tickets había y no se trajeron (tope de la lista o páginas sin leer); ausente = ninguno. */
  noLeidos?: number
}

/** Qué se ve: lo que eligió la persona, con los valores por defecto ya resueltos. */
export interface FiltroVista {
  personasElegidas: string[]
  incluirSinAsignar: boolean
  estadosElegidos: string[]
  ventanaDias: number
}

export interface ConteosTickets {
  /** Por id de responsable (o `sin_asignar`), entre lo que pasa estado y ventana. */
  porPersona: Record<string, number>
  /** Por clave de estado, entre lo que pasa alcance y ventana. */
  porEstado: Record<string, number>
  /** Tickets leídos que quedan fuera de lo que se ve. */
  ocultos: number
  /** Los que se ven pero no traen una fecha válida (la ventana no los puede descartar). */
  sinFecha: number
  /** Lo que la última lectura no trajo por un tope: lo que se ve no es todo lo que hay. */
  noLeidos?: number
}

/** Qué falta leer para que la lista cubra el filtro. */
export interface PendientesLista {
  personas: string[]
  sinAsignar: boolean
  /** Hay que volver a leer todo (se sumaron los terminados o se alargó la ventana). */
  todo: boolean
}

export const SIN_ASIGNAR = 'sin_asignar'
export const VENTANA_DEFECTO = 4
export const VENTANA_MAX = 14
export const PERSONAS_ELEGIDAS_MAX = 20

export interface TicketsConfig {
  conectorId: string
  queryAccountId?: string
  model: Modelo
  /** Vacío = la persona dueña de la cuenta que consulta. */
  assigneeId: string
  /** El id de persona que se tenía en cada conector que se dejó (id de conector → assigneeId), para recuperarlo al volver. */
  assigneePrevios?: Record<string, string>
  defaultRepo?: string
  projectRepos: Record<string, string>
  confirmRefresh: boolean
  /** cuentaId → conectorId → prefijo elegido cuando hay más de un servidor posible. */
  servidores?: Record<string, Record<string, string>>
  /** Tope de vueltas de cada consulta a Claude (entero de 1 a 200); sin valor, el de la app. */
  maxTurns?: number
  /** Tope de costo en dólares de cada consulta (0,01 a 100); sin valor, sin tope. */
  maxCostUsd?: number
  /** Ids de las personas cuyos tickets se ven además de los propios (solo conectores con herramienta de personas). */
  personasElegidas?: string[]
  /** Ver también los tickets sin responsable. */
  incluirSinAsignar?: boolean
  /** Claves de estado que se ven; sin valor, en curso, revisión y terminados. */
  estadosElegidos?: string[]
  /** Solo se ve lo creado (o cerrado) en los últimos N días, salvo lo propio que sigue abierto. 1 a 14; sin valor, 4. */
  ventanaDias?: number
}

export type EstadoMcp = 'connected' | 'needs-auth' | 'failed' | 'pending' | 'otro'

export interface ServidorMcp {
  /** Como lo muestra Claude Code: «claude.ai Gruv», «gruv-tomy». */
  nombre: string
  prefijo: string
  estado: EstadoMcp
  /** Nombres cortos. undefined = no se supo (servidor pending o sin listar). */
  herramientas?: string[]
  /** La lista no sirve para decir que falta algo (la declaró el modelo o el servidor no estaba conectado): solo confirma. */
  incompleta?: boolean
}

export interface CuentaRevisada {
  revisadaEn: number
  servidores: ServidorMcp[]
  error?: string
}

/** Si una cuenta puede usar un conector MCP y con qué servidor. */
export type Disponibilidad =
  | { tipo: 'sin_revisar' }
  /** parecido: un servidor que parece el del conector pero no tiene todas sus herramientas. */
  | { tipo: 'falta'; parecido?: { nombre: string; faltan: string[] } }
  | { tipo: 'elegir'; opciones: { nombre: string; prefijo: string; estado: EstadoMcp }[] }
  /** adaptado: el servidor tiene otro prefijo que el del conector. verificado: se vieron sus herramientas. */
  | { tipo: 'tiene'; nombre: string; prefijo: string; estado: EstadoMcp; adaptado: boolean; verificado: boolean }

/** Qué pasó al probar un conector en una cuenta, en palabras para la persona. */
export type EstadoPrueba = 'conectado' | 'necesita-sesion' | 'sin-herramientas' | 'error'

export interface ResultadoPrueba {
  estado: EstadoPrueba
  /** Una línea: qué se encontró. */
  mensaje: string
  /** Por qué, si se pudo saber (lo que dijo Claude Code o la herramienta). */
  causa?: string
  /** Qué hacer ahora. */
  queHacer?: string
  /** Cuánto tardó, en milisegundos. */
  ms: number
}

export interface CuentaVista {
  revisadaEn?: number
  error?: string
  servidores: { nombre: string; estado: EstadoMcp }[]
  /** conectorId → disponibilidad, solo de los conectores MCP que se pueden usar. */
  conectores: Record<string, Disponibilidad>
}

/** Cómo habla Sloth con el sistema: Claude con un conector MCP, o GitHub CLI directo. */
export type Via = 'mcp' | 'gh'

/** De dónde sale un conector: viene con Sloth, lo armó la persona o lo trae el .sloth/conectores.json de un repo. */
export type OrigenConector = { tipo: 'incluido' } | { tipo: 'usuario' } | { tipo: 'equipo'; repo: string; equipo: string }

export interface ConectorResumen {
  id: string
  nombre: string
  verificado: boolean
  via: Via
  origen: OrigenConector
  /** Solo los del equipo: si la persona aceptó esta versión. Sin aceptar no se puede usar. */
  aceptado?: boolean
}

/** Todo lo que un conector le pide a Claude, para revisarlo antes de aceptarlo. */
export interface HerramientasVista {
  prefijo: string
  /** Lo que va a --allowedTools (nombres cortos) al actualizar la lista, al abrir un ticket y en cada acción. */
  lista: string[]
  detalle: string[]
  acciones: Partial<Record<Accion, string[]>>
  escritura: Partial<Record<Accion, string>>
  negar: number
  /** Lo que se escribe en la terminal al empezar un ticket (`<comando> <id>`); null si el conector no declara uno. */
  comandoTicket: string | null
  pistas: PistasVista
}

/** Los textos y argumentos que el conector suma a los prompts. */
export interface PistasVista {
  yoConId: string
  yoSinId: string
  lista: string
  estados?: string
  apoyo?: string
  /** Cada paso del detalle: herramienta y argumentos en JSON. */
  detalle: string[]
  acciones: Partial<Record<Accion, { args: string; nota?: string }>>
}

export interface ConectorPropioVista {
  id: string
  nombre: string
  origen: OrigenConector
  aceptado: boolean
  hash: string
  herramientas: HerramientasVista
}

export interface ConectorInfo {
  id: string
  nombre: string
  verificado: boolean
  via: Via
  /** false = el conectorId guardado no existe en esta versión. */
  disponible: boolean
  acciones: Accion[]
  leeDetalle: boolean
  ejemploId: string
  /** Los del conector, incluidos los de categoría 'hecho'. */
  estados: Estado[]
  /** El comando con el que arrancan los espacios de sus tickets (`<comando> <id>`); null si el conector no declara uno. */
  comandoTicket: string | null
  /** Forma del id de ticket del conector (anclada con ^…$) y si se normaliza a mayúsculas: para validar sin ir a main. */
  idRegex: string
  idMayusculas: boolean
  /** El conector sabe listar personas: se puede filtrar por responsable. */
  filtraPersonas: boolean
  /** Las horas del conector se pueden restar (minutos negativos). */
  permiteRestar: boolean
}

export interface Corrida {
  tokens?: number
  costUsd?: number
  durationMs?: number
  numTurns?: number
  maxTurns?: number
  /** Qué cortó la consulta, si la cortó un tope. */
  tope?: 'vueltas' | 'costo'
}

export interface UsoAcum {
  corridas: number
  costUsd: number
  vueltas: number
  durationMs: number
}

/** Día local `YYYY-MM-DD` → id de conector → lo gastado ese día. */
export type UsoPorDia = Record<string, Record<string, UsoAcum>>

/** conectorId de «todavía no elegiste conector» (usuarios nuevos). */
export const SIN_CONECTOR = ''

export interface TicketsSnapshot {
  conector: ConectorInfo
  /** Los que se pueden elegir en esta versión. */
  conectores: ConectorResumen[]
  tickets: Ticket[]
  estados: Estado[]
  me?: Yo
  fetchedAt?: number
  fetchedBy?: string
  lastRun?: Corrida
  uso?: UsoPorDia
  /** Solo errores de la consulta. */
  lastError?: string
  /** Sobre el guardado de tickets.json (no se guarda, falló o se reemplazó). No es de conexión. */
  aviso?: string
  config: TicketsConfig
  running: boolean
  /** Acciones que esta cuenta no puede hacer, con el motivo. */
  noDisponible?: Partial<Record<Accion, string>>
  lastRepo?: string
  /** Con gh, la carpeta de cada ticket (id → carpeta): el #12 de otro repo es otro ticket. */
  carpetas?: Record<string, string>
  /** Conectores propios o del equipo que no se cargaron, y por qué. */
  avisosPropios?: string[]
  /** El id del conector del equipo elegido que cambió en el repo y hay que volver a aceptar. */
  pendienteAceptar?: string
  /** Por id de cuenta: sus servidores MCP y qué conector puede usar. */
  cuentas: Record<string, CuentaVista>
  /** Se están revisando los conectores de las cuentas. */
  revisando: boolean
  /** La cuenta de consulta usa un motor con datos sin confirmar (Codex): la UI lo avisa. No se guarda. */
  motorExperimental?: boolean
  /** Solo con conectores que filtran por personas. `tickets` ya viene filtrado (alcance, estados y ventana). */
  filtro?: FiltroVista
  personas?: PersonaEquipo[]
  personasAt?: number
  conteos?: ConteosTickets
  pendientes?: PendientesLista
}

/** La primera lista que tenga la clave gana; si ninguna la tiene, 'pendiente'. */
export function categoriaDe(clave: string | undefined, ...listas: readonly (readonly Estado[])[]): Categoria {
  if (clave === undefined) return 'pendiente'
  for (const l of listas) {
    const e = l.find((x) => x.clave === clave)
    if (e) return e.categoria
  }
  return 'pendiente'
}

/** Nombre para comparar personas: sin espacios de más, sin tildes y en minúsculas. */
const nombrePersona = (s: string): string =>
  s
    .trim()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

/**
 * El ticket es de la persona que consulta: por id si el conector lo da, si no por nombre. La UI
 * («Míos», «Soltar») y main (que valida «soltar») usan esta misma regla.
 */
export function esMio(me: Yo | undefined, t: Pick<Ticket, 'responsable' | 'responsableId'>): boolean {
  if (!me || !t.responsable) return false
  if (me.id && t.responsableId) return t.responsableId === me.id
  return nombrePersona(t.responsable) === nombrePersona(me.nombre)
}

/** Las herramientas que encontró el asistente de conectores propios (`feat:tickets:descubrir`). */
export interface Descubiertas {
  herramientas: string[]
  fuente: 'sesion' | 'claude'
  bloqueadas: number
}
