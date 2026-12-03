import { lazy, Suspense, useEffect, useState } from 'react'
import { PhoneIcon } from '../../icons/SlothIcons'
import { toast } from '../../ui'
import { closeChat, useDrawer } from '../chat/store'
import { useUi, type FeatureUi } from '../host'
import { InvitacionApp } from './AppAndroid'
import { onOpenCelular, openCelular, toggleCelular } from './bus'
import { useVistaCelular } from './vista'
import './celular.css'
const CelularPanel = lazy(() => import('./CelularPanel').then((m) => ({ default: m.CelularPanel })))

/** Global de «celular»: el panel se abre desde la paleta; avisa si la PC cambió de IP (el QR viejo deja de servir) o si entró un celu. */
function Global(): React.JSX.Element | null {
  const ui = useUi()
  const [open, setOpen] = useState(false)
  // El celu y el chat son paneles del mismo lado: abrir uno cierra el otro.
  const chatAbierto = useDrawer().open
  useEffect(
    () =>
      onOpenCelular((alternar) => {
        closeChat()
        setOpen((abierto) => !(alternar && abierto))
      }),
    []
  )
  useEffect(() => {
    if (chatAbierto) setOpen(false)
  }, [chatAbierto])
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
  return (
    <>
      <InvitacionApp />
      {open && (
        <Suspense fallback={null}>
          <CelularPanel onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  )
}

/** Siempre en la barra de título, como en el diseño: abre el panel del celu. El punto verde marca que hay algún celu adentro (la cuenta va en el nombre accesible). */
function Chip(): React.JSX.Element {
  const v = useVistaCelular()
  const abierto = !!v && (v.escuchando || !!v.remoto?.encendido)
  const n = v ? v.celus.length + (v.remoto?.celuActivo ? 1 : 0) : 0
  let texto = 'Celular: apagado, abrilo para conectar tu celu'
  if (v && abierto) {
    const donde = v.escuchando ? (v.remoto?.encendido ? 'en el Wi-Fi y desde cualquier red' : 'en el Wi-Fi') : 'desde cualquier red'
    const quien = n === 0 ? 'ningún celu conectado' : n === 1 ? '1 celu conectado' : `${n} celus conectados`
    texto = `Celular: abierto ${donde}, ${quien}`
  }
  return (
    <button type="button" className={`f-cel-btn${abierto ? ' is-on' : ''}`} onClick={toggleCelular} aria-haspopup="dialog" aria-label={texto} title={texto}>
      <PhoneIcon size={18} />
      {n > 0 && <span className="f-cel-btn-dot" aria-hidden="true" />}
    </button>
  )
}

const ui: FeatureUi = {
  name: 'celular',
  Titlebar: Chip,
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
