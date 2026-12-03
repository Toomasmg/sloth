import { useMemo } from 'react'
import { qrComoCaminoSvg, qrDeTexto } from '../../../../shared/qr'
import { Button, InlineAlert, Switch } from '../../ui'

export function Qr({ texto }: { texto: string }): React.JSX.Element {
  const dibujo = useMemo(() => {
    try {
      return qrComoCaminoSvg(qrDeTexto(texto))
    } catch {
      return null
    }
  }, [texto])
  if (!dibujo) return <InlineAlert tone="warning">No se pudo dibujar el código. Copiá el enlace.</InlineAlert>
  const { path, lado } = dibujo
  return (
    <svg className="f-cel-qr" viewBox={`0 0 ${lado} ${lado}`} role="img" aria-label="Código QR para abrir Sloth en el celu" shapeRendering="crispEdges">
      <rect width={lado} height={lado} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  )
}

interface CajaProps {
  texto: string
  titulo: string
  /** La dirección a mano, debajo del título. */
  direccion?: string
  etiqueta?: string
  onCopiar: () => void
  children?: React.ReactNode
}

/** El QR con su título, la dirección y «Copiar enlace»: el mismo bloque para el Wi-Fi, Tailscale y lo remoto. */
export function QrCaja({ texto, titulo, direccion, etiqueta, onCopiar, children }: CajaProps): React.JSX.Element {
  return (
    <div className="f-cel-qrbox">
      <Qr texto={texto} />
      <div className="f-cel-qrtexto">
        <p className="f-cel-paso">{titulo}</p>
        {direccion && <p className="f-cel-url f-cel-mono">{direccion}</p>}
        {etiqueta && <span className="f-cel-etiqueta">{etiqueta}</span>}
        {children}
        <Button size="sm" variant="secondary" className="f-cel-copiar" onClick={onCopiar}>
          Copiar enlace
        </Button>
      </div>
    </div>
  )
}

interface FilaProps {
  titulo: string
  detalle?: string
  checked: boolean
  onChange: (on: boolean) => void
  disabled?: boolean
}

/** Una fila del diseño: título y una línea de detalle a la izquierda, el interruptor a la derecha. */
export function FilaSwitch({ titulo, detalle, checked, onChange, disabled }: FilaProps): React.JSX.Element {
  return (
    <div className="f-cel-filasw">
      <div>
        <b>{titulo}</b>
        {detalle && <span>{detalle}</span>}
      </div>
      <Switch checked={checked} onChange={onChange} disabled={disabled} aria-label={titulo} />
    </div>
  )
}
