import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ACCENTS,
  ACCOUNT_PALETTE,
  applyPatch,
  canonicalCombo,
  cloneSettings,
  DEFAULT_SETTINGS,
  avisosSilenciados,
  enSilencioNocturno,
  minutosDelReloj,
  MAX_ACCOUNT_COLORS,
  MAX_PLAN,
  MAX_SHORTCUTS,
  normalize,
  parseCombo,
  resetSection,
  resolveDark,
  SECTIONS,
  SHORTCUT_IDS
} from './settings-model'

const D = DEFAULT_SETTINGS

test('normalize de algo que no es objeto da los valores por defecto, en copia', () => {
  for (const v of [null, undefined, 3, 'x', [], true]) assert.deepEqual(normalize(v), D)
  const a = normalize(null)
  a.terminal.fontSize = 99
  assert.equal(D.terminal.fontSize, 12.5)
})

test('normalize conserva lo válido y descarta campo por campo lo inválido', () => {
  const s = normalize({ theme: 'claro', uiFontSize: 99, editor: 'Cursor', terminal: { fontSize: 14, shell: 'zsh' }, notify: { done: false, perm: 'sí' } })
  assert.equal(s.theme, 'claro')
  assert.equal(s.uiFontSize, D.uiFontSize)
  assert.equal(s.editor, 'Cursor')
  assert.equal(s.terminal.fontSize, 14)
  assert.equal(s.terminal.shell, D.terminal.shell)
  assert.equal(s.notify.done, false)
  assert.equal(s.notify.perm, true)
})

test('normalize ignora campos desconocidos y claves viejas', () => {
  const s = normalize({ tema: 'claro', foo: 1, terminal: { viejo: 1 }, shortcuts: { fantasma: 'Ctrl K' } })
  assert.deepEqual(s, D)
  assert.equal('foo' in s, false)
})

test('normalize limita la cantidad de colores y planes', () => {
  const colors: Record<string, string> = {}
  const plans: Record<string, string> = {}
  for (let i = 0; i < 200; i++) {
    colors[`c${i}`] = ACCOUNT_PALETTE[0].hex
    plans[`c${i}`] = 'Pro'
  }
  const s = normalize({ accountColors: colors, accountPlans: plans })
  assert.equal(Object.keys(s.accountColors).length, MAX_ACCOUNT_COLORS)
  assert.equal(Object.keys(s.accountPlans).length, MAX_ACCOUNT_COLORS)
})

test('applyPatch: categoría TRABAJO o PERSONAL, vacío o null la quita, otra cosa se rechaza', () => {
  assert.equal(applyPatch(D, { accountCategorias: { a1: 'TRABAJO' } }).accountCategorias.a1, 'TRABAJO')
  const con = applyPatch(D, { accountCategorias: { a1: 'PERSONAL' } })
  assert.deepEqual(applyPatch(con, { accountCategorias: { a1: null } }).accountCategorias, {})
  assert.deepEqual(applyPatch(con, { accountCategorias: { a1: '' } }).accountCategorias, {})
  for (const x of ['trabajo', 'OTRA', 3, {}]) assert.throws(() => applyPatch(D, { accountCategorias: { a1: x } }), /TRABAJO o PERSONAL/)
  assert.throws(() => applyPatch(D, { accountCategorias: { 'a b': 'TRABAJO' } }), /Id/)
  assert.throws(() => applyPatch(D, { accountCategorias: { a1: 'TRABAJO' } }, { accountExists: () => false }), /no existe/)
})

test('normalize: un settings.json viejo sin accountCategorias carga con {}, y valores inválidos se descartan', () => {
  assert.deepEqual(normalize({ theme: 'claro' }).accountCategorias, {})
  assert.deepEqual(normalize({ accountCategorias: { a: 'TRABAJO', b: 'x', c: 4 } }).accountCategorias, { a: 'TRABAJO' })
})

test('resetSection cuentas vacía también las categorías', () => {
  const s = applyPatch(D, { accountCategorias: { a1: 'TRABAJO' } })
  assert.deepEqual(resetSection(s, 'cuentas').accountCategorias, {})
})

