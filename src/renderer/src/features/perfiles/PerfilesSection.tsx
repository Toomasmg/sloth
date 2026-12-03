import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Modal } from '../../Modal'
import { cleanError } from '../../format'
import { Button, InlineAlert, Input, Menu, Skeleton, type MenuItem } from '../../ui'
import { CheckIcon } from '../../icons/SlothIcons'
import { useUi } from '../host'
import { ACCOUNT_PALETTE } from '../../../../shared/settings-model'
import { MAX_NOMBRE_PERFIL, type EntradaActividad, type PerfilVista } from '../../../../shared/perfiles'
import { Avatar } from './Avatar'
import { CambiarDialog } from './CambiarDialog'
import { refrescarPerfiles, usePerfiles } from './store'
import { agruparActividadPorDia, textoActividad } from './view'

interface RespuestaGithub {
  login: string
  nombreAplicado: boolean
  aviso?: string
}

function validarNombre(n: string): string | null {
  const t = n.trim()
  if (!t) return 'Escribí un nombre para el perfil.'
  if ([...t].length > MAX_NOMBRE_PERFIL) return `El nombre puede tener hasta ${MAX_NOMBRE_PERFIL} letras.`
  return null
}

function Actividad({ perfilId }: { perfilId: string }): React.JSX.Element {
  const ui = useUi()
  const [items, setItems] = useState<EntradaActividad[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let vivo = true
    setItems(null)
    setError(null)
    ui.invoke<EntradaActividad[]>('feat:perfiles:actividad', perfilId, 50)
      .then((r) => vivo && setItems(Array.isArray(r) ? r : []))
      .catch((e) => vivo && setError(cleanError(e)))
    return () => {
      vivo = false
    }
  }, [ui.invoke, perfilId])

  if (error) return <InlineAlert tone="danger">{error}</InlineAlert>
  if (!items) return <Skeleton rows={3} />
  if (items.length === 0) return <p className="f-perfil-vacio">Todavía no hay actividad.</p>
  const grupos = agruparActividadPorDia(items, Date.now())
  return (
    <ul className="f-perfil-actividad">
      {grupos.flatMap((g) =>
        g.items.map((e, i) => (
          <li key={`${e.t}-${i}`}>
            {g.dia.toLowerCase()} {new Date(e.t).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })} · {textoActividad(e)}
          </li>
        ))
      )}
    </ul>
  )
}

/** El avatar abre los colores: la fila queda como el diseño sin perder la elección. */
function ColorMenu({ perfil, onColor }: { perfil: PerfilVista; onColor: (hex: string | null) => void }): React.JSX.Element {
  const opciones: { hex: string | null; name: string }[] = [{ hex: null, name: 'Automático' }, ...ACCOUNT_PALETTE]
  const items = opciones.map(
    (o): MenuItem => ({
      id: o.hex ?? 'auto',
      label: o.name,
      icon: <span className="f-perfil-muestra" style={{ background: o.hex ?? 'var(--accent)' }} />,
      fin: (perfil.color ?? null) === o.hex ? <CheckIcon size={14} aria-label="Elegido" /> : undefined,
      onSelect: () => onColor(o.hex)
    })
  )
  return (
    <Menu
      aria-label={`Color de ${perfil.nombre}`}
      align="start"
      items={items}
      trigger={(t) => (
        <button {...t} type="button" className="f-perfil-color" aria-label={`Color de ${perfil.nombre}`} title="Cambiar el color">
          <Avatar perfil={perfil} size={40} />
        </button>
      )}
    />
  )
}

