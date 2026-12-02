export type Pestana = 'export' | 'import'

export function pestanaInicial(d: { kind: 'import' | 'export'; repoPath?: string }): Pestana {
  return d.kind === 'import' && d.repoPath?.trim() ? 'import' : 'export'
}
