//! The one network destination a Claude thread's sandbox is granted: the TTS
//! server the student set in Settings, so `oculus studio narrate` reaches it.
//!
//! The `voice` row in `oculus.db` names that server too, but an agent can edit
//! that file, and the grant is computed by the unsandboxed app at every spawn:
//! a host an agent wrote there would be reachable from every later thread. So
//! the grant is its own record in the state folder (`voice-server.json`),
//! written only when the student saves the voice in Settings
//! ([`set`]) and, once, at launch for a server an earlier build kept only in
//! the row ([`adopt`]). Its `*.json` name is under the state folder's deny on
//! every bridge, and no Codex root includes it.

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::{server_host, VoiceSettings};

const GRANT_NAME: &str = "voice-server.json";

#[derive(Serialize, Deserialize)]
struct Grant {
    host: String,
    port: u16,
}

fn path(data_dir: &Path) -> PathBuf {
    crate::library::paths::state_dir(data_dir).join(GRANT_NAME)
}

/// The server a thread's sandbox may reach: what the student last saved, as
/// `(host, port)`. `None` with nothing saved, or a record that cannot be read.
pub fn granted_host(data_dir: &Path) -> Option<(String, u16)> {
    let text = std::fs::read_to_string(path(data_dir)).ok()?;
    let grant = serde_json::from_str::<Grant>(&text).ok()?;
    (!grant.host.is_empty() && !grant.host.contains('*')).then_some((grant.host, grant.port))
}

/// Keeps the server `settings` names as the grant, or none when it names no
/// server. Only the Settings command calls it.
pub(crate) fn set(data_dir: &Path, settings: &VoiceSettings) -> Result<(), String> {
    match server_host(settings) {
        Some((host, port)) => {
            crate::runtime::atomic_write::json(&path(data_dir), &Grant { host, port })
        }
        None => match std::fs::remove_file(path(data_dir)) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => {
                Err(format!("cannot clear the narration server grant: {e}"))
            }
            _ => Ok(()),
        },
    }
}

/// Carries a server an earlier build kept only in the `voice` row over to the
/// grant, once, at launch, while none is recorded: without it that student's
/// threads would lose the route to their server. After that the row is never
/// consulted.
pub fn adopt(data_dir: &Path, row: &VoiceSettings) {
    if path(data_dir).exists() || server_host(row).is_none() {
        return;
    }
    if let Err(e) = set(data_dir, row) {
        elog!("[oculus] could not keep the narration server as granted: {e}");
    }
}
