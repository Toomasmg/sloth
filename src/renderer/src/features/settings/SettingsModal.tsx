import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AddAccountIcon, SearchIcon } from '../../icons/SlothIcons'
import { useUi } from '../host'
import { Button } from '../../ui'
import { View } from '../../ui/View'
import type { SectionId, SettingsTab } from './bus'
import { NAV, navOf, normalizeTab, searchSettings } from './search'
import { updateSettings, type SettingsPatch } from './store'
import { SaveContext, errText, type SaveFn } from './ui'
import { AboutSection, AccountsSection, AppearanceSection, BackupSection, GeneralSection, NotificationsSection, ShortcutsSection, TeamSection, TemplatesSection, TerminalSection, TicketsSection, UpdatesSection, RendimientoSection } from './sections'
import { PerfilesSection } from '../perfiles/PerfilesSection'

interface Toast {
  text: string
  err: boolean
}

/**
 * Configuración: Vista con barra lateral de secciones y buscador. Cada cambio se guarda solo y
 * muestra «Guardado». Esc, el foco y Tab los maneja la Vista.
 */
export function SettingsModal({ initialTab, onClose }: { initialTab: SettingsTab; onClose(): void }): React.JSX.Element {
  const ui = useUi()
  const [sec, setSec] = useState<SectionId>(() => normalizeTab(initialTab))
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => setSec(normalizeTab(initialTab)), [initialTab])
  useEffect(() => () => clearTimeout(timer.current), [])

  const [version, setVersion] = useState('')
  useEffect(() => {
    ui.invoke<{ current: string }>('feat:updater:status').then((s) => setVersion(s.current), () => undefined)
  }, [ui.invoke])

  const flash = useCallback((text: string, err = false) => {
    setToast({ text, err })
    clearTimeout(timer.current)
    // Un error no se va solo: quien miraba para otro lado se perdería qué falló.
    if (!err) timer.current = setTimeout(() => setToast(null), 2000)
  }, [])

  const run: SaveFn = useCallback(
    (what: SettingsPatch | (() => Promise<unknown>)) => {
      const p = typeof what === 'function' ? what() : updateSettings(what)
      p.then(() => flash('Guardado'), (e) => flash(errText(e), true))
    },
    [flash]
  )

  // Foco al entrar: el título de la sección (sin recuadro de foco, y no el buscador ni «Volver»).
  useEffect(() => {
    dialogRef.current?.querySelector<HTMLElement>('#f-set-title')?.focus()
  }, [])

  const results = useMemo(() => searchSettings(q), [q])
  const searching = q.trim().length > 0
  const sinResultados = searching && results.length === 0
  const pendingLogins = ui.accounts.filter((a) => !ui.statuses[a.id]?.loggedIn).length
  const meta = navOf(sec)

  const pick = (id: SectionId): void => {
    setSec(id)
    setQ('')
    setAdding(false)
  }

  return (
    <View
      labelId="f-set-view-title"
      title={
        <>
          Ajustes
          {version && (
            <span className="f-set-version" aria-hidden="true">
              Sloth {version}
            </span>
          )}
        </>
      }
      onClose={onClose}
      actions={
        <label className="f-set-search">
          <SearchIcon size={14} />
          <input type="search" value={q} placeholder="Buscar un ajuste" aria-label="Buscar un ajuste" onChange={(e) => setQ(e.target.value)} />
        </label>
      }
      flush
      className="f-set-view"
    >
      <div className="f-set-page" ref={dialogRef}>
        <nav className="f-set-nav" aria-label="Secciones de configuración">
          {searching ? (
            <div className="f-set-results">
              <div className="f-set-results-h" role="status">
                {results.length ? `${results.length} ajustes encontrados` : 'Ningún ajuste coincide'}
              </div>
              {!results.length && (
                <div className="f-set-empty">
                  <p className="f-set-hint">Probá con otra palabra, por ejemplo «tema», «fuente» o «atajos».</p>
                  <Button look="classic" size="sm" onClick={() => setQ('')}>
                    Limpiar búsqueda
                  </Button>
                </div>
              )}
              {results.map((r) => (
                <button key={`${r.section}-${r.title}`} type="button" className="f-set-result" onClick={() => pick(r.section)}>
                  <span>{r.title}</span>
                  <span className="f-set-hint">{navOf(r.section).name}</span>
                </button>
              ))}
            </div>
          ) : (
            <ul className="f-set-list">
              {NAV.map((s) => {
                const on = s.id === sec
                return (
                  <li key={s.id}>
                    <button type="button" className={`f-set-item ${on ? 'on' : ''}`} aria-current={on ? 'page' : undefined} onClick={() => pick(s.id)}>
                      <span className="f-set-item-name">{s.name}</span>
                      {s.id === 'cuentas' && pendingLogins > 0 && <span className="f-set-badge">{pendingLogins}</span>}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </nav>

        <div className="f-set-main">
          {sinResultados ? (
            <div className="f-set-col">
              <div className="f-set-empty f-set-empty-main">
                <h1 id="f-set-title" tabIndex={-1}>
                  Sin resultados
                </h1>
                <p className="f-set-hint">Ningún ajuste coincide con «{q.trim()}».</p>
              </div>
            </div>
          ) : (
          <div className="f-set-col">
            <header className="f-set-head">
              <div className="f-set-head-text">
                <h1 id="f-set-title" tabIndex={-1}>
                  {meta.name}
                </h1>
                <p>{meta.sub}</p>
              </div>
              {sec === 'cuentas' && (
                <Button look="classic" size="sm" variant="primary" className="f-set-add" aria-expanded={adding} onClick={() => setAdding((v) => !v)}>
                  <AddAccountIcon size={14} /> Agregar cuenta
                </Button>
              )}
            </header>
            <SaveContext.Provider value={run}>
              <div className="f-set-body" role="region" aria-label={meta.name}>
                {sec === 'general' && <GeneralSection />}
                {sec === 'cuentas' && <AccountsSection onClose={onClose} adding={adding} setAdding={setAdding} />}
                {sec === 'perfiles' && <PerfilesSection />}
                {sec === 'apariencia' && <AppearanceSection />}
                {sec === 'terminal' && <TerminalSection />}
                {sec === 'rendimiento' && <RendimientoSection />}
                {sec === 'atajos' && <ShortcutsSection />}
                {sec === 'notif' && <NotificationsSection onClose={onClose} />}
                {sec === 'tickets' && <TicketsSection onClose={onClose} />}
                {sec === 'equipo' && (
                  <>
                    <TemplatesSection />
                    <TeamSection onClose={onClose} />
                  </>
                )}
                {sec === 'updates' && <UpdatesSection onClose={onClose} />}
                {sec === 'backup' && <BackupSection onClose={onClose} />}
                {sec === 'about' && <AboutSection onClose={onClose} />}
              </div>
            </SaveContext.Provider>
          </div>
          )}
        </div>

        {toast && (
          <div role={toast.err ? 'alert' : 'status'} aria-live="polite" className={`f-set-toast ${toast.err ? 'err' : ''}`}>
            {!toast.err && <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" className="f-set-toast-ok" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>}
            {toast.text}
            {toast.err && (
              <button type="button" className="f-set-toast-x" aria-label="Cerrar aviso" onClick={() => setToast(null)}>
                ×
              </button>
            )}
          </div>
        )}
      </div>
    </View>
  )
}
