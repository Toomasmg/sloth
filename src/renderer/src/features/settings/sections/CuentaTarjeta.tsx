import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { textoCupo, textoSeRenueva } from '../../../cupo-texto'
import { CheckIcon, MoreIcon, WarningIcon } from '../../../icons/SlothIcons'
import { fmtTok, usageTitle } from '../../../format'
import type { Cupo } from '../../../../../shared/cupo'
import { topeDePlan } from '../../../../../shared/cupo'
import { categoriaDeCuenta } from '../../../../../shared/cuenta-categoria'
import { capacidadesDe, motivoSinCapacidad, nombreProveedor } from '../../../../../shared/proveedores'
import type { Account, AccountStatus, AccountUsage } from '../../../../../shared/types'
import type { LecturaLimitesCodex } from '../../../../../shared/celular'
import { ACCOUNT_PALETTE, type CategoriaCuenta } from '../../../../../shared/settings-model'
import { TITULO_LIMITES, filasLimites, textoSinLimites } from '../agente-form'
import { PREAJUSTES, opcionDePlan, preajusteDe, topeDePreajuste, type OpcionPlan, type PreajusteActual } from '../cupo-preajuste'
import { Button, IconButton, Menu, Segmented, Tag, type MenuItem } from '../../../ui'

export interface CuentaTarjetaProps {
  cuenta: Account
  estado: AccountStatus | undefined
  espacios: number
  uso: AccountUsage | undefined
  cupo: Cupo | undefined
  ahora: number
  color: string
  colorAutomatico: string
  colorPropio: string | undefined
  plan: string | undefined
  categoria: CategoriaCuenta | undefined
  tope: number | undefined
  limites: LecturaLimitesCodex | undefined
  menuAbierto: boolean
  confirmando: boolean
  onMenu(abierto: boolean): void
  onPreguntar(): void
  onCancelar(): void
  onQuitar(): void
  onTerminal(): void
  onColor(hex: string | null): void
  onPlan(plan: string | null): void
  onCategoria(cat: CategoriaCuenta | null): void
  onTope(tope: number | null): void
  onSetup(): void
  onLimites(): void
  onAviso(): void
}

const NOMBRE_CATEGORIA: Record<CategoriaCuenta, string> = { TRABAJO: 'Trabajo', PERSONAL: 'Personal' }

