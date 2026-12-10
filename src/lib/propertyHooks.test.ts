import { beforeEach, describe, expect, it, vi } from 'vitest'

const invoke = vi.fn()
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...args: unknown[]) => invoke(...args) }))
vi.mock('../mock-tauri', () => ({ isTauri: () => true }))

import { firePropertyHooks, resetDeclinedHookPrompts, type PropertyChange } from './propertyHooks'

const change: PropertyChange = { path: '/v/06-tasks/a.md', property: 'status', from: 'In progress', to: 'Done', noteType: 'Task' }
const untrusted = { status: 'untrusted', root: '/v', raw: 'hooks: []', commands: ['python3 x.py'] }

describe('firePropertyHooks', () => {
  const toast = vi.fn()
  beforeEach(() => { invoke.mockReset(); toast.mockReset(); resetDeclinedHookPrompts() })

  it('does nothing when the value did not change', async () => {
    await firePropertyHooks({ ...change, from: 'Done' }, { toast })
    expect(invoke).not.toHaveBeenCalled()
  })

  it('stays quiet when hooks ran fine', async () => {
    invoke.mockResolvedValue({ status: 'ran', results: [{ command: 'x', ok: true, message: null }] })
    await firePropertyHooks(change, { toast })
    expect(toast).not.toHaveBeenCalled()
  })

  it('toasts a failing hook', async () => {
    invoke.mockResolvedValue({ status: 'ran', results: [{ command: 'x', ok: false, message: 'boom' }] })
    await firePropertyHooks(change, { toast })
    expect(toast).toHaveBeenCalledWith('Vault hook failed: x: boom')
  })

  it('trusts after approval and then re-runs the change', async () => {
    invoke.mockResolvedValueOnce(untrusted).mockResolvedValueOnce(undefined).mockResolvedValueOnce({ status: 'ran', results: [] })
    await firePropertyHooks(change, { toast, confirmTrust: async () => true })
    expect(invoke.mock.calls.map((c) => c[0])).toEqual(['run_property_hooks', 'trust_vault_hooks', 'run_property_hooks'])
    expect(invoke).toHaveBeenNthCalledWith(2, 'trust_vault_hooks', { root: '/v', raw: 'hooks: []' })
  })

  it('does not trust or re-ask after a decline', async () => {
    invoke.mockResolvedValue(untrusted)
    const confirmTrust = vi.fn().mockResolvedValue(false)
    await firePropertyHooks(change, { toast, confirmTrust })
    await firePropertyHooks(change, { toast, confirmTrust })
    expect(confirmTrust).toHaveBeenCalledTimes(1)
    expect(invoke).not.toHaveBeenCalledWith('trust_vault_hooks', expect.anything())
  })

  it('reports an invalid hooks file instead of throwing', async () => {
    invoke.mockRejectedValue('Invalid .tolaria/hooks.yml: bad')
    await firePropertyHooks(change, { toast })
    expect(toast).toHaveBeenCalledWith('Vault hook failed: Invalid .tolaria/hooks.yml: bad')
  })
})
