import { useEffect, useState } from 'react'
import { useUi } from '../../host'
import { pickProjectsDir, projectsDirOf, useSettings } from '../store'
import { EDITORS, SLEEP_MINUTES, type EditorChoice, type SleepMinutes } from '../../../../../shared/settings-model'
import { Group, Row, ToggleRow, useSave } from '../ui'
import { Button, Segmented } from '../../../ui'
interface TrayState {
  closeToTray: boolean
}

export function GeneralSection(): React.JSX.Element {
  const ui = useUi()
  const p = useSettings()
  const s = p.settings
  const save = useSave()
  const [tray, setTray] = useState<boolean | null>(null)
  useEffect(() => {
    ui.invoke<TrayState>('feat:tray:get').then(
      (t) => setTray(t.closeToTray),
      () => setTray(null)
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const toggleTray = (v: boolean): void => {
    save(async () => {
      const r = await ui.invoke<TrayState>('feat:tray:set', { closeToTray: v })
      setTray(r.closeToTray)
    })
  }
  return (
    <>
      <Group id="g-al" title="Al abrir y cerrar Sloth">
        <ToggleRow
          title="Abrir Sloth al iniciar Windows"
          hint={p.loginItemSupported ? undefined : 'Solo en la app instalada (esta es una versión de desarrollo).'}
          checked={s.openAtLogin}
          disabled={!p.loginItemSupported}
          onChange={(openAtLogin) => save({ openAtLogin })}
        />
        <ToggleRow
          title="Al cerrar, seguir en la bandeja"
          hint={tray === null ? 'No disponible.' : 'Claude sigue trabajando en segundo plano; usa muy poca memoria.'}
          checked={tray === true}
          disabled={tray === null}
          onChange={toggleTray}
        />
        <ToggleRow
          title="Dejar las terminales vivas al cerrar la ventana"
          checked={s.keepTerminalsAlive}
          onChange={(keepTerminalsAlive) => save({ keepTerminalsAlive })}
        />
        <ToggleRow
          title="Preguntar antes de cerrar Sloth"
          hint="Al tocar la X con terminales abiertas, avisa qué pasa con ellas antes de cerrar."
          checked={s.confirmQuit}
          onChange={(confirmQuit) => save({ confirmQuit })}
        />
        <ToggleRow
          title="Confirmar al cerrar paneles con Claude trabajando"
          hint="Pregunta antes de reiniciar un panel mientras Claude está trabajando."
          checked={s.confirmClosePanes}
          onChange={(confirmClosePanes) => save({ confirmClosePanes })}
        />
        <ToggleRow
          title="Reabrir los espacios de la última vez"
          hint="Vuelven con la misma distribución y la misma cuenta."
          checked={s.reopenSpaces}
          onChange={(reopenSpaces) => save({ reopenSpaces })}
        />
      </Group>
      <Group id="g-mem" title="Memoria">
        <Row title="Dormir espacios inactivos" hint="Libera memoria de los espacios que no usás. Al volver, retoman la misma conversación.">
          <Segmented
            aria-label="Dormir espacios inactivos"
            size="sm"
            value={String(s.sleepAfterMin)}
            options={SLEEP_MINUTES.map((m) => ({ value: String(m), label: m === 0 ? 'Nunca' : m < 60 ? `${m} min` : `${m / 60} h` }))}
            onChange={(m) => save({ sleepAfterMin: Number(m) as SleepMinutes })}
          />
        </Row>
      </Group>
      <Group id="g-ed" title="Carpetas y editor">
        <Row title={<>Editor para «Abrir en editor»</>} hint="Se usa desde el menú de cada espacio.">
          <Segmented<EditorChoice> aria-label="Editor para «Abrir en editor»" size="sm" value={s.editor} options={EDITORS.map((o) => ({ value: o, label: o }))} onChange={(editor) => save({ editor })} />
        </Row>
        <Row title="Carpeta de proyectos" hint={<span className="mono">{projectsDirOf(p)}</span>}>
          <Button size="sm" onClick={() => save(() => pickProjectsDir())}>
            Cambiar
          </Button>
        </Row>
      </Group>
    </>
  )
}
