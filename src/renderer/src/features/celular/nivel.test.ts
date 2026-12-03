import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nivelDe, pasosPara, type NivelPermiso } from './nivel'

const PERMISOS: Record<NivelPermiso, { aprobar: boolean; terminal: boolean }> = {
  ver: { aprobar: false, terminal: false },
  aprobar: { aprobar: true, terminal: false },
  terminal: { aprobar: true, terminal: true }
}
const NIVELES: NivelPermiso[] = ['ver', 'aprobar', 'terminal']

const aplicar = (de: { aprobar: boolean; terminal: boolean }, pasos: ReturnType<typeof pasosPara>): { aprobar: boolean; terminal: boolean }[] => {
  const estados: { aprobar: boolean; terminal: boolean }[] = []
  let ahora = { ...de }
  for (const p of pasos) {
    ahora = { ...ahora, [p.op]: p.on }
    estados.push(ahora)
  }
  return estados
}

test('nivelDe: terminal gana, después aprobar, si no ver', () => {
  assert.equal(nivelDe({ aprobar: false, terminal: false }), 'ver')
  assert.equal(nivelDe({ aprobar: true, terminal: false }), 'aprobar')
  assert.equal(nivelDe({ aprobar: true, terminal: true }), 'terminal')
  assert.equal(nivelDe({ aprobar: false, terminal: true }), 'terminal')
})

test('pasosPara: los 9 pares de niveles', () => {
  const esperado: Record<string, { op: string; on: boolean }[]> = {
    'ver>ver': [],
    'ver>aprobar': [{ op: 'aprobar', on: true }],
    'ver>terminal': [
      { op: 'aprobar', on: true },
      { op: 'terminal', on: true }
    ],
    'aprobar>ver': [{ op: 'aprobar', on: false }],
    'aprobar>aprobar': [],
    'aprobar>terminal': [{ op: 'terminal', on: true }],
    'terminal>ver': [
      { op: 'terminal', on: false },
      { op: 'aprobar', on: false }
    ],
    'terminal>aprobar': [{ op: 'terminal', on: false }],
    'terminal>terminal': []
  }
  for (const de of NIVELES) for (const a of NIVELES) assert.deepEqual(pasosPara(PERMISOS[de], a), esperado[`${de}>${a}`], `${de} a ${a}`)
})

test('pasosPara: cada par termina en el nivel pedido', () => {
  for (const de of NIVELES) for (const a of NIVELES) {
    const estados = aplicar(PERMISOS[de], pasosPara(PERMISOS[de], a))
    assert.equal(nivelDe(estados.at(-1) ?? PERMISOS[de]), a, `${de} a ${a}`)
  }
})

test('pasosPara: desde (aprobar apagado, terminal prendido) apaga terminal y prende aprobar', () => {
  const de = { aprobar: false, terminal: true }
  assert.deepEqual(pasosPara(de, 'aprobar'), [
    { op: 'terminal', on: false },
    { op: 'aprobar', on: true }
  ])
  assert.deepEqual(pasosPara(de, 'ver'), [{ op: 'terminal', on: false }])
  assert.deepEqual(pasosPara(de, 'terminal'), [{ op: 'aprobar', on: true }])
})

test('pasosPara: de terminal a ver apaga terminal antes que aprobar', () => {
  const estados = aplicar(PERMISOS.terminal, pasosPara(PERMISOS.terminal, 'ver'))
  assert.deepEqual(estados, [
    { aprobar: true, terminal: false },
    { aprobar: false, terminal: false }
  ])
})