export function CuentaTarjeta(p: CuentaTarjetaProps): React.JSX.Element {
  const a = p.cuenta
  const logged = !!p.estado?.loggedIn
  const capacidades = capacidadesDe(a)
  const conUso = capacidades?.uso === true
  // Sin la capacidad el escáner devuelve ceros: mostrarlos sería un dato falso.
  const u = conUso ? p.uso : undefined
  const cupo = conUso ? p.cupo : undefined
  const pct = cupo?.pct
  const avisoCupo = cupo?.nivel === 'alto' || cupo?.nivel === 'lleno'
  const motivoSetup = capacidades?.setupCompartido === true ? undefined : motivoSinCapacidad(a, 'setupCompartido')
  const conLimites = capacidades?.limitesExperimental === true
  // Claude avisa por sus hooks siempre; solo el agente que avisa por notify tiene este switch.
  const conAviso = capacidades?.avisoTurno === true && capacidades?.hooks !== true
  const leyendoLimites = conLimites && a.limitesExperimentales === true
  const categoria = NOMBRE_CATEGORIA[categoriaDeCuenta(p.categoria, p.plan)]
  const preajuste = preajusteDe(p.tope, topeDePlan(p.plan))
  const nombreTope = PREAJUSTES.find((o) => o.value === preajuste)?.label ?? fmtTok(p.tope ?? 0)
  const filasL = leyendoLimites ? filasLimites(p.limites?.tipo === 'datos' ? p.limites.limites : null) : []

  const quitarRef = useRef<HTMLButtonElement>(null)
  const devolverFoco = useRef(false)
  useEffect(() => {
    if (p.confirmando || !devolverFoco.current) return
    devolverFoco.current = false
    quitarRef.current?.focus()
  }, [p.confirmando])

  return (
    <article className="f-set-cuenta" aria-label={`Cuenta ${a.label}`} style={{ '--acc': p.color } as CSSProperties}>
      <header className="f-set-cuenta-cab">
        <span className="f-set-cuenta-avatar" aria-hidden="true">
          {a.label.slice(0, 1).toUpperCase()}
        </span>
        <div className="f-set-cuenta-quien">
          <div className="f-set-cuenta-nombre">
            <h3>{a.label}</h3>
            <CategoriaMenu label={a.label} texto={categoria} value={p.categoria} onChange={p.onCategoria} />
            {conUso && p.plan && <span className="f-set-cuenta-plan">{p.plan}</span>}
          </div>
          <div className="f-set-cuenta-datos">
            <span className="f-set-cuenta-email">
              {nombreProveedor(a)} · {(logged && p.estado?.email) || `cuenta ${categoria === 'Trabajo' ? 'de trabajo' : 'personal'}`}
            </span>
            {!logged && (
              <span className="f-set-state warn">
                <span className="f-set-dot" aria-hidden="true" />
                Hay que iniciar sesión
              </span>
            )}
          </div>
        </div>
        {cupo && (
          <div className={`f-set-cuenta-pct cupo is-${cupo.nivel}`} title={u ? usageTitle(u) : undefined}>
            <span>Cupo de 5 h</span>
            <strong>
              {avisoCupo && <WarningIcon size={14} aria-hidden="true" />}
              {pct === undefined ? '—' : `${pct} %`}
            </strong>
          </div>
        )}
      </header>

      {cupo && (
        <div className={`f-set-cuenta-cupo cupo is-${cupo.nivel}`} title={textoCupo(cupo, p.ahora, fmtTok).largo}>
          <div className="f-set-cuenta-barra" role="progressbar" aria-label={`Cupo estimado usado de ${a.label}`} aria-valuenow={Math.min(100, pct ?? 0)} aria-valuemin={0} aria-valuemax={100} aria-valuetext={textoCupo(cupo, p.ahora, fmtTok).etiqueta}>
            <span style={{ '--cupo-pct': `${Math.min(100, pct ?? 0)}%` } as CSSProperties} />
          </div>
          <div className="f-set-cuenta-pie-cupo">
            <span>{pct === undefined ? textoCupo(cupo, p.ahora, fmtTok).etiqueta : textoSeRenueva(cupo.renueva, p.ahora)}</span>
            <span>Tope: {nombreTope}</span>
          </div>
        </div>
      )}

      {leyendoLimites && (
        <div className="f-set-cuenta-lecturas">
          {filasL.length > 0 ? (
            <dl className="sl-usage" title={TITULO_LIMITES}>
              {filasL.map((f) => (
                <div key={f.nombre}>
                  <dt>{f.nombre}</dt>
                  <dd>{f.valor}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <span className="f-set-hint">{textoSinLimites(p.limites)}</span>
          )}
        </div>
      )}

      <div className="f-set-cuenta-campos">
        <div>
          <h4>Color</h4>
          <Colores label={a.label} automatico={p.colorAutomatico} propio={p.colorPropio} onPick={p.onColor} />
        </div>
        {conUso && (
          <div>
            <h4>Plan</h4>
            <PlanCampo label={a.label} value={p.plan} onCommit={p.onPlan} />
          </div>
        )}
        {conUso && (
          <div className="f-set-cuenta-ancho">
            <h4>Cuánto cupo tiene esta cuenta</h4>
            <p className="f-set-hint">Es una estimación: Claude no informa el cupo exacto. «Automático» usa el de tu plan.</p>
            <TopePreajuste label={a.label} value={p.tope} topePlan={topeDePlan(p.plan)} onPick={p.onTope} />
            {topeDePlan(p.plan) === undefined && <p className="f-set-hint">Para usar Bajo, Medio o Alto elegí un plan Pro, Max o Team: sin eso no hay un tope del que partir.</p>}
          </div>
        )}
      </div>

      <footer className="f-set-cuenta-pie">
        <Button
          size="sm"
          variant={logged ? 'secondary' : 'primary'}
          aria-label={logged ? `Abrir una terminal de ${a.label}` : `Iniciar sesión en ${a.label}`}
          onClick={p.onTerminal}
        >
          {logged ? 'Abrir una terminal' : 'Iniciar sesión'}
        </Button>
        <IconButton
          variant="ghost"
          size="sm"
          aria-haspopup="menu"
          aria-expanded={p.menuAbierto}
          label={`Más acciones de ${a.label}`}
          icon={<MoreIcon size={15} aria-hidden="true" />}
          onClick={() => p.onMenu(!p.menuAbierto)}
        />
        <div className="f-set-cuenta-quitar">
          {p.confirmando ? (
            <>
              <span role="status">¿Quitar esta cuenta de Sloth?</span>
              <Button key="si" variant="danger" size="sm" onClick={p.onQuitar}>
                Sí, quitar
              </Button>
              <Button
                key="no"
                size="sm"
                variant="ghost"
                autoFocus
                onClick={() => {
                  devolverFoco.current = true
                  p.onCancelar()
                }}
              >
                Cancelar
              </Button>
            </>
          ) : (
            <Button key="quitar" ref={quitarRef} variant="ghost" className="f-set-cuenta-borrar" size="sm" onClick={p.onPreguntar}>
              Quitar cuenta
            </Button>
          )}
        </div>
      </footer>

      {p.menuAbierto && (
        <div className="f-set-acc-menu" role="menu" aria-label={`Acciones de ${a.label}`}>
          <label className="switch" role="menuitem" title={motivoSetup ?? 'Enlaza tus skills, agents, hooks, plugins, settings y MCP de ~/.claude'}>
            <span className="switch-text">
              Usar mi setup de <span className="mono">~/.claude</span>
            </span>
            <input type="checkbox" role="switch" checked={!motivoSetup && a.shareSetup !== false} disabled={!!motivoSetup} onChange={p.onSetup} />
            <span className="switch-track" aria-hidden="true" />
          </label>
          <span className="f-set-hint">
            {motivoSetup ?? 'Prendido, esta cuenta usa tus skills, agents, hooks, plugins, ajustes y MCP de ~/.claude. Apagado, tiene su propia configuración.'}
          </span>
          {conUso && (
            <>
              <TopeField key={p.tope ?? ''} label={a.label} value={p.tope} porDefecto={topeDePlan(p.plan)} onCommit={p.onTope} />
              <span className="f-set-hint">
                Es el tope con el que se calcula el «Cupo de 5 h». Cambialo solo si el porcentaje no coincide con lo que te corta Claude; no cambia cuánto podés usar.
              </span>
            </>
          )}
          {conLimites && (
            <>
              <label className="switch" role="menuitem" title="Sloth abre Codex un momento para preguntarle cuánto usaste. Solo lo hace si esa cuenta no tiene una terminal abierta.">
                <span className="switch-text">
                  Leer límites de uso <Tag>Experimental</Tag>
                </span>
                <input type="checkbox" role="switch" checked={a.limitesExperimentales === true} onChange={p.onLimites} />
                <span className="switch-track" aria-hidden="true" />
              </label>
              <span className="f-set-hint">Sloth abre Codex un momento para preguntarle cuánto usaste de cada ventana. Riesgo: al leer, Codex puede renovar el inicio de sesión de la cuenta, y si tenés su terminal abierta esa terminal se quedaría sin sesión; por eso Sloth no lee mientras haya una terminal abierta de esa cuenta y muestra «Sin dato». Con el celu abierto lo repite cada 5 minutos. Puede fallar si Codex cambia; con una API key no aplica.</span>
            </>
          )}
          {conAviso && (
            <>
              <label className="switch" role="menuitem" title="Agrega una línea «notify» al config.toml de esta cuenta de Codex.">
                <span className="switch-text">
                  Avisar cuando termina <Tag>Experimental</Tag>
                </span>
                <input type="checkbox" role="switch" checked={a.avisoDeTurno === true} onChange={p.onAviso} />
                <span className="switch-track" aria-hidden="true" />
              </label>
              <span className="f-set-hint">Agrega una línea «notify» al config.toml de la cuenta, nunca pisa una tuya y se saca al apagarlo. Si Codex no la ejecuta, no pasa nada: solo no llega el aviso. El cambio vale para las terminales que abras desde ahora; las que ya están abiertas siguen como estaban hasta que las reabras.</span>
            </>
          )}
        </div>
      )}
    </article>
  )
}

/** La etiqueta de la cabecera cambia la categoría. «Automática» la deduce del plan. */
function CategoriaMenu({ label, texto, value, onChange }: { label: string; texto: string; value: CategoriaCuenta | undefined; onChange(cat: CategoriaCuenta | null): void }): React.JSX.Element {
  const opciones: [CategoriaCuenta | null, string][] = [
    [null, 'Automática'],
    ['TRABAJO', 'Trabajo'],
    ['PERSONAL', 'Personal']
  ]
  const items = opciones.map(
    ([cat, nombre]): MenuItem => ({
      id: cat ?? 'auto',
      label: nombre,
      fin: (value ?? null) === cat ? <CheckIcon size={14} aria-label="Elegida" /> : undefined,
      onSelect: () => onChange(cat)
    })
  )
  return (
    <Menu
      aria-label={`Categoría de ${label}`}
      align="start"
      items={items}
      trigger={(t) => (
        <button {...t} type="button" className="f-set-cuenta-cat" aria-label={`Categoría de ${label}: ${texto}`} title="Cambiar la categoría">
          <Tag>{texto}</Tag>
        </button>
      )}
    />
  )
}

const PLAN_DE: Record<Exclude<OpcionPlan, 'otro'>, string> = { pro: 'Pro', max: 'Max', team: 'Team' }

/** Botones para los planes conocidos y, en «Otro», el texto libre. */
function PlanCampo({ label, value, onCommit }: { label: string; value: string | undefined; onCommit(plan: string | null): void }): React.JSX.Element {
  const actual: OpcionPlan | '' = opcionDePlan(value) ?? ''
  return (
    <div className="f-set-cuenta-fila">
      <Segmented<OpcionPlan | ''>
        aria-label={`Plan de ${label}`}
        size="sm"
        activacion="manual"
        value={actual}
        options={[
          { value: 'pro', label: 'Pro' },
          { value: 'max', label: 'Max' },
          { value: 'team', label: 'Team' },
          ...(actual === 'otro' ? [{ value: 'otro' as const, label: 'Otro' }] : [])
        ]}
        onChange={(o) => {
          if (o !== '' && o !== 'otro' && PLAN_DE[o] !== value) onCommit(PLAN_DE[o])
        }}
      />
      {actual === 'otro' && <PlanField key={value ?? ''} label={label} value={value ?? ''} onCommit={(plan) => onCommit(plan || null)} />}
    </div>
  )
}

/** Plan escrito a mano: etiqueta opcional. Se guarda al salir del campo o al Enter. */
function PlanField({ label, value, onCommit }: { label: string; value: string; onCommit(plan: string): void }): React.JSX.Element {
  const [draft, setDraft] = useState(value)
  const commit = (): void => {
    const t = draft.trim()
    if (t !== value) onCommit(t)
  }
  return (
    <label className="f-set-plan">
      <span className="sr-only">Nombre del plan de {label}</span>
      <input
        className="f-set-input f-set-plan-input"
        value={draft}
        maxLength={20}
        placeholder="Plan"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            commit()
          }
        }}
      />
    </label>
  )
}

