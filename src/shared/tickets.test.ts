import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { categoriaDe, type Categoria, type Estado } from './tickets'

// Gruv tal como lo trae Sloth: los mismos datos que embebe el núcleo en Rust.
const gruv = (JSON.parse(readFileSync(new URL('../../native/core/src/features/tickets/conectores_incluidos.json', import.meta.url), 'utf8')) as { id: string; estados: Estado[] }[]).find((c) => c.id === 'gruv') as { estados: Estado[] }

/** estadoKind de renderer/src/features/tickets/parts.tsx en 0.6.4 (antes de las categorías), tal cual. */
function estadoKindViejo(k?: string): 'todo' | 'doing' | 'review' | 'error' {
  if (k === 'en_curso') return 'doing'
  if (k === 'en_revision' || k === 'en_qa' || k === 'pre_rtd') return 'review'
  if (k === 'bloqueado' || k === 'rechazado') return 'error'
  return 'todo'
}

const KIND: Record<Categoria, ReturnType<typeof estadoKindViejo>> = {
  pendiente: 'todo',
  en_curso: 'doing',
  revision: 'review',
  bloqueado: 'error',
  hecho: 'todo'
}

test('con los estados de Gruv, la categoría da el mismo color que estadoKind', () => {
  for (const k of ['en_curso', 'en_revision', 'en_qa', 'pre_rtd', 'bloqueado', 'rechazado', 'abierto', 'x', undefined]) {
    assert.equal(KIND[categoriaDe(k, [], gruv.estados)], estadoKindViejo(k), String(k))
  }
})

test('la primera lista que tiene la clave gana', () => {
  const propios: Estado[] = [{ clave: 'en_qa', nombre: 'QA', categoria: 'bloqueado' }]
  assert.equal(categoriaDe('en_qa', propios, gruv.estados), 'bloqueado')
  assert.equal(categoriaDe('en_qa', gruv.estados, propios), 'revision')
  assert.equal(categoriaDe('cerrado', gruv.estados), 'hecho')
  assert.equal(categoriaDe('x'), 'pendiente')
})
