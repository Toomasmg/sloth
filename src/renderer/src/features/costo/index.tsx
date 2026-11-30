import { Coins } from '@phosphor-icons/react'
import { fmtTok } from '../../format'
import { useUi, type Command, type FeatureUi } from '../host'

import { cupoDe, ordenarPorHoy, tituloCosto } from './model'
import { ultimoCosto, useCosto } from './store'
import './costo.css'

const FILAS = 5

function PaneHeader({ paneId }: { paneId: string }): React.JSX.Element | null {
  const c = useCosto()[paneId]
  if (!c || cupoDe(c.today) === 0) return null
  return (
    <span className="costo-chip" title={tituloCosto(c)}>
      {c.compartido > 1 ? '~' : ''}
      {fmtTok(cupoDe(c.today))} hoy
    </span>
  )
}

function Sidebar(): React.JSX.Element | null {
  const ui = useUi()
  const costos = useCosto()
  const ids = ordenarPorHoy(
    costos,
    ui.workspaces.map((w) => w.id)
  )
    .filter((id) => cupoDe(costos[id].last7d) > 0)
    .slice(0, FILAS)
  if (!ids.length) return null
  return (
    <section className="section costo-sidebar" aria-labelledby="costo-sidebar-h">
      <div className="section-row">
        <h2 id="costo-sidebar-h" className="section-title">
          <Coins size={13} aria-hidden="true" /> Gasto de hoy
        </h2>
      </div>
      <ul className="costo-sidebar-lista">
        {ids.map((id) => (
          <li key={id}>
            <button type="button" className="costo-sidebar-fila" title={tituloCosto(costos[id])} onClick={() => ui.openPane(id)}>
              <span className="costo-sidebar-nombre">{ui.workspaces.find((w) => w.id === id)?.name}</span>
              <span className="costo-sidebar-hoy">{fmtTok(cupoDe(costos[id].today))}</span>
              <span className="costo-sidebar-semana">{fmtTok(cupoDe(costos[id].last7d))} en 7 d</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

const ui: FeatureUi = {
  name: 'costo',
  PaneHeader,
  Sidebar,
  commands: (ctx): Command[] => [
    {
      id: 'costo:mayor-gasto',
      title: 'Ir al espacio que más gastó hoy',
      group: 'Espacios',
      keywords: 'gasto costo tokens hoy espacio consumo',
      run: () => {
        const [top] = ordenarPorHoy(
          ultimoCosto(),
          ctx.workspaces.map((w) => w.id)
        )
        if (top && cupoDe(ultimoCosto()[top].today) > 0) ctx.openPane(top)
        else ctx.notifyError('Todavía no hay gasto registrado hoy.')
      }
    }
  ]
}

export default ui
