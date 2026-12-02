export interface Resumen {
  sloth: string
  nucleo: string
  daemon: boolean
  cuentas: number
  funciones: string[]
  datos: string
}

export function parseResumen(raw: unknown): Resumen | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  if (typeof r.sloth !== 'string' || typeof r.nucleo !== 'string' || typeof r.daemon !== 'boolean' || typeof r.datos !== 'string') return null
  if (typeof r.cuentas !== 'number' || !Number.isFinite(r.cuentas) || !Array.isArray(r.funciones)) return null
  return { sloth: r.sloth, nucleo: r.nucleo, daemon: r.daemon, cuentas: r.cuentas, funciones: r.funciones.filter((f): f is string => typeof f === 'string'), datos: r.datos }
}

export function filasDelResumen(r: Resumen): { nombre: string; valor: string }[] {
  return [
    { nombre: 'Sloth', valor: r.sloth },
    { nombre: 'Núcleo', valor: r.nucleo },
    { nombre: 'Daemon', valor: r.daemon ? 'Conectado' : 'Sin conexión' },
    { nombre: 'Cuentas', valor: String(r.cuentas) },
    { nombre: 'Funciones', valor: r.funciones.join(', ') || 'Ninguna' },
    { nombre: 'Datos', valor: r.datos }
  ]
}
