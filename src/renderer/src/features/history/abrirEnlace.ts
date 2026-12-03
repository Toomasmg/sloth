import type { UiCtx } from '../host'
import type { Enlace } from './enlace'
import type { OpenResult, SessionInfo } from './types'

/** Retoma la conversación de un enlace pegado. La carpeta no viaja en el enlace: sale del transcript de la cuenta. */
export async function abrirEnlace(ctx: UiCtx, { accountId, sessionId }: Enlace): Promise<void> {
  const { cwd } = await ctx.invoke<SessionInfo>('feat:history:detail', accountId, sessionId)
  const abrir = (confirmRestart: boolean): Promise<OpenResult> => ctx.invoke<OpenResult>('feat:history:open', { accountId, sessionId, cwd, confirmRestart })
  let r = await abrir(false)
  if (r.needsConfirm) {
    const seguir = await ctx.askConfirm({
      title: 'Retomar la conversación',
      body: `«${r.wsName ?? 'ese espacio'}» tiene la terminal abierta: se cierra y Claude retoma esta conversación ahí.`,
      yes: 'Retomar ahí'
    })
    if (!seguir) return
    r = await abrir(true)
  }
  if (r.manualCommand) ctx.notifyError(`«${r.wsName}» no arranca Claude solo. Para retomar esta conversación corré en su terminal: ${r.manualCommand}`)
}
