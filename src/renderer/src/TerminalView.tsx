import { memo, useCallback, useEffect, useRef } from 'react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { WebLinksAddon } from '@xterm/addon-web-links'
import type { PtyChunk } from '../../shared/types'
import { joinPaths } from '../../shared/paste-paths'
import { api, onPtyData, onPtyExit } from './api'
import { subscribeSettings, termOptions } from './features/settings/store'
import { usePaneVisible } from './visibility'
import { PANES_FIT_EVENT } from './layout/store'
import { MicDictado } from './features/dictado/MicDictado'
import { PAUSA_MS, acercar, alinear, deltaEnPx, partir } from './rueda'
import { focoLibrePara } from './focus-trap'
import { cleanError } from './format'

/** window.open con la URL: setWindowOpenHandler (main) la manda al navegador del sistema. */
function abrirLink(uri: string): void {
  if (/^https?:\/\//i.test(uri)) window.open(uri)
}

interface Props {
  id: string
  /** Nombre del panel: el lector de pantalla distingue una terminal de otra. */
  label: string
  /** Cambia para forzar un reinicio de la terminal. */
  generation: number
  onError: (message: string) => void
}

/** Memo: los cambios de estado de agentes o permisos en App no re-renderizan las terminales. */
export const TerminalView = memo(function TerminalView({ id, label, generation, onError }: Props): React.JSX.Element {
  const host = useRef<HTMLDivElement>(null)
  // onError por ref: la terminal solo se recrea si cambian id o generation.
  const labelRef = useRef(label)
  labelRef.current = label
  useEffect(() => {
    live.current?.term.textarea?.setAttribute('aria-label', `Entrada de la terminal ${label}`)
  }, [label])
  const onErrorRef = useRef(onError)
  onErrorRef.current = onError
  // Terminal y ajuste vivos (para cuando el panel vuelve a verse).
  const live = useRef<{ term: Terminal; fit: FitAddon } | null>(null)
  // Panel en pestaña (oculto): no dibuja, no mide y no parpadea el cursor.
  const shown = usePaneVisible(id)

  useEffect(() => {
    const el = host.current
    if (!el) return
    let disposed = false
    // Fuente, tamaño, cursor y tema salen de la Configuración (features/settings).
    const opts = termOptions()
    const term = new Terminal({
      ...opts,
      cursorBlink: opts.cursorBlink && document.visibilityState === 'visible',
      allowProposedApi: true,
      // El scroll del historial lo anima onWheel (rueda.ts) cuadro a cuadro: xterm solo salta a la línea.
      smoothScrollDuration: 0,
      // Links OSC 8 (los que arma Claude Code). El handler por defecto de xterm abre una ventana en blanco
      // y después navega: el main la rechaza por no ser https y el link no abría nada.
      linkHandler: { activate: (_e, uri) => abrirLink(uri) }
    })
    // Claude Code dibuja su propio cursor en la caja de texto. El cursor real lo vuelve a mostrar ConPTY
    // en cada cuadro, a veces a mitad del redibujo, y salta por la pantalla. Mientras Claude está abierto
    // (?2031h al arrancar, ?2031l al salir) se ignora el «mostrar cursor» (?25h); en la shell vuelve a verse.
    // Claude no usa la pantalla alternativa y vim, nvim o nano sí (algunos también activan 2031): ahí el
    // cursor se deja tal cual.
    let claudeUi = false
    const inNormalBuffer = (): boolean => term.buffer.active.type === 'normal'
    const ALT_SCREEN = [47, 1047, 1049]
    term.parser.registerCsiHandler({ prefix: '?', final: 'h' }, (params) => {
      if (params.includes(2031) && !claudeUi && inNormalBuffer()) {
        claudeUi = true
        term.write('\x1b[?25l')
      }
      return claudeUi && inNormalBuffer() && params.length === 1 && params[0] === 25
    })
    term.parser.registerCsiHandler({ prefix: '?', final: 'l' }, (params) => {
      if (params.includes(2031) && claudeUi && inNormalBuffer()) {
        claudeUi = false
        term.write('\x1b[?25h')
      }
      // Volviendo de un editor abierto desde Claude: el cursor que mostró el editor se vuelve a ocultar.
      if (claudeUi && params.some((p) => typeof p === 'number' && ALT_SCREEN.includes(p))) term.write('\x1b[?25l')
      return false
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    // URLs sueltas en el texto, sin OSC 8.
    term.loadAddon(new WebLinksAddon((_e, uri) => abrirLink(uri)))
    term.open(el)
    term.textarea?.setAttribute('aria-label', `Entrada de la terminal ${labelRef.current}`)
    try {
      fit.fit()
    } catch {
      /* el panel todavía no tiene tamaño */
    }
    live.current = { term, fit }
    // Pruebas de Playwright: leen el buffer y el estado del cursor desde acá (e2e/terminal.ts).
    if (navigator.webdriver) (el as HTMLDivElement & { __xterm?: Terminal }).__xterm = term
    // xterm mide la letra al abrir: si la webfont todavía no llegó, se vuelve a medir cuando carga.
    if (!document.fonts.check(`${opts.fontSize}px "JetBrains Mono Variable"`)) {
      void document.fonts.load(`${opts.fontSize}px "JetBrains Mono Variable"`).then(
        () => {
          if (disposed) return
          // Cambiar la fuente (aunque sea el mismo nombre) hace que xterm vuelva a medir.
          term.options.fontFamily = `${opts.fontFamily}, monospace`
          term.options.fontFamily = opts.fontFamily
          if (el.offsetParent !== null) {
            try {
              fit.fit()
            } catch {
              /* sin tamaño todavía */
            }
          }
        },
        () => undefined
      )
    }

    // Lo que llega antes de recibir el buffer se encola, y se descarta lo ya incluido en el buffer.
    let upTo = -1
    const queued: PtyChunk[] = []
    const offData = onPtyData(id, (chunk) => {
      if (upTo < 0) queued.push(chunk)
      else if (chunk.seq > upTo) term.write(chunk.data)
    })
    const offExit = onPtyExit(id, (code) => {
      term.write(`\r\n\x1b[90m[proceso terminado, código ${code}. Usá «Reiniciar» para abrir otra terminal]\x1b[0m\r\n`)
    })

    api
      .ptyStart(id, term.cols, term.rows)
      .then((res) => {
        if (disposed) return
        for (const c of res.chunks) term.write(c.data)
        upTo = res.upTo
        for (const c of queued) if (c.seq > upTo) term.write(c.data)
        queued.length = 0
        api.ptyResize(id, term.cols, term.rows)
        // Conectar tarda: al abrir Sloth (o al reiniciar varias) el usuario ya pudo moverse a otro lado (F6, la
        // paleta, otro panel) y no hay que sacarle el foco. Si nadie lo tiene, va al panel enfocado o al primero,
        // aunque otro conecte antes.
        const primero = document.querySelector('.pane.focused') ?? document.querySelector('.pane:not(.hidden)')
        if (focoLibrePara(document.activeElement, document.body, el.closest('.pane'), primero)) term.focus()
      })
      .catch((e: unknown) => {
        upTo = Number.MAX_SAFE_INTEGER
        // En Tauri el rechazo es un string, no un Error.
        const msg = cleanError(e)
        term.write(`\x1b[31m${msg}\x1b[0m\r\n`)
        onErrorRef.current(msg)
      })

    term.onData((d) => api.ptyWrite(id, d))
    term.onResize(({ cols, rows }) => api.ptyResize(id, cols, rows))

    // La barra de desplazamiento de xterm solo sirve si la ruedita mueve a xterm: en la pantalla normal y
    // sin un programa que capture el mouse. Claude Code (con su propio scroll), vim o nano dibujan y
    // desplazan por su cuenta, y la barra quedaba quieta mostrando el historial de antes.
    let sinBarra = false
    const revisarBarra = (): void => {
      const v = !inNormalBuffer() || term.modes.mouseTrackingMode !== 'none'
      if (v === sinBarra) return
      sinBarra = v
      el.classList.toggle('sin-barra', v)
    }
    term.onWriteParsed(revisarBarra)
    term.buffer.onBufferChange(revisarBarra)

    // Pegar: texto, rutas de archivos copiados (un .zip, una carpeta) o una imagen, que main guarda
    // como PNG y pega su ruta para que Claude Code la adjunte.
    const pasteClipboard = (): void => {
      api
        .clipboardRead()
        .then((t) => t && term.paste(t))
        .catch((e: unknown) => onErrorRef.current(`No pude pegar: ${cleanError(e)}`))
    }
    // Copia la selección y la limpia; si falla, la selección queda a la vista.
    const copySelection = (): void => {
      const sel = term.getSelection()
      if (!sel) return
      api
        .clipboardWrite(sel)
        .then(() => term.clearSelection())
        .catch((e: unknown) => onErrorRef.current(`No pude copiar: ${cleanError(e)}`))
    }
    // Ctrl+V y Ctrl+Shift+V pegan siempre, también en la pantalla alternativa, como Windows Terminal. Claude
    // Code dibuja ahí: si el ^V le llegaba crudo, Claude leía el portapapeles por su cuenta (lento y solo
    // imágenes) y el «paste» del navegador pegaba el texto otra vez. En vim, el bloque visual es Ctrl+Q.
    // Ctrl+C copia si hay algo seleccionado y si no interrumpe (^C); Ctrl+Shift+C siempre copia.
    term.attachCustomKeyEventHandler((ev) => {
      if (ev.type !== 'keydown' || !ev.ctrlKey || ev.altKey || ev.metaKey) return true
      if (ev.code === 'KeyV') {
        // Sin preventDefault el navegador también dispararía su «paste» (solo texto) y pegaría dos veces.
        ev.preventDefault()
        if (!ev.repeat) pasteClipboard()
        return false
      }
      if (ev.code === 'KeyC' && (ev.shiftKey || term.hasSelection())) {
        ev.preventDefault()
        copySelection()
        return false
      }
      return true
    })
    // Soltar archivos o carpetas sobre la terminal pega sus rutas (las fotos y los .zip incluidos).
    const onDragOver = (ev: DragEvent): void => {
      if (!Array.from(ev.dataTransfer?.types ?? []).includes('Files')) return
      ev.preventDefault()
      if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy'
      el.classList.add('drop-on')
    }
    const onDragLeave = (ev: DragEvent): void => {
      if (!el.contains(ev.relatedTarget as Node | null)) el.classList.remove('drop-on')
    }
    const onDropFiles = (ev: DragEvent): void => {
      el.classList.remove('drop-on')
      const files = Array.from(ev.dataTransfer?.files ?? [])
      if (!files.length) return
      ev.preventDefault()
      const paths = files.map((f) => {
        try {
          return api.pathForFile(f)
        } catch {
          return ''
        }
      })
      const text = joinPaths(paths)
      if (!text) {
        onErrorRef.current('No pude leer la ruta de lo que soltaste. Probá de nuevo desde el Explorador.')
        return
      }
      term.paste(text)
      term.focus()
    }
    el.addEventListener('dragover', onDragOver)
    el.addEventListener('dragleave', onDragLeave)
    el.addEventListener('drop', onDropFiles)
    // Clic derecho: copia si hay selección, si no pega (como Windows Terminal).
    const onContext = (ev: MouseEvent): void => {
      ev.preventDefault()
      if (term.hasSelection()) copySelection()
      else pasteClipboard()
    }
    el.addEventListener('contextmenu', onContext)
    // «Copiar al seleccionar»: al soltar el mouse, no mientras se arrastra (si no, pisaría el portapapeles en cada pixel).
    // A diferencia de Ctrl+C no limpia la selección: se sigue viendo lo que se copió.
    const onSelectUp = (): void => {
      if (!termOptions().copyOnSelect) return
      const sel = term.getSelection()
      if (sel) api.clipboardWrite(sel).catch((e: unknown) => onErrorRef.current(`No pude copiar: ${cleanError(e)}`))
    }
    // El mouse se suelta en la ventana: arrastrar hasta fuera del panel es lo normal al seleccionar.
    const onSelectDown = (ev: MouseEvent): void => {
      if (ev.button === 0) window.addEventListener('mouseup', onSelectUp, { once: true })
    }
    el.addEventListener('mousedown', onSelectDown)

    // El dictado de Windows (Win+H) escribe en el textarea oculto de xterm y Chromium corre en horizontal
    // lo que lo contiene para mostrarlo: la terminal quedaba cortada a la izquierda. Nada acá se desplaza
    // de costado, así que se vuelve a 0 (el scroll vertical de xterm no se toca).
    const onScroll = (ev: Event): void => {
      const t = ev.target
      if (t instanceof HTMLElement && t.scrollLeft !== 0) t.scrollLeft = 0
    }
    el.addEventListener('scroll', onScroll, true)

    // Historial de la shell o de Claude: lo mueve rueda.ts. Con el mouse pedido por la app (o en vim, nano)
    // la rueda sigue yendo a xterm; Alt, Shift y Ctrl también, por su scroll rápido, horizontal y zoom.
    const pantalla = (): HTMLElement | null => el.querySelector<HTMLElement>('.xterm-screen')
    const altoCelda = (): number => {
      const p = pantalla()
      return p && term.rows ? p.clientHeight / term.rows : opts.fontSize * 1.2
    }
    const correr = (px: number): void => {
      const p = pantalla()
      if (p) p.style.transform = px ? `translateY(${-px}px)` : ''
    }
    // pos y objetivo en px desde el principio del buffer; linea es la que le pedimos a xterm.
    let pos = 0
    let objetivo = 0
    let linea = -1
    let cuadro = 0
    let previo = 0
    let ultimoEvento = -Infinity
    // Al cambiar de línea, xterm dibuja en el cuadro siguiente: el corrimiento nuevo se pone recién ahí,
    // si no la pantalla salta una línea durante un cuadro.
    let fraccionPendiente: number | null = null
    const sincronizar = (h: number): void => {
      linea = term.buffer.active.viewportY
      pos = objetivo = linea * h
      fraccionPendiente = null
      correr(0)
    }
    const paso = (t: number): void => {
      cuadro = 0
      const h = altoCelda()
      // Algo más movió el historial (salida nueva, una tecla que baja al final): se sigue desde ahí.
      if (term.buffer.active.viewportY !== linea || !inNormalBuffer()) return sincronizar(h)
      if (t - ultimoEvento > PAUSA_MS) objetivo = alinear(objetivo, h)
      pos = acercar(pos, objetivo, Math.min(t - previo, 50))
      previo = t
      const p = partir(pos, h)
      if (p.linea !== linea) {
        linea = p.linea
        fraccionPendiente = p.fraccion
        term.scrollToLine(p.linea)
      } else if (fraccionPendiente === null) correr(p.fraccion)
      else fraccionPendiente = p.fraccion
      if (pos !== objetivo || t - ultimoEvento <= PAUSA_MS) cuadro = requestAnimationFrame(paso)
    }
    term.onRender(() => {
      if (fraccionPendiente === null) return
      correr(fraccionPendiente)
      fraccionPendiente = null
    })
    const onWheel = (ev: WheelEvent): void => {
      if (ev.altKey || ev.shiftKey || ev.ctrlKey || Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) return
      if (term.modes.mouseTrackingMode !== 'none' || !inNormalBuffer()) return
      ev.preventDefault()
      ev.stopPropagation()
      const h = altoCelda()
      if (!cuadro && term.buffer.active.viewportY !== linea) sincronizar(h)
      objetivo = Math.max(0, Math.min(term.buffer.active.baseY * h, objetivo + deltaEnPx(ev.deltaY, ev.deltaMode, h)))
      ultimoEvento = performance.now()
      if (!cuadro) {
        previo = ultimoEvento
        cuadro = requestAnimationFrame(paso)
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false, capture: true })

    // Fit agrupado en un frame y nunca con el panel oculto (display:none mide 0 y rompería cols/rows).
    let raf = 0
    const ro = new ResizeObserver(() => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        // Durante el arrastre o la animación de la barra lateral no se ajusta: el fit llega al terminar (PANES_FIT_EVENT).
        if (document.body.classList.contains('is-resizing-side') || document.body.classList.contains('is-animating-side')) return
        if (disposed || el.offsetParent === null || el.clientWidth === 0 || el.clientHeight === 0) return
        try {
          fit.fit()
        } catch {
          /* sin tamaño todavía */
        }
      })
    })
    ro.observe(el)
    const onPanesFit = (): void => {
      if (disposed || el.offsetParent === null || el.clientWidth === 0 || el.clientHeight === 0) return
      try {
        fit.fit()
      } catch {
        /* sin tamaño todavía */
      }
    }
    window.addEventListener(PANES_FIT_EVENT, onPanesFit)

    // Sin parpadeo de cursor (timer por terminal) mientras la ventana no se ve.
    const onVis = (): void => {
      term.options.cursorBlink = termOptions().cursorBlink && document.visibilityState === 'visible' && shownRef.current
    }
    document.addEventListener('visibilitychange', onVis)

    // Cambios de Configuración en vivo: se actualizan las opciones (sin recrear la terminal) y se reajusta.
    let last = opts
    const offSettings = subscribeSettings(() => {
      const o = termOptions()
      if (o.fontFamily !== last.fontFamily) term.options.fontFamily = o.fontFamily
      if (o.fontSize !== last.fontSize) term.options.fontSize = o.fontSize
      if (o.lineHeight !== last.lineHeight) term.options.lineHeight = o.lineHeight
      if (o.cursorStyle !== last.cursorStyle) term.options.cursorStyle = o.cursorStyle
      if (o.theme !== last.theme) term.options.theme = o.theme
      if (o.minimumContrastRatio !== last.minimumContrastRatio) term.options.minimumContrastRatio = o.minimumContrastRatio
      if (o.cursorBlink !== last.cursorBlink) onVis()
      if (o.scrollback !== last.scrollback) term.options.scrollback = o.scrollback
      const metrics = o.fontFamily !== last.fontFamily || o.fontSize !== last.fontSize || o.lineHeight !== last.lineHeight
      last = o
      if (!metrics || disposed || el.offsetParent === null || el.clientWidth === 0) return
      try {
        fit.fit()
      } catch {
        /* sin tamaño todavía */
      }
    })

    return () => {
      disposed = true
      live.current = null
      if (raf) cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener(PANES_FIT_EVENT, onPanesFit)
      document.removeEventListener('visibilitychange', onVis)
      offSettings()
      el.removeEventListener('contextmenu', onContext)
      el.removeEventListener('mousedown', onSelectDown)
      window.removeEventListener('mouseup', onSelectUp)
      el.removeEventListener('scroll', onScroll, true)
      el.removeEventListener('wheel', onWheel, { capture: true })
      cancelAnimationFrame(cuadro)
      el.removeEventListener('dragover', onDragOver)
      el.removeEventListener('dragleave', onDragLeave)
      el.removeEventListener('drop', onDropFiles)
      offData()
      offExit()
      term.dispose()
    }
  }, [id, generation])

  // Cambia la visibilidad: oculta, sin parpadeo; visible otra vez, ajusta y repinta lo que hubo mientras tanto.
  const shownRef = useRef(shown)
  shownRef.current = shown
  useEffect(() => {
    const l = live.current
    if (!l) return
    l.term.options.cursorBlink = termOptions().cursorBlink && shown && document.visibilityState === 'visible'
    if (!shown || host.current?.offsetParent == null) return
    try {
      l.fit.fit()
    } catch {
      /* sin tamaño todavía */
    }
    l.term.refresh(0, l.term.rows - 1)
  }, [shown])

  // Lo dictado se pega como si se escribiera (sin Enter); el espacio separa una frase de la siguiente.
  const pegarDictado = useCallback((texto: string): void => {
    const l = live.current
    if (!l) return
    l.term.paste(`${texto} `)
    l.term.focus()
  }, [])

  return (
    <>
      <div className="terminal-host" ref={host} />
      <MicDictado paneId={id} onTexto={pegarDictado} />
    </>
  )
})
