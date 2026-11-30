import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ConectorInvalidoError, type ConectorDef, type ConectorMcp } from './conector'
import { jsonCanonico, pareceDeLectura, validarPropio, vistaHerramientas } from './conector-propios'

// Los conectores que trae Sloth: los mismos datos que embebe el núcleo en Rust.
const CONECTORES = JSON.parse(readFileSync(new URL('../../native/core/src/features/tickets/conectores_incluidos.json', import.meta.url), 'utf8')) as ConectorDef[]
const github = CONECTORES.find((c) => c.id === 'github') as ConectorDef
const linear = CONECTORES.find((c) => c.id === 'linear') as ConectorMcp

function propio(id: string, cambios: Partial<ConectorMcp['herramientas']> = {}): ConectorMcp {
  const d = structuredClone(linear)
  d.id = id
  d.herramientas = { ...d.herramientas, ...cambios }
  return d
}

function rechazaEn(raw: unknown, ruta: string): void {
  assert.throws(
    () => validarPropio(raw),
    (e: unknown) => e instanceof ConectorInvalidoError && e.ruta === ruta
  )
}

test('un incluido clonado con otro id pasa y sale sin verificar', () => {
  const def = validarPropio({ ...propio('mi-linear'), verificado: true })
  assert.equal(def.id, 'mi-linear')
  assert.equal(def.verificado, false)
})

test('una herramienta de lectura que parece de escritura se rechaza con su ruta', () => {
  rechazaEn(propio('mi-linear', { lista: ['get_user', 'create_draft'] }), 'conector.herramientas.lista[1]')
  const conApoyo = propio('mi-linear', { apoyo: ['addComment'] })
  conApoyo.pistas = { ...conApoyo.pistas, apoyo: 'Usala si hace falta' }
  rechazaEn(conApoyo, 'conector.herramientas.apoyo[0]')
})

test('los conectores propios de vía gh se rechazan', () => {
  rechazaEn({ ...github, id: 'mi-github' }, 'conector.via')
})

test('pareceDeLectura: las de lectura de los incluidos pasan', () => {
  for (const c of CONECTORES) {
    if (c.via !== 'mcp' || c.id === 'jira' || c.id === 'azure-devops') continue
    const h = c.herramientas
    for (const n of [...h.lista, ...h.detalle, ...(h.apoyo ?? [])]) assert.equal(pareceDeLectura(n), true, `${c.id}: ${n}`)
  }
  for (const n of ['list_comments', 'get_issue', 'getJiraIssue', 'settings_get', 'atlassianUserInfo', 'notion-fetch', 'users-get-current', 'getJQLIssues']) assert.equal(pareceDeLectura(n), true, n)
})

test('pareceDeLectura: lo que escribe en cualquier parte del nombre, o no se reconoce como lectura, no pasa', () => {
  const casos = [
    'executeWrite', 'executeDestructive', 'executeRead', 'jira_create_issue', 'jira_delete_issue', 'push_files', 'run_workflow', 'fork_repository', 'bulkDelete', 'publishArtifact',
    'createJiraIssue', 'add_comment', 'editJiraIssue', 'transition_issue', 'delete', 'Update-item', 'get_and_delete', 'confluence_update_page', 'issue_set_assignee', 'mergePullRequest', 'closeIssue', 'assign_issue',
    'login', 'setup', 'createissue', 'do_things'
  ]
  for (const n of casos) assert.equal(pareceDeLectura(n), false, n)
})

test('revisarNoConfiable: en lista, detalle, apoyo y apoyoEn', () => {
  rechazaEn(propio('mi-linear', { lista: ['get_user', 'executeWrite'] }), 'conector.herramientas.lista[1]')
  const enDetalle = propio('mi-linear', { detalle: ['get_issue', 'jira_create_issue'] })
  enDetalle.pistas = { ...enDetalle.pistas, detalle: [{ herramienta: 'jira_create_issue', args: { id: '{ticket}' } }] }
  rechazaEn(enDetalle, 'conector.herramientas.detalle[1]')
  const conApoyoEn = propio('mi-linear', { escritura: { comentar: 'save_comment' }, apoyo: ['get_issue'], apoyoEn: { comentar: ['search_issues', 'executeWrite'] } })
  conApoyoEn.pistas = { ...conApoyoEn.pistas, apoyo: 'Usala si hace falta', acciones: { comentar: { args: { issueId: '{ticket}', body: '{cuerpo}' } } } }
  rechazaEn(conApoyoEn, 'conector.herramientas.apoyoEn.comentar[1]')
})

test('jsonCanonico no depende del orden de las claves y cambia si cambia una herramienta', () => {
  const a = propio('mi-linear')
  const b = Object.fromEntries(Object.entries(a).reverse())
  assert.equal(jsonCanonico(a), jsonCanonico(b))
  assert.notEqual(jsonCanonico(a), jsonCanonico(propio('mi-linear', { lista: ['get_user'] })))
})

test('vistaHerramientas: cada acción muestra su herramienta de escritura y las de apoyo, con apoyoEn y la nota', () => {
  const def = propio('mi-linear', { escritura: { comentar: 'save_comment' }, apoyo: ['get_issue'], apoyoEn: { comentar: ['search_issues'] } })
  def.pistas = { ...def.pistas, apoyo: 'Leé {ticket} antes', acciones: { comentar: { args: { issueId: '{ticket}', body: '{cuerpo}' }, nota: 'Pegá lo que encuentres' } } }
  const v = vistaHerramientas(validarPropio(def) as ConectorMcp)
  assert.deepEqual(v.acciones.comentar, ['save_comment', 'get_issue', 'search_issues'])
  assert.deepEqual(v.detalle, [...def.herramientas.detalle, 'get_issue'].filter((t, i, xs) => xs.indexOf(t) === i))
  assert.deepEqual(v.pistas.acciones.comentar, { args: '{"issueId":"{ticket}","body":"{cuerpo}"}', nota: 'Pegá lo que encuentres' })
  assert.equal(v.pistas.apoyo, 'Leé {ticket} antes')
  assert.equal(v.pistas.yoConId, def.pistas.yo.conId)
  assert.equal(v.pistas.detalle.length, def.pistas.detalle.length)
  assert.equal(v.comandoTicket, null)
  assert.equal(vistaHerramientas(validarPropio({ ...def, comandoTicket: '/mi:cmd' }) as ConectorMcp).comandoTicket, '/mi:cmd')
})

test('conector-propios.ts no importa nada de node (la interfaz lo usa)', () => {
  const fuente = readFileSync(new URL('./conector-propios.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(fuente, /from 'node:/)
})
