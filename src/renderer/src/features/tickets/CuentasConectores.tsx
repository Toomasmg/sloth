import { useState } from 'react'
import { capacidadesDe, motivoSinCapacidad, proveedorIdDe } from '../../../../shared/proveedores'
import { useUi } from '../host'
import { cleanError } from '../../format'
import type { Disponibilidad, EstadoPrueba, ResultadoPrueba } from '../../../../shared/tickets'
import { setSnapshot, timeAgo, type Snapshot } from './model'
import { Button, Select } from '../../ui'
import { Group, Row } from '../settings/ui'

export function textoDisponibilidad(nombreConector: string, d: Disponibilidad | undefined): string {
  if (!d || d.tipo === 'sin_revisar') return 'sin revisar'
  if (d.tipo === 'falta') return d.parecido ? `${nombreConector}: «${d.parecido.nombre}» sin todas sus herramientas` : `sin ${nombreConector}`
  if (d.tipo === 'elegir') return `${nombreConector}: elegí el servidor`
  if (d.estado === 'needs-auth') return `${nombreConector}: falta autenticar`
  if (d.estado === 'failed') return `${nombreConector}: no arranca`
  if (d.estado !== 'connected' || !d.verificado) return `${nombreConector}: sin confirmar`
  return `tiene ${nombreConector}${d.adaptado ? ` como «${d.nombre}»` : ''}`
}

type Tono = 'ok' | 'aviso' | 'falta'

const ETIQUETA_PRUEBA: Record<EstadoPrueba, string> = {
  conectado: 'Conectado',
  'necesita-sesion': 'Necesita sesión',
  'sin-herramientas': 'Sin herramientas',
  error: 'Error'
}

export const tonoPrueba = (e: EstadoPrueba): Tono => (e === 'conectado' ? 'ok' : e === 'error' ? 'falta' : 'aviso')

function tonoDe(d: Disponibilidad | undefined): Tono {
  if (!d || d.tipo === 'sin_revisar' || d.tipo === 'elegir') return 'aviso'
  if (d.tipo === 'falta') return 'falta'
  if (d.estado === 'connected' && d.verificado) return 'ok'
  return d.estado === 'failed' ? 'falta' : 'aviso'
}

function queHacer(d: Disponibilidad | undefined): string | null {
  if (!d || d.tipo !== 'tiene') return null
  if (d.estado === 'needs-auth') return 'Abrí Claude Code con esa cuenta y corré /mcp para autenticarlo.'
  if (d.estado === 'failed') return 'El servidor no arranca: abrí Claude Code con esa cuenta, corré /mcp y mirá el error.'
  if (d.estado === 'pending') return 'Todavía se estaba conectando: volvé a revisar en un rato. Podés probar igual.'
  return null
}

