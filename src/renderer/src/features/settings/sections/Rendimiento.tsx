import { useEffect, useState } from 'react'
import { useUi } from '../../host'
import { useSettings } from '../store'
import { Group, Row, ToggleRow, useSave } from '../ui'
import { Button, InlineAlert, Segmented } from '../../../ui'
import { NUCLEOS_MAX, RAM_MB, type PerfilRendimiento, type RendimientoSettings } from '../../../../../shared/settings-model'
import type { EstadoRendimiento } from '../../../../../shared/rendimiento-core'

const GB = 1024
const fmtGB = (mb: number): string => `${Math.round((mb / GB) * 10) / 10} GB`

const PRESETS_RAM = [8, 16, 32].map((g) => g * GB)
const PRESETS_NUCLEOS = [4, 8, 12]
const LIBRE = 'libre'

/** Botones de valores fijos (0 es «sin límite») más «Personalizado», que abre un campo. */
function Medida({ nombre, valor, presets, tope, texto, escala, min, max, paso, onChange }: {
  nombre: string
  valor: number
  presets: number[]
  /** Lo más alto que tiene sentido elegir en esta PC. */
  tope: number
  texto(v: number): string
  /** Cuántas unidades guardadas son una de las que se escriben (1024 MB = 1 GB). */
  escala: number
  min: number
  max: number
  paso: number
  onChange(v: number): void
}): React.JSX.Element {
  const [pedido, setPedido] = useState(false)
  const libre = pedido || (valor > 0 && !presets.includes(valor))
  const escrito = valor > 0 ? String(Math.round((valor / escala) * 10) / 10) : ''
  const [txt, setTxt] = useState(escrito)
  const [previo, setPrevio] = useState(escrito)
  if (previo !== escrito) {
    setPrevio(escrito)
    setTxt(escrito)
  }
  const guardar = (): void => {
    const n = Number(txt.trim().replace(',', '.'))
    const v = Math.round((n * escala) / paso) * paso
    if (txt.trim() === '' || !Number.isFinite(v) || v < min || v > max) return setTxt(escrito)
    if (v !== valor) onChange(v)
  }
  return (
    <div className="f-set-medida">
      {libre && (
        <input
          className="f-set-libre"
          type="number"
          inputMode="decimal"
          aria-label={`${nombre}: valor personalizado`}
          title={`Entre ${texto(min)} y ${texto(max)}`}
          min={min / escala}
          max={max / escala}
          step={paso / escala}
          value={txt}
          onChange={(e) => setTxt(e.target.value)}
          onBlur={guardar}
          onKeyDown={(e) => e.key === 'Enter' && guardar()}
          autoFocus={pedido}
        />
      )}
      <Segmented<string>
        aria-label={nombre}
        size="sm"
        activacion="manual"
        value={libre ? LIBRE : String(valor)}
        options={[
          { value: '0', label: 'Automático' },
          ...presets.map((v) => ({ value: String(v), label: texto(v), disabled: v > tope })),
          { value: LIBRE, label: 'Personalizado' }
        ]}
        onChange={(v) => {
          setPedido(v === LIBRE)
          if (v !== LIBRE) onChange(Number(v))
        }}
      />
    </div>
  )
}

function Perfil({ bateria, perfil, estado, onChange }: { bateria?: boolean; perfil: PerfilRendimiento; estado: EstadoRendimiento; onChange(p: PerfilRendimiento): void }): React.JSX.Element {
  const ram = bateria ? 'RAM máxima con batería' : 'RAM máxima'
  const nucleos = bateria ? 'Núcleos con batería' : 'Núcleos'
  // Un tope igual o mayor que la RAM de la PC no limita nada.
  const ramTope = estado.ramTotalMB - 1
  return (
    <>
      <Row title={ram} hint={bateria ? undefined : `Tope de memoria para todas las terminales (tu PC tiene ${fmtGB(estado.ramTotalMB)}). Si se llega, el programa que pide más puede cerrarse: dejá margen.`}>
        <Medida
          nombre={ram}
          valor={perfil.ramMB}
          presets={PRESETS_RAM}
          tope={ramTope}
          texto={fmtGB}
          escala={GB}
          min={RAM_MB.min}
          max={Math.floor(ramTope / RAM_MB.step) * RAM_MB.step}
          paso={RAM_MB.step}
          onChange={(ramMB) => onChange({ ...perfil, ramMB })}
        />
      </Row>
      <Row title={nucleos} hint={bateria ? undefined : `Cuántos núcleos puede usar Sloth, de los ${estado.nucleosTotales} de tu PC.`}>
        <Medida
          nombre={nucleos}
          valor={perfil.nucleos}
          presets={PRESETS_NUCLEOS}
          tope={estado.nucleosTotales}
          texto={String}
          escala={1}
          min={1}
          max={Math.min(estado.nucleosTotales, NUCLEOS_MAX)}
          paso={1}
          onChange={(n) => onChange({ ...perfil, nucleos: n })}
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
