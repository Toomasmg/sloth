import { useState, type ReactNode } from 'react'
import { WarningIcon } from '../icons/SlothIcons'
import { Button } from './Button'
import './ui.css'

export interface ErrorStateProps {
  title: string
  /** La causa en una línea, en lenguaje de persona. */
  cause?: ReactNode
  /** Texto técnico completo; si viene, aparece «Ver el detalle». */
  detail?: string
  onRetry?: () => void
  retrying?: boolean
  size?: 'sm' | 'md' | 'lg'
  as?: 'h2' | 'h3' | 'p'
}

export function ErrorState({ title, cause, detail, onRetry, retrying, size = 'lg', as: Heading = 'h2' }: ErrorStateProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <div className={`ui-empty ui-empty--${size} ui-error`} role="alert">
      <span className="ui-error-icon" aria-hidden="true">
        <WarningIcon size={28} />
      </span>
      <Heading className="ui-empty-title">{title}</Heading>
      {cause && <p className="ui-empty-desc">{cause}</p>}
      {(onRetry || detail) && (
        <div className="ui-empty-action ui-error-actions">
          {onRetry && (
            <Button variant="secondary" onClick={onRetry} disabled={retrying}>
              Reintentar
            </Button>
          )}
          {detail && (
            <Button variant="ghost" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
              {open ? 'Ocultar el detalle' : 'Ver el detalle'}
            </Button>
          )}
        </div>
      )}
      {detail && open && <pre className="ui-error-detail">{detail}</pre>}
    </div>
  )
}
