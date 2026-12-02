import type { CSSProperties } from 'react'
import type { Cupo } from '../../shared/cupo'
import { fmtTok } from './format'
import { WarningIcon } from './icons/SlothIcons'
import { textoCupo, textoRenueva } from './cupo-texto'
import './cupo.css'

/** Barra fina más texto: el porcentaje y la hora van escritos, el color solo refuerza. */
export function CupoMedidor({ cupo, ahora, className }: { cupo: Cupo; ahora: number; className?: string }): React.JSX.Element {
  const t = textoCupo(cupo, ahora, fmtTok)
  const conBarra = cupo.pct !== undefined
  const aviso = cupo.nivel === 'alto' || cupo.nivel === 'lleno'
  return (
    <span className={`cupo is-${cupo.nivel}${className ? ` ${className}` : ''}`} title={t.largo}>
      {conBarra && (
        <span className="cupo-bar" aria-hidden="true">
          <span className="cupo-fill" style={{ '--cupo-pct': `${Math.min(100, cupo.pct ?? 0)}%` } as CSSProperties} />
        </span>
      )}
      <span className="cupo-txt">
        {aviso && <WarningIcon size={11} aria-hidden="true" />}
        <span aria-hidden="true">{t.corto}</span>
        <span className="sr-only">{t.etiqueta}</span>
      </span>
    </span>
  )
}

/** Cupo de la tarjeta de cuenta: leyenda y porcentaje arriba, barra de 4 px abajo. Sin tope no hay porcentaje: queda el medidor de texto. */
export function CupoCuentaBarra({ cupo, ahora, cuenta }: { cupo: Cupo; ahora: number; cuenta: string }): React.JSX.Element {
  if (cupo.pct === undefined) return <CupoMedidor cupo={cupo} ahora={ahora} className="sl-acc-cupo" />
  const pct = Math.min(100, cupo.pct)
  return (
    <div className={`cupo-cuenta is-${cupo.nivel}`} title={textoCupo(cupo, ahora, fmtTok).largo}>
      <div className="cupo-cuenta-fila">
        <span className="cupo-cuenta-txt">{textoRenueva(cupo.renueva, ahora)}</span>
        <span className="cupo-cuenta-pct">{cupo.pct} %</span>
      </div>
      <div className="cupo-cuenta-bar" role="progressbar" aria-label={`Cupo usado de ${cuenta}`} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <span className="cupo-cuenta-fill" style={{ '--cupo-pct': `${pct}%` } as CSSProperties} />
      </div>
    </div>
  )
}
