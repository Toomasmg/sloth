// La red de la PC y los pedidos de permiso como los ve el celu: lo que necesitan las pruebas del celu para elegir la IP
// donde abrir el servidor y armar pedidos de ejemplo. La app hace lo mismo en Rust (native/core/src/features/celular).
import { destructivoDe, kindOf, labelOf, titleOf } from '../../src/shared/permissions-core'

/** Lo que importa de una interfaz de red (la forma de os.networkInterfaces()). */
export interface InterfazRed {
  address: string
  family: string | number
  internal: boolean
}

const VIRTUAL = /vethernet|virtualbox|vmware|hyper-v|wsl|docker|loopback|tailscale|zerotier|hamachi|vpn|bluetooth/i
const WIFI = /wi-?fi|wlan|wireless|inal[aá]mbrica/i

const esPrivada = (ip: string): boolean => {
  const [a, b] = ip.split('.').map(Number)
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)
}

/**
 * La IP de la PC en la red de casa: IPv4 privada, de una interfaz que no sea virtual. Prefiere la
 * del Wi-Fi; si no hay, la primera cableada. null si no hay red.
 */
export function elegirIp(redes: Record<string, InterfazRed[] | undefined>): string | null {
  const candidatas: { nombre: string; ip: string }[] = []
  for (const [nombre, lista] of Object.entries(redes)) {
    if (VIRTUAL.test(nombre)) continue
    for (const r of lista ?? []) {
      const v4 = r.family === 'IPv4' || r.family === 4
      if (v4 && !r.internal && esPrivada(r.address)) candidatas.push({ nombre, ip: r.address })
    }
  }
  return (candidatas.find((c) => WIFI.test(c.nombre)) ?? candidatas[0])?.ip ?? null
}

/**
 * La IP de Tailscale de la PC (100.64.0.0/10), o null si Tailscale no está conectado. Solo de la interfaz de Tailscale:
 * ese rango también lo usan los datos móviles y algunos hoteles (CGNAT), y abrir ahí sería abrirle la página a esa red.
 */
export function ipTailscale(redes: Record<string, InterfazRed[] | undefined>): string | null {
  for (const [nombre, lista] of Object.entries(redes)) {
    if (!/tailscale/i.test(nombre)) continue
    for (const r of lista ?? []) {
      const v4 = r.family === 'IPv4' || r.family === 4
      const [a, b] = r.address.split('.').map(Number)
      if (v4 && !r.internal && a === 100 && b >= 64 && b <= 127) return r.address
    }
  }
  return null
}

const corto = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

export const MAX_PEDIDO = 4000

// Controles (salvo salto y tabulación), bidi y ancho cero: harían que el celu muestre algo distinto de lo que corre.
const INVISIBLES = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\p{Cf}\p{Zl}\p{Zp}]/gu

/** Qué pide un permiso, como lo ve el celu. */
export function pedidoParaCelu(tool: string, input: Record<string, unknown>): { texto: string; titulo: string; destructivo: string | null; cortado?: true } {
  const kind = kindOf(tool)
  const entero = labelOf(kind, tool, input).replace(INVISIBLES, '\uFFFD')
  // Lo que no entra no se ve entero, y lo que no se vio entero no se aprueba desde el celu.
  return { texto: corto(entero, MAX_PEDIDO), titulo: titleOf(kind, tool, input), destructivo: destructivoDe(kind, input), ...(entero.length > MAX_PEDIDO && { cortado: true as const }) }
}
