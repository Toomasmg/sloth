import { useEffect, useRef, useState } from 'react'
import { SHORTCUT_ACTIONS, bindingOf, comboFromEvent, findConflict, keyTokenOf, setShortcutCapture, type ShortcutAction } from '../../../shortcuts'
import { useSettings } from '../store'
import { type ShortcutId } from '../../../../../shared/settings-model'
import { Group, useSave } from '../ui'
import { Button } from '../../../ui'
import { visibles } from './atajos-lista'

export function ShortcutsSection(): React.JSX.Element {
  const p = useSettings()
  const save = useSave()
  const [cap, setCap] = useState<ShortcutId | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const custom = p.settings.shortcuts
  const customRef = useRef(custom)
  customRef.current = custom

  // Mientras se graba: captura en window (antes que nadie) para que la combinación no dispare su función.
  useEffect(() => {
    if (!cap) return
    setShortcutCapture(true)
    const onKey = (e: KeyboardEvent): void => {
      e.preventDefault()
      e.stopPropagation()
      e.stopImmediatePropagation()
      if (e.key === 'Escape') {
        setCap(null)
        setMsg(null)
        return
      }
      const combo = comboFromEvent(e)
      if (!combo) {
        if (keyTokenOf(e) && !e.ctrlKey && !e.altKey) setMsg('Usá Ctrl o Alt en la combinación (o una tecla F sola).')
        return
      }
      const conflict = findConflict(cap, combo, customRef.current)
      if (conflict) {
        setMsg(`${combo} ya lo usa «${conflict}». Elegí otra.`)
        return
      }
      setCap(null)
      setMsg(null)
      save({ shortcuts: { [cap]: combo } })
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      setShortcutCapture(false)
      window.removeEventListener('keydown', onKey, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cap])

  return (
    <>
      <Group id="g-atajos">
        {visibles(SHORTCUT_ACTIONS).map((a: ShortcutAction) => {
          const isCap = cap === a.id
          const changed = !a.fixed && custom[a.id] !== undefined
          const combo = bindingOf(a.id, custom)
          return (
            <div key={a.id} className="f-set-row">
              <span className="f-set-row-text">
                <span className="f-set-row-title">{a.name}</span>
                {!a.fixed && <span className="f-set-hint">{isCap ? 'Presioná la combinación de teclas que querés usar.' : `Ahora: ${combo}`}</span>}
                {isCap && (
                  <span className="f-set-escuchando" role="status">
                    Escuchando…
                  </span>
                )}
              </span>
              <div className="f-set-row-ctl">
                {a.fixed ? (
                  <span className="f-set-hint">{combo} · fijo</span>
                ) : (
                  <>
                    {changed && (
                      <Button variant="ghost" size="sm" onClick={() => save({ shortcuts: { [a.id]: null } })}>
                        Restaurar
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={`${isCap ? 'Cancelar el cambio del' : 'Cambiar el'} atajo de ${a.name}`}
                      onClick={() => {
                        setMsg(null)
                        setCap(isCap ? null : a.id)
                      }}
                      onBlur={() => {
                        if (isCap) {
                          setCap(null)
                          setMsg(null)
                        }
                      }}
                    >
                      {isCap ? 'Cancelar' : 'Cambiar'}
                    </Button>
                  </>
                )}
              </div>
            </div>
          )
        })}
      </Group>
      {msg && (
        <p role="alert" className="form-error">
          {msg}
        </p>
      )}
    </>
  )
}
