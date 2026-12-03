import { useEffect, useState } from 'react'
import { Modal } from '../../Modal'
import { toast } from '../../ui'
import { Button } from '../../ui/Button'
import { useUi } from '../host'
import { QrCaja } from './Qr'

// La app avisa sola cuando hay una más nueva: alcanza con que esta sirva para instalarla.
const APK = 'https://github.com/Toomasmg/sloth/releases/download/celu-v0.2.0/Sloth-celu-0.2.0.apk'
const VISTA = 'sloth-app-android-invitada'

export function QrApp(): React.JSX.Element {
  const copiar = (): void =>
    void navigator.clipboard.writeText(APK).then(
      () => toast({ tone: 'success', message: 'Enlace copiado.' }),
      () => toast({ tone: 'danger', message: 'No se pudo copiar el enlace.' })
    )
  return (
    <QrCaja texto={APK} titulo="Escaneá con la cámara del celu" onCopiar={copiar}>
      <p className="f-cel-nota">Descargala, aceptá instalar y después escaneá desde la app el QR de esta PC. Es solo para Android: en iPhone usá la página.</p>
    </QrCaja>
  )
}

/** La invitación sale una sola vez, solo en la app instalada y sin tapar otra ventana. */
export function InvitacionApp(): React.JSX.Element | null {
  const ui = useUi()
  const [abierta, setAbierta] = useState(false)
  useEffect(() => {
    if (localStorage.getItem(VISTA)) return
    let timer: number | undefined
    const probar = (): void => {
      if (document.querySelector('.modal-backdrop')) timer = window.setTimeout(probar, 5000)
      else setAbierta(true)
    }
    ui.invoke<{ enabled: boolean }>('feat:updater:status').then(
      (s) => {
        if (s.enabled) timer = window.setTimeout(probar, 5000)
      },
      () => {}
    )
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  if (!abierta) return null
  const cerrar = (): void => {
    localStorage.setItem(VISTA, '1')
    setAbierta(false)
  }
  return (
    <Modal title="Sloth en tu Android" subtitle="Aprobá permisos y mirá tus terminales desde el celu, con avisos aunque la app esté cerrada." onClose={cerrar}>
      <QrApp />
      <footer className="modal-actions">
        <Button variant="ghost" onClick={cerrar} autoFocus>
          Ahora no
        </Button>
        <Button variant="primary" onClick={cerrar}>
          Ya la tengo
        </Button>
      </footer>
    </Modal>
  )
}
