import type { ITheme } from '@xterm/xterm'
import type { TermPalette, UiCorners, UiFace } from '../../../../shared/settings-model'

/** Escala de radios de tokens.css (--r-*) para cada «Esquinas». «Suaves» es la de siempre: no pisa nada. */
export const RADIOS: Record<UiCorners, Record<string, string> | null> = {
  cuadradas: { '--r-sm': '0px', '--r-md': '2px', '--r-lg': '3px', '--r-xl': '4px', '--r-2xl': '6px' },
  suaves: null,
  redondas: { '--r-sm': '6px', '--r-md': '9px', '--r-lg': '14px', '--r-xl': '18px', '--r-2xl': '22px' }
}

/** Fuente de la interfaz: «Inter» es la de siempre (--font-ui de tokens.css); las otras la reemplazan. */
export const FUENTES_UI: Record<UiFace, string | null> = {
  inter: null,
  sistema: "'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif",
  mono: "'JetBrains Mono Variable', 'Cascadia Code', Consolas, monospace"
}

/** «Reducir animaciones» baja a cero las duraciones que leen los componentes (tokens.css, Movimiento). */
export const SIN_MOVIMIENTO: Record<string, string> = { '--t-fast': '0ms', '--t-med': '0ms', '--t-exit': '0ms' }

type Ansi = Pick<
  ITheme,
  'black' | 'red' | 'green' | 'yellow' | 'blue' | 'magenta' | 'cyan' | 'white' | 'brightBlack' | 'brightRed' | 'brightGreen' | 'brightYellow' | 'brightBlue' | 'brightMagenta' | 'brightCyan' | 'brightWhite'
>

/** Colores ANSI de las paletas que no son la de Sloth (la de Sloth sale de TERM_THEME_*). Oscuro y claro. */
export const PALETAS_ANSI: Record<Exclude<TermPalette, 'sloth'>, { dark: Ansi; light: Ansi }> = {
  clasica: {
    dark: {
      black: '#000000', red: '#cd3131', green: '#0dbc79', yellow: '#e5e510', blue: '#2472c8', magenta: '#bc3fbc', cyan: '#11a8cd', white: '#e5e5e5',
      brightBlack: '#666666', brightRed: '#f14c4c', brightGreen: '#23d18b', brightYellow: '#f5f543', brightBlue: '#3b8eea', brightMagenta: '#d670d6', brightCyan: '#29b8db', brightWhite: '#ffffff'
    },
    light: {
      black: '#000000', red: '#cd3131', green: '#00800a', yellow: '#795e00', blue: '#0451a5', magenta: '#bc05bc', cyan: '#0598bc', white: '#555555',
      brightBlack: '#666666', brightRed: '#cd3131', brightGreen: '#14ce14', brightYellow: '#b5ba00', brightBlue: '#0451a5', brightMagenta: '#bc05bc', brightCyan: '#0598bc', brightWhite: '#a5a5a5'
    }
  },
  contraste: {
    dark: {
      black: '#000000', red: '#ff6b6b', green: '#4ee58a', yellow: '#ffe14d', blue: '#7db4ff', magenta: '#ff8cff', cyan: '#4de8ff', white: '#ffffff',
      brightBlack: '#a8a8a8', brightRed: '#ff9a9a', brightGreen: '#8dffb4', brightYellow: '#fff08a', brightBlue: '#a8cdff', brightMagenta: '#ffb3ff', brightCyan: '#8af2ff', brightWhite: '#ffffff'
    },
    light: {
      black: '#000000', red: '#a40000', green: '#005f1f', yellow: '#5c4400', blue: '#00379a', magenta: '#7a0074', cyan: '#00566b', white: '#3a3a3a',
      brightBlack: '#4a4a4a', brightRed: '#8f0000', brightGreen: '#004d19', brightYellow: '#4d3a00', brightBlue: '#002d80', brightMagenta: '#650060', brightCyan: '#00485a', brightWhite: '#222222'
    }
  }
}

export function ansiDe(palette: TermPalette, dark: boolean): Ansi | null {
  if (palette === 'sloth') return null
  return dark ? PALETAS_ANSI[palette].dark : PALETAS_ANSI[palette].light
}
