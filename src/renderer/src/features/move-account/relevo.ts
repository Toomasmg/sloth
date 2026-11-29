export interface RelevoOffer {
  from: string
  toId: string
  toLabel: string
  usedPct: number
  resetsAt: number | null
  autoStart: boolean
  text: string
}

function cadena(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0
}

export function parseRelevo(r: unknown): RelevoOffer | null {
  if (typeof r !== 'object' || r === null) return null
  const o = r as Record<string, unknown>
  if (!cadena(o.from) || !cadena(o.toId) || !cadena(o.toLabel) || !cadena(o.text)) return null
  if (typeof o.usedPct !== 'number' || !Number.isFinite(o.usedPct)) return null
  if (typeof o.autoStart !== 'boolean') return null
  const resetsAt = o.resetsAt
  if (resetsAt !== null && (typeof resetsAt !== 'number' || !Number.isFinite(resetsAt))) return null
  return { from: o.from, toId: o.toId, toLabel: o.toLabel, usedPct: o.usedPct, resetsAt, autoStart: o.autoStart, text: o.text }
}

export function textoRelevo(o: RelevoOffer, hora: (ms: number) => string): string {
  const reinicio = o.resetsAt ? `, reinicia ${hora(o.resetsAt)}` : ''
  return `${o.from} llegó al límite. Seguir en ${o.toLabel} (usó ${Math.round(o.usedPct)} %${reinicio})`
}
