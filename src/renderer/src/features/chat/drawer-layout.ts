export const LIST_W = 250
export const THREAD_W = 650

export function drawerWidth(listOpen: boolean, winW: number): number {
  return Math.min(listOpen ? LIST_W + THREAD_W : THREAD_W, winW)
}

export function isNarrow(winW: number): boolean {
  return winW < LIST_W + THREAD_W
}

export function totalUnread(s: { teams: { unread: number }[]; threads: { unread: number }[] } | null): number {
  if (!s) return 0
  return s.teams.reduce((n, t) => n + t.unread, 0) + s.threads.reduce((n, t) => n + t.unread, 0)
}

export function unreadLabel(n: number): string {
  return n > 0 ? `${n} sin leer` : ''
}

export function personasLabel(count: number): string {
  return count === 1 ? '1 persona' : `${count} personas`
}
