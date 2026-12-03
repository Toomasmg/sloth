import { useCallback, useEffect, useRef, useState } from 'react'
import { AddAccountIcon } from '../../icons/SlothIcons'
import { useUi } from '../host'
import { Button } from '../../ui'
import { View } from '../../ui/View'
import { onOpenSettings, type SectionId, type SettingsTab } from './bus'
import { NAV, navOf, normalizeTab } from './search'
import { updateSettings, type SettingsPatch } from './store'
import { SaveContext, errText, type SaveFn } from './ui'
import { AboutSection, AccountsSection, AppearanceSection, BackupSection, GeneralSection, NotificationsSection, ShortcutsSection, TeamSection, TemplatesSection, TerminalSection, TicketsSection, UpdatesSection, RendimientoSection } from './sections'
import { PerfilesSection } from '../perfiles/PerfilesSection'

interface Toast {
  text: string
  err: boolean
}

/**
 * Configuración: Vista con barra lateral de secciones; se busca desde la barra superior. Cada cambio se guarda solo y
 * muestra «Guardado». Esc, el foco y Tab los maneja la Vista.
 */
export function SettingsModal({ initialTab, onClose }: { initialTab: SettingsTab; onClose(): void }): React.JSX.Element {
  const ui = useUi()
  const [sec, setSec] = useState<SectionId>(() => normalizeTab(initialTab))
  const [adding, setAdding] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const dialogRef = useRef<HTMLDivElement>(null)

  useEffect(() => setSec(normalizeTab(initialTab)), [initialTab])
  // Ya abierta, pedir de nuevo la misma sección no cambia `initialTab`: se escucha el pedido.
  useEffect(
    () =>
      onOpenSettings((t) => {
        if (!t) return
        setSec(normalizeTab(t))
        setAdding(false)
      }),
    []
  )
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

  // Foco al entrar: el título de la sección (sin recuadro de foco, y no «Volver»).
  useEffect(() => {
    dialogRef.current?.querySelector<HTMLElement>('#f-set-title')?.focus()
  }, [])

  const pendingLogins = ui.accounts.filter((a) => !ui.statuses[a.id]?.loggedIn).length
  const meta = navOf(sec)

  const pick = (id: SectionId): void => {
    setSec(id)
    setAdding(false)
  }

  return (
    <View
      labelId="f-set-view-title"
      title="Ajustes"
      onClose={onClose}
      flush
      className="f-set-view"
    >
      <div className="f-set-page" ref={dialogRef}>
        <nav className="f-set-nav" aria-label="Secciones de configuración">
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
          {version && (
            <button type="button" className="f-set-version" onClick={() => pick('about')} aria-label={`Sloth ${version}: ver Acerca de`}>
              Sloth {version}
            </button>
          )}
        </nav>

        <div className="f-set-main">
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
