import { useMemo, useState } from 'react'
import { fuenteInstalada, hayFuenteNerd, termFontStack, useSettings } from '../store'
import { ansiDe } from '../apariencia'
import { LINE_HEIGHT, MAX_FUENTE_PROPIA, SCROLLBACK, SHELLS, TERM_FONTS, TERM_FONT, TERM_PALETTES, type CursorShape, type ShellChoice, type TermFont, type TermPalette } from '../../../../../shared/settings-model'
import { Group, Row, Slider, ToggleRow, useSave } from '../ui'
import { Segmented } from '../../../ui'

const CURSOR_LABEL: Record<CursorShape, string> = { bloque: 'Bloque', barra: 'Barra', subrayado: 'Subrayado' }
const CURSOR_ORDER: CursorShape[] = ['barra', 'bloque', 'subrayado']
const SHELL_LABEL: Record<ShellChoice, string> = { 'PowerShell 7': 'PowerShell 7', 'Windows PowerShell': 'Win PowerShell', 'Git Bash': 'Git Bash', 'Símbolo del sistema': 'CMD' }
const PALETTE_LABEL: Record<TermPalette, string> = { sloth: 'Sloth', clasica: 'Clásica', contraste: 'Alto contraste' }

export function TerminalSection(): React.JSX.Element {
  const p = useSettings()
  const t = p.settings.terminal
  const conNerd = useMemo(() => hayFuenteNerd(), [])
  const save = useSave()
  const th = termTheme(p, t.palette)
  const cursor =
    t.cursorStyle === 'bloque'
      ? { w: '0.6em', h: '1.15em' }
      : t.cursorStyle === 'barra'
        ? { w: '2px', h: '1.15em' }
        : { w: '0.6em', h: '2px' }
  return (
    <>
      {p.settings.lightMode ? (
        <p className="f-set-hint">La vista previa de la terminal está apagada en el modo liviano.</p>
      ) : (
      <pre
        className="f-set-term"
        aria-label="Vista previa de la terminal"
        style={{ fontFamily: termFontStack(t.fontFamily, t.fuentePropia), fontSize: `${t.fontSize}px`, lineHeight: t.lineHeight, background: th.background, color: th.foreground }}
      >
        <span style={{ color: th.green }}>●</span> Voy a correr la suite de tests.{'\n'}
        <span style={{ color: th.brightBlack }}>⎿ Esperando tu permiso…</span>{'\n'}
        <span style={{ color: th.blue }}>❯</span> npm test{' '}
        <span
          className={`f-set-cursor ${t.cursorBlink ? 'blink' : ''}`}
          style={{ display: 'inline-block', verticalAlign: 'text-bottom', width: cursor.w, height: cursor.h, background: th.cursor }}
          aria-hidden="true"
        />
      </pre>
      )}
      <Group id="g-term" title="Texto y cursor">
        <Row
          title="Fuente"
          hint={
            conNerd
              ? undefined
              : 'Si el prompt muestra recuadros en lugar de íconos, instalá una fuente Nerd (por ejemplo «Symbols Nerd Font Mono») en Windows: Sloth la usa sola.'
          }
        >
          <Segmented<TermFont> aria-label="Fuente" size="sm" value={t.fontFamily} options={TERM_FONTS.map((f) => ({ value: f, label: f }))} onChange={(fontFamily) => save({ terminal: { fontFamily } })} />
        </Row>
        <Row title={<label htmlFor="f-set-tsize">Tamaño de letra</label>}>
          <Slider id="f-set-tsize" label="Tamaño de letra de la terminal" value={t.fontSize} min={TERM_FONT.min} max={TERM_FONT.max} format={(v) => `${String(v).replace('.', ',')} px`} onChange={(fontSize) => save({ terminal: { fontSize } })} />
        </Row>
        <Row title={<label htmlFor="f-set-tline">Altura de línea</label>} hint="Con más de 1, los recuadros de Claude se ven con cortes.">
          <Slider
            id="f-set-tline"
            label="Altura de línea"
            value={t.lineHeight}
            min={LINE_HEIGHT.min}
            max={LINE_HEIGHT.max}
            step={LINE_HEIGHT.step}
            format={(v) => v.toFixed(2).replace('.', ',')}
            onChange={(v) => save({ terminal: { lineHeight: Math.round(v * 100) / 100 } })}
          />
        </Row>
        <Row title="Forma del cursor">
          <Segmented<CursorShape> aria-label="Forma del cursor" value={t.cursorStyle} options={CURSOR_ORDER.map((c) => ({ value: c, label: CURSOR_LABEL[c] }))} onChange={(cursorStyle) => save({ terminal: { cursorStyle } })} />
        </Row>
        <ToggleRow title="Cursor que parpadea" checked={t.cursorBlink} onChange={(cursorBlink) => save({ terminal: { cursorBlink } })} />
      </Group>
      <Group id="g-shell" title="Shell e historial">
        <Row title="Shell" hint="Se aplica a los espacios nuevos.">
          <Segmented<ShellChoice> aria-label="Shell" size="sm" value={t.shell} options={SHELLS.map((x) => ({ value: x, label: SHELL_LABEL[x] }))} onChange={(shell) => save({ terminal: { shell } })} />
        </Row>
        <Row title={<label htmlFor="f-set-tscroll">Historial</label>} hint="Líneas que se guardan para subir con la rueda. Más líneas, más memoria.">
          <Slider
            id="f-set-tscroll"
            label="Líneas de historial de la terminal"
            value={t.scrollback}
            min={SCROLLBACK.min}
            max={SCROLLBACK.max}
            step={SCROLLBACK.step}
            format={(v) => `${v.toLocaleString('es-AR')} líneas`}
            onChange={(scrollback) => save({ terminal: { scrollback } })}
          />
        </Row>
      </Group>
      <Group id="g-mas" title="Más">
        <Row title="Paleta de colores de la terminal">
          <Segmented<TermPalette> aria-label="Paleta de colores de la terminal" value={t.palette} options={TERM_PALETTES.map((x) => ({ value: x, label: PALETTE_LABEL[x] }))} onChange={(palette) => save({ terminal: { palette } })} />
        </Row>
        <ToggleRow title="Copiar al seleccionar" hint="Al soltar el mouse con texto seleccionado, se copia solo." checked={t.copyOnSelect} onChange={(copyOnSelect) => save({ terminal: { copyOnSelect } })} />
        <FuentePropiaRow value={t.fuentePropia} onCommit={(fuentePropia) => save({ terminal: { fuentePropia } })} />
        <ToggleRow
          title="Dictado más preciso"
          hint="Usa un modelo más grande: se equivoca mucho menos, pero tarda bastante más en transcribir. La primera vez baja 574 MB."
          checked={t.dictadoPreciso}
          onChange={(dictadoPreciso) => save({ terminal: { dictadoPreciso } })}
        />
      </Group>
    </>
  )
}

