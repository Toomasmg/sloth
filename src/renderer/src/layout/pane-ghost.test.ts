import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cartelFantasma, sigueFantasma, type Fantasma } from './pane-ghost'

const oculto: Fantasma = { id: 'a', nombre: 'api-pagos', tipo: 'oculto' }
const cerrado: Fantasma = { id: 'a', nombre: 'api-pagos', tipo: 'cerrado' }

test('cartel de un panel oculto', () => {
  assert.deepEqual(cartelFantasma(oculto), {
    titulo: 'Panel oculto',
    detalle: 'La terminal de api-pagos sigue corriendo.',
    boton: 'Mostrar api-pagos'
  })
})

test('cartel de un panel cerrado', () => {
  assert.deepEqual(cartelFantasma(cerrado), {
    titulo: 'Panel cerrado',
    detalle: 'Se cortó la terminal de api-pagos.',
    boton: 'Abrir api-pagos'
  })
})

test('sigueFantasma: vigente, reabierto, borrado y sin fantasma', () => {
  assert.equal(sigueFantasma(oculto, [], () => true), oculto)
  assert.equal(sigueFantasma(oculto, ['b', 'a'], () => true), null)
  assert.equal(sigueFantasma(oculto, [], () => false), null)
  assert.equal(sigueFantasma(null, [], () => true), null)
})
