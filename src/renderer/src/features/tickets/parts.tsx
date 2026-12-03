import { memo } from 'react'
import { SpaceIcon } from '../../icons/SlothIcons'
import { SPACE_CHIP, SPACE_LABEL, type SpaceStatus } from './estado-espacio'
import { prioRank, tintFor, type Categoria } from './model'

/** Piezas compartidas por la lista y el detalle de tickets. */

const PRIO_PATH = {
  0: 'M12 5v9M12 18h.01',
  1: 'M6 14.5l6-6 6 6',
  2: 'M5 9.5h14M5 14.5h14',
  3: 'M6 9.5l6 6 6-6'
} as const
export const prioPath = (p?: string): string => PRIO_PATH[(Math.min(prioRank(p), 3) as keyof typeof PRIO_PATH)]
/** Color del texto de prioridad, como en el artboard: urgente coral, alta ámbar, media gris claro, baja gris. */
export const prioTone = (p?: string): string =>
  prioRank(p) === 0 ? 'var(--danger-fg)' : prioRank(p) === 1 ? 'var(--warn-fg)' : prioRank(p) === 2 ? 'var(--g-c9)' : 'var(--text-2)'

const KIND = { pendiente: 'todo', en_curso: 'doing', revision: 'review', bloqueado: 'error', hecho: 'todo' } as const

/** Clase de color por categoría del estado (`f-tickets-st-*`). El texto va siempre: el color solo no alcanza. */
export const estadoKind = (cat: Categoria): (typeof KIND)[Categoria] => KIND[cat]

export const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || '?'

/** Icono de prioridad (trazo, con texto al lado). */
export function PrioGlyph({ p, size = 12 }: { p?: string; size?: number }): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}>
      <path d={prioPath(p)} />
    </svg>
  )
}

export function ExternalGlyph(): React.JSX.Element {
  return (
    <svg width={14} height={14} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 4h6v6M20 4l-8 8M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" />
    </svg>
  )
}

/** Avatar con iniciales y color estable por persona (hash del nombre). */
export function Av({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }): React.JSX.Element {
  const tint = tintFor(name)
  const cls = size === 'md' ? 'f-tickets-av' : `f-tickets-av ${size}`
  return (
    <span className={cls} style={{ background: tint.bg, color: tint.fg }} aria-hidden="true">
      {initials(name)}
    </span>
  )
}

export interface TarjetaTicketProps {
  /** Texto de la fecha límite, ya armado; sin valor = no hay o el ticket está hecho. */
  vence?: string
  vencePronto?: boolean
  horas?: string
  id: string
  titulo: string
  estado: string
  estadoClase: string
  prioridad?: string
  responsable?: string
  mine: boolean
  sel: boolean
  /** Tarjeta de la vista por columnas: la columna ya dice el estado. */
  columna?: boolean
  hecho: boolean
  critHechos: number
  critTotal: number
  espacio?: string
  espacioEstado: SpaceStatus | null
  onSelect: (id: string) => void
  /** Solo en la lista con ventana: marca el `li` para medirlo y dice su lugar entre todos para los lectores de pantalla. */
  total?: number
  pos?: number
}

function ChipEspacio({ nombre, estado }: { nombre: string; estado: SpaceStatus }): React.JSX.Element {
  return (
    <span className={`chip f-tickets-space ${SPACE_CHIP[estado]}`}>
      <SpaceIcon size={11} strokeWidth={2.2} />
      <span className="f-tickets-ellipsis">
        {nombre} · {SPACE_LABEL[estado]}
      </span>
    </span>
  )
}

function Prioridad({ p }: { p: string }): React.JSX.Element {
  return (
    <span className="f-tickets-prio" style={{ color: prioTone(p) }}>
      <PrioGlyph p={p} />
      {p}
    </span>
  )
}

function Tarjeta(p: TarjetaTicketProps): React.JSX.Element {
  const pct = p.critTotal ? Math.round((p.critHechos / p.critTotal) * 100) : 0
  return (
    <>
      <span className="f-tickets-row-top">
        <span className="f-tickets-code mono">{p.id}</span>
        <span className="f-tickets-grow" />
        {p.prioridad && <Prioridad p={p.prioridad} />}
      </span>
      <span className="f-tickets-row-title">{p.titulo}</span>
      {/* Un bloqueado comparte columna con lo que está en curso: sin su estado no se distingue. */}
      {p.estadoClase === 'error' && <span className="f-tickets-st f-tickets-st-error">{p.estado}</span>}
      {p.espacio !== undefined && p.espacioEstado && <ChipEspacio nombre={p.espacio} estado={p.espacioEstado} />}
      {p.critTotal > 0 && (
        <span className="f-tickets-progress" aria-hidden="true">
          <span style={{ width: `${pct}%` }} />
        </span>
      )}
      <span className="f-tickets-card-pie">
        {p.responsable ? (
          <span title={p.mine ? 'Vos' : p.responsable}>
            <Av name={p.responsable} size="sm" />
            <span className="sr-only">{p.mine ? 'Vos' : p.responsable}</span>
          </span>
        ) : (
          <span>Sin asignar</span>
        )}
        {p.horas && (
          <span className="mono" title="Horas de esta semana">
            {p.horas}
          </span>
        )}
        {p.critTotal > 0 && (
          <span className="mono" title="Criterios cumplidos">
            {p.critHechos}/{p.critTotal}
            <span className="sr-only"> criterios</span>
          </span>
        )}
        <span className="f-tickets-grow" />
        {p.hecho ? <span>hecho</span> : p.vence && <span className={`f-tickets-vence${p.vencePronto ? ' pronto' : ''}`}>{p.vence}</span>}
      </span>
    </>
  )
}

/** Una fila de la lista de tickets. Solo recibe valores simples para que `memo` la salte si su ticket no cambió. */
export const TarjetaTicket = memo(function TarjetaTicket(p: TarjetaTicketProps): React.JSX.Element {
  return (
    <li data-tid={p.total === undefined ? undefined : p.id} aria-setsize={p.total} aria-posinset={p.pos}>
      <button type="button" className={`f-tickets-row ${p.columna ? 'tarjeta' : ''} ${p.sel ? 'sel' : ''}`} aria-current={p.sel ? 'true' : undefined} onClick={() => p.onSelect(p.id)}>
        {p.columna ? (
          <Tarjeta {...p} />
        ) : (
          <>
            <span className="f-tickets-row-top">
              <span className="f-tickets-code mono">{p.id}</span>
              {p.espacio !== undefined && p.espacioEstado && <ChipEspacio nombre={p.espacio} estado={p.espacioEstado} />}
            </span>
            <span className="f-tickets-row-title">{p.titulo}</span>
            <span className="f-tickets-row-meta">
              <span className={`f-tickets-st f-tickets-st-${p.estadoClase}`}>{p.estado}</span>
              {p.prioridad && <Prioridad p={p.prioridad} />}
              {p.vence && <span className={`f-tickets-vence${p.vencePronto ? ' pronto' : ''}`}>{p.vence}</span>}
              {p.horas && <span className="f-tickets-muted mono">{p.horas} esta semana</span>}
              {p.responsable ? (
                <span className="f-tickets-who">
                  <Av name={p.responsable} size="sm" />
                  {p.mine ? 'Vos' : p.responsable}
                </span>
              ) : (
                <span className="f-tickets-muted">Sin asignar</span>
              )}
            </span>
          </>
        )}
      </button>
    </li>
  )
})
