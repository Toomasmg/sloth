import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { EstadoCelular } from '../../src/shared/celular'
import { abrirPedido, crearRepetidos, derivarClaves, fechaValida, sellarRespuesta, type Claves } from './sello'

/**
 * Un servidor del Wi-Fi de mentira para probar la página del celu sola, con un estado armado a mano. Sirve los mismos
 * archivos que embebe la app (native/core/src/features/celular/pagina) y sella igual que ella; el servidor de verdad,
 * con sus cupos, el emparejamiento y la terminal, está en Rust y lo prueban sus tests y los e2e del celu sobre la app.
 */
export interface ProveedorDePrueba {
  estado(): Promise<EstadoCelular>
  /** Lanza con un mensaje para el celu si no se pudo. */
  decidir(id: string, decision: 'allow' | 'deny'): void
  puedeAprobar(): boolean
  clave(): string
  terminal(cuerpo: unknown): Promise<{ status: number; error: string } | Record<string, unknown>>
}

// Playwright carga los specs como CommonJS: sin import.meta.
const PAGINA = join(__dirname, '..', '..', 'native', 'core', 'src', 'features', 'celular', 'pagina')
const leer = (archivo: string): string => readFileSync(join(PAGINA, archivo), 'utf8')
const HTML = leer('index.html')
const CSS = leer('app.css')
// Igual que PAGINA_JS en Rust: el sello y después la página.
const JS = `${leer('sello.js')}\n${leer('app.js')}`
const XTERM = join(__dirname, '..', '..', 'node_modules', '@xterm', 'xterm')
const XTERM_JS = readFileSync(join(XTERM, 'lib', 'xterm.js'), 'utf8')
const XTERM_CSS = readFileSync(join(XTERM, 'css', 'xterm.css'), 'utf8')
const MAX_CUERPO = 8192

function enviar(res: ServerResponse, status: number, tipo: string | null, cuerpo?: string): void {
  res.writeHead(status, { 'cache-control': 'no-store', ...(tipo ? { 'content-type': tipo } : {}) }).end(cuerpo)
}

function leerCuerpo(req: IncomingMessage): Promise<string | null> {
  return new Promise((resolve) => {
    const partes: Buffer[] = []
    let tam = 0
    req.on('data', (c: Buffer) => {
      tam += c.length
      if (tam <= MAX_CUERPO) partes.push(c)
    })
    req.on('end', () => resolve(tam > MAX_CUERPO ? null : Buffer.concat(partes).toString('utf8')))
    req.on('error', () => resolve(null))
  })
}

export function crearServidorDePrueba(p: ProveedorDePrueba): { iniciar(): Promise<void>; detener(): Promise<void>; puerto(): number } {
  let server: Server | null = null
  let puerto = 0
  const repetidos = crearRepetidos()

  async function atender(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const ruta = (req.url ?? '/').split('?')[0]
    if (ruta === '/api/estado' || ruta === '/api/permiso' || ruta === '/api/terminal' || ruta === '/api/emparejar') {
      if (req.method !== 'POST') return enviar(res, 401, null)
      const texto = await leerCuerpo(req)
      if (texto === null) return enviar(res, 413, null)
      const claves: Claves | null = derivarClaves(p.clave())
      const ab = claves && abrirPedido(claves, ruta, texto)
      if (!claves || !ab) return enviar(res, 401, null)
      let sobre: { t?: unknown; b?: unknown } | null = null
      try {
        sobre = JSON.parse(ab.json) as { t?: unknown; b?: unknown } | null
      } catch {
        return enviar(res, 401, null)
      }
      const sellado = (status: number, data: unknown): void => enviar(res, status, 'text/plain; charset=utf-8', sellarRespuesta(claves, ab.iv, JSON.stringify(data)))
      if (!sobre || typeof sobre !== 'object') return enviar(res, 401, null)
      if (!fechaValida(sobre.t, Date.now())) return sellado(409, { error: 'reloj' })
      if (repetidos.vistoAntes(ab.iv, Date.now())) return sellado(409, { error: 'repetido' })
      // La clave del QR da acceso directo: no hay emparejamiento que aprobar en la PC.
      if (ruta === '/api/emparejar') return sellado(200, { ya: true })
      if (ruta === '/api/estado') return sellado(200, await p.estado())
      if (ruta === '/api/terminal') {
        const r = await p.terminal(sobre.b)
        return typeof r.status === 'number' && typeof r.error === 'string' ? sellado(r.status, { error: r.error }) : sellado(200, r)
      }
      if (!p.puedeAprobar()) return sellado(403, { error: 'Aprobar desde el celu está apagado en Sloth.' })
      const b = sobre.b as { id?: unknown; decision?: unknown } | null
      if (!b || typeof b.id !== 'string' || (b.decision !== 'allow' && b.decision !== 'deny')) return sellado(400, { error: 'Pedido inválido.' })
      try {
        p.decidir(b.id, b.decision)
      } catch (e) {
        return sellado(409, { error: (e as Error).message })
      }
      return sellado(200, { ok: true })
    }
    if (ruta === '/') return enviar(res, 200, 'text/html; charset=utf-8', HTML)
    if (ruta === '/app.css') return enviar(res, 200, 'text/css; charset=utf-8', CSS)
    if (ruta === '/app.js') return enviar(res, 200, 'text/javascript; charset=utf-8', JS)
    if (ruta === '/xterm.js') return enviar(res, 200, 'text/javascript; charset=utf-8', XTERM_JS)
    if (ruta === '/xterm.css') return enviar(res, 200, 'text/css; charset=utf-8', XTERM_CSS)
    return enviar(res, 404, null)
  }

  return {
    puerto: () => puerto,
    async iniciar() {
      const s = createServer((req, res) => {
        atender(req, res).catch(() => (res.headersSent ? res.end() : enviar(res, 500, null)))
      })
      await new Promise<void>((resolve) => s.listen(0, '127.0.0.1', resolve))
      const addr = s.address()
      if (addr && typeof addr === 'object') puerto = addr.port
      server = s
    },
    async detener() {
      const s = server
      server = null
      if (!s) return
      await new Promise<void>((resolve) => {
        s.close(() => resolve())
        s.closeAllConnections()
      })
    }
  }
}