test('normalize canoniza atajos y descarta los inválidos', () => {
  const s = normalize({ shortcuts: { palette: 'ctrl shift k', new: 'K', help: null } })
  assert.deepEqual(s.shortcuts, { palette: 'Ctrl Shift K' })
})

test('normalize descarta el atajo retirado «broadcast» sin tirar y conserva el resto', () => {
  const s = normalize({ shortcuts: { broadcast: 'Ctrl Shift B', palette: 'Ctrl K' } })
  assert.deepEqual(s.shortcuts, { palette: 'Ctrl K' })
})

test('applyPatch rechaza el atajo retirado «broadcast»', () => {
  assert.throws(() => applyPatch(D, { shortcuts: { broadcast: 'X' } }), /Atajo desconocido/)
})

test('applyPatch rechaza lo que no es objeto y las claves desconocidas', () => {
  for (const p of [null, 1, 'x', []]) assert.throws(() => applyPatch(D, p), /objeto/)
  assert.throws(() => applyPatch(D, { nope: 1 }), /desconocido: nope/)
  assert.throws(() => applyPatch(D, { terminal: { nope: 1 } }), /terminal\.nope/)
  assert.throws(() => applyPatch(D, { notify: { nope: 1 } }), /notify\.nope/)
})

test('applyPatch no muta el original y no aplica nada a medias', () => {
  const before = JSON.stringify(D)
  const n = applyPatch(D, { theme: 'claro' })
  assert.equal(n.theme, 'claro')
  assert.equal(JSON.stringify(D), before)
  assert.throws(() => applyPatch(D, { theme: 'claro', uiFontSize: 1 }))
  assert.equal(JSON.stringify(D), before)
})

test('applyPatch valida enteros en rango', () => {
  assert.equal(applyPatch(D, { uiFontSize: 10 }).uiFontSize, 10)
  assert.equal(applyPatch(D, { uiFontSize: 20 }).uiFontSize, 20)
  for (const v of [9, 21, 13.5, '13', NaN, Infinity, null]) assert.throws(() => applyPatch(D, { uiFontSize: v }))
  assert.throws(() => applyPatch(D, { terminal: { fontSize: 10 } }))
  assert.throws(() => applyPatch(D, { terminal: { scrollback: 999 } }))
  assert.equal(applyPatch(D, { terminal: { scrollback: 20000 } }).terminal.scrollback, 20000)
})

test('applyPatch valida listas cerradas y booleanos', () => {
  assert.equal(D.relevoCupo, true)
  assert.equal(applyPatch(D, { relevoCupo: false }).relevoCupo, false)
  assert.throws(() => applyPatch(D, { relevoCupo: 'no' }), /Pasar la sesión/)
  assert.equal(normalize({ theme: 'claro' }).relevoCupo, true)
  assert.equal(resetSection(applyPatch(D, { relevoCupo: false }), 'cuentas').relevoCupo, true)
  assert.throws(() => applyPatch(D, { theme: 'rojo' }))
  assert.throws(() => applyPatch(D, { editor: 3 }))
  assert.throws(() => applyPatch(D, { sounds: 'si' }))
  assert.throws(() => applyPatch(D, { updateChannel: 'nightly' }))
  assert.equal(applyPatch(D, { updateChannel: 'beta' }).updateChannel, 'beta')
  assert.throws(() => applyPatch(D, { sleepAfterMin: 20 }))
  assert.equal(applyPatch(D, { sleepAfterMin: 60 }).sleepAfterMin, 60)
})

test('applyPatch acepta la altura de línea en pasos de 0.05 y rechaza el resto', () => {
  assert.equal(applyPatch(D, { terminal: { lineHeight: 1.2 } }).terminal.lineHeight, 1.2)
  assert.equal(applyPatch(D, { terminal: { lineHeight: 1.15 } }).terminal.lineHeight, 1.15)
  for (const v of [1.22, 0.95, 1.45, '1.2', NaN]) assert.throws(() => applyPatch(D, { terminal: { lineHeight: v } }))
})

