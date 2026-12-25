//! What the app last left in each installed skill's folder.
//!
//! `agents/skills-installed/` is the app's, but a Codex thread can write all
//! of `agents/`, and an installed skill is read by every CLI as a procedure
//! to follow. `lock.json` records each folder's hash, yet it sits in the same
//! writable folder, so an agent can rewrite both. This copy is in the state
//! folder (`installed-skills.json`), where no agent writes (`*.json` there is
//! protected on every bridge), and is changed only by an install, an update
//! or a removal. A thread does not start while a folder differs from it:
//! [`verify`].

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use super::{installed_dir, installed_names, lock};

const SEAL_NAME: &str = "installed-skills.json";

fn path(data_dir: &Path) -> PathBuf {
    crate::library::paths::state_dir(data_dir).join(SEAL_NAME)
}

/// The seal as saved; `None` in a library from before it existed.
fn saved(data_dir: &Path) -> Option<BTreeMap<String, String>> {
    let text = std::fs::read_to_string(path(data_dir)).ok()?;
    serde_json::from_str(&text).ok()
}

/// The sealed hash of each installed skill by name. Without a seal a folder is
/// sealed as it is only if it still matches its lock entry, so a skill changed
/// since its install stays unsealed.
fn read(data_dir: &Path) -> BTreeMap<String, String> {
    if let Some(sealed) = saved(data_dir) {
        return sealed;
    }
    let root = installed_dir(data_dir);
    let held = lock::read(&root);
    installed_names(data_dir)
        .into_iter()
        .filter_map(|name| {
            let entry = held.skills.get(&name)?;
            let now = lock::folder_hash(&root.join(&name)).ok()?;
            (now == entry.hash).then_some((name, now))
        })
        .collect()
}

fn store(data_dir: &Path, sealed: &BTreeMap<String, String>) -> Result<(), String> {
    crate::runtime::atomic_write::json(&path(data_dir), sealed)
        .map_err(|e| format!("cannot seal the installed skills: {e}"))
}

/// Seals `name`'s folder as it is now: call it only right after the app
/// installed or updated that folder itself.
pub fn set(data_dir: &Path, name: &str) -> Result<(), String> {
    let mut sealed = read(data_dir);
    sealed.insert(
        name.to_string(),
        lock::folder_hash(&installed_dir(data_dir).join(name))?,
    );
    store(data_dir, &sealed)
}

/// Forgets a removed skill.
pub fn forget(data_dir: &Path, name: &str) -> Result<(), String> {
    let mut sealed = read(data_dir);
    if sealed.remove(name).is_some() {
        store(data_dir, &sealed)?;
    }
    Ok(())
}

/// The installed skills whose folder is not what the app left.
pub fn changed(data_dir: &Path) -> Vec<String> {
    let sealed = read(data_dir);
    let root = installed_dir(data_dir);
    installed_names(data_dir)
        .into_iter()
        .filter(|name| {
            lock::folder_hash(&root.join(name))
                .ok()
                .is_none_or(|now| sealed.get(name) != Some(&now))
        })
        .collect()
}

/// Refuses to start a thread beside an installed skill the app did not leave.
/// A library with no seal gets one here, before any agent runs: the lock it is
/// made from is the agents' to write, so it is trusted once.
pub fn verify(data_dir: &Path) -> Result<(), String> {
    if saved(data_dir).is_none() && !installed_names(data_dir).is_empty() {
        store(data_dir, &read(data_dir))?;
    }
    let changed = changed(data_dir);
    if changed.is_empty() {
        return Ok(());
    }
    Err(format!(
        "Not starting: the installed skill {} is not as Morfius left it (an agent that ran in \
         this folder may have changed it), and every agent would follow it. Remove it in \
         Settings → Skills and MCP, and install it again if you want it.",
        changed.join(", ")
    ))
}
