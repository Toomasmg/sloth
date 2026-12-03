import { useState } from 'react'
import { Modal } from '../../Modal'
import { LogoMark } from '../../Logo'
import { Button } from '../../ui'
import { PASOS_RECORRIDO, acotarPaso, etiquetaBoton, siguientePaso } from './recorrido-pasos'

export function Recorrido({ onClose }: { onClose: () => void }): React.JSX.Element {
  const [paso, setPaso] = useState(1)
  const n = acotarPaso(paso)
  const actual = PASOS_RECORRIDO[n - 1]
  const avanzar = (): void => {
    const sig = siguientePaso(n)
    if (sig === null) onClose()
    else setPaso(sig)
  }
  return (
    <Modal title="Recorrido de bienvenida" size="md" className="rc-modal" onClose={onClose}>
      <div className="rc-body">
        <LogoMark size={96} />
        <div className="rc-paso">
          PASO {n} DE {PASOS_RECORRIDO.length}
        </div>
        <div aria-live="polite" className="rc-texts">
          <h3 className="rc-titulo">{actual.titulo}</h3>
          <p className="rc-texto">{actual.texto}</p>
        </div>
        <div className="rc-pie">
          <Button variant="ghost" onClick={onClose}>
            Salir
          </Button>
          <span className="rc-dots" aria-hidden="true">
            {PASOS_RECORRIDO.map((_, i) => (
              <i key={i} className={i + 1 === n ? 'on' : ''} />
            ))}
          </span>
          <Button variant="primary" data-autofocus onClick={avanzar}>
            {etiquetaBoton(n)}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
