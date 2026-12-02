import { useEffect, useState } from 'react'
import { useUi } from '../../host'
import { openHelp } from '../../help/bus'
import { setPhase } from '../../updater/phase'
import { useUpdateDot } from '../../updater/useUpdateStatus'
import { useSettings } from '../store'
import { UPDATE_CHANNELS, type UpdateChannel } from '../../../../../shared/settings-model'
import { Group, Row, Seg, ToggleRow, useSave } from '../ui'
import { Button } from '../../../ui'
import { goAfterClose } from './comunes'
import { faseDeEstado, textoBusqueda, type FaseBusqueda } from './updates-estado'
/* ---------- Actualizaciones ---------- */

interface UpdateStatus {
  state: 'idle' | 'checking' | 'available' | 'downloading' | 'ready' | 'error'
  version?: string
  percent?: number
  error?: string
  upToDate?: boolean
  enabled: boolean
  current: string
}

export function UpdatesSection({ onClose }: { onClose(): void }): React.JSX.Element {
  const ui = useUi()
  const p = useSettings()
  const save = useSave()
  const [st, setSt] = useState<UpdateStatus | null>(null)
  const [fallo, setFallo] = useState(false)
  const [alDia, setAlDia] = useState(false)
  /** «Más tarde» dejó una versión pendiente: mismo dato que el punto del engranaje. */
  const pendiente = useUpdateDot()

  useEffect(() => {
    ui.invoke<UpdateStatus>('feat:updater:status').then(setSt, () => undefined)
    return ui.on('feat:updater:status', (s: UpdateStatus) => setSt(s))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const check = (): void => {
    setFallo(false)
    setAlDia(false)
    ui.invoke<UpdateStatus>('feat:updater:check').then(
      (s) => {
        setSt(s)
        setAlDia(s.state === 'idle' && s.upToDate === true)
      },
      () => setFallo(true)
    )
  }

  const fase: FaseBusqueda = fallo ? 'error' : faseDeEstado(st?.state ?? 'idle', alDia || st?.upToDate)
  const texto = st?.enabled === false ? 'Las actualizaciones están apagadas en desarrollo.' : textoBusqueda(fase, st?.version)
  const ocupado = fase === 'buscando' || fase === 'bajando'

  return (
    <>
      {pendiente && st?.version && (
        <div role="status" className="f-set-card f-set-status">
          <div className="grow">
            <div className="f-set-row-title">Dejaste para después la versión {st.version}</div>
            <div className="f-set-hint">No te vuelve a avisar hasta mañana. Podés verla cuando quieras.</div>
          </div>
          <Button size="sm" onClick={() => setPhase('notes')}>
            Ver novedades
          </Button>
        </div>
      )}
      <Group id="g-upd" title="Cómo se actualiza Sloth">
        <Row title="Canal de actualizaciones" hint="«Estable» recibe solo versiones probadas.">
          <Seg
            label="Canal de actualizaciones"
            value={p.settings.updateChannel}
            options={UPDATE_CHANNELS.map((c: UpdateChannel) => ({ value: c, label: c === 'estable' ? 'Estable' : 'Beta' }))}
            onPick={(updateChannel) => save({ updateChannel })}
          />
        </Row>
        <ToggleRow
          title="Instalar las actualizaciones al cerrar Sloth"
          hint="Si hay una versión ya descargada, se instala sola al salir, cuando tus terminales ya están resueltas. Con «Salir» de la bandeja solo si no queda ninguna abierta. No instala al cambiar de perfil ni al apagar la PC, y al terminar el instalador Sloth se vuelve a abrir."
          checked={p.settings.installOnQuit}
          onChange={(installOnQuit) => save({ installOnQuit })}
        />
        <Row
          title="Buscar actualizaciones"
          hint={
            <>
              Mira si hay una versión nueva y la baja sola. Sloth busca solo cada 6 horas. Versión instalada: {st?.current ?? '…'}.
              {texto && (
                <span role="status" className="f-set-ok">
                  {' '}
                  {texto}
                </span>
              )}
            </>
          }
        >
          {st?.state === 'ready' ? (
            <Button variant="primary" size="sm" onClick={() => void ui.invoke('feat:updater:install')}>
              Reiniciar e instalar
            </Button>
          ) : (
            <Button size="sm" disabled={ocupado || st?.enabled === false} onClick={check}>
              Buscar actualizaciones
            </Button>
          )}
        </Row>
        <Row title="Novedades" hint="Qué cambió en la última versión de Sloth.">
          <Button size="sm" onClick={goAfterClose(onClose, () => openHelp('whatsnew'))}>
            Ver novedades
          </Button>
        </Row>
      </Group>
    </>
  )
}