function FilaPerfil({
  perfil,
  unico,
  onCambiar,
  onBorrar
}: {
  perfil: PerfilVista
  unico: boolean
  onCambiar: () => void
  onBorrar: () => void
}): React.JSX.Element {
  const ui = useUi()
  const [editando, setEditando] = useState(false)
  const [nombre, setNombre] = useState(perfil.nombre)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [trabajando, setTrabajando] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const botonRenombrar = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (editando) inputRef.current?.select()
  }, [editando])

  const cerrarEdicion = (): void => {
    setEditando(false)
    setError(null)
    setNombre(perfil.nombre)
    requestAnimationFrame(() => botonRenombrar.current?.focus())
  }

  const guardar = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    const v = validarNombre(nombre)
    if (v) return setError(v)
    setTrabajando(true)
    try {
      await ui.invoke('feat:perfiles:renombrar', perfil.id, nombre.trim())
      await refrescarPerfiles(ui)
      setEditando(false)
      setError(null)
    } catch (err) {
      setError(cleanError(err))
    } finally {
      setTrabajando(false)
    }
  }

  const traer = async (): Promise<void> => {
    setTrabajando(true)
    setError(null)
    setAviso(null)
    try {
      const r = await ui.invoke<RespuestaGithub>('feat:perfiles:traerDeGithub', perfil.id, {})
      await refrescarPerfiles(ui)
      setAviso(r.aviso ?? (r.nombreAplicado ? `Listo: traje tu nombre y tu foto de GitHub (${r.login}).` : `Listo: traje tu foto de GitHub (${r.login}). El nombre quedó como estaba.`))
    } catch (err) {
      setError(cleanError(err))
    } finally {
      setTrabajando(false)
    }
  }

  const colorear = async (color: string | null): Promise<void> => {
    setError(null)
    try {
      await ui.invoke('feat:perfiles:colorear', perfil.id, color)
      await refrescarPerfiles(ui)
    } catch (err) {
      setError(cleanError(err))
    }
  }

  return (
    <li className="f-perfil-fila">
      <div className="f-perfil-cab">
        <ColorMenu perfil={perfil} onColor={(c) => void colorear(c)} />
        {editando ? (
          <form className="f-perfil-form" onSubmit={(e) => void guardar(e)} onKeyDown={(e) => e.key === 'Escape' && (e.stopPropagation(), cerrarEdicion())}>
            <Input ref={inputRef} size="sm" aria-label={`Nombre nuevo para ${perfil.nombre}`} value={nombre} onChange={(e) => setNombre(e.target.value)} error={error ?? undefined} autoFocus />
            <Button type="submit" size="sm" variant="primary" loading={trabajando}>
              Guardar
            </Button>
            <Button size="sm" variant="ghost" onClick={cerrarEdicion}>
              Cancelar
            </Button>
          </form>
        ) : (
          <div className="f-perfil-quien">
            <span className="f-perfil-nombre">
              {perfil.nombre}
              {perfil.activo && <span className="f-perfil-activo">Activo</span>}
            </span>
            <span className="f-set-hint">{perfil.ghLogin ? `GitHub: ${perfil.ghLogin}` : perfil.activo ? 'El que está abierto ahora' : 'Datos propios, separados del resto'}</span>
          </div>
        )}
        {!editando && !perfil.activo && (
          <Button size="sm" variant="secondary" onClick={onCambiar}>
            Cambiar a este perfil
          </Button>
        )}
      </div>
      {!editando && (
        <div className="f-perfil-acciones">
          <Button ref={botonRenombrar} size="sm" variant="ghost" aria-label={`Renombrar ${perfil.nombre}`} onClick={() => setEditando(true)}>
            Renombrar
          </Button>
          <Button size="sm" variant="ghost" loading={trabajando} aria-label={`Traer nombre y foto de GitHub para ${perfil.nombre}`} onClick={() => void traer()}>
            Traer nombre y foto de GitHub
          </Button>
          <Button size="sm" variant="ghost" className="f-perfil-borrar" disabled={perfil.activo || unico} aria-label={`Borrar ${perfil.nombre}`} title={perfil.activo ? 'No se puede borrar el perfil activo' : undefined} onClick={onBorrar}>
            Borrar
          </Button>
        </div>
      )}
      {!editando && error && (
        <p role="alert" className="f-perfil-error">
          {error}
        </p>
      )}
      {aviso && (
        <p role="status" className="f-set-hint">
          {aviso}
        </p>
      )}
    </li>
  )
}

