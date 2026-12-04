import { useEffect, useRef, useState } from 'react'
import { textoEvento, type CelularVista, type NivelCelu } from '../../../../shared/celular'
import { cleanError } from '../../format'
import { SidePanel } from '../../ui/SidePanel'
import { Button, InlineAlert, Input, Segmented, Select, Switch, toast } from '../../ui'
import { useUi } from '../host'
import { nivelDe, pasosPara, type NivelPermiso } from './nivel'
import { FilaSwitch, QrCaja } from './Qr'
import { RemotoSeccion } from './RemotoSeccion'
import { FueraDeCasa, TailscaleInstalar } from './TailscaleSeccion'
import { BajarApp } from './AppAndroid'

const canal = (op: string): string => `feat:celular:${op}`
const hora = (ms: number): string => new Date(ms).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })
const dia = (ms: number): string => new Date(ms).toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' })
const PERMISOS: { value: NivelPermiso; label: string }[] = [
  { value: 'ver', label: 'Solo ver' },
  { value: 'aprobar', label: 'Ver y aprobar' },
  { value: 'terminal', label: 'Con terminal' }
]
const NIVELES: { value: NivelCelu; label: string }[] = [
  { value: 'ver', label: 'Solo ver' },
  { value: 'aprobar', label: 'Ver y aprobar' },
  { value: 'controlar', label: 'Con terminal' }
]

function IconoCelu(): React.JSX.Element {
  return (
    <svg className="f-cel-ic" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="7" y="3" width="10" height="18" rx="3" />
      <path d="M11 17.5h2" />
    </svg>
  )
}

