import { openPermissionDecisions } from '../../permissions/store'
import { SoundTest } from '../../sound/SoundTest'
import { useSettings } from '../store'
import { SOUND_NAMES, VOLUME, type SoundName } from '../../../../../shared/settings-model'
import { Group, Row, ToggleRow, useSave, SectionHint, Slider } from '../ui'
import { Select } from '../../../ui'
import { goAfterClose } from './comunes'
/* ---------- Notificaciones y sonido ---------- */

export function NotificationsSection({ onClose }: { onClose(): void }): React.JSX.Element {
  const p = useSettings()
  const s = p.settings
  const save = useSave()
  return (
    <>
      <Group id="g-av" title="Avisarme cuando…">
        <ToggleRow title="Claude termina una tarea" hint="Aviso de Windows y el aviso «terminó» en la barra." checked={s.notify.done} onChange={(done) => save({ notify: { done } })} />
        <ToggleRow title="Claude pide permiso" hint="Te recomendamos dejarlo prendido: si no, Claude queda esperando." checked={s.notify.perm} onChange={(perm) => save({ notify: { perm } })} />
        <ToggleRow title="Avisos del chat" hint="Un aviso cuando te escriben en el chat del equipo y no lo estás mirando." checked={s.notify.team} onChange={(team) => save({ notify: { team } })} />
        <ToggleRow title="No molestar" hint="Silencia todo hasta que lo apagues." checked={s.noMolestar} onChange={(noMolestar) => save({ noMolestar })} />
        <ToggleRow title="No molestar de noche" hint="De 22:00 a 08:00 silencia los sonidos y los avisos de Windows y del celular. Los pedidos de permiso también quedan sin aviso: Claude espera y los ves al abrir Sloth." checked={s.noMolestarNoche} onChange={(noMolestarNoche) => save({ noMolestarNoche })} />
      </Group>
      {s.noMolestar && <SectionHint>«No molestar» está activo: no suena nada ni avisa.</SectionHint>}
      <p className="f-set-note">
        <button type="button" className="f-set-link" onClick={goAfterClose(onClose, () => openPermissionDecisions())}>
          Ver reglas de permisos y decisiones
        </button>
      </p>
      <Group id="g-so" title="Sonido">
        <ToggleRow title="Sonido de aviso" hint="Suena aunque la ventana esté en segundo plano." checked={s.sounds} onChange={(sounds) => save({ sounds })} />
        <Row title={<label htmlFor="f-set-sound">Sonido</label>}>
          <Select id="f-set-sound" value={s.soundName} disabled={!s.sounds} onChange={(e) => save({ soundName: e.target.value as SoundName })}>
            {SOUND_NAMES.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </Select>
        </Row>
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
        <Row title="Probar el sonido" hint="Suena una vez con el sonido y el volumen elegidos.">
          <SoundTest name={s.soundName} volume={s.notify.volume} disabled={!s.sounds} />
        </Row>
        <ToggleRow title="Sonido al recibir mensajes" hint="Suena una vez por cada mensaje de otra persona." checked={s.notify.soundIn} onChange={(soundIn) => save({ notify: { soundIn } })} />
        <ToggleRow title="Sonido al enviar mensajes" hint="Un toque más corto y suave cuando mandás el tuyo." checked={s.notify.soundOut} onChange={(soundOut) => save({ notify: { soundOut } })} />
      </Group>
    </>
  )
}
