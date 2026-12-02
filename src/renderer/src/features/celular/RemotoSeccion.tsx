import { useState } from 'react'
import type { CelularVista } from '../../../../shared/celular'
import { Button, InlineAlert, Switch, toast } from '../../ui'
import { QrCaja } from './Qr'

interface Props {
  v: CelularVista
  hacer: (op: string, ...args: unknown[]) => Promise<boolean>
  copiar: (texto: string, que: string) => Promise<void>
  ocupado: boolean
}

/** Alternativa a Tailscale: el celu ve Sloth por el Supabase del chat, con todo cifrado de punta a punta. */
export function RemotoSeccion({ v, hacer, copiar, ocupado }: Props): React.JSX.Element | null {
  const [confirmar, setConfirmar] = useState(false)
  const [cerrarOtras, setCerrarOtras] = useState(true)
  const r = v.remoto
  if (!r) return null
  const enlace = r.enlace

  const regenerar = async (): Promise<void> => {
    if (ocupado) {
      toast({ tone: 'danger', message: 'Sloth está terminando otro cambio. Probá regenerar de nuevo en un momento.' })
      return
    }
    setConfirmar(false)
    if (await hacer('remoto-regenerar', { cerrarOtras }))
      toast({
        tone: 'success',
        message: cerrarOtras ? 'Código nuevo y sesiones de los otros dispositivos cerradas. Los celus de antes quedaron afuera.' : 'Código nuevo. Los celus de antes ya no pueden ver ni aprobar nada.'
      })
  }

  return (
    <div className="f-cel-sub" role="group" aria-labelledby="f-cel-remoto">
      <h4 id="f-cel-remoto" className="f-cel-h">
        Por el chat de Sloth (sin Tailscale)
      </h4>
      <Switch checked={r.encendido} onChange={(on) => void hacer('remoto', { encendido: on })}>
        Verlo también fuera de tu Wi-Fi
      </Switch>

      {r.encendido && r.estado === 'sin-chat' && <InlineAlert tone="warning">Iniciá sesión en el chat de Sloth para usarlo.</InlineAlert>}
      {r.encendido && r.estado === 'conectando' && <p className="f-cel-nota">Conectando…</p>}
      {r.encendido && r.estado === 'error' && <InlineAlert tone="danger">{r.error ?? 'No se pudo conectar.'}</InlineAlert>}

      {r.encendido && r.estado === 'listo' && enlace && (
        <QrCaja texto={enlace} titulo="Escaneá y entrá con la misma cuenta de GitHub" onCopiar={() => void copiar(enlace, 'Enlace')}>
          {r.celuActivo && (
            <p className="f-cel-ok f-cel-remoto-activo" role="status">
              Celu mirando ahora
            </p>
          )}
          <p className="f-cel-nota">El enlace lleva el código: no lo pegues en chats.</p>
        </QrCaja>
      )}

      {r.encendido && r.estado === 'listo' &&
        (confirmar ? (
          <div className="f-cel-confirm" role="group" aria-label="Regenerar el código del celu remoto">
            <p>Los celus que ya escanearon el código dejan de ver Sloth y de poder aprobar hasta que escaneen el nuevo.</p>
            <Switch checked={cerrarOtras} onChange={setCerrarOtras}>
              Cerrar también la sesión de GitHub en los otros dispositivos
            </Switch>
            <p className="f-cel-nota">Si perdiste el celu, dejalo prendido. Sloth sigue con su sesión en esta PC; en otras PCs con esta cuenta vas a tener que volver a entrar al chat.</p>
            <div className="f-cel-acciones">
              <Button size="sm" variant="ghost" onClick={() => setConfirmar(false)}>
                Cancelar
              </Button>
              <Button size="sm" variant="danger" onClick={() => void regenerar()}>
                Regenerar código
              </Button>
            </div>
          </div>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => setConfirmar(true)}>
            Regenerar código…
          </Button>
        ))}

      {v.aprobar && (
        <div className="f-cel-remoto-aprobar">
          <Switch checked={r.aprobar} onChange={(on) => void hacer('remoto', { aprobar: on })}>
            También aprobar desde fuera de casa
          </Switch>
          <p className={r.aprobar ? 'f-cel-aviso' : 'f-cel-nota'}>Con esto, quien tenga tu celu desbloqueado y tu sesión de GitHub puede aprobar comandos de Claude.</p>
        </div>
      )}
    </div>
  )
}
