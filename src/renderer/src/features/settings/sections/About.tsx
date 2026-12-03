import { useEffect, useState } from 'react'
import { useUi } from '../../host'
import { openReport } from '../../report/bus'
import { openHelp } from '../../help/bus'
import { pedirAbrirDiagnostico } from '../../diagnostico/bus'
import { Group, Row } from '../ui'
import { Button } from '../../../ui'
import { goAfterClose } from './comunes'

export function AboutSection({ onClose }: { onClose(): void }): React.JSX.Element {
  const ui = useUi()
  const [version, setVersion] = useState<string>('…')
  useEffect(() => {
    ui.invoke<{ current: string }>('feat:updater:status').then((s) => setVersion(s.current), () => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Las otras ventanas se abren después de cerrar la Configuración, para que tomen el foco.
  const go = (fn: () => void) => goAfterClose(onClose, fn)
  const filas: [string, string, string, () => void][] = [
    ['Novedades', 'Qué cambió en la última versión de Sloth.', 'Ver novedades', go(() => openHelp('whatsnew'))],
    ['Ayuda y atajos', 'Cómo se usa Sloth y las dudas más comunes.', 'Abrir la ayuda', go(() => openHelp('ayuda'))],
    ['Avisar de un problema', 'Contanos qué pasó y armamos el reporte con los datos de la sesión.', 'Avisar', go(() => openReport())],
    ['Diagnóstico', 'Datos técnicos para quien te ayuda; no incluyen tus conversaciones.', 'Ver diagnóstico', go(() => pedirAbrirDiagnostico())]
  ]
  return (
    <>
      <Group id="g-about" label="Acerca de Sloth">
        <Row title="Versión instalada">
          <span className="mono">{version}</span>
        </Row>
        {filas.map(([titulo, hint, boton, abrir]) => (
          <Row key={titulo} title={titulo} hint={hint}>
            <Button size="sm" onClick={abrir}>
              {boton}
            </Button>
          </Row>
        ))}
      </Group>
      <p className="f-set-note">
        Sin telemetría. Sloth busca actualizaciones en GitHub por su cuenta; el resto (chat, celu, ntfy) sale solo si lo activás.{' '}
        <a className="f-set-link" href="https://github.com/Toomasmg/sloth" target="_blank" rel="noreferrer">
          Repositorio
        </a>{' '}
        ·{' '}
        <a className="f-set-link" href="https://github.com/Toomasmg/sloth/blob/main/PRIVACY.md" target="_blank" rel="noreferrer">
          Privacidad
        </a>
      </p>
    </>
  )
}