/** Qué conectores tiene cada cuenta de Claude, y desde dónde volver a revisarlo. */
export function CuentasConectores({ snap, children }: { snap: Snapshot; children?: React.ReactNode }): React.JSX.Element {
  const ui = useUi()
  const [err, setErr] = useState<string | null>(null)
  // Lo último que dijo «Probar» por cuenta; no se guarda: es un diagnóstico del momento.
  const [pruebas, setPruebas] = useState<Record<string, ResultadoPrueba>>({})
  const [probando, setProbando] = useState<string | null>(null)
  const cid = snap.config.conectorId
  const nombre = snap.conector.nombre
  const logueadas = ui.accounts.filter((a) => ui.statuses[a.id]?.loggedIn && capacidadesDe(a)?.ticketsHeadless === true)
  const sinTickets = ui.accounts.filter((a) => ui.statuses[a.id]?.loggedIn && capacidadesDe(a)?.ticketsHeadless !== true)
  const hayCodex = logueadas.some((a) => proveedorIdDe(a) === 'codex')
  const elegida = logueadas.find((a) => a.id === snap.config.queryAccountId) ?? logueadas[0]
  const ocupado = snap.revisando || snap.running || probando !== null

  const revisar = (id?: string): void => {
    setErr(null)
    void ui.invoke<Snapshot>('feat:tickets:revisarCuentas', id).then(setSnapshot, (e) => setErr(cleanError(e)))
  }

  const probar = (id: string): void => {
    setErr(null)
    setProbando(id)
    void ui
      .invoke<ResultadoPrueba>('feat:tickets:probar', id)
      .then(
        (r) => setPruebas((p) => ({ ...p, [id]: r })),
        (e) => setErr(cleanError(e))
      )
      .finally(() => setProbando(null))
  }

  const elegirServidor = (cuenta: string, prefijo: string): void => {
    setErr(null)
    void ui.invoke<Snapshot>('feat:tickets:setConfig', { servidor: { cuenta, conector: cid, prefijo } }).then(setSnapshot, (e) => setErr(cleanError(e)))
  }

  const conServidor = logueadas.filter((o) => snap.cuentas[o.id]?.conectores[cid]?.tipo === 'tiene').map((o) => o.label)

  return (
    <>
      <Group id="g-tk-cuentas" title="Conectores por cuenta">
        {logueadas.length === 0 && <p className="f-tickets-cuentas-nota">Ninguna cuenta tiene la sesión iniciada.</p>}
        {sinTickets.map((a) => (
          <p key={a.id} className="f-tickets-cuentas-nota">
            {a.label}: {motivoSinCapacidad(a, 'ticketsHeadless')}
          </p>
        ))}
        <ul className="f-tickets-cuentas-lista">
          {logueadas.map((a) => {
            const v = snap.cuentas[a.id]
            const d = v?.conectores[cid]
            const otros = Object.entries(v?.conectores ?? {}).filter(([id, x]) => id !== cid && x.tipo === 'tiene')
            const codex = proveedorIdDe(a) === 'codex'
            const accion = queHacer(d)
            return (
              <li key={a.id} className="f-tickets-cuentas-item">
                <Row title={a.label} hint={v?.revisadaEn ? `revisada ${timeAgo(v.revisadaEn)}` : 'sin revisar'}>
                  <span className={`f-tickets-cuentas-estado ${tonoDe(d)}`}>{textoDisponibilidad(nombre, d)}</span>
                  <Button size="sm" onClick={() => revisar(a.id)} disabled={ocupado} aria-label={`Revisar los conectores de ${a.label}`}>
                    Revisar
                  </Button>
                  <Button size="sm" onClick={() => probar(a.id)} disabled={ocupado} aria-label={`Probar ${nombre} con ${a.label}`} title="Revisa la cuenta y hace una consulta mínima de lectura para ver que responde">
                    {probando === a.id ? 'Probando…' : 'Probar'}
                  </Button>
                </Row>
                {pruebas[a.id] && (
                  <div className="f-tickets-cuentas-prueba" role="status">
                    <p className="f-tickets-cuentas-nota">
                      <span className={`f-tickets-cuentas-estado ${tonoPrueba(pruebas[a.id].estado)}`}>{ETIQUETA_PRUEBA[pruebas[a.id].estado]}</span> {pruebas[a.id].mensaje}
                    </p>
                    {pruebas[a.id].causa && <p className="f-tickets-cuentas-nota">Motivo: {pruebas[a.id].causa}</p>}
                    {pruebas[a.id].queHacer && <p className="f-tickets-cuentas-nota">Qué hacer: {pruebas[a.id].queHacer}</p>}
                  </div>
                )}
                {v?.error && <p className="f-tickets-cuentas-nota falta">{v.error}</p>}
                {accion && <p className="f-tickets-cuentas-nota">{accion}</p>}
                {d?.tipo === 'falta' && (
                  <p className="f-tickets-cuentas-nota">
                    {conServidor.length ? `Lo tienen: ${conServidor.join(', ')}.` : codex ? 'Ninguna cuenta lo tiene. Sumalo con «codex mcp add» en esa cuenta.' : 'Ninguna cuenta lo tiene. Sumalo en Claude Code con /mcp.'}
                  </p>
                )}
                {d?.tipo === 'elegir' && (
                  <label className="field f-tickets-cuentas-elegir">
                    <span>
                      {d.opciones.length === 1
                        ? `«${d.opciones[0].nombre}» tiene las herramientas de ${nombre} con otro nombre. ¿Sloth lo usa como ${nombre}?`
                        : 'Esta cuenta tiene más de un servidor posible. ¿Cuál usa Sloth?'}
                    </span>
                    <Select value={snap.config.servidores?.[a.id]?.[cid] ?? ''} onChange={(e) => elegirServidor(a.id, e.target.value)} disabled={ocupado}>
                      <option value="">Elegí un servidor…</option>
                      {d.opciones.map((o) => (
                        <option key={o.prefijo} value={o.prefijo}>
                          {o.nombre} ({o.estado})
                        </option>
                      ))}
                    </Select>
                  </label>
                )}
                {d?.tipo === 'tiene' && d.adaptado && (
                  <p className="f-tickets-cuentas-nota">
                    Sloth usa «{d.nombre}» como {nombre}: las herramientas son las mismas, con otro nombre de servidor.
                  </p>
                )}
                {otros.length > 0 && (
                  <p className="f-tickets-cuentas-nota">
                    También tiene: {otros.map(([id]) => snap.conectores.find((c) => c.id === id)?.nombre ?? id).join(', ')}.
                  </p>
                )}
              </li>
            )
          })}
        </ul>
        {hayCodex && (
          <p className="f-tickets-cuentas-nota">
            Con Codex, Sloth solo lee los nombres de los servidores del config.toml de la cuenta: no sabe si andan. Para sumar el conector, registralo vos con «codex mcp add» en esa cuenta.
          </p>
        )}
        <Row
          title="Revisar los conectores"
          hint={<span role="status">{snap.revisando ? 'Revisando…' : 'Abre Claude sin ventana con Haiku en cada cuenta para ver sus conectores, sin usar ninguno. Cuesta unos centavos por cuenta.'}</span>}
        >
          <Button size="sm" aria-label="Revisar los conectores" onClick={() => revisar()} disabled={ocupado}>
            Revisar
          </Button>
        </Row>
        {err && (
          <p className="form-error" role="alert">
            {err}
          </p>
        )}
      </Group>
      <Group id="g-tk-conexion" title="Conexión">
        {children}
        <Row title="Probar la conexión" hint={elegida ? `Consulta mínima de lectura con «${elegida.label}».` : 'Primero iniciá sesión en una cuenta.'}>
          <Button size="sm" aria-label="Probar la conexión" onClick={() => elegida && probar(elegida.id)} disabled={!elegida || ocupado}>
            {probando !== null && probando === elegida?.id ? 'Probando…' : 'Probar'}
          </Button>
        </Row>
        {elegida && pruebas[elegida.id] && (
          <Row title="Resultado">
            <span className={`f-tickets-cuentas-estado ${tonoPrueba(pruebas[elegida.id].estado)}`}>{ETIQUETA_PRUEBA[pruebas[elegida.id].estado]}</span>
          </Row>
        )}
      </Group>
    </>
  )
}
