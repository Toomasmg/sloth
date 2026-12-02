import { useEffect, useState } from 'react'
import type { CelularVista } from '../../../../shared/celular'
import { Button, InlineAlert, Input } from '../../ui'
import { FilaSwitch, QrCaja } from './Qr'

interface Props {
  v: CelularVista
  hacer: (op: string, ...args: unknown[]) => Promise<boolean>
  copiar: (texto: string, que: string) => Promise<void>
}

/** «Fuera de casa»: la misma página por Tailscale, sin abrir nada a internet. Necesita el servidor prendido. */
export function FueraDeCasa({ v, hacer, copiar }: Props): React.JSX.Element {
  const t = v.tailscale
  return (
    <section className="f-cel-sec" aria-labelledby="f-cel-fuera">
      <h3 id="f-cel-fuera" className="f-cel-h">
        Fuera de casa
      </h3>
      <FilaSwitch
        titulo="Usar Sloth desde cualquier red"
        detalle={
          v.encendido
            ? 'Con Tailscale en la PC y en el celu, con la misma cuenta. Va cifrado de punta a punta y nunca viaja lo que pasa en las terminales.'
            : 'Primero prendé «Ver Sloth en el celu».'
        }
        checked={t.encendido}
        disabled={!v.encendido}
        onChange={(on) => void hacer('tailscale', on)}
      />
      {v.encendido && t.encendido && t.error && <InlineAlert tone="warning">{t.error}</InlineAlert>}
      {v.encendido && t.encendido && t.enlace && (
        <QrCaja texto={t.enlace} titulo="Escaneá con el celu conectado a Tailscale" direccion={`${t.ip}:${v.puerto}`} onCopiar={() => void copiar(t.enlace as string, 'Enlace')} />
      )}
    </section>
  )
}

/** Con `tailscale serve` la página sale por HTTPS y el celu deja instalarla como app. */
export function TailscaleInstalar({ v, hacer, copiar }: Props): React.JSX.Element | null {
  const t = v.tailscale
  const [https, setHttps] = useState(t.https ?? '')
  useEffect(() => setHttps(t.https ?? ''), [t.https])
  if (!v.encendido || !t.encendido) return null
  const comando = `tailscale serve --bg ${v.puerto}`

  return (
    <div className="f-cel-sub">
      <h4 className="f-cel-h">Instalarla como app por Tailscale</h4>
      <p className="f-cel-nota">
        Por http el celu no deja instalarla. En la PC corré <span className="f-cel-mono">{comando}</span> y pegá acá la dirección https que muestra.
      </p>
      <div className="f-cel-acciones f-cel-izq">
        <Button size="sm" variant="secondary" onClick={() => void copiar(comando, 'Comando')}>
          Copiar comando
        </Button>
      </div>
      <form
        className="f-cel-fila"
        onSubmit={(e) => {
          e.preventDefault()
          void hacer('tailscale-https', https.trim())
        }}
      >
        <label htmlFor="f-cel-ts-https" className="f-cel-label">
          Dirección
        </label>
        <Input id="f-cel-ts-https" size="sm" mono placeholder="https://tu-pc.tu-tailnet.ts.net" value={https} onChange={(e) => setHttps(e.target.value)} />
        <Button size="sm" variant="secondary" type="submit">
          Guardar
        </Button>
      </form>
      {t.enlaceHttps && (
        <QrCaja texto={t.enlaceHttps} titulo="Escaneá para instalarla" onCopiar={() => void copiar(t.enlaceHttps as string, 'Enlace')}>
          <p className="f-cel-nota">En el navegador del celu: «Instalar app» o «Agregar a pantalla de inicio».</p>
        </QrCaja>
      )}
    </div>
  )
}
