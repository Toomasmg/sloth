import { useEffect, useState, type FormEvent } from 'react'
import { api } from '../../../api'
import { useUi } from '../../host'
import { useCupos } from '../../../use-cupos'
import { cuentasPorEnlazar } from '../../../../../shared/enlazar-setup'
import { cleanError } from '../../../format'
import { loginPaneId, type Account, type AgenteDisponible } from '../../../../../shared/types'
import { capacidadesDe } from '../../../../../shared/proveedores'
import { formularioCuenta } from '../agente-form'
import type { LecturaLimitesCodex } from '../../../../../shared/celular'
import { resolveAccountColor, updateSettings, useSettings } from '../store'
import { PLAN_SUGGESTIONS } from '../../../../../shared/settings-model'
import { Group, Row, ToggleRow, useSave, SectionHint } from '../ui'
import { Button, Input, Select, Tag } from '../../../ui'
import { CuentaTarjeta, ListaDePlanes } from './CuentaTarjeta'
/* ---------- Cuentas ---------- */

export function AccountsSection({ onClose, adding, setAdding }: { onClose(): void; adding: boolean; setAdding(v: boolean | ((v: boolean) => boolean)): void }): React.JSX.Element {
  const ui = useUi()
  const p = useSettings()
  const save = useSave()
  const [name, setName] = useState('')
  const [plan, setPlan] = useState('Pro')
  const [nameErr, setNameErr] = useState(false)
  const [proveedor, setProveedor] = useState('claude')
  const [agentes, setAgentes] = useState<AgenteDisponible[]>([])
  const [confirm, setConfirm] = useState<string | null>(null)
  /** Cuenta con el menú «más» abierto (setup compartido y opciones del agente). */
  const [menu, setMenu] = useState<string | null>(null)
  const { cupos, ahora } = useCupos(ui.accounts, ui.usage, p.settings.accountPlans, p.settings.accountCupos)

  /** «Usar mi setup de ~/.claude» de una cuenta: guarda y recarga la lista. */
  const toggleShare = (acc: Account): void => {
    save(async () => {
      await api.setShareSetup(acc.id, acc.shareSetup === false)
      await ui.reload()
    })
  }

  /** «Leer límites de uso (experimental)» de una cuenta de Codex: guarda y recarga la lista. */
  const toggleLimites = (acc: Account): void => {
    save(async () => {
      await api.setLimitesExperimentales(acc.id, acc.limitesExperimentales !== true)
      await ui.reload()
    })
  }

  /** «Avisar cuando termina» de una cuenta de Codex: si no se puede activar (ya hay un notify propio, falta node) la pantalla muestra el motivo. */
  const toggleAviso = (acc: Account): void => {
    save(async () => {
      await api.setAvisoDeTurno(acc.id, acc.avisoDeTurno !== true)
      await ui.reload()
    })
  }

  const [enlazando, setEnlazando] = useState(false)
  const [avisoEnlace, setAvisoEnlace] = useState('')
  const { pendientes, enlazables } = cuentasPorEnlazar(ui.accounts)
  const enlazadas = enlazables > 0 && pendientes.length === 0

  /** «Enlazar con ~/.claude» en todas las cuentas que lo permiten, de a una; los errores se juntan por cuenta. */
  const enlazarTodas = async (): Promise<void> => {
    setEnlazando(true)
    setAvisoEnlace('')
    const fallas: string[] = []
    for (const a of pendientes) {
      try {
        await api.setShareSetup(a.id, true)
      } catch (e) {
        fallas.push(`No se pudo en ${a.label}: ${cleanError(e)}`)
      }
    }
    await ui.reload()
    setAvisoEnlace(fallas.join(' '))
    setEnlazando(false)
  }

  const conLectura = ui.accounts.filter((a) => capacidadesDe(a)?.limitesExperimental === true && a.limitesExperimentales === true).map((a) => a.id)
  const claveLectura = conLectura.join(',')
  /** Sin la clave: todavía leyendo. Cada cuenta entra apenas llega su lectura, sin esperar a las demás. */
  const [limites, setLimites] = useState<Record<string, LecturaLimitesCodex>>({})
  useEffect(() => {
    const ids = claveLectura ? claveLectura.split(',') : []
    setLimites((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => ids.includes(id))))
    let vivo = true
    for (const id of ids) {
      api.limitesCodex(id).then(
        (r) => vivo && setLimites((prev) => ({ ...prev, [id]: r })),
        () => vivo && setLimites((prev) => ({ ...prev, [id]: { tipo: 'sin-dato' } }))
      )
    }
    return () => {
      vivo = false
    }
  }, [claveLectura])

  useEffect(() => {
    if (!adding) return
    api.agentes().then(setAgentes, () => setAgentes([]))
  }, [adding])

  const form = formularioCuenta(proveedor, agentes, ui.accounts)
  const agenteElegido = form.opciones.find((o) => o.id !== 'claude' && o.id === proveedor)?.id

  const addAccount = (e: FormEvent): void => {
    e.preventDefault()
    const n = name.trim()
    if (form.bloqueo) return
    if (!n) {
      setNameErr(true)
      return
    }
    setNameErr(false)
    save(async () => {
      const acc: Account = await api.addAccount(n, agenteElegido)
      if (!agenteElegido && plan.trim()) await updateSettings({ accountPlans: { [acc.id]: plan.trim() } })
      await ui.reload()
      setAdding(false)
      setName('')
      setProveedor('claude')
      onClose()
      ui.openPane(loginPaneId(acc.id))
    })
  }

  const remove = (id: string): void => {
    save(async () => {
      await api.removeAccount(id)
      setConfirm(null)
      await ui.reload()
      ui.closePane(loginPaneId(id))
    })
  }

  return (
    <>
      {adding && (
        <form className="f-set-card f-set-form f-set-form-add" onSubmit={addAccount} noValidate>
          <div className="f-set-form-title">{form.titulo}</div>
          {form.mostrarSelector && (
            <label className="f-set-stack">
              <span className="f-set-label">Agente</span>
              <Select value={proveedor} onChange={(e) => setProveedor(e.target.value)}>
                {form.opciones.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.nombre}
                  </option>
                ))}
              </Select>
            </label>
          )}
          <div className="f-set-form-row">
            <label className="f-set-stack grow2">
              <span className="f-set-label">Nombre para reconocerla</span>
              <Input value={name} placeholder="Ej.: Trabajo de Ana" onChange={(e) => setName(e.target.value)} aria-invalid={nameErr} />
            </label>
            {form.mostrarPlan && (
              <label className="f-set-stack grow1">
                <span className="f-set-label">Plan</span>
                <Select value={plan} onChange={(e) => setPlan(e.target.value)}>
                  {PLAN_SUGGESTIONS.map((x) => (
                    <option key={x} value={x}>
                      {x}
                    </option>
                  ))}
                </Select>
              </label>
            )}
          </div>
          {form.aviso && <p className="f-set-hint">{form.aviso}</p>}
          {form.avisoVersion && (
            <p role="alert" className="form-error">
              {form.avisoVersion}
            </p>
          )}
          {form.bloqueo && (
            <p role="alert" className="form-error">
              {form.bloqueo}
            </p>
          )}
          {nameErr && (
            <p role="alert" className="form-error">
              Poné un nombre para la cuenta.
            </p>
          )}
          <div className="f-set-actions">
            <span className="f-set-hint grow">Después vas a iniciar sesión en el navegador. Sloth no guarda contraseñas.</span>
            <Button variant="ghost" size="sm" onClick={() => setAdding(false)}>
              Cancelar
            </Button>
            <Button variant="primary" size="sm" type="submit" disabled={!!form.bloqueo}>
              Agregar
            </Button>
          </div>
        </form>
      )}

      <ListaDePlanes />
      <section id="g-cuentas" className="f-set-group f-set-cuentas" aria-labelledby="g-cuentas-h">
        <h2 id="g-cuentas-h" className="f-set-group-h">
          Tus cuentas · {ui.accounts.length}
        </h2>
        {ui.accounts.length === 0 && <p className="f-set-hint">Todavía no agregaste cuentas.</p>}
        {ui.accounts.map((a, i) => (
          <CuentaTarjeta
            key={a.id}
            cuenta={a}
            estado={ui.statuses[a.id]}
            espacios={ui.workspaces.filter((w) => w.accountId === a.id).length}
            uso={ui.usage[a.id]}
            cupo={cupos[a.id]}
            ahora={ahora}
            color={resolveAccountColor(a.id, i, p)}
            colorAutomatico={resolveAccountColor(a.id, i, { ...p, settings: { ...p.settings, accountColors: {} } })}
            colorPropio={p.settings.accountColors[a.id]}
            plan={p.settings.accountPlans[a.id]}
            categoria={p.settings.accountCategorias[a.id]}
            tope={p.settings.accountCupos[a.id]}
            limites={limites[a.id]}
            menuAbierto={menu === a.id && confirm !== a.id}
            confirmando={confirm === a.id}
            onMenu={(abierto) => setMenu(abierto ? a.id : null)}
            onPreguntar={() => {
              setMenu(null)
              setConfirm(a.id)
            }}
            onCancelar={() => setConfirm(null)}
            onQuitar={() => remove(a.id)}
            onTerminal={() => {
              onClose()
              ui.openPane(loginPaneId(a.id))
            }}
            onColor={(hex) => save({ accountColors: { [a.id]: hex } })}
            onPlan={(plan) => save({ accountPlans: { [a.id]: plan } })}
            onCategoria={(cat) => save({ accountCategorias: { [a.id]: cat } })}
            onTope={(tope) => save({ accountCupos: { [a.id]: tope } })}
            onSetup={() => toggleShare(a)}
            onLimites={() => toggleLimites(a)}
            onAviso={() => toggleAviso(a)}
          />
        ))}
      </section>
      <Group id="g-cuentas-opciones" title="Opciones de las cuentas">
        <ToggleRow
          title="Pasar la sesión a otra cuenta cuando se acaba el cupo"
          hint="Siempre te pregunta antes de pasarla."
          checked={p.settings.relevoCupo}
          onChange={(relevoCupo) => save({ relevoCupo })}
        />
        <Row title="Enlazar con ~/.claude" hint={enlazadas ? 'Todas las cuentas ya usan tu setup de ~/.claude.' : 'Skills, agents, hooks, plugins, settings y MCP de ~/.claude en todas las cuentas.'}>
          {enlazadas ? (
            <Tag>Enlazado</Tag>
          ) : (
            <Button size="sm" loading={enlazando} onClick={() => void enlazarTodas()}>
              Enlazar ahora
            </Button>
          )}
        </Row>
        {avisoEnlace && (
          <p role="alert" className="f-set-hint">
            {avisoEnlace}
          </p>
        )}
      </Group>
      <SectionHint>Sloth nunca lee tus contraseñas ni tus tokens. Para pasar un espacio a otra cuenta usá «Mover a otra cuenta» en el menú del espacio.</SectionHint>
    </>
  )
}