/** Atajos sobre el tope propio: no guardan nada nuevo, solo escriben `accountCupos` con un múltiplo del tope del plan. */
function TopePreajuste({ label, value, topePlan, onPick }: { label: string; value: number | undefined; topePlan: number | undefined; onPick(tope: number | null): void }): React.JSX.Element {
  const actual = preajusteDe(value, topePlan)
  const options: { value: PreajusteActual; label: string; disabled?: boolean }[] = PREAJUSTES.map((o) => ({ ...o, disabled: o.value !== 'auto' && topePlan === undefined }))
  return (
    <Segmented<PreajusteActual>
      aria-label={`Tope de ${label}`}
      size="sm"
      activacion="manual"
      value={actual}
      options={actual === 'personalizado' ? [...options, { value: 'personalizado', label: 'Personalizado' }] : options}
      onChange={(p) => {
        if (p === 'personalizado') return
        const tope = topeDePreajuste(p, topePlan)
        if (tope !== undefined) onPick(tope)
      }}
    />
  )
}

/** Tope propio de la ventana de 5 h, en millones de tokens. Vacío: vale el del plan (estimado). */
function TopeField({ label, value, porDefecto, onCommit }: { label: string; value: number | undefined; porDefecto: number | undefined; onCommit(tope: number | null): void }): React.JSX.Element {
  const [draft, setDraft] = useState(value === undefined ? '' : String(value / 1e6))
  const [error, setError] = useState(false)
  const commit = (): void => {
    const t = draft.trim().replace(',', '.')
    if (t === '') {
      setError(false)
      if (value !== undefined) onCommit(null)
      return
    }
    const m = Number(t)
    const tope = Math.round(m * 1e6)
    if (!Number.isFinite(m) || tope < 1 || tope > 1e9) {
      setError(true)
      return
    }
    setError(false)
    if (tope !== value) onCommit(tope)
  }
  return (
    <label className="f-set-tope">
      <span className="f-set-hint">Valor propio</span>
      <input
        className="f-set-input f-set-tope-input"
        inputMode="decimal"
        value={draft}
        maxLength={7}
        placeholder={porDefecto === undefined ? 'Sin tope' : String(porDefecto / 1e6)}
        aria-label={`Tope estimado de la ventana de 5 horas de ${label}, en millones de tokens`}
        aria-invalid={error}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            commit()
          }
        }}
      />
      <span className="f-set-hint">{error ? 'Poné un número entre 0,000001 y 1000' : value === undefined && porDefecto !== undefined ? 'M tokens · el del plan' : 'M tokens'}</span>
    </label>
  )
}

function Colores({ label, automatico, propio, onPick }: { label: string; automatico: string; propio: string | undefined; onPick(hex: string | null): void }): React.JSX.Element {
  return (
    <div className="f-set-swatches f-set-cuenta-colores" role="group" aria-label={`Color de ${label}`}>
      <button type="button" aria-pressed={!propio} aria-label="Automático" title="Automático" className={`f-set-sw ${!propio ? 'on' : ''}`} style={{ '--sw': automatico } as CSSProperties} onClick={() => onPick(null)}>
        <span />
      </button>
      {ACCOUNT_PALETTE.map((c) => (
        <button key={c.hex} type="button" aria-pressed={propio === c.hex} aria-label={c.name} title={c.name} className={`f-set-sw ${propio === c.hex ? 'on' : ''}`} style={{ '--sw': c.hex } as CSSProperties} onClick={() => onPick(c.hex)}>
          <span />
        </button>
      ))}
    </div>
  )
}
