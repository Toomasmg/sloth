import { useEffect, useRef, useState } from 'react'
import { textoEvento, type CelularVista, type NivelCelu } from '../../../../shared/celular'
import { cleanError } from '../../format'
import { SidePanel } from '../../ui/SidePanel'
import { Button, InlineAlert, Input, Segmented, Select, Switch, toast } from '../../ui'
import { useUi } from '../host'
import { nivelDe, pasosPara, type NivelPermiso } from './nivel'
import { Qr } from './Qr'
import { RemotoSeccion } from './RemotoSeccion'
import { TailscaleSeccion } from './TailscaleSeccion'

const canal = (op: string): string => `feat:celular:${op}`
const hora = (ms: number): string => new Date(ms).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })
const dia = (ms: number): string => new Date(ms).toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' })
const PERMISOS: { value: NivelPermiso; label: string }[] = [
  { value: 'ver', label: 'Ver' },
  { value: 'aprobar', label: 'Aprobar' },
  { value: 'terminal', label: 'Terminal' }
]
const NIVELES: { value: NivelCelu; label: string }[] = [
  { value: 'ver', label: 'Ver' },
  { value: 'aprobar', label: 'Ver y aprobar' },
  { value: 'controlar', label: 'Ver, aprobar y terminal' }
]

/** Panel «Celular»: prender el servidor del Wi-Fi, el QR para el celu y lo que el celu puede hacer. */
export function CelularPanel({ onClose }: { onClose: () => void }): React.JSX.Element {
  const ui = useUi()
  const [v, setV] = useState<CelularVista | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [puerto, setPuerto] = useState('')
  const [tema, setTema] = useState('')
  const [servidor, setServidor] = useState('')
  const [token, setToken] = useState('')
  const [confirmar, setConfirmar] = useState(false)
  // El botón tocado desaparece con el pedido: el foco va a algo que sigue, o queda en el body y el panel no oye Escape.
  const srvRef = useRef<HTMLHeadingElement>(null)
  const accesoRef = useRef<HTMLHeadingElement>(null)
  const permisosRef = useRef<HTMLDivElement>(null)
  const responder = async (id: string, si: boolean): Promise<void> => {
    // Antes de responder: el pedido puede irse (por el aviso de la PC) antes de que vuelva `hacer`.
    srvRef.current?.focus()
    const ok = await hacer('entrar', { id, si })
    if (si && ok) requestAnimationFrame(() => accesoRef.current?.focus())
  }

  useEffect(() => {
    let vivo = true
    void ui.invoke<CelularVista>(canal('vista')).then(
      (x) => {
        if (!vivo) return
        setV(x)
        setPuerto(String(x.puerto))
        setTema(x.ntfy.tema)
        setServidor(x.ntfy.servidor)
      },
      (e: unknown) => setErr(cleanError(e))
    )
    const off = ui.on(canal('changed'), (x: CelularVista) => setV(x))
    return () => {
      vivo = false
      off()
    }
  }, [ui.invoke, ui.on])

  const temaVista = v?.ntfy.tema
  useEffect(() => {
    if (temaVista !== undefined) setTema(temaVista)
  }, [temaVista])

  const servidorVista = v?.ntfy.servidor
  useEffect(() => {
    if (servidorVista !== undefined) setServidor(servidorVista)
  }, [servidorVista])

  // Sin `disabled` mientras guarda: un botón con foco que se deshabilita le tira el foco al body.
  const hacer = async (op: string, ...args: unknown[]): Promise<boolean> => {
    if (ocupado) return false
    setErr(null)
    setOcupado(true)
    try {
      const x = await ui.invoke<CelularVista | undefined>(canal(op), ...args)
      if (x) setV(x)
      return true
    } catch (e) {
      setErr(cleanError(e))
      return false
    } finally {
      setOcupado(false)
    }
  }

  const cambiarNivel = async (nivel: NivelPermiso): Promise<void> => {
    if (!v || ocupado || nivel === nivelDe(v)) return
    for (const paso of pasosPara(v, nivel)) {
      if (!(await hacer(paso.op, paso.on))) break
    }
    // El grupo se deshabilita mientras guarda y el foco se iría al body.
    requestAnimationFrame(() => permisosRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus())
  }

  const copiar = async (texto: string, que: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(texto)
      toast({ tone: 'success', message: `${que} copiado.` })
    } catch {
      setErr('No se pudo copiar. Seleccionalo y copialo a mano.')
    }
  }

  const probar = async (): Promise<void> => {
    setErr(null)
    try {
      await ui.invoke(canal('probar-ntfy'))
      toast({ tone: 'success', message: 'Aviso de prueba enviado. Si no te llegó, revisá que estés suscripto al tema en ntfy.' })
    } catch (e) {
      setErr(cleanError(e))
    }
  }

  const nivel = v ? nivelDe(v) : 'ver'
  const puertoNum = Number(puerto)
  const puertoMal = !/^\d+$/.test(puerto) || puertoNum < 1024 || puertoNum > 65535
  const temaMal = !/^[A-Za-z0-9_-]{20,64}$/.test(tema)

  return (
    <SidePanel labelId="f-cel-title" title="Celular" onClose={onClose} width={420} className="f-cel">
      {!v ? (
        err ? <InlineAlert tone="danger">{err}</InlineAlert> : <p className="f-cel-nota">Cargando…</p>
      ) : (
        <div className="f-cel-body">
          <section className="f-cel-sec" aria-labelledby="f-cel-srv">
            <h3 id="f-cel-srv" className="f-cel-h" ref={srvRef} tabIndex={-1}>En tu Wi-Fi</h3>
            <Switch checked={v.encendido} onChange={(on) => void hacer('encender', on)}>
              Ver Sloth en el celu
            </Switch>
            {v.ipCambio && (
              <InlineAlert
                tone="warning"
                action={
                  <Button size="xs" variant="ghost" onClick={() => void hacer('visto-ip')}>
                    Entendido
                  </Button>
                }
              >
                La IP de la PC cambió: el QR de antes ya no sirve. Escaneá este.
              </InlineAlert>
            )}
            {v.error && <InlineAlert tone="danger">{v.error}</InlineAlert>}
            {v.enlace ? (
              <div className="f-cel-qrbox">
                <Qr texto={v.enlace} />
                <div className="f-cel-qrtexto">
                  <p className="f-cel-paso">Escaneá con la cámara del celu</p>
                  <p className="f-cel-url f-cel-mono">{`${v.ip}:${v.puerto}`}</p>
                  {v.terminal && <span className="f-cel-etiqueta">Con terminales</span>}
                  <Button size="sm" variant="secondary" onClick={() => void copiar(v.enlace as string, 'Enlace')}>
                    Copiar enlace
                  </Button>
                </div>
              </div>
            ) : (
              !v.encendido && <p className="f-cel-nota">Apagado: nada se abre en la red. Prendelo para ver Sloth en el celu.</p>
            )}
            {v.encendido && (
              <details className="f-cel-ayuda">
                <summary>Ayuda</summary>
                <ul>
                  <li>El celu tiene que estar en el mismo Wi-Fi que la PC. Te muestra un código: dejalo entrar acá si es el mismo.</li>
                  <li>Para tenerlo como app: «Agregar a pantalla de inicio» en el navegador del celu.</li>
                  <li>Si Windows pregunta por el firewall, permití las redes privadas.</li>
                </ul>
              </details>
            )}

            {v.entradas.map((e) => (
              <div key={e.id} className="f-cel-entrada" role="group" aria-label={`Pedido para entrar de ${e.nombre}`}>
                <p>
                  <strong>{e.nombre}</strong> <span className="f-cel-mono">{e.ip}</span> pide entrar.
                </p>
                <p>
                  ¿El celu muestra <span className="f-cel-codigo">{e.codigo}</span>? Si no, tocá «No».
                </p>
                <div className="f-cel-acciones">
                  <Button size="sm" variant="ghost" onClick={() => void responder(e.id, false)}>
                    No
                  </Button>
                  <Button size="sm" variant="primary" onClick={() => void responder(e.id, true)}>
                    Dejar entrar
                  </Button>
                </div>
              </div>
            ))}

            <details className="f-cel-plega" open>
              <summary>
                <h4 className="f-cel-h" ref={accesoRef} tabIndex={-1}>
                  Celus con acceso · {v.conAcceso.length}
                </h4>
                {v.celus.length > 0 && <span className="f-cel-chip">{v.celus.length === 1 ? '1 conectado ahora' : `${v.celus.length} conectados ahora`}</span>}
              </summary>
              {v.conAcceso.length > 0 ? (
                <>
                  <ul className="f-cel-lista f-cel-acceso" aria-label="Celus con acceso">
                    {v.conAcceso.map((c) => (
                      <li key={c.id}>
                        <div className="f-cel-cabeza">
                          <span className="f-cel-quien">{c.nombre}</span>
                          <span className="f-cel-desde">desde el {dia(c.creado)}</span>
                        </div>
                        <div className="f-cel-ctrl">
                          <Select size="sm" aria-label={`Qué puede hacer ${c.nombre}`} options={NIVELES} value={c.nivel} onChange={(ev) => void hacer('nivel', { id: c.id, nivel: ev.target.value })} />
                          <Button size="sm" variant="ghost" className="f-cel-sacar" aria-label={`Sacar a ${c.nombre}`} onClick={() => void hacer('sacar', c.id).then(() => requestAnimationFrame(() => (accesoRef.current ?? srvRef.current)?.focus()))}>
                            Sacar
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <p className="f-cel-nota">Un celu sin uso en 30 días sale solo. Estos niveles no pasan por encima de «Permisos».</p>
                </>
              ) : (
                <p className="f-cel-nota">Todavía no hay celus con acceso</p>
              )}
            </details>

            <form
              className="f-cel-fila"
              onSubmit={(e) => {
                e.preventDefault()
                if (!puertoMal && puertoNum !== v.puerto) void hacer('puerto', puertoNum)
              }}
            >
              <label htmlFor="f-cel-puerto" className="f-cel-label">
                Puerto
              </label>
              <Input id="f-cel-puerto" size="sm" mono inputMode="numeric" value={puerto} onChange={(e) => setPuerto(e.target.value.trim())} error={puertoMal ? 'Entre 1024 y 65535.' : undefined} />
              <Button size="sm" variant="secondary" type="submit">
                Guardar
              </Button>
            </form>

            {confirmar ? (
              <div className="f-cel-confirm" role="group" aria-label="Regenerar el código">
                <p>Cambia el QR y todos los celus con acceso quedan afuera hasta que escaneen el nuevo y los dejes entrar.</p>
                <div className="f-cel-acciones">
                  <Button size="sm" variant="ghost" onClick={() => setConfirmar(false)}>
                    Cancelar
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      setConfirmar(false)
                      void hacer('regenerar').then(() => toast({ tone: 'success', message: 'Código nuevo. Los celus de antes tienen que escanear el QR de nuevo.' }))
                    }}
                  >
                    Regenerar código
                  </Button>
                </div>
              </div>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => setConfirmar(true)}>
                Regenerar código…
              </Button>
            )}
          </section>

          {(v.escuchando || v.actividad.length > 0) && (
            <section className="f-cel-sec" aria-labelledby="f-cel-quien">
              <h3 id="f-cel-quien" className="f-cel-h">Celus conectados</h3>
              {v.celus.length ? (
                <ul className="f-cel-lista">
                  {v.celus.map((c) => (
                    <li key={`${c.ip}|${c.dispositivo}`}>
                      <span className="f-cel-quien">{c.dispositivo}</span>
                      <span className="f-cel-mono">{c.ip}</span>
                      <span>desde las {hora(c.desde)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="f-cel-nota">Ninguno ahora.</p>
              )}
              {v.actividad.length > 0 && (
                <>
                  <h4 className="f-cel-h">Actividad</h4>
                  <ul className="f-cel-lista" aria-label="Lo que hicieron los celus">
                    {v.actividad.map((e, i) => (
                      <li key={`${e.at}-${i}`}>
                        <span className="f-cel-hora">{hora(e.at)}</span>
                        <span className="f-cel-quien">{e.celu}</span>
                        <span>{textoEvento(e)}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <p className="f-cel-nota">Desde que abriste Sloth; no se guarda lo que se escribió. ¿Hay un celu que no es tuyo? Sacalo de «Celus con acceso».</p>
            </section>
          )}

          <TailscaleSeccion v={v} hacer={hacer} copiar={copiar} />

          <RemotoSeccion v={v} hacer={hacer} copiar={copiar} ocupado={ocupado} />

          <section className="f-cel-sec" aria-labelledby="f-cel-perm">
            <h3 id="f-cel-perm" className="f-cel-h">Permisos</h3>
            <div ref={permisosRef}>
              <Segmented size="sm" aria-label="Qué pueden hacer los celus" options={PERMISOS} value={nivel} disabled={ocupado} onChange={(n) => void cambiarNivel(n)} />
            </div>
            {nivel === 'ver' && <p className="f-cel-nota">Los celus ven los pedidos; los respondés en la PC.</p>}
            {nivel === 'aprobar' && <p className="f-cel-aviso">Un celu con «aprobar» puede aprobar comandos de Claude. Solo en una red de confianza.</p>}
            {nivel === 'terminal' && (
              <>
                <p className="f-cel-aviso">Un celu con nivel «terminal» puede aprobar y correr cualquier comando en esta PC. Solo en redes de confianza.</p>
                <p className="f-cel-ok" role="status">
                  {v.enlace ? 'Cada sesión muestra el botón «Terminal» en el celu (Wi-Fi o Tailscale, no «Desde cualquier red»).' : 'Prendido, pero «Ver Sloth en el celu» está apagado: no hay QR para abrirlas.'}
                </p>
              </>
            )}
            <details className="f-cel-ayuda">
              <summary>Cómo viaja y qué protege</summary>
              <p>
                Todo va cifrado con una clave que se arma al emparejar el celu. La página no puede verificarse: alguien que manipule tu red a propósito podría robarla. Usalo en una red propia; en una pública, de hotel o compartida, usá «Desde cualquier red», que va cifrado de punta a punta.
              </p>
            </details>
          </section>

          <section className="f-cel-sec" aria-labelledby="f-cel-ntfy">
            <h3 id="f-cel-ntfy" className="f-cel-h">Avisos con el celu bloqueado</h3>
            <Switch checked={v.ntfy.encendido} onChange={(on) => void hacer('ntfy', { encendido: on })}>
              Avisarme por ntfy
            </Switch>
            <p className="f-cel-nota">Avisa cuando una sesión termina, te necesita o pide permiso y Sloth no está al frente. Pasa por el servidor de ntfy que elijas y respeta «No molestar».</p>
            <Switch checked={v.ntfy.privado} onChange={(on) => void hacer('ntfy', { privado: on })}>
              Avisos sin nombres
            </Switch>
            <p className="f-cel-nota">El aviso dice solo «Una sesión terminó»: ni el espacio ni lo que dijo Claude pasan por ntfy.</p>
            <form
              className="f-cel-fila"
              onSubmit={(e) => {
                e.preventDefault()
                if (!temaMal && tema !== v.ntfy.tema) void hacer('ntfy', { tema })
              }}
            >
              <label htmlFor="f-cel-tema" className="f-cel-label">
                Tema
              </label>
              <Input id="f-cel-tema" size="sm" mono value={tema} onChange={(e) => setTema(e.target.value.trim())} error={temaMal ? 'De 20 a 64: letras, números, - o _.' : undefined} />
              <Button size="sm" variant="secondary" type="submit">
                Guardar
              </Button>
            </form>
            {v.ntfy.temaRenovado && (
              <InlineAlert tone="warning">
                Tu tema era corto y cualquiera podía adivinarlo: generamos uno nuevo. Suscribite a este en la app ntfy y volvé a prender los avisos.
              </InlineAlert>
            )}
            <p className="f-cel-nota">Suscribite a este tema en la app ntfy. Quien sepa el nombre puede leerlo: dejalo largo y al azar.</p>
            <div className="f-cel-acciones f-cel-izq">
              <Button size="sm" variant="ghost" onClick={() => void copiar(v.ntfy.tema, 'Tema')}>
                Copiar tema
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void hacer('ntfy', { generarTema: true })}>
                Generar otro
              </Button>
              <Button size="sm" variant="secondary" onClick={() => void probar()}>
                Probar aviso
              </Button>
            </div>
            <details className="f-cel-ayuda">
              <summary>Servidor propio</summary>
              <div className="f-cel-fila">
                <label htmlFor="f-cel-servidor" className="f-cel-label">
                  Servidor
                </label>
                <Input
                  id="f-cel-servidor"
                  size="sm"
                  mono
                  value={servidor}
                  onChange={(e) => setServidor(e.target.value.trim())}
                  onBlur={() => {
                    if (servidor !== v.ntfy.servidor) void hacer('ntfy', { servidor })
                  }}
                />
              </div>
              {v.ntfy.conToken && <p className="f-cel-nota">El token es de este servidor: si lo cambiás, se borra.</p>}
              <p className="f-cel-nota">Para no usar ntfy.sh, poné la dirección de tu propio servidor (docs.ntfy.sh).</p>
              <form
                className="f-cel-fila"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (token !== '') void hacer('ntfy', { token }).then((ok) => ok && setToken(''))
                }}
              >
                <label htmlFor="f-cel-token" className="f-cel-label">
                  Token de acceso (opcional)
                </label>
                <Input id="f-cel-token" size="sm" mono type="password" autoComplete="off" value={token} placeholder={v.ntfy.conToken ? 'Guardado' : undefined} onChange={(e) => setToken(e.target.value.trim())} />
                <Button size="sm" variant="secondary" type="submit">
                  Guardar
                </Button>
                {v.ntfy.conToken && (
                  <Button size="sm" variant="ghost" onClick={() => void hacer('ntfy', { token: null })}>
                    Quitar
                  </Button>
                )}
              </form>
            </details>
          </section>

          {err && <InlineAlert tone="danger">{err}</InlineAlert>}

          <details className="f-cel-limites">
            <summary>Qué no hace todavía</summary>
            <ul>
              <li>Solo anda en el mismo Wi-Fi que la PC. Desde afuera, cuando haya cuentas.</li>
              <li>La página es http: no puede mantener la pantalla prendida. Configurala en el celu.</li>
              <li>Los relojes de límite se llenan cuando Claude responde en cada cuenta. Hasta entonces dicen «Sin datos».</li>
            </ul>
          </details>
        </div>
      )}
    </SidePanel>
  )
}
