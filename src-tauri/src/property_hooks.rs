//! Vault-defined hooks that run a command when a note property changes (ADR 0305).
//!
//! A vault opts in with `<vault>/.tolaria/hooks.yml`. The file is only honoured after the user
//! trusts its exact contents; any edit asks again.

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

const HOOKS_RELATIVE_PATH: &str = ".tolaria/hooks.yml";
const TRUST_FILE_NAME: &str = "hook-trust.json";
const DEFAULT_TIMEOUT_SECS: u64 = 30;
const MAX_OUTPUT_CHARS: usize = 400;

#[derive(Debug, Deserialize, PartialEq)]
struct HooksConfig {
    #[serde(default)]
    hooks: Vec<HookDef>,
}

#[derive(Debug, Deserialize, PartialEq)]
struct HookDef {
    on: String,
    property: String,
    from: Option<String>,
    to: Option<String>,
    #[serde(rename = "type")]
    note_type: Option<String>,
    run: Vec<String>,
    timeout_secs: Option<u64>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PropertyChange {
    pub path: String,
    pub property: String,
    pub from: Option<String>,
    pub to: Option<String>,
    pub note_type: Option<String>,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct HookResult {
    pub command: String,
    pub ok: bool,
    pub message: Option<String>,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum HooksReport {
    /// No hooks file, or nothing in it matches this change.
    None,
    /// The hooks file has not been trusted (or changed since). Carries what the user must approve.
    #[serde(rename_all = "camelCase")]
    Untrusted {
        root: String,
        raw: String,
        commands: Vec<String>,
    },
    Ran {
        results: Vec<HookResult>,
    },
}

fn eq_ci(a: &str, b: &str) -> bool {
    a.trim().eq_ignore_ascii_case(b.trim())
}

fn optional_matches(expected: &Option<String>, actual: &Option<String>) -> bool {
    match expected {
        None => true,
        Some(want) => actual.as_deref().is_some_and(|got| eq_ci(want, got)),
    }
}

fn hook_matches(hook: &HookDef, change: &PropertyChange) -> bool {
    hook.on == "property_changed"
        && !hook.run.is_empty()
        && eq_ci(&hook.property, &change.property)
        && optional_matches(&hook.from, &change.from)
        && optional_matches(&hook.to, &change.to)
        && optional_matches(&hook.note_type, &change.note_type)
}

/// Nearest ancestor of `note_path` that holds a hooks file.
fn find_hooks_root(note_path: &Path) -> Option<PathBuf> {
    note_path
        .ancestors()
        .skip(1)
        .find(|dir| dir.join(HOOKS_RELATIVE_PATH).is_file())
        .map(Path::to_path_buf)
}

fn expand(arg: &str, change: &PropertyChange) -> String {
    arg.replace("{path}", &change.path)
        .replace("{property}", &change.property)
        .replace("{from}", change.from.as_deref().unwrap_or(""))
        .replace("{to}", change.to.as_deref().unwrap_or(""))
        .replace("{type}", change.note_type.as_deref().unwrap_or(""))
}

fn display_command(argv: &[String]) -> String {
    argv.join(" ")
}

fn trust_store_path() -> Result<PathBuf, String> {
    crate::app_config::preferred_app_config_path(TRUST_FILE_NAME)
}

fn read_trust(store: &Path) -> BTreeMap<String, String> {
    std::fs::read_to_string(store)
        .ok()
        .and_then(|raw| serde_json::from_str(&raw).ok())
        .unwrap_or_default()
}

fn is_trusted(store: &Path, root: &Path, raw: &str) -> bool {
    read_trust(store)
        .get(&root.to_string_lossy().to_string())
        .is_some_and(|trusted| trusted == raw)
}

fn record_trust(store: &Path, root: &Path, raw: &str) -> Result<(), String> {
    let mut map = read_trust(store);
    map.insert(root.to_string_lossy().to_string(), raw.to_string());
    if let Some(parent) = store.parent() {
        std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let json = serde_json::to_string_pretty(&map).map_err(|e| e.to_string())?;
    std::fs::write(store, json).map_err(|e| e.to_string())
}

fn truncate(text: &str) -> String {
    let trimmed = text.trim();
    if trimmed.chars().count() <= MAX_OUTPUT_CHARS {
        return trimmed.to_string();
    }
    trimmed.chars().take(MAX_OUTPUT_CHARS).collect::<String>() + "…"
}

fn run_hook(root: &Path, hook: &HookDef, change: &PropertyChange) -> HookResult {
    let argv: Vec<String> = hook.run.iter().map(|arg| expand(arg, change)).collect();
    let command = display_command(&argv);
    let failed = |message: String| HookResult {
        command: command.clone(),
        ok: false,
        message: Some(message),
    };
    let mut child = match Command::new(&argv[0])
        .args(&argv[1..])
        .current_dir(root)
        .env("TOLARIA_VAULT", root)
        .env("TOLARIA_NOTE_PATH", &change.path)
        .env("TOLARIA_PROPERTY", &change.property)
        .env("TOLARIA_FROM", change.from.as_deref().unwrap_or(""))
        .env("TOLARIA_TO", change.to.as_deref().unwrap_or(""))
        .env(
            "TOLARIA_NOTE_TYPE",
            change.note_type.as_deref().unwrap_or(""),
        )
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
    {
        Ok(child) => child,
        Err(error) => return failed(error.to_string()),
    };
    let deadline =
        Instant::now() + Duration::from_secs(hook.timeout_secs.unwrap_or(DEFAULT_TIMEOUT_SECS));
    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                let mut stderr = String::new();
                if let Some(mut pipe) = child.stderr.take() {
                    let _ = pipe.read_to_string(&mut stderr);
                }
                return if status.success() {
                    HookResult {
                        command,
                        ok: true,
                        message: None,
                    }
                } else {
                    failed(format!("exited with {status}: {}", truncate(&stderr)))
                };
            }
            Ok(None) if Instant::now() >= deadline => {
                let _ = child.kill();
                let _ = child.wait();
                return failed("timed out".to_string());
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(50)),
            Err(error) => return failed(error.to_string()),
        }
    }
}

fn load(root: &Path) -> Result<(String, HooksConfig), String> {
    let raw = std::fs::read_to_string(root.join(HOOKS_RELATIVE_PATH)).map_err(|e| e.to_string())?;
    let config =
        serde_yaml::from_str(&raw).map_err(|e| format!("Invalid {HOOKS_RELATIVE_PATH}: {e}"))?;
    Ok((raw, config))
}

pub(crate) fn fire_with_store(
    change: &PropertyChange,
    store: &Path,
) -> Result<HooksReport, String> {
    let Some(root) = find_hooks_root(Path::new(&change.path)) else {
        return Ok(HooksReport::None);
    };
    let (raw, config) = load(&root)?;
    let matching: Vec<&HookDef> = config
        .hooks
        .iter()
        .filter(|h| hook_matches(h, change))
        .collect();
    if matching.is_empty() {
        return Ok(HooksReport::None);
    }
    if !is_trusted(store, &root, &raw) {
        return Ok(HooksReport::Untrusted {
            root: root.to_string_lossy().to_string(),
            raw,
            commands: config
                .hooks
                .iter()
                .map(|h| display_command(&h.run))
                .collect(),
        });
    }
    Ok(HooksReport::Ran {
        results: matching
            .iter()
            .map(|hook| run_hook(&root, hook, change))
            .collect(),
    })
}

pub(crate) fn trust_with_store(store: &Path, root: &str, raw: &str) -> Result<(), String> {
    let root = Path::new(root);
    let (on_disk, _) = load(root)?;
    if on_disk != raw {
        return Err(format!(
            "{HOOKS_RELATIVE_PATH} changed since it was shown; review it again"
        ));
    }
    record_trust(store, root, raw)
}

async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tokio::task::spawn_blocking(work)
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn run_property_hooks(change: PropertyChange) -> Result<HooksReport, String> {
    blocking(move || fire_with_store(&change, &trust_store_path()?)).await
}

#[tauri::command]
pub async fn trust_vault_hooks(root: String, raw: String) -> Result<(), String> {
    blocking(move || trust_with_store(&trust_store_path()?, &root, &raw)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    fn change(vault: &Path, to: &str) -> PropertyChange {
        PropertyChange {
            path: vault.join("06-tasks/a.md").to_string_lossy().to_string(),
            property: "status".into(),
            from: Some("In progress".into()),
            to: Some(to.into()),
            note_type: Some("Task".into()),
        }
    }

    fn vault_with(hooks: &str) -> (tempfile::TempDir, PathBuf) {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(dir.path().join(".tolaria")).unwrap();
        std::fs::create_dir_all(dir.path().join("06-tasks")).unwrap();
        std::fs::write(dir.path().join(HOOKS_RELATIVE_PATH), hooks).unwrap();
        let store = dir.path().join("trust.json");
        (dir, store)
    }

    const TOUCH: &str = "hooks:\n  - on: property_changed\n    property: status\n    to: done\n    type: Task\n    run: [touch, \"fired-{to}\"]\n";

    #[test]
    fn matches_case_insensitively_and_respects_filters() {
        let (dir, _) = vault_with(TOUCH);
        let config = load(dir.path()).unwrap().1;
        assert!(hook_matches(&config.hooks[0], &change(dir.path(), "Done")));
        assert!(!hook_matches(
            &config.hooks[0],
            &change(dir.path(), "Backlog")
        ));
        let mut other_type = change(dir.path(), "Done");
        other_type.note_type = Some("Project".into());
        assert!(!hook_matches(&config.hooks[0], &other_type));
    }

    #[test]
    fn untrusted_vault_asks_instead_of_running() {
        let (dir, store) = vault_with(TOUCH);
        let report = fire_with_store(&change(dir.path(), "Done"), &store).unwrap();
        assert!(matches!(report, HooksReport::Untrusted { .. }));
        assert!(!dir.path().join("fired-Done").exists());
    }

    #[test]
    fn trusted_vault_runs_in_vault_root_with_expanded_args() {
        let (dir, store) = vault_with(TOUCH);
        let HooksReport::Untrusted { root, raw, .. } =
            fire_with_store(&change(dir.path(), "Done"), &store).unwrap()
        else {
            panic!("expected untrusted");
        };
        trust_with_store(&store, &root, &raw).unwrap();
        let report = fire_with_store(&change(dir.path(), "Done"), &store).unwrap();
        let HooksReport::Ran { results } = report else {
            panic!("expected ran")
        };
        assert!(results[0].ok, "{:?}", results[0]);
        assert!(dir.path().join("fired-Done").exists());
    }

    #[test]
    fn editing_the_hooks_file_revokes_trust() {
        let (dir, store) = vault_with(TOUCH);
        record_trust(&store, dir.path(), TOUCH).unwrap();
        std::fs::write(
            dir.path().join(HOOKS_RELATIVE_PATH),
            format!("{TOUCH}# edited\n"),
        )
        .unwrap();
        let report = fire_with_store(&change(dir.path(), "Done"), &store).unwrap();
        assert!(matches!(report, HooksReport::Untrusted { .. }));
    }

    #[test]
    fn trust_refuses_content_that_changed_since_it_was_shown() {
        let (dir, store) = vault_with(TOUCH);
        let root = dir.path().to_string_lossy().to_string();
        assert!(trust_with_store(&store, &root, "hooks: []\n").is_err());
    }

    #[test]
    fn failing_and_missing_commands_are_reported_not_swallowed() {
        let hooks = "hooks:\n  - {on: property_changed, property: status, run: [sh, -c, \"echo boom >&2; exit 3\"]}\n  - {on: property_changed, property: status, run: [definitely-not-a-command]}\n";
        let (dir, store) = vault_with(hooks);
        record_trust(&store, dir.path(), hooks).unwrap();
        let HooksReport::Ran { results } =
            fire_with_store(&change(dir.path(), "Done"), &store).unwrap()
        else {
            panic!("expected ran");
        };
        assert!(!results[0].ok && results[0].message.as_deref().unwrap().contains("boom"));
        assert!(!results[1].ok);
    }

    #[test]
    fn slow_commands_time_out() {
        let hooks = "hooks:\n  - {on: property_changed, property: status, timeout_secs: 1, run: [sleep, \"5\"]}\n";
        let (dir, store) = vault_with(hooks);
        record_trust(&store, dir.path(), hooks).unwrap();
        let HooksReport::Ran { results } =
            fire_with_store(&change(dir.path(), "Done"), &store).unwrap()
        else {
            panic!("expected ran");
        };
        assert_eq!(results[0].message.as_deref(), Some("timed out"));
    }

    #[test]
    fn notes_outside_a_hooked_vault_do_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let report =
            fire_with_store(&change(dir.path(), "Done"), &dir.path().join("t.json")).unwrap();
        assert_eq!(report, HooksReport::None);
    }
}
