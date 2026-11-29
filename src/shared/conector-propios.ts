/**
 * Lo que la interfaz valida y muestra de un conector propio antes de mandarlo a guardar (el núcleo en Rust vuelve a
 * validar todo). Sin Node: lo usa el renderer.
 */
import { ACCIONES, type Accion, type HerramientasVista } from './tickets'
import { ConectorInvalidoError, validarConector, type ConectorDef, type ConectorMcp } from './conector'

// Heurística, no garantía: una herramienta de lectura tiene que tener alguna parte de LECTURA y
// ninguna de ESCRITURA. Lo que no se reconoce como lectura se trata como escritura.
const LECTURA = new Set(['get', 'list', 'search', 'find', 'fetch', 'read', 'query', 'lookup', 'view', 'show', 'describe', 'count', 'filter', 'info', 'whoami', 'retrieve', 'listar', 'ver', 'buscar', 'leer', 'obtener', 'consultar', 'traer', 'mostrar'])
const ESCRITURA = new Set([
  'create', 'update', 'delete', 'remove', 'add', 'edit', 'set', 'move', 'transition', 'assign', 'unassign', 'save', 'post', 'put', 'patch', 'write', 'close', 'reopen', 'merge', 'upload', 'send', 'archive', 'complete', 'toggle', 'log', 'duplicate',
  'execute', 'exec', 'run', 'push', 'fork', 'bulk', 'publish', 'submit', 'import', 'invite', 'share', 'approve', 'reject', 'cancel', 'trigger', 'deploy', 'rollback', 'rename', 'insert', 'upsert', 'drop', 'batch', 'replace', 'dismiss',
  'destroy', 'trash', 'purge', 'revoke', 'grant', 'restore', 'reset', 'clear', 'mark', 'modify', 'mutate', 'apply', 'sync', 'transfer', 'attach', 'detach', 'enable', 'disable', 'notify', 'subscribe', 'unsubscribe', 'vote', 'pin', 'unpin',
  'crear', 'actualizar', 'borrar', 'eliminar', 'agregar', 'mover', 'asignar', 'cerrar', 'editar', 'guardar', 'enviar', 'comentar', 'cargar', 'tildar', 'tomar', 'soltar', 'cambiar', 'subir', 'publicar', 'ejecutar'
])

/** `getJiraIssue` → get, jira, issue; `jira_create_issue` → jira, create, issue. */
export function partes(corto: string): string[] {
  return corto
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[\s_-]+/)
    .filter(Boolean)
}

export function pareceDeLectura(corto: string): boolean {
  const xs = partes(corto)
  return xs.some((x) => LECTURA.has(x)) && !xs.some((x) => ESCRITURA.has(x))
}

/** Copia con `verificado: false`. Tira si no es de vía mcp o si lee con algo que no parece de lectura. */
export function revisarNoConfiable(def: ConectorDef): ConectorDef {
  if (def.via !== 'mcp') throw new ConectorInvalidoError('conector.via', 'los conectores propios son de vía mcp')
  const h = def.herramientas
  const grupos: [string, readonly string[]][] = [
    ['lista', h.lista],
    ['detalle', h.detalle],
    ['apoyo', h.apoyo ?? []],
    ...Object.entries(h.apoyoEn ?? {}).map(([a, xs]): [string, readonly string[]] => [`apoyoEn.${a}`, xs ?? []])
  ]
  for (const [g, xs] of grupos) {
    const i = xs.findIndex((x) => !pareceDeLectura(x))
    if (i >= 0) throw new ConectorInvalidoError(`conector.herramientas.${g}[${i}]`, `«${xs[i]}» no parece de lectura: no puede leer`)
  }
  return { ...structuredClone(def), verificado: false }
}

export const validarPropio = (raw: unknown): ConectorDef => revisarNoConfiable(validarConector(raw))

const esObj = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v)

/** JSON con las claves ordenadas: el mismo conector da el mismo hash aunque cambie el orden. */
export function jsonCanonico(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(jsonCanonico).join(',')}]`
  if (esObj(v))
    return `{${Object.keys(v)
      .filter((k) => v[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${jsonCanonico(v[k])}`)
      .join(',')}}`
  return JSON.stringify(v)
}

const dedupe = (xs: string[]): string[] => [...new Set(xs)]
const apoyo = (def: ConectorMcp, a?: Accion): string[] => dedupe([...(def.herramientas.apoyo ?? []), ...((a && def.herramientas.apoyoEn?.[a]) ?? [])])

/** Lo que cada consulta le permite a Claude (nombres cortos); la herramienta de escritura de una acción va primero. */
function permisosPorConsulta(def: ConectorMcp): { lista: string[]; detalle: string[]; acciones: Partial<Record<Accion, string[]>> } {
  const acciones: Partial<Record<Accion, string[]>> = {}
  for (const a of ACCIONES) {
    const t = def.herramientas.escritura[a]
    if (t !== undefined) acciones[a] = dedupe([t, ...apoyo(def, a)])
  }
  return { lista: [...def.herramientas.lista], detalle: dedupe([...def.herramientas.detalle, ...apoyo(def)]), acciones }
}

/** Lo que se muestra antes de aceptar o guardar un conector que no armó la persona: sale de lo mismo que usa el motor. */
export function vistaHerramientas(def: ConectorMcp): HerramientasVista {
  const h = def.herramientas
  const p = def.pistas
  const permisos = permisosPorConsulta(def)
  const acciones: HerramientasVista['pistas']['acciones'] = {}
  for (const a of ACCIONES) {
    const x = p.acciones[a]
    if (x) acciones[a] = { args: JSON.stringify(x.args), ...(x.nota ? { nota: x.nota } : {}) }
  }
  return {
    prefijo: h.prefijo,
    lista: permisos.lista,
    detalle: permisos.detalle,
    acciones: permisos.acciones,
    escritura: { ...h.escritura },
    negar: h.negar.length,
    comandoTicket: def.comandoTicket ?? null,
    pistas: {
      yoConId: p.yo.conId,
      yoSinId: p.yo.sinId,
      lista: p.lista,
      ...(p.estados !== undefined ? { estados: p.estados } : {}),
      ...(p.apoyo !== undefined ? { apoyo: p.apoyo } : {}),
      detalle: p.detalle.map((x) => `${x.herramienta} ${JSON.stringify(x.args)}`),
      acciones
    }
  }
}
