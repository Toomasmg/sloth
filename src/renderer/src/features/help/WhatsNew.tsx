import { UpdateIcon } from '../../icons/SlothIcons'
import type { ChangelogEntry } from '../../../../shared/changelog'
import { Dialog } from './Dialog'
import { Button } from '../../ui'

/** «2026-11-30» → «30 de noviembre de 2026». Se arma en hora local: parseada como UTC se correría un día al oeste de Greenwich. */
function fechaLarga(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return iso
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' })
}

export function ListaNovedades({ entries }: { entries: readonly ChangelogEntry[] }): React.JSX.Element {
  if (entries.length === 0) return <p className="hint">Todavía no hay novedades para mostrar.</p>
  return (
    <>
      {entries.map((e) => (
        <article key={e.version} className="f-help-entry">
          <header>
            <h3>{e.title}</h3>
            <span className="mono hint">
              v{e.version} · {fechaLarga(e.date)}
            </span>
          </header>
          <ul>
            {e.items.map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </article>
      ))}
    </>
  )
}

/** Novedades: entradas de la versión (o versiones) que el usuario todavía no vio. */
export function WhatsNewModal({
  entries,
  onClose
}: {
  entries: ChangelogEntry[]
  onClose: () => void
}): React.JSX.Element {
  return (
    <Dialog
      title="Novedades"
      icon={<UpdateIcon size={18} />}
      onClose={onClose}
      footer={
        <Button look="classic" variant="primary" onClick={onClose}>
          Listo
        </Button>
      }
    >
      <ListaNovedades entries={entries} />
    </Dialog>
  )
}
