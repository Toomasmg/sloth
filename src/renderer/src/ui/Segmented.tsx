import { useRef, type KeyboardEvent, type ReactNode } from 'react'
import { teclaEnGrupo, type Activacion } from './nav'
import './ui.css'

export interface SegmentedOption<T extends string> {
  value: T
  label: ReactNode
  icon?: ReactNode
  disabled?: boolean
  /** Nombre accesible cuando `label` es solo un ícono. */
  ariaLabel?: string
}

export interface SegmentedProps<T extends string> {
  options: SegmentedOption<T>[]
  value: T
  onChange: (value: T) => void
  'aria-label': string
  size?: 'sm' | 'md'
  disabled?: boolean
  /** Con `manual` las flechas solo mueven el foco; la opción se aplica con Enter, Espacio o clic. */
  activacion?: Activacion
  /** Como `disabled` pero sin perder el foco: marca el grupo aria-disabled y no cambia nada. */
  bloqueado?: boolean
}

export function Segmented<T extends string>({ options, value, onChange, size = 'md', disabled, activacion = 'auto', bloqueado, ...rest }: SegmentedProps<T>): React.JSX.Element {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const current = options.findIndex((o) => o.value === value)

  const onKeyDown = (e: KeyboardEvent): void => {
    const t = teclaEnGrupo(e.key, options.length, current, activacion, (k) => !!options[k].disabled)
    if (!t) return
    e.preventDefault()
    if (t.activar && !bloqueado) onChange(options[t.foco].value)
    refs.current[t.foco]?.focus()
  }

  return (
    <div role="radiogroup" aria-label={rest['aria-label']} className={`ui-seg ui-seg--${size}`} onKeyDown={onKeyDown}>
      {options.map((o, i) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el
            }}
            type="button"
            role="radio"
            aria-checked={on}
            aria-disabled={bloqueado || undefined}
            aria-label={o.ariaLabel}
            tabIndex={on || (current < 0 && i === 0) ? 0 : -1}
            disabled={disabled || o.disabled}
            className={`ui-seg-item${on ? ' is-on' : ''}`}
            onClick={() => {
              if (!bloqueado) onChange(o.value)
            }}
          >
            {o.icon}
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
