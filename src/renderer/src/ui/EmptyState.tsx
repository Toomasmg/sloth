import type { ReactNode } from 'react'
import slothHero from '../assets/sloth-hero.webp'
import './ui.css'

export interface EmptyStateProps {
  icon?: ReactNode
  /** El perezoso del arte de marca, para vacíos grandes que no llevan ícono. */
  art?: boolean
  /** Sin título, queda solo la descripción atenuada (un vacío que no merece encabezado). */
  title?: string
  /** Una frase: qué pasa y qué hacer. */
  description?: ReactNode
  /** Una sola acción, un `Button` primario. */
  action?: ReactNode
  size?: 'sm' | 'md' | 'lg'
  /** Etiqueta del título; `h2` salvo que la vista ya tenga uno. */
  as?: 'h2' | 'h3' | 'p'
}

export function EmptyState({ icon, art, title, description, action, size = 'md', as: Heading = 'h2' }: EmptyStateProps): React.JSX.Element {
  return (
    <div className={`ui-empty ui-empty--${size}`}>
      {art && !icon && <img className="ui-empty-art" src={slothHero} alt="" width={150} height={150} loading="lazy" decoding="async" />}
      {icon && (
        <div className="ui-empty-icon" aria-hidden="true">
          {icon}
        </div>
      )}
      {title && <Heading className="ui-empty-title">{title}</Heading>}
      {description && <p className="ui-empty-desc">{description}</p>}
      {action && <div className="ui-empty-action">{action}</div>}
    </div>
  )
}
