import { useEffect, useRef, useState } from 'react'
import { api } from '../../api'
import { ReportIcon } from '../../icons/SlothIcons'
import { Modal } from '../../Modal'
import { Button, InlineAlert, Skeleton, toast } from '../../ui'
import { useUi, type Command, type FeatureUi } from '../host'
import { onAbrirDiagnostico, onCopiarDiagnostico, pedirAbrirDiagnostico } from './bus'
import { filasDelResumen, parseResumen, type Resumen } from './resumen'
import './diagnostico.css'
import { esRuido, payloadDeEvento, payloadDeRazon, type ErrorPayload } from './payload'

type Invoke = (canal: string, ...args: unknown[]) => Promise<unknown>

export async function copiarDiagnostico(invoke: Invoke): Promise<void> {
  try {
    const texto = await invoke('feat:diagnostico:texto')
    if (typeof texto !== 'string') throw new Error('respuesta inesperada')
    await api.clipboardWrite(texto)
    toast({ tone: 'success', message: 'Diagnóstico copiado. No se envió a ningún lado: pegalo donde lo necesites.' })
  } catch (e) {
    toast({ tone: 'danger', message: `No pude armar el diagnóstico: ${e instanceof Error ? e.message : String(e)}` })
  }
}

function DiagnosticoDialog({ onClose }: { onClose: () => void }): React.JSX.Element {
  const ui = useUi()
  const [resumen, setResumen] = useState<Resumen | null>(null)
  const [error, setError] = useState<string | null>(null)
  const invokeRef = useRef(ui.invoke)
  invokeRef.current = ui.invoke

  useEffect(() => {
    let vigente = true
    invokeRef.current('feat:diagnostico:resumen').then(
      (r) => {
        if (!vigente) return
        const p = parseResumen(r)
        if (p) setResumen(p)
        else setError('Respuesta inesperada.')
      },
      (e) => {
        if (vigente) setError(e instanceof Error ? e.message : String(e))
      }
    )
    return () => {
      vigente = false
    }
  }, [])

  return (
    <Modal
      title="Diagnóstico"
      subtitle="Lo que Sloth le pasaría a quien te ayude."
      size="md"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cerrar
          </Button>
          <Button variant="primary" onClick={() => void copiarDiagnostico((canal, ...args) => invokeRef.current(canal, ...args))}>
            Copiar
          </Button>
        </>
      }
    >
      {error && <InlineAlert tone="danger">{error}</InlineAlert>}
      {!resumen && !error && <Skeleton />}
      {resumen && (
        <dl className="f-diag-lista">
          {filasDelResumen(resumen).map((f) => (
            <div key={f.nombre}>
              <dt>{f.nombre}</dt>
              <dd>{f.valor}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="f-diag-nota">No incluye tus conversaciones ni tu código. «Copiar» arma el texto completo para pegarlo donde lo necesites; no se envía a ningún lado.</p>
    </Modal>
  )
}

// A nivel de módulo: el efecto de Global puede correr varias veces (StrictMode, re-render de App) y el
// aviso se pide una sola vez, sin descartar la respuesta cuando el efecto se limpia.
let avisoPedido = false

function Global(): React.JSX.Element | null {
  const ui = useUi()
  const invokeRef = useRef<Invoke>((canal, ...args) => ui.invoke(canal, ...args))
  invokeRef.current = (canal, ...args) => ui.invoke(canal, ...args)
  const [abierto, setAbierto] = useState(false)

  useEffect(() => {
    const invoke: Invoke = (canal, ...args) => invokeRef.current(canal, ...args)
    const reportar = (p: ErrorPayload): void => {
      if (esRuido(p.mensaje)) return
      // Si falla el canal de errores no hay a dónde avisar.
      invoke('feat:diagnostico:errorRenderer', { mensaje: p.mensaje, stack: p.stack }).catch(() => {})
    }
    const onError = (e: ErrorEvent): void => reportar(payloadDeEvento(e.message, e.error))
    const onRechazo = (e: PromiseRejectionEvent): void => reportar(payloadDeRazon(e.reason))
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRechazo)
    const soltarCopiar = onCopiarDiagnostico(() => void copiarDiagnostico(invoke))
    const soltarAbrir = onAbrirDiagnostico(() => setAbierto(true))

    if (!avisoPedido) {
      avisoPedido = true
      invoke('feat:diagnostico:crashPrevio')
        .then((previo) => {
          if (previo !== true) return
          toast({
            tone: 'warning',
            message: 'Sloth se cerró inesperadamente la última vez.',
            duration: 0,
            actionLabel: 'Copiar diagnóstico',
            onAction: () => void copiarDiagnostico(invoke)
          })
        })
        .catch(() => {
          // Es un aviso de cortesía: sin el dato no hay nada útil que mostrar.
        })
    }
    return () => {
      soltarCopiar()
      soltarAbrir()
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRechazo)
    }
  }, [])
  return abierto ? <DiagnosticoDialog onClose={() => setAbierto(false)} /> : null
}

const commands = (): Command[] => [
  {
    id: 'diagnostico:copiar',
    title: 'Diagnóstico',
    subtitle: 'Ver versiones y funciones activas, y copiar el diagnóstico sin datos sensibles',
    group: 'Sloth',
    keywords: 'diagnostico diagnóstico errores log soporte bug ayuda',
    icon: <ReportIcon size={16} />,
    run: pedirAbrirDiagnostico
  }
]

const ui: FeatureUi = { name: 'diagnostico', Global, commands }

export default ui
