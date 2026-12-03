import type { ChatProfile } from '../../../../shared/chat'

interface Pedido {
  count: number
  list: Promise<ChatProfile[]>
}

/**
 * Miembros por equipo, con la cantidad que tenía al pedirlos: si cambia, se vuelven a pedir. Quien pregunta
 * mientras la consulta viaja se cuelga de la misma, y la que falla no queda guardada.
 */
export function createMembersCache(fetch: (teamId: string) => Promise<ChatProfile[]>) {
  let done = new Map<string, { count: number; list: ChatProfile[] }>()
  let pending = new Map<string, Pedido>()
  const has = (teamId: string, count: number): boolean => done.get(teamId)?.count === count
  return {
    has,
    peek: (teamId: string): ChatProfile[] => done.get(teamId)?.list ?? [],
    get(teamId: string, count: number): Promise<ChatProfile[]> {
      const hit = done.get(teamId)
      if (hit && hit.count === count) return Promise.resolve(hit.list)
      const flying = pending.get(teamId)
      if (flying && flying.count === count) return flying.list
      // Se anota en los mapas de ahora: lo que vuelve después de un clear() no entra en la sesión siguiente.
      const [into, from] = [done, pending]
      const list = fetch(teamId)
        .then((l) => {
          into.set(teamId, { count, list: l })
          return l
        })
        .finally(() => from.delete(teamId))
      from.set(teamId, { count, list })
      return list
    },
    clear(): void {
      done = new Map()
      pending = new Map()
    }
  }
}