test('fuente propia: vacía por defecto, recortada y sin comillas ni llaves', () => {
  assert.equal(D.terminal.fuentePropia, '')
  assert.equal(applyPatch(D, { terminal: { fuentePropia: '  Monocraft  ' } }).terminal.fuentePropia, 'Monocraft')
  assert.equal(applyPatch(D, { terminal: { fuentePropia: 'Fira Code_2.1-Ñ' } }).terminal.fuentePropia, 'Fira Code_2.1-Ñ')
  for (const v of ['a"b', 'a;b', 'x}', 'a,b', 'x'.repeat(65), 3]) assert.throws(() => applyPatch(D, { terminal: { fuentePropia: v } }))
  assert.equal(normalize({ terminal: { fontSize: 14 } }).terminal.fuentePropia, '')
})

test('applyPatch fusiona terminal y notify campo por campo', () => {
  const n = applyPatch(D, { terminal: { cursorBlink: false }, notify: { team: false } })
  assert.equal(n.terminal.cursorBlink, false)
  assert.equal(n.terminal.fontFamily, D.terminal.fontFamily)
  assert.equal(n.notify.team, false)
  assert.equal(n.notify.done, true)
})

test('applyPatch: colores de cuenta con paleta, minúsculas, quitar con null y accountExists', () => {
  const hex = ACCOUNT_PALETTE[1].hex
  assert.equal(applyPatch(D, { accountColors: { a1: hex.toUpperCase() } }).accountColors.a1, hex)
  assert.throws(() => applyPatch(D, { accountColors: { a1: '#000000' } }), /paleta/)
  assert.throws(() => applyPatch(D, { accountColors: { 'a b': hex } }), /Id/)
  assert.throws(() => applyPatch(D, { accountColors: { a1: hex } }, { accountExists: () => false }), /no existe/)
  const withColor = applyPatch(D, { accountColors: { a1: hex } })
  assert.deepEqual(applyPatch(withColor, { accountColors: { a1: null } }, { accountExists: () => false }).accountColors, {})
})

test('applyPatch: planes recortados, vacío o null los quita, largo y control rechazados', () => {
  assert.equal(applyPatch(D, { accountPlans: { a1: '  Max ' } }).accountPlans.a1, 'Max')
  const withPlan = applyPatch(D, { accountPlans: { a1: 'Pro' } })
  assert.deepEqual(applyPatch(withPlan, { accountPlans: { a1: '' } }).accountPlans, {})
  assert.deepEqual(applyPatch(withPlan, { accountPlans: { a1: null } }).accountPlans, {})
  assert.throws(() => applyPatch(D, { accountPlans: { a1: 'x'.repeat(MAX_PLAN + 1) } }))
  assert.throws(() => applyPatch(D, { accountPlans: { a1: 'a\nb' } }))
  assert.throws(() => applyPatch(D, { accountPlans: { a1: 3 } }))
})

test('applyPatch: tope de cupo entero, 0 o null lo quita, fuera de rango rechazado', () => {
  const con = applyPatch(D, { accountCupos: { a1: 2_500_000 } })
  assert.equal(con.accountCupos.a1, 2_500_000)
  assert.deepEqual(applyPatch(con, { accountCupos: { a1: null } }).accountCupos, {})
  assert.deepEqual(applyPatch(con, { accountCupos: { a1: 0 } }).accountCupos, {})
  for (const malo of [-1, 1.5, 2e9, '5', Number.NaN]) assert.throws(() => applyPatch(D, { accountCupos: { a1: malo } }), String(malo))
  assert.throws(() => applyPatch(D, { accountCupos: { 'a b': 5 } }))
  assert.throws(() => applyPatch(D, { accountCupos: { a1: 5 } }, { accountExists: () => false }))
})

test('normalize: un archivo viejo sin accountCupos queda con el mapa vacío, y uno con topes inválidos los descarta', () => {
  assert.deepEqual(normalize({ theme: 'claro' }).accountCupos, {})
  assert.deepEqual(normalize({ accountCupos: { a: 100, b: 'x', c: -3 } }).accountCupos, { a: 100 })
})

test('applyPatch: demasiados colores falla', () => {
  const c: Record<string, string> = {}
  for (let i = 0; i <= MAX_ACCOUNT_COLORS; i++) c[`c${i}`] = ACCOUNT_PALETTE[0].hex
  assert.throws(() => applyPatch(D, { accountColors: c }), /Demasiados/)
})

