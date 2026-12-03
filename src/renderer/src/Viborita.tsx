import type { CSSProperties } from 'react'

const TRAMOS = 10
const LARGO = 30

/**
 * La luz que recorre el borde de la terminal activa. Es un trazo sobre el contorno, así avanza parejo
 * en lados largos y cortos. El degradé de cola a cabeza son tramos superpuestos con la misma cabeza.
 */
export function Viborita(): React.JSX.Element {
  return (
    <svg className="pane-viborita" aria-hidden="true">
      {Array.from({ length: TRAMOS }, (_, i) => {
        const t = i / (TRAMOS - 1)
        const color =
          t < 0.5
            ? `color-mix(in oklab, var(--pane-luz) ${Math.round(35 + t * 130)}%, var(--term-bg))`
            : `color-mix(in oklab, var(--pane-luz), var(--text) ${Math.round((t - 0.5) * 140)}%)`
        return <rect key={i} pathLength={100} style={{ '--largo': LARGO * (1 - i / TRAMOS), stroke: color, strokeOpacity: 0.45 + t * 0.55 } as CSSProperties} />
      })}
    </svg>
  )
}
