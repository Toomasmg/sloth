import { test } from 'node:test'
import assert from 'node:assert/strict'
import { etiquetaActividad } from './actividad'

test('etiquetaActividad nombra cada tipo y no rompe con uno desconocido', () => {
  assert.deepEqual(['comentario', 'estado', 'creado', 'horas'].map(etiquetaActividad), ['Comentario', 'Estado', 'Creado', 'Horas'])
  assert.equal(etiquetaActividad('otro'), 'Actividad')
  assert.equal(etiquetaActividad('constructor'), 'Actividad')
})