test('applyPatch: projectsDir recorta y rechaza largos y caracteres de control', () => {
  assert.equal(applyPatch(D, { projectsDir: '  C:\\Dev ' }).projectsDir, 'C:\\Dev')
  assert.throws(() => applyPatch(D, { projectsDir: 'x'.repeat(261) }))
  assert.throws(() => applyPatch(D, { projectsDir: 'a\u0000b' }))
  assert.throws(() => applyPatch(D, { projectsDir: 5 }))
})

test('applyPatch: atajos válidos, null quita, desconocidos y combos malos fallan', () => {
  const n = applyPatch(D, { shortcuts: { palette: 'alt k' } })
  assert.deepEqual(n.shortcuts, { palette: 'Alt K' })
  assert.deepEqual(applyPatch(n, { shortcuts: { palette: null } }).shortcuts, {})
  assert.throws(() => applyPatch(D, { shortcuts: { fantasma: 'Ctrl K' } }), /desconocido/)
  assert.throws(() => applyPatch(D, { shortcuts: { palette: 'K' } }), /no es válida/)
  assert.throws(() => applyPatch(D, { shortcuts: { palette: 5 } }), /no es válida/)
  assert.ok(MAX_SHORTCUTS >= SHORTCUT_IDS.length)
})

test('parseCombo y canonicalCombo', () => {
  assert.equal(canonicalCombo('shift ctrl k'), 'Ctrl Shift K')
  assert.equal(canonicalCombo('  Ctrl   Alt  F5 '), 'Ctrl Alt F5')
  assert.equal(canonicalCombo('F2'), 'F2')
  assert.equal(canonicalCombo('Ctrl ←'), 'Ctrl ←')
  assert.equal(canonicalCombo('Ctrl Shift ,'), 'Ctrl Shift ,')
  for (const v of ['', ' ', 'Ctrl', 'Shift K', 'Ctrl Ctrl K', 'Ctrl Meta K', 'Ctrl F13', 'Ctrl Escape', 'F13', 'Ctrl K L']) assert.equal(parseCombo(v), null, v)
  assert.deepEqual(parseCombo('ctrl Enter'), { ctrl: true, alt: false, shift: false, key: 'Enter' })
})

test('parseCombo normaliza la tecla sin importar mayúsculas', () => {
  assert.deepEqual(parseCombo('ctrl enter'), { ctrl: true, alt: false, shift: false, key: 'Enter' })
  assert.deepEqual(parseCombo('alt pageup'), { ctrl: false, alt: true, shift: false, key: 'PageUp' })
  assert.deepEqual(parseCombo('ctrl f5'), { ctrl: true, alt: false, shift: false, key: 'F5' })
  assert.deepEqual(parseCombo('f5'), { ctrl: false, alt: false, shift: false, key: 'F5' })
  assert.equal(parseCombo('ctrl f13'), null)
  assert.equal(parseCombo('ctrl esc'), null)
})

test('resetSection restaura solo su sección', () => {
  const s = applyPatch(D, { theme: 'claro', terminal: { fontSize: 16 }, updateChannel: 'beta', editor: 'Cursor', shortcuts: { palette: 'Ctrl K' } })
  const a = resetSection(s, 'apariencia')
  assert.equal(a.theme, 'oscuro')
  assert.equal(a.editor, 'Cursor')
  assert.equal(resetSection(s, 'terminal').terminal.fontSize, D.terminal.fontSize)
  assert.equal(resetSection(s, 'updates').updateChannel, 'estable')
  assert.deepEqual(resetSection(s, 'atajos').shortcuts, {})
  assert.equal(resetSection(s, 'atajos').theme, 'claro')
  assert.equal(resetSection(s, 'general').editor, 'VS Code')
  assert.equal(s.theme, 'claro')
})

test('resetSection acepta todas las secciones y rechaza otras', () => {
  for (const sec of SECTIONS) assert.doesNotThrow(() => resetSection(D, sec))
  for (const v of ['nada', null, 3, undefined]) assert.throws(() => resetSection(D, v), /Sección/)
})

test('resetSection de todas las secciones deja los valores por defecto', () => {
  let s = applyPatch(D, { theme: 'noche', sounds: true, noMolestar: true, notify: { done: false }, accountPlans: { a: 'Pro' }, lightMode: true })
  for (const sec of SECTIONS) s = resetSection(s, sec)
  assert.deepEqual(s, D)
})

