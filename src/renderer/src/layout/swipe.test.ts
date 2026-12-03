import { test } from 'node:test'
import assert from 'node:assert/strict'
import { FIN_GESTO_MS, UMBRAL_SWIPE, direccionDe, pasoSwipe, soltarSwipe, swipeInicial, type EstadoSwipe } from './swipe'

/** Manda una tanda de eventos con 16 ms entre cada uno y devuelve los cambios que hubo. */
function gesto(deltas: [number, number][], desde: EstadoSwipe = swipeInicial(), t0 = 1000): { cambios: (1 | -1)[]; estado: EstadoSwipe; arrastres: number[] } {
  let s = desde
  const cambios: (1 | -1)[] = []
  const arrastres: number[] = []
  deltas.forEach(([dx, dy], i) => {
    const r = pasoSwipe(s, dx, dy, t0 + i * 16)
    s = r.estado
    arrastres.push(r.arrastre)
    if (r.cambio) cambios.push(r.cambio)
  })
  return { cambios, estado: s, arrastres }
}

test('dedos a la izquierda (deltaX positivo) pasan al siguiente; a la derecha, al anterior', () => {
  assert.deepEqual(gesto(Array(10).fill([15, 0])).cambios, [1])
  assert.deepEqual(gesto(Array(10).fill([-15, 0])).cambios, [-1])
})

test('un gesto cambia una sola vez aunque siga (inercia incluida)', () => {
  assert.deepEqual(gesto(Array(60).fill([20, 0])).cambios, [1])
})

test('después de una pausa empieza otro gesto y puede volver a cambiar', () => {
  const a = gesto(Array(10).fill([20, 0]))
  const b = gesto(Array(10).fill([20, 0]), a.estado, 1000 + 10 * 16 + FIN_GESTO_MS + 1)
  assert.deepEqual(b.cambios, [1])
})

test('lo vertical no cambia de panel ni mueve el panel', () => {
  const r = gesto(Array(40).fill([8, 30]))
  assert.deepEqual(r.cambios, [])
  assert.ok(r.arrastres.every((x) => x === 0))
})

test('un movimiento corto acompaña a los dedos sin cambiar, con tope', () => {
  const corto = gesto([[UMBRAL_SWIPE / 3, 0]])
  assert.deepEqual(corto.cambios, [])
  assert.ok(corto.arrastres[0] < 0)
  const casi = gesto([[UMBRAL_SWIPE - 1, 0]])
  assert.ok(casi.arrastres[0] >= -56)
})

test('ir y volver sin llegar al umbral no cambia', () => {
  assert.deepEqual(gesto([[60, 0], [-60, 0], [60, 0], [-60, 0]]).cambios, [])
})

test('direccionDe usa la pedida o, si no, el orden de las pestañas', () => {
  const l = ['a', 'b', 'c']
  assert.equal(direccionDe(l, 'a', 'c'), 1)
  assert.equal(direccionDe(l, 'c', 'a'), -1)
  assert.equal(direccionDe(l, 'c', 'a', 1), 1)
  assert.equal(direccionDe(l, null, 'b'), 1)
})

/** La inercia de Windows: después de soltar, eventos que se van achicando, todos para el mismo lado. */
const inercia = (desde: number, signo = 1): [number, number][] => {
  const r: [number, number][] = []
  for (let d = desde; d >= 1; d = Math.floor(d * 0.85)) r.push([signo * d, 0])
  return r
}

test('un segundo deslizamiento encima de la inercia del primero también cambia (sin tocar el pad)', () => {
  const r = gesto([...Array(8).fill([20, 0]), ...inercia(20), ...Array(8).fill([6, 0]), ...Array(8).fill([20, 0])])
  assert.deepEqual(r.cambios, [1, 1])
})

test('al revés encima de la inercia también vale', () => {
  assert.deepEqual(gesto([...Array(8).fill([20, 0]), ...inercia(20), ...Array(8).fill([-20, 0])]).cambios, [1, -1])
})

test('la inercia sola, con algún salto chico, no cambia de nuevo', () => {
  const ruido = inercia(30).map(([dx], i): [number, number] => [dx + (i % 3 === 0 ? 2 : 0), 0])
  assert.deepEqual(gesto([...Array(6).fill([20, 0]), ...ruido]).cambios, [1])
})

