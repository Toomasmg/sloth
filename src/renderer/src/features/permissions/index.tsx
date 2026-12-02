import { useEffect, lazy, Suspense } from 'react'
import { useUi, type Command, type FeatureUi } from '../host'
const PermissionDrawer = lazy(() => import('./PermissionDrawer').then((m) => ({ default: m.PermissionDrawer })))
import { setFocusedSpace } from './api'
import { closePermissionUi, openPermissionDecisions, openPermissionReview, setPermissionTab, usePermissionUi } from './store'
import { PermissionIcon } from '../../icons/SlothIcons'
import './permissions.css'

/** Pedidos vivos: los que tienen espacio abierto y todavía no vencieron (App ya los filtra por espacio). */
function useLive(): ReturnType<typeof useUi>['permissions'] {
  const ui = useUi()
  const now = Date.now()
  return ui.permissions.filter((p) => p.expiresAt > now && ui.workspaces.some((w) => w.id === p.workspaceId))
}

/** Chip de la barra de estado: «N pide(n) permiso», abre el cajón en Pedidos (es el único chip de permisos). */
const Titlebar = (): React.JSX.Element | null => {
  const live = useLive()
  if (live.length === 0) return null
  return (
    <button
      type="button"
      className="chip chip-perm pr-chip"
      onClick={() => openPermissionReview(live[0].id)}
      title="Revisar los pedidos de permiso"
    >
      <PermissionIcon size={12} strokeWidth={2.2} />
      {live.length === 1 ? '1 pide permiso' : `${live.length} piden permiso`}
    </button>
  )
}

/**
 * Montaje único: el cajón de Permisos. Además avisa a main qué
 * espacio está en pantalla (para no mandar avisos de Windows de lo que ya se ve).
 */
const Global = (): React.JSX.Element | null => {
  const ui = useUi()
  const open = usePermissionUi()
  const live = useLive()

  useEffect(() => {
    void setFocusedSpace(ui.focused).catch(() => undefined)
  }, [ui.focused])

  return (
    <>
      <Suspense fallback={null}>
        {open.open && (
          <PermissionDrawer
            prompts={live}
            workspaces={ui.workspaces}
            accounts={ui.accounts}
            tab={open.tab}
            initialId={open.id}
            seq={open.seq}
            onTab={setPermissionTab}
            onClose={closePermissionUi}
          />
        )}
      </Suspense>
    </>
  )
}

/** Comandos de la paleta: las dos entradas abren el mismo cajón, en pestañas distintas. */
const commands = (): Command[] => [
  {
    id: 'permissions:review',
    title: 'Revisar pedidos de permiso',
    subtitle: 'Los pedidos vivos, uno por uno',
    group: 'Permisos',
    keywords: 'permiso pedido revisar aprobar rechazar',
    run: () => openPermissionReview(null)
  },
  {
    id: 'permissions:decisions',
    title: 'Decisiones de permisos',
    subtitle: 'Lo que aprobaste o rechazaste, y las reglas guardadas',
    group: 'Permisos',
    keywords: 'decisiones permisos reglas historial allow deny',
    run: () => openPermissionDecisions()
  }
]

const ui: FeatureUi = { name: 'permissions', Titlebar, Global, commands }

export default ui
