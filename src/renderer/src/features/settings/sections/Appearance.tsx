import { useSettings } from '../store'
import { ACCENTS, DENSITIES, UI_FONT, type AccentChoice, type Density, type ThemeChoice } from '../../../../../shared/settings-model'
import { Group, Row, ToggleRow, useSave, SectionHint } from '../ui'
import { Segmented } from '../../../ui'

const TAMANOS = Array.from({ length: UI_FONT.max - UI_FONT.min + 1 }, (_, i) => UI_FONT.min + i)

/* ---------- Apariencia ---------- */

const TH: { id: ThemeChoice; name: string; bg: string; side: string; line: string }[] = [
  { id: 'oscuro', name: 'Oscuro', bg: '#0c0e13', side: '#111319', line: '#2a2f3b' },
  { id: 'noche', name: 'Más oscuro', bg: '#050608', side: '#0a0b0e', line: '#1f232c' },
  { id: 'claro', name: 'Claro', bg: '#f6f6f4', side: '#ededea', line: '#e2e2dd' },
  { id: 'sistema', name: 'Según Windows', bg: 'linear-gradient(135deg, #0c0e13 50%, #f6f6f4 50%)', side: '#1a1d26', line: '#3a4152' }
]

const ACCENT_HEX: Record<AccentChoice, { name: string; css: string }> = {
  cielo: { name: 'Cielo', css: 'var(--tpl-cielo)' },
  hoja: { name: 'Hoja', css: 'var(--tpl-hoja)' },
  lila: { name: 'Lila', css: 'var(--tpl-lila)' },
  ambar: { name: 'Ámbar', css: 'var(--tpl-ambar)' }
}

export function AppearanceSection(): React.JSX.Element {
  const p = useSettings()
  const s = p.settings
  const save = useSave()
  return (
    <>
      <section className="f-set-group" aria-labelledby="a-te">
        <h2 id="a-te" className="f-set-group-h">
          Tema
        </h2>
        <div className="f-set-themes" role="radiogroup" aria-labelledby="a-te">
          {TH.map((t) => {
            const on = s.theme === t.id
            return (
              <button key={t.id} type="button" role="radio" aria-checked={on} className={`f-set-theme ${on ? 'on' : ''}`} onClick={() => save({ theme: t.id })}>
                <span className="f-set-pv" style={{ background: t.bg }}>
                  <span className="f-set-pv-side" style={{ background: t.side }} />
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
        <SectionHint>Oscuro es el principal. «Según Windows» sigue al sistema (ahora: {p.dark ? 'oscuro' : 'claro'}).</SectionHint>
      </section>

      <Group id="g-ac" title="Color">
        <div className="f-set-accents" role="radiogroup" aria-label="Color de acento">
          {ACCENTS.map((a) => {
            const on = s.accent === a
            return (
              <button key={a} type="button" role="radio" aria-checked={on} className={`f-set-accent ${on ? 'on' : ''}`} onClick={() => save({ accent: a })}>
                <span className="f-set-accent-dot" style={{ background: on ? 'var(--accent)' : ACCENT_HEX[a].css, boxShadow: on ? '0 0 0 2px var(--raised), 0 0 0 4px var(--accent)' : undefined }} aria-hidden="true" />
                {ACCENT_HEX[a].name}
              </button>
            )
          })}
        </div>
        <SectionHint>Color de acento: se usa en botones, foco y selección.</SectionHint>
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
