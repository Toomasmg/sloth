import { lazy, Suspense, useEffect, useState } from 'react'
import { PhoneIcon } from '../../icons/SlothIcons'
import { toast } from '../../ui'
import { useUi, type FeatureUi } from '../host'
import { onOpenCelular, openCelular } from './bus'
import { useVistaCelular } from './vista'
import './celular.css'
const CelularPanel = lazy(() => import('./CelularPanel').then((m) => ({ default: m.CelularPanel })))

/** Global de «celular»: el panel se abre desde la paleta; avisa si la PC cambió de IP (el QR viejo deja de servir) o si entró un celu. */
function Global(): React.JSX.Element | null {
  const ui = useUi()
  const [open, setOpen] = useState(false)
  useEffect(() => onOpenCelular(() => setOpen(true)), [])
  useEffect(
    () =>
      ui.on('feat:celular:ip-cambio', () => {
        toast({ tone: 'warning', message: 'Cambió la IP de la PC: el celu necesita el QR nuevo.', actionLabel: 'Ver QR', onAction: openCelular, duration: 0 })
      }),
    [ui.on]
  )
  useEffect(
    () =>
      ui.on('feat:celular:celu-nuevo', (c: { dispositivo: string; ip: string }) => {
        toast({ tone: 'info', message: `Se conectó un celu (${c.dispositivo}, ${c.ip}). Si no fuiste vos, sacalo en el panel.`, actionLabel: 'Ver', onAction: openCelular, duration: 10_000 })
      }),
    [ui.on]
  )
  return open ? (
    <Suspense fallback={null}>
      <CelularPanel onClose={() => setOpen(false)} />
    </Suspense>
  ) : null
}

/** Mientras el servidor del celu está abierto, la barra de título lo dice, y con un punto si hay algún celu adentro (la cuenta va en el nombre accesible). */
function Chip(): React.JSX.Element | null {
  const v = useVistaCelular()
  if (!v || !(v.escuchando || v.remoto?.encendido)) return null
  const n = v.celus.length + (v.remoto?.celuActivo ? 1 : 0)
  const donde = v.escuchando ? (v.remoto?.encendido ? 'en el Wi-Fi y desde cualquier red' : 'en el Wi-Fi') : 'desde cualquier red'
  const quien = n === 0 ? 'ningún celu conectado' : n === 1 ? '1 celu conectado' : `${n} celus conectados`
  return (
    <button type="button" className="f-cel-btn" onClick={openCelular} aria-haspopup="dialog" aria-label={`Celular: abierto ${donde}, ${quien}`} title={`Celular abierto ${donde} · ${quien}`}>
      <PhoneIcon size={18} />
      {n > 0 && <span className="f-cel-btn-dot" aria-hidden="true" />}
    </button>
  )
}

/** Abajo a la derecha, solo mientras hay algún celu conectado. */
function EstadoCelu(): React.JSX.Element | null {
  const v = useVistaCelular()
  if (!v) return null
  const n = v.celus.length + (v.remoto?.celuActivo ? 1 : 0)
  if (n === 0) return null
  return (
    <span className="f-cel-estado">
      <PhoneIcon size={14} />
      Celular conectado
    </span>
  )
}

const ui: FeatureUi = {
  name: 'celular',
  Titlebar: Chip,
  Statusbar: EstadoCelu,
  Global,
  commands: () => [
    {
      id: 'celular:open',
      title: 'Ver Sloth en el celular',
      subtitle: 'QR para mirar tus sesiones y límites desde el celu',
      group: 'Sloth',
      keywords: 'celular celu teléfono móvil qr wifi visor límites uso ntfy avisos',
      icon: <PhoneIcon size={16} />,
      run: () => openCelular()
    }
  ]
}

export default ui
