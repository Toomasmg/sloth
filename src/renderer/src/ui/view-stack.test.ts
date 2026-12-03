import { test } from 'node:test'
import assert from 'node:assert/strict'
import { closeAllViews, getViews, isTopView, pushView, raiseView, topViewId, viewDepth } from './view-stack'

test('la Vista de arriba es la última que se montó y al sacarla vuelve la anterior', () => {
  const offA = pushView({ id: 'a', request: () => {}, isDirty: () => false })
  const offB = pushView({ id: 'b', request: () => {}, isDirty: () => false })
  assert.equal(topViewId(), 'b')
  offB()
  assert.equal(topViewId(), 'a')
  offA()
  assert.equal(topViewId(), null)
})

test('closeAllViews cierra de arriba hacia abajo', () => {
  const order: string[] = []
  const offs = ['a', 'b'].map((id) => pushView({ id, request: () => order.push(id), isDirty: () => false }))
  assert.equal(closeAllViews(), true)
  assert.deepEqual(order, ['b', 'a'])
  offs.forEach((off) => off())
  assert.equal(getViews().length, 0)
})

test('closeAllViews para en la primera con cambios sin guardar y no cierra las de abajo', () => {
  const order: string[] = []
  const offA = pushView({ id: 'a', request: () => order.push('a'), isDirty: () => false })
  const offB = pushView({ id: 'b', request: () => order.push('b'), isDirty: () => true })
  assert.equal(closeAllViews(), false)
  assert.deepEqual(order, ['b'])
  offB()
  offA()
})

test('isTopView: solo la Vista de arriba es la de arriba', () => {
  const a = { id: 'a', request: () => {}, isDirty: () => false }
  const b = { id: 'b', request: () => {}, isDirty: () => false }
  const offA = pushView(a)
  const offB = pushView(b)
  assert.equal(isTopView(b), true)
  assert.equal(isTopView(a), false)
  offB()
  assert.equal(isTopView(a), true)
  offA()
  assert.equal(isTopView(a), false)
})

test('viewDepth sigue el orden de la pila y raiseView trae arriba la que estaba tapada', () => {
  let subida = 0
  const a = { id: 'a', request: () => {}, isDirty: () => false, onRaise: () => subida++ }
  const b = { id: 'b', request: () => {}, isDirty: () => false }
  assert.equal(viewDepth(a), 0)
  const offA = pushView(a)
  const offB = pushView(b)
  assert.deepEqual([viewDepth(a), viewDepth(b)], [1, 0])
  raiseView('a')
  assert.deepEqual([viewDepth(a), viewDepth(b)], [0, 1])
  assert.equal(topViewId(), 'a')
  raiseView('a')
  raiseView('no-esta')
  assert.equal(subida, 1)
  offA()
  assert.equal(viewDepth(b), 0)
  offB()
})

test('closeAllViews no cierra ninguna si alguna está ocupada', () => {
  const order: string[] = []
  const offA = pushView({ id: 'a', request: () => order.push('a'), isDirty: () => false, isBusy: () => true })
  const offB = pushView({ id: 'b', request: () => order.push('b'), isDirty: () => false })
  assert.equal(closeAllViews(), false)
  assert.deepEqual(order, [])
  offB()
  offA()
})

test('closeAllViews avisa que es una navegación antes de pedir el cierre', () => {
  const order: string[] = []
  const off = pushView({ id: 'a', request: () => order.push('cerrar'), isDirty: () => false, onNavigate: () => order.push('navegar') })
  closeAllViews()
  assert.deepEqual(order, ['navegar', 'cerrar'])
  off()
})

test('closeAllViews deja la del destino', () => {
  const order: string[] = []
  const offs = ['a', 'b'].map((id) => pushView({ id, request: () => order.push(id), isDirty: () => false }))
  assert.equal(closeAllViews('a'), true)
  assert.deepEqual(order, ['b'])
  offs.forEach((off) => off())
})
