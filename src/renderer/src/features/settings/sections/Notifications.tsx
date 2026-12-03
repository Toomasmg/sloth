import { openPermissionDecisions } from '../../permissions/store'
import { SoundTest } from '../../sound/SoundTest'
import { useSettings } from '../store'
import { SOUND_NAMES, VOLUME, type SoundName } from '../../../../../shared/settings-model'
import { Group, Row, ToggleRow, useSave, Slider } from '../ui'
import { Segmented } from '../../../ui'
import { goAfterClose } from './comunes'

export function NotificationsSection({ onClose }: { onClose(): void }): React.JSX.Element {
  const p = useSettings()
  const s = p.settings
  const save = useSave()
  return (
    <>
      <Group id="g-av" title="Avisarme cuando…">
        <ToggleRow title="Claude termina una tarea" hint="Aviso de Windows y el estado «Listo» en la barra." checked={s.notify.done} onChange={(done) => save({ notify: { done } })} />
        <ToggleRow title="Claude pide permiso" hint="Te recomendamos dejarlo prendido: si no, Claude queda esperando." checked={s.notify.perm} onChange={(perm) => save({ notify: { perm } })} />
        <ToggleRow title="Avisos del chat" hint="Un aviso cuando te escriben en el chat del equipo y no lo estás mirando." checked={s.notify.team} onChange={(team) => save({ notify: { team } })} />
        <ToggleRow title="No molestar" hint="Silencia todo hasta que lo apagues." checked={s.noMolestar} onChange={(noMolestar) => save({ noMolestar })} />
      </Group>
      <Group id="g-so" title="Sonido">
        <ToggleRow title="Sonido de aviso" hint="Suena aunque la ventana esté en segundo plano." checked={s.sounds} onChange={(sounds) => save({ sounds })} />
        <Row title="Sonido">
          <Segmented<SoundName> aria-label="Sonido" size="sm" disabled={!s.sounds} value={s.soundName} options={SOUND_NAMES.map((o) => ({ value: o, label: o }))} onChange={(soundName) => save({ soundName })} />
        </Row>
        <Row title="Probar el sonido" hint="Suena una vez con el volumen elegido.">
          <SoundTest name={s.soundName} volume={s.notify.volume} disabled={!s.sounds} />
        </Row>
        <ToggleRow title="Sonido al recibir mensajes" hint="Suena una vez por cada mensaje de otra persona. Con «Sin sonido» no suena." checked={s.notify.soundIn} onChange={(soundIn) => save({ notify: { soundIn } })} />
        <ToggleRow title="Sonido al enviar mensajes" hint="Un toque más corto y suave cuando mandás el tuyo." checked={s.notify.soundOut} onChange={(soundOut) => save({ notify: { soundOut } })} />
        <Row title={<label htmlFor="f-set-volume">Volumen</label>}>
          <Slider
            id="f-set-volume"
            label="Volumen"
            value={s.notify.volume}
            min={VOLUME.min}
            max={VOLUME.max}
            step={5}
            disabled={!s.sounds}
            format={(v) => `${v} %`}
            onChange={(volume) => save({ notify: { volume } })}
          />
        </Row>
      </Group>
      <Group id="g-hor" title="Horario">
        <ToggleRow title="No molestar de noche" hint="Silencia los avisos entre las 22:00 y las 08:00, también los pedidos de permiso." checked={s.noMolestarNoche} onChange={(noMolestarNoche) => save({ noMolestarNoche })} />
      </Group>
      <p className="f-set-note">
        <button type="button" className="f-set-link" onClick={goAfterClose(onClose, () => openPermissionDecisions())}>
          Ver reglas de permisos y decisiones
        </button>
      </p>
    </>
  )
}
