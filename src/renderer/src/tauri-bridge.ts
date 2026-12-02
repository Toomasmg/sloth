/**
 * `window.sloth` se arma acá sobre los comandos `ipc_invoke` / `ipc_send` y el evento `sloth://event` de la
 * cáscara de Rust. Fuera de Tauri (la interfaz abierta en un navegador) no hace nada.
 */
import { crearApi } from '../../shared/api-bridge'
import { zoomFor } from '../../shared/zoom-keys'
import { activarArchivos, rutaDe } from './tauri-archivos'

type Oyente = (...args: unknown[]) => void

/**
 * La barra superior se arrastra con `-webkit-app-region: drag` (el CSS de siempre). Tauri no lo interpreta:
 * se lee el mismo estilo al apretar el mouse y se pide el arrastre a la ventana. Doble clic maximiza.
 */
function activarArrastre(): void {
  const regionDe = (inicio: EventTarget | null): string => {
    for (let el = inicio instanceof Element ? inicio : null; el; el = el.parentElement) {
      const r = getComputedStyle(el).getPropertyValue('-webkit-app-region').trim()
      if (r === 'drag' || r === 'no-drag') return r
    }
    return ''
  }
  document.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || regionDe(e.target) !== 'drag') return
    void import('@tauri-apps/api/window').then(({ getCurrentWindow }) => {
      const w = getCurrentWindow()
      return e.detail === 2 ? w.toggleMaximize() : w.startDragging()
    })
  })
}

const UI_BASE = 13
// El rediseño se midió en un board de 1920 px; al 100 % de la app se ve al 80 %, que es el tamaño de las versiones
// anteriores y el que entra en una notebook con escala de Windows al 125 %. En los e2e (la ventana con
// `__SLOTH_E2E__`, ver `crear_ventana` en src-tauri/src/lib.rs) va al 100 %: miden en px CSS lo que piden en px de ventana.
const ESCALA_DISENO = '__SLOTH_E2E__' in window ? 1 : 0.8
let zoomBase = 1
let zoomNivel = 0

function aplicarZoom(): void {
  if (!('__TAURI_INTERNALS__' in window)) return
  void import('@tauri-apps/api/webview').then(({ getCurrentWebview }) => getCurrentWebview().setZoom(zoomBase * 1.2 ** zoomNivel))
}

/** El ajuste «Tamaño de la interfaz» escala toda la webview (como el zoom del navegador); 13 es 100 %. Se combina con el zoom del teclado. */
export function fijarTamanoInterfaz(px: number): void {
  const base = (px / UI_BASE) * ESCALA_DISENO
  if (base === zoomBase) return
  zoomBase = base
  aplicarZoom()
}

/** El zoom que tiene la webview ahora: la rueda y el touchpad llegan en px CSS, o sea divididos por este factor. */
export function zoomActual(): number {
  return zoomBase * 1.2 ** zoomNivel
}

/** Ctrl + / Ctrl - / Ctrl 0: niveles de 1,2^n, los mismos de las versiones anteriores. */
function activarZoom(): void {
  document.addEventListener('keydown', (e) => {
    const siguiente = zoomFor({ type: 'keyDown', key: e.key, code: e.code, control: e.ctrlKey, alt: e.altKey, meta: e.metaKey }, zoomNivel)
    if (siguiente === null) return
    e.preventDefault()
    zoomNivel = siguiente
    aplicarZoom()
  })
}

/**
 * Los enlaces van al navegador del sistema. WebView2 abriría una ventana propia: window.open y los enlaces con target=_blank se redirigen al main, que valida http(s) y los abre afuera.
 */
function activarEnlaces(enviar: (canal: string, url: string) => void): void {
  window.open = (url) => {
    if (url) enviar('tauri:open-external', String(url))
    return null
  }
  document.addEventListener('click', (e) => {
    const a = e.target instanceof Element ? e.target.closest('a[href]') : null
    if (!a || e.defaultPrevented) return
    const href = (a as HTMLAnchorElement).href
    if (/^https?:\/\//i.test(href) && new URL(href).origin !== location.origin) {
      e.preventDefault()
      enviar('tauri:open-external', href)
    }
  })
}

async function opcional(nombre: string, activar: () => void | Promise<void>): Promise<void> {
  try {
    await activar()
  } catch (e) {
    console.error(`[puente] no se pudo activar ${nombre}`, e)
  }
}

export async function iniciarPuenteTauri(): Promise<void> {
  if (!('__TAURI_INTERNALS__' in window) || window.sloth) return
  const { invoke } = await import('@tauri-apps/api/core')
  const { listen } = await import('@tauri-apps/api/event')
  const oyentes = new Map<string, Set<Oyente>>()
  // Una sola suscripción de Tauri: acá se reparte por canal. Se espera antes de pintar para no perder eventos.
  await listen<{ channel: string; args: unknown[] }>('sloth://event', (e) => {
    for (const fn of oyentes.get(e.payload.channel) ?? []) fn(...e.payload.args)
  })
  activarEnlaces((canal, url) => void invoke('ipc_send', { channel: canal, args: [url] }))
  // Arrastrar la ventana, el zoom y soltar archivos son extras: si alguno falla, la app arranca igual.
  await opcional('arrastre de la ventana', activarArrastre)
  await opcional('zoom', activarZoom)
  await opcional('soltar archivos', activarArchivos)
  window.sloth = crearApi({
    invoke: (canal, ...args) => invoke('ipc_invoke', { channel: canal, args }),
    send: (canal, ...args) => void invoke('ipc_send', { channel: canal, args }),
    listen: (canal, cb) => {
      const set = oyentes.get(canal) ?? new Set<Oyente>()
      set.add(cb)
      oyentes.set(canal, set)
      return () => set.delete(cb)
    },
    pathForFile: rutaDe
  })
}
