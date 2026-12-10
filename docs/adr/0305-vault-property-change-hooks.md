---
type: ADR
id: "0305"
title: "Vault-defined hooks that run when a note property changes"
status: active
date: 2026-12-10
Platform: desktop
---

## Context

Moving a Kanban card writes `status` (and optionally a `stamp`) but nothing else reacts. Outside Tolaria, helper scripts already do follow-up work when Claude finishes a task (for example linking it into a journal), so the same change made by dragging a card leaves the vault inconsistent.

## Decision

A vault may define commands in `<vault>/.tolaria/hooks.yml` that run when a note property changes in the app.

```yaml
hooks:
  - on: property_changed        # the only event so far
    property: status
    from: In progress           # optional
    to: Done                    # optional
    type: Task                  # optional note type
    run: [python3, -I, .claude/lib/tasknote.py, journal-link, "{path}"]
    timeout_secs: 30            # optional, default 30
```

- **Trigger point.** `runFrontmatterAndApply` (`src/hooks/frontmatterOps.ts`) is the one place every app-initiated property write goes through: Kanban drops (both modes), Calendar drags, inspector edits. After the write succeeds it reports `{path, property, from, to, noteType}` to `firePropertyHooks` (`src/lib/propertyHooks.ts`), which does nothing when the value did not change. `from` comes from the cached entry before the write.
- **Not the file watcher.** Changes made by other tools (a script, Claude) do not fire hooks. Those writers already run their own follow-up, and watching files would re-trigger a hook from its own writes.
- **Execution.** The Rust command `run_property_hooks` (`src-tauri/src/property_hooks.rs`) finds the nearest ancestor of the note holding a hooks file, filters hooks (property, `from`, `to` and `type` compare case-insensitively), and spawns each `run` as an argv, never through a shell. `{path}`, `{property}`, `{from}`, `{to}` and `{type}` are substituted per argument, and the same values are passed as `TOLARIA_*` environment variables. The working directory is the vault root; a timeout kills the process. Hooks run in order, after the write, and never block or undo it.
- **Failures are visible.** A non-zero exit, a missing command, a timeout or an invalid hooks file shows a toast with the command and its stderr.
- **Trust.** A vault file that runs commands is code execution for anyone who clones the vault. Nothing runs until the user approves the exact contents of `hooks.yml`: Tolaria shows the commands, and approval stores the full file text per vault root in the app config (`hook-trust.json`). Any edit to the file asks again. A declined prompt is not repeated for that file this session.
- **Desktop only.** The browser and mobile builds have no process execution; `firePropertyHooks` returns immediately there.

## Consequences

- Dragging a card to Done can keep a journal, a log or an external system in step with no manual step.
- Hooks fire once per property write. A drop that writes `status` and a `stamp` property fires hooks for each property separately.
- The GUI app has a minimal `PATH`, so use commands such as `python3` that live in standard locations, or absolute paths.
- Prompt and toast copy is English-only for now, like the neighbouring frontmatter toasts.

## Alternatives

- **Hooks in app settings** keeps vaults from ever running code, but the hook is not versioned or moved with the scripts it calls.
- **Watch the vault for changes** would also catch external edits, but it needs a before/after diff in Rust and loops when a hook writes the note.
