import type { CSSProperties } from 'react'

const TRAMOS = 32
const LARGO = 78

/**
 * La luz que recorre el borde de la terminal activa. Es un trazo sobre el contorno, así avanza parejo
 * en lados largos y cortos. El degradé de cola a cabeza son tramos opacos con la misma cabeza, cada uno
 * más corto y más claro que el anterior: opacos para que no se noten las uniones.
 */
export function Viborita(): React.JSX.Element {
  return (
    <svg className="pane-viborita" aria-hidden="true">
      {Array.from({ length: TRAMOS }, (_, i) => {
        const t = i / (TRAMOS - 1)
        const color =
          t < 0.45
            ? `color-mix(in oklab, var(--pane-luz) ${Math.round(24 + (t / 0.45) * 76)}%, var(--term-bg))`
            : `color-mix(in oklab, var(--pane-luz), var(--text) ${Math.round(((t - 0.45) / 0.55) * 70)}%)`
        return <rect key={i} pathLength={100} style={{ '--largo': LARGO * (1 - i / TRAMOS), stroke: color } as CSSProperties} />
      })}
    </svg>
  )
}