function BorrarDialog({ perfil, onClose }: { perfil: PerfilVista; onClose: () => void }): React.JSX.Element {
  const ui = useUi()
  const [trabajando, setTrabajando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const borrar = async (): Promise<void> => {
    setTrabajando(true)
    setError(null)
    try {
      await ui.invoke('feat:perfiles:borrar', perfil.id)
      await refrescarPerfiles(ui)
      onClose()
    } catch (e) {
      setError(cleanError(e))
      setTrabajando(false)
    }
  }
  return (
    <Modal
      title={`Borrar «${perfil.nombre}»`}
      size="sm"
      onClose={onClose}
      locked={trabajando}
      footer={
        <>
          <Button variant="ghost" autoFocus onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="danger" loading={trabajando} onClick={() => void borrar()}>
            Borrar perfil
          </Button>
        </>
      }
    >
      <p className="f-perfil-texto">Se guarda en Respaldos, no se pierde nada. Si más adelante lo querés de vuelta, podés recuperarlo desde esa carpeta.</p>
      {error && (
        <p role="alert" className="f-perfil-error">
          {error}
        </p>
      )}
    </Modal>
  )
}

export function PerfilesSection(): React.JSX.Element {
  const ui = useUi()
  const payload = usePerfiles(ui)
  const [nuevo, setNuevo] = useState('')
  const [errorNuevo, setErrorNuevo] = useState<string | null>(null)
  const [creando, setCreando] = useState(false)
  const [aCambiar, setACambiar] = useState<string | null>(null)
  const [aBorrar, setABorrar] = useState<string | null>(null)
  const [cerrando, setCerrando] = useState(false)
  const [errorAjenas, setErrorAjenas] = useState<string | null>(null)

  if (!payload) return <Skeleton rows={3} />

  const destino = payload.perfiles.find((p) => p.id === aCambiar)
  const borrando = payload.perfiles.find((p) => p.id === aBorrar)

  const crear = async (e: FormEvent): Promise<void> => {
    e.preventDefault()
    const v = validarNombre(nuevo)
    if (v) return setErrorNuevo(v)
    setCreando(true)
    setErrorNuevo(null)
    try {
      await ui.invoke('feat:perfiles:crear', nuevo.trim())
      await refrescarPerfiles(ui)
      setNuevo('')
    } catch (err) {
      setErrorNuevo(cleanError(err))
    } finally {
      setCreando(false)
    }
  }

  const cerrarAjenas = async (): Promise<void> => {
    setCerrando(true)
    setErrorAjenas(null)
    try {
      await ui.invoke('feat:perfiles:cerrarAjenas')
      await refrescarPerfiles(ui)
    } catch (err) {
      setErrorAjenas(cleanError(err))
    } finally {
      setCerrando(false)
    }
  }

  return (
    <>
      {payload.modoRaiz && <InlineAlert tone="warning">Los perfiles no se pudieron preparar; Sloth usa tus datos de siempre.</InlineAlert>}

      <section id="g-perfiles" className="f-perfil-caja f-perfil-caja-lista" aria-labelledby="g-perfiles-h">
        <h2 id="g-perfiles-h" className="f-perfil-rotulo">
          Tus perfiles
        </h2>
        <ul className="f-perfil-lista">
          {payload.perfiles.map((p) => (
            <FilaPerfil key={p.id} perfil={p} unico={payload.perfiles.length <= 1} onCambiar={() => setACambiar(p.id)} onBorrar={() => setABorrar(p.id)} />
          ))}
        </ul>
      </section>

      <section className="f-perfil-caja" aria-labelledby="g-perfiles-nuevo-h">
        <h2 id="g-perfiles-nuevo-h" className="f-perfil-rotulo">
          Perfil nuevo
        </h2>
        <form className="f-perfil-crear" onSubmit={(e) => void crear(e)}>
          <Input size="sm" aria-label="Nombre del perfil nuevo" placeholder="Nombre del perfil nuevo" value={nuevo} onChange={(e) => setNuevo(e.target.value)} error={errorNuevo ?? undefined} maxLength={MAX_NOMBRE_PERFIL * 2} />
          <Button type="submit" size="sm" variant="primary" loading={creando}>
            Crear perfil
          </Button>
        </form>
      </section>

      {payload.ajenas.cantidad > 0 && (
        <section id="g-perfiles-ajenas" className="f-perfil-caja f-perfil-ajenas" aria-labelledby="g-perfiles-ajenas-h">
          <div className="f-perfil-quien">
            <h2 id="g-perfiles-ajenas-h" className="f-perfil-nombre">
              Terminales de otros perfiles en segundo plano
            </h2>
            <span className="f-set-hint">Quedaron abiertas cuando cambiaste de perfil. Podés cerrarlas si ya no las necesitás.</span>
            {errorAjenas && (
              <p role="alert" className="f-perfil-error">
                {errorAjenas}
              </p>
            )}
          </div>
          <Button size="sm" variant="secondary" loading={cerrando} onClick={() => void cerrarAjenas()}>
            Cerrarlas
          </Button>
        </section>
      )}

      <section id="g-perfiles-act" className="f-perfil-caja" aria-labelledby="g-perfiles-act-h">
        <h2 id="g-perfiles-act-h" className="f-perfil-rotulo">
          Actividad
        </h2>
        <Actividad perfilId={payload.activo} />
      </section>

      {destino && <CambiarDialog payload={payload} destino={destino} onClose={() => setACambiar(null)} />}
      {borrando && <BorrarDialog perfil={borrando} onClose={() => setABorrar(null)} />}
    </>
  )
}