/** Colores de xterm para la vista previa: los mismos que usa la terminal real. */
function termTheme(p: ReturnType<typeof useSettings>, palette: TermPalette): { background: string; foreground: string; cursor: string; blue: string; green: string; brightBlack: string } {
  const dark = p.dark
  const base = { background: 'var(--term-bg)', foreground: 'var(--term-fg)', cursor: 'var(--accent)', blue: 'var(--accent)', ...(dark ? { green: '#5fd4a6', brightBlack: '#6f7480' } : { green: '#1a7f57', brightBlack: '#6b7280' }) }
  const ansi = ansiDe(palette, dark)
  return ansi ? { ...base, blue: ansi.blue ?? base.blue, green: ansi.green ?? base.green, brightBlack: ansi.brightBlack ?? base.brightBlack } : base
}

/** Una fuente instalada en Windows, por nombre, que va antes de la elegida arriba. Se guarda al salir del campo o al Enter. */
function FuentePropiaRow({ value, onCommit }: { value: string; onCommit(fuente: string): void }): React.JSX.Element {
  const [draft, setDraft] = useState(value)
  const [error, setError] = useState(false)
  const commit = (): void => {
    const t = draft.trim()
    const ok = /^[\p{L}\p{N} ._-]*$/u.test(t)
    setError(!ok)
    if (ok && t !== value) onCommit(t)
  }
  const falta = useMemo(() => value !== '' && !fuenteInstalada(value), [value])
  const hint = error
    ? 'Solo letras, números, espacios, guiones y puntos.'
    : falta
      ? `«${value}» no está instalada en Windows: la terminal usa la fuente de arriba.`
      : 'Una fuente instalada en Windows, por ejemplo «Monocraft». Vacío: la de arriba.'
  return (
    <Row title={<label htmlFor="f-set-tfont-propia">Fuente propia</label>} hint={hint}>
      <input
        id="f-set-tfont-propia"
        className="f-set-input"
        value={draft}
        maxLength={MAX_FUENTE_PROPIA}
        placeholder="Ninguna"
        spellCheck={false}
        aria-invalid={error || falta}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            commit()
          }
        }}
      />
    </Row>
  )
}
