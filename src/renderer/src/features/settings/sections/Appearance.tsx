import type { CSSProperties } from 'react'
import { useSettings } from '../store'
import {
  ACCENTS,
  DENSITIES,
  LIST_WIDTH,
  UI_CHIPS,
  UI_CONTRASTS,
  UI_CORNERS,
  UI_FACES,
  UI_FONT,
  UI_INTENSITIES,
  type AccentChoice,
  type Density,
  type ThemeChoice,
  type UiChips,
  type UiContrast,
  type UiCorners,
  type UiFace,
  type UiIntensity
} from '../../../../../shared/settings-model'
import { Group, Row, Slider, ToggleRow, useSave } from '../ui'
import { Segmented } from '../../../ui'

const TAMANOS = Array.from({ length: UI_FONT.max - UI_FONT.min + 1 }, (_, i) => UI_FONT.min + i)

/* ---------- Apariencia ---------- */

const TH: { id: ThemeChoice; name: string; bg: string; line: string }[] = [
  { id: 'oscuro', name: 'Oscuro', bg: '#0c0e13', line: '#2a2f3b' },
  { id: 'noche', name: 'Más oscuro', bg: '#050608', line: '#1f232c' },
  { id: 'claro', name: 'Claro', bg: '#f6f6f4', line: '#e2e2dd' },
  { id: 'sistema', name: 'Según Windows', bg: 'linear-gradient(135deg, #0c0e13 50%, #f6f6f4 50%)', line: '#3a4152' }
]

const ACCENT_HEX: Record<AccentChoice, { name: string; css: string }> = {
  cielo: { name: 'Cielo', css: 'var(--tpl-cielo)' },
  hoja: { name: 'Hoja', css: 'var(--tpl-hoja)' },
  lila: { name: 'Lila', css: 'var(--tpl-lila)' },
  ambar: { name: 'Ámbar', css: 'var(--tpl-ambar)' },
  hielo: { name: 'Hielo (marca)', css: '#9FEAF9' },
  indigo: { name: 'Índigo', css: '#a5b4fc' },
  fucsia: { name: 'Fucsia', css: '#e59cf5' },
  rosa: { name: 'Rosa', css: '#f59ac6' },
  coral: { name: 'Coral', css: '#ff9191' },
  naranja: { name: 'Naranja', css: '#ffa46b' },
  lima: { name: 'Lima', css: '#c9e265' },
  turquesa: { name: 'Turquesa', css: '#4fd8d0' }
}

const INTENSITY_LABEL: Record<UiIntensity, string> = { suave: 'Suave', normal: 'Normal', fuerte: 'Fuerte' }
const CONTRAST_LABEL: Record<UiContrast, string> = { normal: 'Normal', alto: 'Alto' }
const CORNERS_LABEL: Record<UiCorners, string> = { cuadradas: 'Cuadradas', suaves: 'Suaves', redondas: 'Redondas' }
const FACE_LABEL: Record<UiFace, string> = { inter: 'Inter', sistema: 'Del sistema', mono: 'JetBrains Mono' }
const CHIPS_LABEL: Record<UiChips, string> = { texto: 'Con texto', numeros: 'Solo números' }

/** Usa las mismas variables que la app, así cada ajuste se ve acá sin repetir sus valores. */
function VistaPrevia({ compacta }: { compacta: boolean }): React.JSX.Element {
  return (
    <div className={`f-set-previa ${compacta ? 'compacta' : ''}`} role="img" aria-label="Vista previa de la interfaz">
      <div className="f-set-previa-linea">
        <span className="f-set-previa-boton">Botón de ejemplo</span>
        <span>Así se ve el texto con este tamaño.</span>
        <span className="f-set-previa-tag">Etiqueta</span>
      </div>
      <div className="f-set-previa-lista">
        <div>
          <span>Mi proyecto</span>
          <span className="trabajando">Trabajando</span>
        </div>
        <div>
          <span>Sloth</span>
          <span className="espera">Te necesita</span>
        </div>
      </div>
    </div>
  )
}

