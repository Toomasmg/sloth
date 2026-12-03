import type { Contadores } from './contadores'
import { fmtHoras } from './model'

const ICONOS = {
  curso: 'M20 12a8 8 0 0 1-13.7 5.6M4 12a8 8 0 0 1 13.7-5.6M18 3.5v3.8h-3.8M6 20.5v-3.8h3.8',
  vence: 'M7 3.5h10M7 20.5h10M8 3.5v3a4 4 0 0 0 1.5 3L12 12l2.5-2.5A4 4 0 0 0 16 6.5v-3M8 20.5v-3a4 4 0 0 1 1.5-3L12 12l2.5 2.5A4 4 0 0 1 16 17.5v3',
  horas: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2',
  hechos: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM8.5 12.3l2.5 2.5 4.5-5'
} as const

function Stat({ icono, tono, valor, etiqueta, nota }: { icono: keyof typeof ICONOS; tono: string; valor: string; etiqueta: string; nota?: string }): React.JSX.Element {
  return (
    <div className="f-tickets-stat" data-tono={tono} title={nota}>
      <span className="f-tickets-stat-ico" aria-hidden="true">
        <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round">
          <path d={ICONOS[icono]} />
        </svg>
      </span>
      <span>
        <span className="f-tickets-stat-n mono">{valor}</span>
        <span className="f-tickets-stat-l">{etiqueta}</span>
      </span>
    </div>
  )
}

const SIN_DATO = 'Ningún ticket tuyo trae este dato en la lista'

/** Los cuatro números del diseño sobre los tickets de la persona; lo que el conector no trae se muestra como «—». */
export function Resumen({ c }: { c: Contadores }): React.JSX.Element {
  return (
    <div className="f-tickets-stats" role="group" aria-label="Resumen de tus tickets">
      <Stat icono="curso" tono="info" valor={String(c.enCurso)} etiqueta="En curso" />
      <Stat icono="vence" tono="warn" valor={c.vencenPronto === null ? '—' : String(c.vencenPronto)} etiqueta="Vencen pronto" nota={c.vencenPronto === null ? SIN_DATO : undefined} />
      <Stat
        icono="horas"
        tono="cyan"
        valor={c.horasSemanaMin === null ? '—' : c.horasSemanaMin === 0 ? '0 h' : fmtHoras(c.horasSemanaMin)}
        etiqueta="Horas de la semana"
        nota={c.horasSemanaMin === null ? SIN_DATO : undefined}
      />
      <Stat icono="hechos" tono="ok" valor={String(c.hechosSemana)} etiqueta="Hechos esta semana" />
    </div>
  )
}