test('un deslizamiento largo que acelera sin frenarse cambia una sola vez', () => {
  assert.deepEqual(gesto([[10, 0], [20, 0], [30, 0], [40, 0], [50, 0], [60, 0], [70, 0], [80, 0], [90, 0]]).cambios, [1])
})

test('los dedos que frenan un poco y vuelven a acelerar en el mismo gesto no saltan dos paneles', () => {
  assert.deepEqual(gesto([...Array(6).fill([20, 0]), [30, 0], [8, 0], [25, 0], ...Array(8).fill([20, 0])]).cambios, [1])
  assert.deepEqual(gesto([...Array(6).fill([20, 0]), [35, 0], [10, 0], [6, 0], [30, 0], [35, 0], ...Array(10).fill([25, 0])]).cambios, [1])
})

test('el panel llega al tope recién en el umbral, sin tramo quieto antes', () => {
  const a = gesto([[UMBRAL_SWIPE * 0.85, 0]]).arrastres[0]
  const b = gesto([[UMBRAL_SWIPE * 0.95, 0]]).arrastres[0]
  assert.ok(b < a, `${a} → ${b}`)
})

test('soltar casi en el umbral cambia; soltar a mitad de camino vuelve', () => {
  const casi = gesto([[UMBRAL_SWIPE * 0.8, 0]])
  const r = soltarSwipe(casi.estado, 2000)
  assert.equal(r.cambio, 1)
  // Lo que siga del mismo gesto (inercia) no cambia otra vez.
  assert.equal(pasoSwipe(r.estado, 6, 0, 2016).cambio, null)
  assert.equal(soltarSwipe(gesto([[-UMBRAL_SWIPE * 0.8, 0]]).estado, 2000).cambio, -1)
  const mitad = soltarSwipe(gesto([[UMBRAL_SWIPE * 0.5, 0]]).estado, 2000)
  assert.equal(mitad.cambio, null)
  assert.equal(mitad.estado.acumulado, 0)
})

test('soltar después de un cambio no cambia de nuevo', () => {
  const r = gesto(Array(10).fill([15, 0]))
  assert.deepEqual(r.cambios, [1])
  assert.equal(soltarSwipe(r.estado, 3000).cambio, null)
})

test('el rebote al revés con la inercia todavía fuerte no devuelve el panel', () => {
  const rebote: [number, number][] = [[18, 0], [-9, 0], [-12, 0], [16, 0], ...Array(10).fill([-14, 0])]
  assert.deepEqual(gesto([...Array(8).fill([20, 0]), ...rebote]).cambios, [1])
})

test('el rebote al final de la inercia no mueve el panel ni lo devuelve', () => {
  const ida = gesto([...Array(8).fill([20, 0]), ...inercia(20)])
  const vuelta = gesto([[-8, 0], [-14, 0], [-16, 0], [-10, 0], [-6, 0]], ida.estado, ida.estado.ultimo + 16)
  assert.deepEqual(vuelta.cambios, [])
  assert.ok(vuelta.arrastres.every((x) => x === 0))
  assert.equal(soltarSwipe(vuelta.estado, vuelta.estado.ultimo + 130).cambio, null)
})

test('tras cambiar al soltar, la inercia y su rebote no devuelven el panel', () => {
  const casi = gesto(Array(5).fill([18, 0]))
  const suelta = soltarSwipe(casi.estado, casi.estado.ultimo + 130)
  assert.equal(suelta.cambio, 1)
  const sigue = gesto([[12, 0], [8, 0], ...Array(8).fill([-14, 0]).slice(0, 5)], suelta.estado, casi.estado.ultimo + 140)
  assert.deepEqual(sigue.cambios, [])
})

test('volver a propósito justo después de cambiar sigue andando', () => {
  const ida = gesto(Array(8).fill([20, 0]))
  assert.deepEqual(gesto(Array(8).fill([-20, 0]), ida.estado, ida.estado.ultimo + FIN_GESTO_MS + 20).cambios, [-1])
})
