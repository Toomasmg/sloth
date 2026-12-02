const HEX = /^(#[0-9a-f]{6}|var\(--(team|cuenta-pro)\))$/i

export function estiloCuenta(hex: string | undefined): { '--acc': string } {
  return { '--acc': hex && HEX.test(hex) ? hex : 'var(--accent)' }
}

export function inicial(label: string): string {
  const c = Array.from(label.trim())[0]
  return c ? c.toUpperCase() : '?'
}
