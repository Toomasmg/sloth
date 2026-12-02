export function claveAviso(s: { motivo: string; archivo: string }): string {
  return `${s.motivo}|${s.archivo}`
}
