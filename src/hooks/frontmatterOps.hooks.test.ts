import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { VaultEntry } from '../types'

const fire = vi.fn()
vi.mock('../lib/propertyHooks', () => ({ firePropertyHooks: (...args: unknown[]) => fire(...args) }))
vi.mock('../mock-tauri', async (original) => ({ ...(await original<object>()), isTauri: () => true }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn().mockResolvedValue('---\nstatus: Done\n---\n') }))

import { runFrontmatterAndApply } from './frontmatterOps'

const entry = { path: '/v/a.md', isA: 'Task', status: 'In progress', properties: { Area: 'ops' } } as unknown as VaultEntry
const callbacks = () => ({ updateTab: vi.fn(), updateEntry: vi.fn(), toast: vi.fn(), getEntry: () => entry })

describe('property hooks from frontmatter edits', () => {
  beforeEach(() => fire.mockReset())

  it('reports the before and after value of a status edit', async () => {
    await runFrontmatterAndApply({ op: 'update', path: '/v/a.md', key: 'status', value: 'Done', callbacks: callbacks() })
    expect(fire).toHaveBeenCalledWith(
      { path: '/v/a.md', property: 'status', from: 'In progress', to: 'Done', noteType: 'Task' },
      expect.anything(),
    )
  })

  it('reads custom property history and reports deletes as null', async () => {
    await runFrontmatterAndApply({ op: 'delete', path: '/v/a.md', key: 'Area', callbacks: callbacks() })
    expect(fire.mock.calls[0]?.[0]).toMatchObject({ from: 'ops', to: null })
  })
})
