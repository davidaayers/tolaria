import { describe, expect, it } from 'vitest'
import type { VaultEntry } from '../types'
import { availableViewFields, findViewFileEntry } from './useAppViewActions'

describe('availableViewFields', () => {
  it('offers archived as a built-in saved-view field', () => {
    expect(availableViewFields([])).toContain('archived')
  })
})

describe('findViewFileEntry', () => {
  const entry = (path: string) => ({ path, filename: path.split('/').pop(), fileKind: 'text' }) as VaultEntry
  const entries = [
    entry('/vault-a/views/board.yml'),
    entry('/vault-b/views/board.yml'),
    entry('/vault-a/notes/board.yml'),
  ]

  it('finds the View file inside the owning vault', () => {
    expect(findViewFileEntry(entries, '/vault-b', 'board.yml')?.path).toBe('/vault-b/views/board.yml')
  })

  it('ignores same-named files outside the views folder', () => {
    expect(findViewFileEntry([entries[2]], '/vault-a', 'board.yml')).toBeNull()
  })

  it('returns null when the View file is not in the entries', () => {
    expect(findViewFileEntry(entries, '/vault-c', 'board.yml')).toBeNull()
  })
})
