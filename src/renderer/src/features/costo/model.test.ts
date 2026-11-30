import { test } from 'node:test'
import assert from 'node:assert/strict'
import { descripcionCosto, ordenarPorHoy, tituloCosto, type CostoEspacio } from './model'

const t = (input: number) => ({
  input,
  output: 0,
  cacheWrite: 0,
  cacheRead: 5000,
  messages: 1
})
const costo = (hoy: number, semana: number, extra: Partial<CostoEspacio> = {}): CostoEspacio => ({
  today: t(hoy),
  last7d: t(semana),
  conversacion: null,
  compartido: 1,
  ...extra
})

test('ordenarPorHoy: más gasto primero, desempata por 7 días y salta los que no tienen dato', () => {
  const c = { a: costo(10, 5), b: costo(10, 50), c: costo(500, 0) }
  assert.deepEqual(ordenarPorHoy(c, ['a', 'b', 'c', 'sin-dato']), ['c', 'b', 'a'])
})

test('tituloCosto: la caché leída no cuenta y avisa cuando se comparte', () => {
  assert.equal(tituloCosto(costo(12_000, 80_000)), 'Hoy: 12k\n7 días: 80k')
  const t2 = tituloCosto(costo(1000, 2000, { conversacion: t(3000), compartido: 2 }))
  assert.match(t2, /Conversación \(en 7 días\): 3k/)
  assert.match(t2, /Compartido con 1 espacio: el número incluye a todos\./)
})

test('descripcionCosto: dice tokens y aproximado cuando se comparte', () => {
  assert.equal(descripcionCosto(costo(12_000, 80_000)), 'Gasto de hoy: 12k tokens. Últimos 7 días: 80k tokens.')
  assert.match(descripcionCosto(costo(12_000, 80_000, { compartido: 2 })), /aproximadamente 12k/)
})
