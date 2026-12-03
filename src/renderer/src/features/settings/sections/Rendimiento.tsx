import { useEffect, useState } from 'react'
import { useUi } from '../../host'
import { useSettings } from '../store'
import { Group, Row, ToggleRow, useSave } from '../ui'
import { Button, InlineAlert, Segmented } from '../../../ui'
import { type PerfilRendimiento, type RendimientoSettings } from '../../../../../shared/settings-model'
import type { EstadoRendimiento } from '../../../../../shared/rendimiento-core'

const GB = 1024
const fmtGB = (mb: number): string => `${Math.round((mb / GB) * 10) / 10} GB`

/** 0 es «sin límite». Un valor guardado que no está entre los botones se agrega para no perderlo de vista. */
function opciones(valores: number[], actual: number, tope: number, texto: (v: number) => string): { value: string; label: string }[] {
  const lista = valores.filter((v) => v < tope)
  if (actual > 0 && !lista.includes(actual)) lista.push(actual)
  return [{ value: '0', label: 'Automático' }, ...lista.sort((a, b) => a - b).map((v) => ({ value: String(v), label: texto(v) }))]
}

const ESCALONES_GB = [2, 4, 6, 8, 12, 16, 24, 32, 48, 64]
const ESCALONES_NUCLEOS = [2, 4, 6, 8, 12, 16, 24, 32]

function Perfil({ bateria, perfil, estado, onChange }: { bateria?: boolean; perfil: PerfilRendimiento; estado: EstadoRendimiento; onChange(p: PerfilRendimiento): void }): React.JSX.Element {
  const ram = bateria ? 'RAM máxima con batería' : 'RAM máxima'
  const nucleos = bateria ? 'Núcleos con batería' : 'Núcleos'
  return (
    <>
      <Row title={ram} hint={bateria ? undefined : `Tope de memoria para todas las terminales (tu PC tiene ${fmtGB(estado.ramTotalMB)}). Si se llega, el programa que pide más puede cerrarse: dejá margen.`}>
        <Segmented<string>
          aria-label={ram}
          size="sm"
          value={String(perfil.ramMB)}
          options={opciones(ESCALONES_GB.map((g) => g * GB), perfil.ramMB, estado.ramTotalMB, fmtGB)}
          onChange={(v) => onChange({ ...perfil, ramMB: Number(v) })}
        />
      </Row>
      <Row title={nucleos} hint={bateria ? undefined : `Cuántos núcleos puede usar Sloth, de los ${estado.nucleosTotales} de tu PC.`}>
        <Segmented<string>
          aria-label={nucleos}
          size="sm"
          value={String(perfil.nucleos)}
          options={opciones(ESCALONES_NUCLEOS, perfil.nucleos, estado.nucleosTotales, String)}
          onChange={(v) => onChange({ ...perfil, nucleos: Number(v) })}
        />
      </Row>
    </>
  )
}

function resumen(e: EstadoRendimiento): string {
  if (e.aplicando) return 'Aplicando…'
  const a = e.aplicado
  if (!a) return 'Sin límites: las terminales usan toda la PC.'
  const ram = a.ramMB ? `hasta ${fmtGB(a.ramMB)}` : 'RAM sin límite'
  const cpu = a.nucleos >= e.nucleosTotales ? 'todos los núcleos' : `${a.nucleos} de ${e.nucleosTotales} núcleos`
  return `${ram} · ${cpu} · ${a.procesos} ${a.procesos === 1 ? 'proceso' : 'procesos'}`
}

export function RendimientoSection(): React.JSX.Element {
  const ui = useUi()
  const r = useSettings().settings.rendimiento
  const save = useSave()
  const [estado, setEstado] = useState<EstadoRendimiento | null>(null)
  useEffect(() => {
    let vivo = true
    ui.invoke<EstadoRendimiento>('feat:rendimiento:estado').then(
      (e) => vivo && setEstado(e),
      () => vivo && setEstado(null)
    )
    const off = ui.on('feat:rendimiento:estado', (e: EstadoRendimiento) => setEstado(e))
    return () => {
      vivo = false
      off()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // La interfaz manda el bloque entero: main valida y fusiona igual.
  const guardar = (cambio: Partial<RendimientoSettings>): void => save({ rendimiento: { ...r, ...cambio } })

  if (!estado) return <Group id="g-rend">{null}</Group>
  if (!estado.soportado) return <InlineAlert>Los límites de rendimiento solo funcionan en Windows.</InlineAlert>
  return (
    <>
      <Group id="g-rend-ahora" title="Ahora">
        <Row title="Estado de la PC">
          <span className="f-set-ok" role="status">
            {estado.enBateria ? 'Con batería' : 'Enchufada'} · {resumen(estado)}
          </span>
        </Row>
        {estado.error && (
          <InlineAlert
            tone="danger"
            action={
              <Button size="sm" disabled={estado.aplicando} onClick={() => save(() => ui.invoke('feat:rendimiento:reaplicar'))}>
                Volver a aplicar
              </Button>
            }
          >
            No se pudieron aplicar los límites: {estado.error}
          </InlineAlert>
        )}
      </Group>
      <Group id="g-rend-limites" title="Límites">
        <Perfil perfil={r.enchufada} estado={estado} onChange={(enchufada) => guardar({ enchufada })} />
        <ToggleRow
          title="Otro límite con batería"
          hint="Al desenchufar la notebook cambia solo a estos valores, y vuelve a los de arriba al enchufarla."
          checked={r.bateriaDistinta}
          onChange={(bateriaDistinta) => guardar({ bateriaDistinta })}
        />
        {r.bateriaDistinta && <Perfil bateria perfil={r.bateria} estado={estado} onChange={(bateria) => guardar({ bateria })} />}
      </Group>
    </>
  )
}
