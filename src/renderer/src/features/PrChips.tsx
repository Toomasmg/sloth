import type { ComponentType } from 'react'
import { CircleDashed, GitMerge, XCircle } from '@phosphor-icons/react'
import { ChatIcon, CheckCircleIcon, SpinnerIcon, PencilIcon } from '../icons/SlothIcons'
import { checkQueFalla, chipsDePr, type EstadoPr, type IconoChip } from './pr-chips'
import './pr-chips.css'

type Icono = ComponentType<{ size?: number; className?: string; weight?: 'bold' }>

const ICONO: Record<IconoChip, Icono> = {
  ok: CheckCircleIcon,
  fail: XCircle,
  run: SpinnerIcon,
  none: CircleDashed,
  review: CircleDashed,
  changes: ChatIcon,
  conflict: GitMerge,
  draft: PencilIcon
}

/** Los mismos chips con texto para un PR en Equipo y en PRs. El color acompaña, no es lo único que dice. */
export function PrChips({ estado }: { estado: EstadoPr }): React.JSX.Element {
  const falla = estado.ci === 'fail' ? checkQueFalla(estado.failing) : null
  return (
    <>
      {chipsDePr(estado).map((c) => {
        const Icon = ICONO[c.icono]
        return (
          <span key={c.id} className={`pr-chip ${c.tono}`}>
            <Icon size={11} weight="bold" aria-hidden="true" className={c.icono === 'run' ? 'spin' : undefined} />
            {c.texto}
          </span>
        )
      })}
      {falla && (
        <span className="pr-chip-check" title={`Check que falla: ${estado.failing.join(', ')}`}>
          falla: <span className="mono">{falla}</span>
        </span>
      )}
    </>
  )
}
