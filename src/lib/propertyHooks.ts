import { invoke } from '@tauri-apps/api/core'
import { isTauri } from '../mock-tauri'

/** A property edit that has just been written to a note. */
export interface PropertyChange {
  path: string
  property: string
  from: string | null
  to: string | null
  noteType: string | null
}

interface HookResult { command: string, ok: boolean, message: string | null }

type HooksReport =
  | { status: 'none' }
  | { status: 'untrusted', root: string, raw: string, commands: string[] }
  | { status: 'ran', results: HookResult[] }

export interface PropertyHookUi {
  toast: (message: string | null) => void
  /** Asks whether to trust a vault's hooks. Defaults to a native confirmation dialog. */
  confirmTrust?: (commands: string[]) => Promise<boolean>
}

/** Hooks files the user already declined this session, so a board of drags asks only once. */
const declined = new Set<string>()

async function nativeConfirmTrust(commands: string[]): Promise<boolean> {
  const { ask } = await import('@tauri-apps/plugin-dialog')
  return ask(
    `This vault wants to run commands when a note property changes:\n\n${commands.join('\n')}\n\nOnly allow this if you trust the vault.`,
    { title: 'Run vault hooks?', kind: 'warning', okLabel: 'Allow', cancelLabel: 'Not now' },
  )
}

function reportFailures(results: HookResult[], ui: PropertyHookUi) {
  const failed = results.filter((result) => !result.ok)
  if (failed.length === 0) return
  const detail = failed.map((result) => `${result.command}: ${result.message ?? 'failed'}`).join('; ')
  ui.toast(`Vault hook failed: ${detail}`)
}

async function handleUntrusted(change: PropertyChange, report: Extract<HooksReport, { status: 'untrusted' }>, ui: PropertyHookUi) {
  const key = `${report.root}\n${report.raw}`
  if (declined.has(key)) return
  const allowed = await (ui.confirmTrust ?? nativeConfirmTrust)(report.commands)
  if (!allowed) {
    declined.add(key)
    return
  }
  await invoke('trust_vault_hooks', { root: report.root, raw: report.raw })
  await firePropertyHooks(change, ui)
}

/** Runs the vault's matching `.tolaria/hooks.yml` hooks. Never throws: a hook must not break the edit. */
export async function firePropertyHooks(change: PropertyChange, ui: PropertyHookUi): Promise<void> {
  if (!isTauri() || change.from === change.to) return
  try {
    const report = await invoke<HooksReport>('run_property_hooks', { change })
    if (report.status === 'ran') reportFailures(report.results, ui)
    else if (report.status === 'untrusted') await handleUntrusted(change, report, ui)
  } catch (error) {
    ui.toast(`Vault hook failed: ${error instanceof Error ? error.message : String(error)}`)
  }
}

/** Test seam: forget declined prompts. */
export function resetDeclinedHookPrompts(): void {
  declined.clear()
}