export function AppearanceSection(): React.JSX.Element {
  const p = useSettings()
  const s = p.settings
  const save = useSave()
  const ui = s.ui
  return (
    <>
      <VistaPrevia compacta={s.density === 'compacta'} />
      <section className="f-set-group" aria-labelledby="a-te">
        <h2 id="a-te" className="f-set-group-h">
          Tema
        </h2>
        <Row title="Tema" hint={`Oscuro es el principal. «Según Windows» sigue al sistema (ahora: ${p.dark ? 'oscuro' : 'claro'}).`}>
          <div className="f-set-themes" role="radiogroup" aria-labelledby="a-te">
            {TH.map((t) => {
              const on = s.theme === t.id
              return (
                <button key={t.id} type="button" role="radio" aria-checked={on} className={`f-set-theme ${on ? 'on' : ''}`} onClick={() => save({ theme: t.id })}>
                  <span className="f-set-pv" style={{ background: t.bg }}>
                    <span className="f-set-pv-main">
                      <i style={{ background: 'var(--accent)', width: '60%' }} />
                      <i style={{ background: t.line, width: '80%' }} />
                      <i style={{ background: t.line, width: '50%' }} />
                    </span>
                  </span>
                  <span className="f-set-theme-name">{t.name}</span>
                </button>
              )
            })}
          </div>
        </Row>
      </section>

      <Group id="g-ac" title="Color">
        <Row title="Color de acento" hint="Se usa en botones, foco y selección.">
          <div className="f-set-accents" role="radiogroup" aria-label="Color de acento">
            {ACCENTS.map((a) => {
              const on = s.accent === a
              return <button key={a} type="button" role="radio" aria-checked={on} aria-label={ACCENT_HEX[a].name} title={ACCENT_HEX[a].name} className={`f-set-accent ${on ? 'on' : ''}`} style={{ '--sw': ACCENT_HEX[a].css } as CSSProperties} onClick={() => save({ accent: a })} />
            })}
          </div>
        </Row>
        <Row title="Intensidad del acento" hint="Qué tan fuerte se ven los fondos con color.">
          <Segmented<UiIntensity> aria-label="Intensidad del acento" value={ui.intensity} options={UI_INTENSITIES.map((v) => ({ value: v, label: INTENSITY_LABEL[v] }))} onChange={(intensity) => save({ ui: { intensity } })} />
        </Row>
        <Row title="Contraste" hint="Bordes y textos más marcados.">
          <Segmented<UiContrast> aria-label="Contraste" value={ui.contrast} options={UI_CONTRASTS.map((v) => ({ value: v, label: CONTRAST_LABEL[v] }))} onChange={(contrast) => save({ ui: { contrast } })} />
        </Row>
      </Group>

      <Group id="g-de" title="Densidad y tamaño">
        <Row title="Densidad de las listas" hint="Cuánto aire hay entre filas.">
          <Segmented<Density>
            aria-label="Densidad"
            value={s.density}
            options={DENSITIES.map((d) => ({ value: d, label: d === 'cómoda' ? 'Cómoda' : 'Compacta' })).reverse()}
            onChange={(density) => save({ density })}
          />
        </Row>
        {/* Botones y no un deslizador: el zoom cambia el tamaño del control mientras se arrastra y el puntero queda
            en otro valor. Con «manual», las flechas solo mueven el foco y el zoom se aplica con Enter o clic. */}
        <Row title="Tamaño de la interfaz" hint="Agranda o achica todo: letras, botones y paneles. 100 % es el tamaño de siempre.">
          <Segmented<string>
            aria-label="Tamaño de la interfaz"
            size="sm"
            activacion="manual"
            value={String(s.uiFontSize)}
            options={TAMANOS.map((px) => ({ value: String(px), label: `${Math.round((px / 13) * 100)} %` }))}
            onChange={(v) => save({ uiFontSize: Number(v) })}
          />
        </Row>
        <Row title="Fuente de la interfaz">
          <Segmented<UiFace> aria-label="Fuente de la interfaz" value={ui.uiFont} options={UI_FACES.map((v) => ({ value: v, label: FACE_LABEL[v] }))} onChange={(uiFont) => save({ ui: { uiFont } })} />
        </Row>
        <Row title="Esquinas" hint="Qué tan redondeados son botones y tarjetas.">
          <Segmented<UiCorners> aria-label="Esquinas" value={ui.corners} options={UI_CORNERS.map((v) => ({ value: v, label: CORNERS_LABEL[v] }))} onChange={(corners) => save({ ui: { corners } })} />
        </Row>
      </Group>

      <Group id="g-pan" title="Paneles y barras">
        <Row title={<label htmlFor="f-set-listw">Ancho de la lista de espacios</label>}>
          <Slider
            id="f-set-listw"
            label="Ancho de la lista de espacios"
            value={ui.listWidth}
            min={LIST_WIDTH.min}
            max={LIST_WIDTH.max}
            step={LIST_WIDTH.step}
            format={(v) => `${v} px`}
            onChange={(listWidth) => save({ ui: { listWidth } })}
          />
        </Row>
        <ToggleRow title="Nombres bajo los íconos de la columna lateral" hint="Apagado deja solo los íconos." checked={ui.labels} onChange={(labels) => save({ ui: { labels } })} />
        <ToggleRow title="Perezoso de fondo en la lista de espacios" checked={ui.watermark} onChange={(watermark) => save({ ui: { watermark } })} />
        <Row title="Estados de la barra superior" hint="«Solo números» ahorra lugar en ventanas angostas.">
          <Segmented<UiChips> aria-label="Estados de la barra superior" value={ui.chips} options={UI_CHIPS.map((v) => ({ value: v, label: CHIPS_LABEL[v] }))} onChange={(chips) => save({ ui: { chips } })} />
        </Row>
        <ToggleRow title="Mostrar la rama en el encabezado de cada sesión" checked={ui.branch} onChange={(branch) => save({ ui: { branch } })} />
      </Group>

      <Group id="g-mov" title="Movimiento">
        <ToggleRow title="Reducir animaciones" hint="Quita transiciones y animaciones; solo siguen girando los indicadores de carga." checked={ui.reduceMotion} onChange={(reduceMotion) => save({ ui: { reduceMotion } })} />
        <ToggleRow title="Animar el ícono de «Trabajando»" checked={ui.workingAnim} onChange={(workingAnim) => save({ ui: { workingAnim } })} />
      </Group>

      <Group id="g-lite" title="Rendimiento">
        <ToggleRow
          title="Modo liviano"
          hint="Para PCs con pocos recursos: menos efectos y menos trabajo en segundo plano."
          checked={s.lightMode}
          onChange={(lightMode) => save({ lightMode })}
        />
      </Group>
    </>
  )
}
