import { useEffect, useState } from 'react'
import { useUi } from '../../host'
import { LogoMark } from '../../../Logo'
import { openReport } from '../../report/bus'
import { openHelp } from '../../help/bus'
import { pedirAbrirDiagnostico } from '../../diagnostico/bus'
import { Group } from '../ui'
import { buttonClass } from '../../../ui/button-class'
import { goAfterClose, ToggleLikeButton } from './comunes'
/* ---------- Acerca de ---------- */

// Los links se ven como un Button secundario chico.
const LINK_BTN = buttonClass({ look: 'ui', variant: 'secondary', size: 'sm' })

export function AboutSection({ onClose }: { onClose(): void }): React.JSX.Element {
  const ui = useUi()
  const [version, setVersion] = useState<string>('…')
  useEffect(() => {
    ui.invoke<{ current: string }>('feat:updater:status').then((s) => setVersion(s.current), () => undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Las otras ventanas se abren después de cerrar la Configuración, para que tomen el foco.
  const go = (fn: () => void) => goAfterClose(onClose, fn)
  return (
    <>
      <div className="f-set-card f-set-about">
        <LogoMark size={110} />
        <div className="f-set-about-name">Sloth {version}</div>
        <div className="f-set-hint">Versión instalada: {version}</div>
        <div className="f-set-actions center">
          <a className={LINK_BTN} href="https://github.com/Toomasmg/sloth" target="_blank" rel="noreferrer">
            Repositorio
          </a>
          <a className={LINK_BTN} href="https://github.com/Toomasmg/sloth/blob/main/PRIVACY.md" target="_blank" rel="noreferrer">
            Privacidad
          </a>
        </div>
        <div className="f-set-hint">Sin telemetría. Sloth busca actualizaciones en GitHub por su cuenta; el resto (chat, celu, ntfy) sale solo si lo activás.</div>
      </div>
      <Group id="g-mas" title="Más">
        <ToggleLikeButton title="Novedades" hint="Qué cambió en la última versión de Sloth." onClick={go(() => openHelp('whatsnew'))} />
        <ToggleLikeButton title="Ayuda y atajos" hint="Cómo se usa Sloth y las dudas más comunes." onClick={go(() => openHelp('ayuda'))} />
        <ToggleLikeButton title="Diagnóstico" hint="Versiones, funciones y estado de Sloth, sin tus conversaciones ni tu código." onClick={go(() => pedirAbrirDiagnostico())} />
        <ToggleLikeButton title="Avisar de un problema" hint="Contanos qué pasó y armamos el reporte con los datos de la sesión." onClick={go(() => openReport())} />
      </Group>
    </>
  )
}