test('cloneSettings es una copia profunda', () => {
  const c = cloneSettings(D)
  c.notify.done = false
  c.shortcuts.palette = 'Ctrl K'
  assert.equal(D.notify.done, true)
  assert.deepEqual(D.shortcuts, {})
})

test('resolveDark', () => {
  assert.equal(resolveDark('claro', true), false)
  assert.equal(resolveDark('oscuro', false), true)
  assert.equal(resolveDark('noche', false), true)
  assert.equal(resolveDark('sistema', true), true)
  assert.equal(resolveDark('sistema', false), false)
})

test('los colores de la paleta son hex únicos', () => {
  const hex = ACCOUNT_PALETTE.map((c) => c.hex)
  assert.equal(new Set(hex).size, hex.length)
  for (const h of hex) assert.match(h, /^#[0-9a-f]{6}$/)
})

test('rendimiento: valida RAM y núcleos de cada perfil, y 0 es sin límite', () => {
  const s = applyPatch(D, { rendimiento: { enchufada: { ramMB: 8192, nucleos: 8 }, bateriaDistinta: true } })
  assert.deepEqual(s.rendimiento.enchufada, { ramMB: 8192, nucleos: 8 })
  assert.equal(s.rendimiento.bateriaDistinta, true)
  assert.deepEqual(applyPatch(s, { rendimiento: { bateria: { nucleos: 2 } } }).rendimiento.bateria, { ramMB: 0, nucleos: 2 })
  assert.equal(applyPatch(s, { rendimiento: { enchufada: { ramMB: 0 } } }).rendimiento.enchufada.ramMB, 0)
  for (const bad of [{ enchufada: { ramMB: 1024 } }, { enchufada: { ramMB: 2048.5 } }, { bateria: { nucleos: -1 } }, { bateria: { nucleos: 65 } }, { bateria: { otro: 1 } }, { turbo: true }, { bateriaDistinta: 'sí' }])
    assert.throws(() => applyPatch(D, { rendimiento: bad }))
  assert.equal(D.rendimiento.enchufada.ramMB, 0)
})

test('rendimiento: normalize descarta campo por campo y reset vuelve a sin límites', () => {
  const s = normalize({ rendimiento: { enchufada: { ramMB: 500, nucleos: 4 }, bateria: 'x', bateriaDistinta: true } })
  assert.deepEqual(s.rendimiento, { enchufada: { ramMB: 0, nucleos: 4 }, bateria: { ramMB: 0, nucleos: 0 }, bateriaDistinta: true })
  assert.deepEqual(resetSection(s, 'rendimiento').rendimiento, D.rendimiento)
  const c = cloneSettings(s)
  c.rendimiento.enchufada.nucleos = 1
  assert.equal(s.rendimiento.enchufada.nucleos, 4)
})

test('dictadoPreciso: apagado por defecto, se prende con un patch y sobrevive a normalize', () => {
  assert.equal(DEFAULT_SETTINGS.terminal.dictadoPreciso, false)
  const s = applyPatch(DEFAULT_SETTINGS, { terminal: { dictadoPreciso: true } })
  assert.equal(s.terminal.dictadoPreciso, true)
  assert.equal(normalize(JSON.parse(JSON.stringify(s))).terminal.dictadoPreciso, true)
  assert.equal(normalize({ terminal: { fontSize: 14 } }).terminal.dictadoPreciso, false)
  assert.throws(() => applyPatch(DEFAULT_SETTINGS, { terminal: { dictadoPreciso: 'sí' } }))
})

test('ui y paleta de terminal traen sus defectos', () => {
  assert.deepEqual(DEFAULT_SETTINGS.ui, {
    reduceMotion: false,
    workingAnim: true,
    contrast: 'normal',
    intensity: 'normal',
    corners: 'suaves',
    uiFont: 'inter',
    listWidth: 300,
    labels: true,
    watermark: true,
    chips: 'texto',
    branch: true
  })
  assert.equal(DEFAULT_SETTINGS.terminal.palette, 'sloth')
  assert.equal(DEFAULT_SETTINGS.terminal.copyOnSelect, false)
})

test('applyPatch: ui fusiona campo por campo', () => {
  const s = applyPatch(D, { ui: { corners: 'redondas' } })
  assert.deepEqual(s.ui, { ...D.ui, corners: 'redondas' })
  const t = applyPatch(s, { ui: { listWidth: 440, chips: 'numeros', reduceMotion: true } })
  assert.deepEqual([t.ui.corners, t.ui.listWidth, t.ui.chips, t.ui.reduceMotion], ['redondas', 440, 'numeros', true])
})

test('applyPatch rechaza ui y terminal nuevos fuera de lista o de rango, sin mutar', () => {
  const antes = JSON.stringify(D)
  const malos: unknown[] = [
    { ui: { contrast: 'x' } },
    { ui: { contrast: 'suave' } },
    { ui: { intensity: 1 } },
    { ui: { uiFont: 'Comic Sans' } },
    { ui: { chips: true } },
    { ui: { listWidth: 279 } },
    { ui: { listWidth: 441 } },
    { ui: { listWidth: 300.5 } },
    { ui: { listWidth: '300' } },
    { ui: { labels: 'sí' } },
    { ui: { foo: 1 } },
    { ui: 1 },
    { ui: [] },
    { terminal: { palette: 'x' } },
    { terminal: { copyOnSelect: 'sí' } },
    { ui: { corners: 'redondas', listWidth: 100 } }
  ]
  for (const p of malos) assert.throws(() => applyPatch(D, p), JSON.stringify(p))
  assert.throws(() => applyPatch(D, { ui: { foo: 1 } }), /ui\.foo/)
  assert.throws(() => applyPatch(D, { ui: { listWidth: 100 } }), /280/)
  assert.equal(JSON.stringify(D), antes)
})

test('el acento hielo es válido', () => {
  assert.equal(applyPatch(D, { accent: 'hielo' }).accent, 'hielo')
  assert.ok(ACCENTS.includes('hielo'))
  assert.throws(() => applyPatch(D, { accent: 'marron' }))
})

test('terminal acepta paleta y copiar al seleccionar', () => {
  const s = applyPatch(D, { terminal: { palette: 'contraste', copyOnSelect: true } })
  assert.deepEqual([s.terminal.palette, s.terminal.copyOnSelect, s.terminal.fontSize], ['contraste', true, D.terminal.fontSize])
})

test('normalize: un archivo viejo sin ui completa los defectos y conserva lo válido', () => {
  const s = normalize({ version: 1, theme: 'claro', accent: 'lila', terminal: { fontSize: 14, shell: 'Git Bash' }, notify: { done: false } })
  assert.deepEqual(s.ui, D.ui)
  assert.equal(s.terminal.palette, 'sloth')
  assert.equal(s.terminal.copyOnSelect, false)
  assert.deepEqual([s.theme, s.accent, s.terminal.fontSize, s.notify.done], ['claro', 'lila', 14, false])
})

test('normalize: ui descarta solo el campo inválido', () => {
  const s = normalize({ ui: { corners: 'redondas', contrast: 'x', listWidth: 9999, branch: false, futura: 1 }, terminal: { palette: 'clasica', copyOnSelect: 3 } })
  assert.deepEqual([s.ui.corners, s.ui.contrast, s.ui.listWidth, s.ui.branch], ['redondas', 'normal', 300, false])
  assert.ok(!('futura' in s.ui))
  assert.deepEqual([s.terminal.palette, s.terminal.copyOnSelect], ['clasica', false])
})

test('resetSection: apariencia vuelve ui a sus defectos y terminal restaura la paleta', () => {
  const s = applyPatch(D, { ui: { corners: 'redondas', reduceMotion: true }, terminal: { palette: 'clasica' }, accent: 'hielo' })
  const a = resetSection(s, 'apariencia')
  assert.deepEqual(a.ui, D.ui)
  assert.equal(a.accent, 'cielo')
  assert.equal(a.terminal.palette, 'clasica')
  assert.equal(resetSection(s, 'terminal').terminal.palette, 'sloth')
})

test('avisos nuevos: volumen 100 y noche apagada por defecto', () => {
  assert.equal(D.notify.volume, 100)
  assert.equal(D.noMolestarNoche, false)
})

test('volumen: acepta 0 y 100 enteros y rechaza el resto', () => {
  for (const n of [0, 50, 100]) assert.equal(applyPatch(D, { notify: { volume: n } }).notify.volume, n)
  for (const x of [-1, 101, 50.5, '70', null]) assert.throws(() => applyPatch(D, { notify: { volume: x } }), /volumen/)
})

test('volumen: se fusiona sin pisar los otros avisos', () => {
  const s = applyPatch(D, { notify: { done: false, perm: false } })
  const t = applyPatch(s, { notify: { volume: 20 } })
  assert.deepEqual([t.notify.volume, t.notify.done, t.notify.perm], [20, false, false])
})

test('noMolestarNoche: booleano estricto', () => {
  assert.equal(applyPatch(D, { noMolestarNoche: true }).noMolestarNoche, true)
  for (const x of ['true', 1, null]) assert.throws(() => applyPatch(D, { noMolestarNoche: x }), /No molestar de noche/)
})

test('normalize: un archivo viejo sin las claves nuevas queda con volumen 100 y noche apagada', () => {
  const s = normalize({ version: 1, sounds: true, notify: { done: false, perm: true, team: true, soundIn: true, soundOut: true } })
  assert.deepEqual([s.notify.volume, s.notify.done, s.noMolestarNoche], [100, false, false])
  const c = normalize({ noMolestarNoche: true, notify: { volume: 30 } })
  assert.deepEqual([c.noMolestarNoche, c.notify.volume], [true, 30])
  assert.equal(normalize({ notify: { volume: 500 } }).notify.volume, 100)
})

test('resetSection: notif vuelve el volumen y la noche', () => {
  const s = applyPatch(D, { noMolestarNoche: true, notify: { volume: 5 } })
  assert.deepEqual(resetSection(s, 'notif'), D)
})

test('avisosSilenciados: la noche silencia igual que «No molestar» y solo en su tramo', () => {
  const noche = { noMolestar: false, noMolestarNoche: true }
  assert.equal(avisosSilenciados(noche, 23 * 60), true)
  assert.equal(avisosSilenciados(noche, 12 * 60), false)
  assert.equal(avisosSilenciados({ noMolestar: false, noMolestarNoche: false }, 23 * 60), false)
  assert.equal(avisosSilenciados({ noMolestar: true, noMolestarNoche: false }, 12 * 60), true)
})

test('minutosDelReloj usa la hora local', () => {
  assert.equal(minutosDelReloj(new Date(2026, 0, 1, 23, 5)), 23 * 60 + 5)
})

test('enSilencioNocturno: de 22:00 a 08:00 cruzando la medianoche', () => {
  const hm = (h: number, m: number): number => h * 60 + m
  assert.deepEqual(
    [hm(21, 59), hm(22, 0), hm(23, 59), 0, hm(7, 59), hm(8, 0), hm(12, 0)].map(enSilencioNocturno),
    [false, true, true, true, true, false, false]
  )
})

test('installOnQuit: arranca apagado y es booleano estricto', () => {
  assert.equal(D.installOnQuit, false)
  for (const b of [true, false]) assert.equal(applyPatch(D, { installOnQuit: b }).installOnQuit, b)
  for (const x of ['sí', 1, 0, 'true', null]) assert.throws(() => applyPatch(D, { installOnQuit: x }), /Instalar al cerrar/)
})

test('normalize: un archivo v1 sin installOnQuit queda apagado y conserva el resto', () => {
  const s = normalize({ version: 1, updateChannel: 'beta' })
  assert.deepEqual([s.installOnQuit, s.updateChannel], [false, 'beta'])
  assert.equal(normalize({ installOnQuit: true }).installOnQuit, true)
  assert.equal(normalize({ installOnQuit: 'sí' }).installOnQuit, false)
})

test('resetSection: updates apaga installOnQuit y vuelve el canal', () => {
  const s = applyPatch(D, { installOnQuit: true, updateChannel: 'beta', theme: 'claro' })
  const r = resetSection(s, 'updates')
  assert.deepEqual([r.installOnQuit, r.updateChannel, r.theme], [false, 'estable', 'claro'])
})