/** Panel «Celular»: el QR primero; lo que casi nadie toca, plegado en «Más opciones». */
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
    <SidePanel labelId="f-cel-title" title="Celular" onClose={onClose} width={560} className="f-cel">
      {!v ? (
        err ? <InlineAlert tone="danger">{err}</InlineAlert> : <p className="f-cel-nota f-cel-pad">Cargando…</p>
      ) : (
        <div className="f-cel-body">
          <section className="f-cel-sec f-cel-primera" aria-labelledby="f-cel-srv">
            <h3 id="f-cel-srv" className="f-cel-h" ref={srvRef} tabIndex={-1}>
              En tu Wi-Fi
            </h3>
            <FilaSwitch titulo="Ver Sloth en el celu" detalle="Mismo Wi-Fi que la PC" checked={v.encendido} onChange={(on) => void hacer('encender', on)} />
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
              <QrCaja texto={v.enlace} titulo="Escaneá con la cámara del celu" direccion={`${v.ip}:${v.puerto}`} etiqueta={v.terminal ? 'Con terminales' : undefined} onCopiar={() => void copiar(v.enlace as string, 'Enlace')} />
            ) : (
              <div className="f-cel-qrbox f-cel-qrbox-vacio">
                <div className="f-cel-qr f-cel-qr-vacio" aria-hidden="true" />
                <div className="f-cel-qrtexto">
                  <p className="f-cel-paso">{v.encendido ? 'Todavía sin dirección en la red' : 'Apagado: nada se abre en la red'}</p>
                  {!v.encendido && (
                    <Button size="sm" variant="primary" onClick={() => void hacer('encender', true)}>
                      Prender y mostrar el QR
                    </Button>
                  )}
                </div>
              </div>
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
          </section>

          <section className="f-cel-sec" aria-labelledby="f-cel-acceso">
            <details className="f-cel-plega" open>
              <summary>
                <h3 id="f-cel-acceso" className="f-cel-h" ref={accesoRef} tabIndex={-1}>
                  Celus con acceso · {v.conAcceso.length}
                </h3>
                {v.celus.length > 0 && <span className="f-cel-res">{v.celus.length === 1 ? '1 conectado ahora' : `${v.celus.length} conectados ahora`}</span>}
                <svg className="f-cel-ic f-cel-chev" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </summary>
              <div className="f-cel-lista-plega">
                <div className="f-cel-nivel">
                  <div>
                    <b>Qué pueden hacer los celus</b>
                    {nivel === 'ver' && <span>Ven los pedidos; los respondés en la PC.</span>}
                    {nivel === 'aprobar' && <span>Además pueden aprobar comandos de Claude. Solo en redes de confianza.</span>}
                    {nivel === 'terminal' && <span>Además puede escribir en las terminales: corre cualquier comando en esta PC. Solo en redes de confianza.</span>}
                  </div>
                  <Segmented size="sm" aria-label="Qué pueden hacer los celus" options={PERMISOS} value={nivel} activacion="manual" bloqueado={ocupado} onChange={(n) => void cambiarNivel(n)} />
                </div>
                {v.conAcceso.length > 0 ? (
                  <ul className="f-cel-cards" aria-label="Celus con acceso">
                    {v.conAcceso.map((c) => {
                      // El nombre sale del user-agent: si dos celus lo comparten no se sabe cuál está conectado.
                      const conectado = v.celus.some((x) => x.dispositivo === c.nombre) && v.conAcceso.filter((o) => o.nombre === c.nombre).length === 1
                      return (
                        <li key={c.id} className="f-cel-cel">
                          <span className={`f-cel-cel-ic${conectado ? ' is-on' : ''}`} aria-hidden="true">
                            <IconoCelu />
                          </span>
                          <div className="f-cel-cel-txt">
                            <b>{c.nombre}</b>
                            <span className={conectado ? 'is-on' : undefined}>{conectado ? 'Conectado ahora' : `Desde el ${dia(c.creado)}`}</span>
                          </div>
                          <Button size="sm" variant="ghost" className="f-cel-sacar" aria-label={`Sacar a ${c.nombre}`} onClick={() => void hacer('sacar', c.id).then(() => requestAnimationFrame(() => (accesoRef.current ?? srvRef.current)?.focus()))}>
                            Sacar
                          </Button>
                        </li>
                      )
                    })}
                  </ul>
                ) : (
                  <p className="f-cel-nota">Todavía no hay celus con acceso</p>
                )}
                <p className="f-cel-nota">Un celu sin uso en 30 días sale solo.</p>
              </div>
            </details>
          </section>

          <section className="f-cel-sec" aria-labelledby="f-cel-ntfy">
            <h3 id="f-cel-ntfy" className="f-cel-h">
              Avisos con el celu bloqueado
            </h3>
            <FilaSwitch titulo="Avisarme por ntfy" detalle="Cuando una sesión termina, te necesita o pide permiso y Sloth no está al frente. Respeta «No molestar», también el de noche (de 22:00 a 08:00): ahí los permisos no te llegan hasta que abras Sloth." checked={v.ntfy.encendido} onChange={(on) => void hacer('ntfy', { encendido: on })} />
            {v.ntfy.temaRenovado && (
              <InlineAlert tone="warning">Tu tema era corto y cualquiera podía adivinarlo: generamos uno nuevo. Suscribite a este en la app ntfy y volvé a prender los avisos.</InlineAlert>
            )}
          </section>

          <FueraDeCasa v={v} hacer={hacer} copiar={copiar} />

          {err && (
            <div className="f-cel-pad">
              <InlineAlert tone="danger">{err}</InlineAlert>
            </div>
          )}

          <section className="f-cel-sec" aria-labelledby="f-cel-mas">
            <details className="f-cel-plega f-cel-mas">
              <summary>
                <h3 id="f-cel-mas" className="f-cel-h">
                  Más opciones
                </h3>
                <svg className="f-cel-ic f-cel-chev" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </summary>
              <div className="f-cel-lista-plega">
                {v.conAcceso.length > 0 && (
                  <div className="f-cel-sub">
                    <h4 className="f-cel-h">Qué puede hacer cada celu</h4>
                    {v.conAcceso.map((c) => (
                      <div key={c.id} className="f-cel-ctrl">
                        <span className="f-cel-quien">{c.nombre}</span>
                        <Select size="sm" aria-label={`Qué puede hacer ${c.nombre}`} options={NIVELES} value={c.nivel} onChange={(ev) => void hacer('nivel', { id: c.id, nivel: ev.target.value })} />
                      </div>
                    ))}
                    <p className="f-cel-nota">Estos niveles no pasan por encima de lo que elegiste arriba.</p>
                  </div>
                )}

                {(v.escuchando || v.actividad.length > 0) && (
                  <div className="f-cel-sub">
                    <h4 className="f-cel-h">Celus conectados</h4>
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
                      <ul className="f-cel-lista" aria-label="Lo que hicieron los celus">
                        {v.actividad.map((e, i) => (
                          <li key={`${e.at}-${i}`}>
                            <span className="f-cel-hora">{hora(e.at)}</span>
                            <span className="f-cel-quien">{e.celu}</span>
                            <span>{textoEvento(e)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="f-cel-nota">Desde que abriste Sloth; no se guarda lo que se escribió.</p>
                  </div>
                )}

                <div className="f-cel-sub">
                  <h4 className="f-cel-h">Red</h4>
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
                  <p className="f-cel-nota">
                    El Wi-Fi va cifrado con una clave que se arma al emparejar, pero la página no puede verificarse: en una red pública o compartida, usá Tailscale o el chat de Sloth.
                  </p>
                </div>

                <TailscaleInstalar v={v} hacer={hacer} copiar={copiar} />

                <RemotoSeccion v={v} hacer={hacer} copiar={copiar} ocupado={ocupado} />

                <div className="f-cel-sub">
                  <h4 className="f-cel-h">La app para Android</h4>
                  <BajarApp />
                </div>

                <div className="f-cel-sub">
                  <h4 className="f-cel-h">Avisos</h4>
                  <Switch checked={v.ntfy.privado} onChange={(on) => void hacer('ntfy', { privado: on })}>
                    Avisos sin nombres
                  </Switch>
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
                  <p className="f-cel-nota">{v.ntfy.conToken ? 'El token es de este servidor: si lo cambiás, se borra. ' : ''}Para no usar ntfy.sh, poné la dirección de tu propio servidor.</p>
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
                </div>
              </div>
            </details>
          </section>
        </div>
      )}
    </SidePanel>
  )
}
