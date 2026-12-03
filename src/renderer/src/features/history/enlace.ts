/** Espejo de `native/core/src/history_enlace.rs`: `sloth://historial/<cuenta>/<sesión>`, sin rutas. */
const PREFIJO = 'sloth://historial/'
const CUENTA = /^[A-Za-z0-9_-]{1,64}$/
const SESION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface Enlace {
  accountId: string
  sessionId: string
}

const valido = (e: Enlace): boolean => CUENTA.test(e.accountId) && SESION.test(e.sessionId)

export function armar(accountId: string, sessionId: string): string | null {
  return valido({ accountId, sessionId }) ? `${PREFIJO}${accountId}/${sessionId}` : null
}

export function leer(texto: string): Enlace | null {
  const t = texto.trim()
  if (t.slice(0, PREFIJO.length).toLowerCase() !== PREFIJO) return null
  const [accountId, sessionId, ...resto] = t.slice(PREFIJO.length).split('/')
  if (sessionId === undefined || resto.length > 0) return null
  return valido({ accountId, sessionId }) ? { accountId, sessionId } : null
}
