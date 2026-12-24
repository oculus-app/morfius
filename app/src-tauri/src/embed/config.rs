//! Which backend embeds: the engine the student chose in Settings, kept where
//! an agent cannot change it (`crate::providers::engine_url`).

use serde::{Deserialize, Serialize};

use super::{voyage, EmbedError, Embedder};
use crate::providers::engine_url::{self, Problem, Which};

/// Which backend is the embedder. An unknown value is treated as absent (so
/// `Cloud`), never guessed at. `Local` names a backend that does not ship yet;
/// the setting can express it so it need not be migrated when one does.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Engine {
    Cloud,
    Local,
}

impl Engine {
    pub fn as_str(self) -> &'static str {
        match self {
            Engine::Cloud => "cloud",
            Engine::Local => "local",
        }
    }

    /// Anything else — including the parse row's `"auto"` — is not an engine.
    pub(super) fn parse(value: &str) -> Option<Self> {
        match value.trim() {
            "cloud" => Some(Engine::Cloud),
            "local" => Some(Engine::Local),
            _ => None,
        }
    }
}

/// Where a backend's key comes from, if it needs one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CredentialSource {
    /// `oculus-keyd` when it is installed and the API root is Voyage's own,
    /// else the macOS keychain via `crate::providers::voyage`
    /// (`VoyageCloud::with_config`). The key never enters SQLite or the
    /// WebView.
    Keychain,
    /// Loopback to a process on this machine: nothing to authenticate.
    None,
}

impl CredentialSource {
    pub fn key(self) -> Result<Option<String>, EmbedError> {
        match self {
            CredentialSource::Keychain => {
                crate::providers::voyage::fetch_api_key().map_err(EmbedError::UnreadableCredentials)
            }
            CredentialSource::None => Ok(None),
        }
    }
}

#[derive(Debug, Clone)]
pub struct EmbedConfig {
    pub engine: Engine,
    /// API root for the chosen engine: the address the student confirmed in
    /// Settings, else the default. Never the settings blob's `engineUrl`,
    /// which an agent can edit (`crate::providers::engine_url`).
    pub base_url: String,
    /// Set when `base_url` must not be used yet; `ensure_url` refuses then.
    pub(crate) url_problem: Option<Problem>,
    pub credentials: CredentialSource,
}

impl EmbedConfig {
    /// A client is built only from a config whose address is settled: the
    /// student confirmed it, or it is the default. Checked where a client
    /// takes a key, so no path skips it.
    pub fn ensure_url(&self) -> Result<(), EmbedError> {
        match &self.url_problem {
            None => Ok(()),
            Some(problem) => Err(EmbedError::EngineAddress(problem.describe("Voyage"))),
        }
    }
}

/// Voyage's published API root.
pub const CLOUD_BASE_URL: &str = "https://api.voyageai.com/v1";

/// A local embedder's default origin — not the parse server's port; they are
/// separate programs.
pub const LOCAL_BASE_URL: &str = "http://127.0.0.1:9548";

/// The `embed` row, as far as this seam cares. Every field is optional because
/// the blob holds other settings too.
#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub(super) struct StoredEmbedSettings {
    /// Judged, never used (`engine_url::resolve_with`). The row's own `engine`
    /// is not read: the choice is the confirmed record's.
    pub(super) engine_url: Option<String>,
    /// When the student ticked that they opted out of Voyage's training use.
    /// Only a non-empty string counts; `commands::embed_set_voyage_opt_out`
    /// writes it.
    pub(super) voyage_opt_out_confirmed_at: Option<String>,
}

impl StoredEmbedSettings {
    pub(super) fn voyage_opt_out_confirmed(&self) -> bool {
        self.voyage_opt_out_confirmed_at
            .as_deref()
            .is_some_and(|at| !at.trim().is_empty())
    }
}

/// Has the student confirmed they opted out of Voyage's training use? Page
/// images and queries go to Voyage only once they have.
pub fn voyage_opt_out_confirmed() -> bool {
    stored_settings().is_some_and(|stored| stored.voyage_opt_out_confirmed())
}

/// The backend selection: the student's confirmed engine and address. Nothing
/// chosen, or anything unreadable, resolves to the cloud default.
pub fn embed_config() -> EmbedConfig {
    let stored = stored_settings().unwrap_or_default();
    config_from(stored, engine_url::confirmed(Which::Embed))
}

/// `embed_config` with its two inputs given: the `embed` row, and the record
/// of what the student chose.
pub(super) fn config_from(
    stored: StoredEmbedSettings,
    confirmed: Result<Option<keyd_core::engine_url::Record>, String>,
) -> EmbedConfig {
    let engine = engine_url::chosen(&confirmed)
        .and_then(Engine::parse)
        .unwrap_or(Engine::Cloud);
    let default = match engine {
        Engine::Cloud => CLOUD_BASE_URL,
        Engine::Local => LOCAL_BASE_URL,
    };
    let resolved = engine_url::resolve_with(
        confirmed,
        engine.as_str(),
        default,
        stored.engine_url.as_deref(),
    );
    let credentials = match engine {
        Engine::Cloud => CredentialSource::Keychain,
        Engine::Local => CredentialSource::None,
    };
    EmbedConfig {
        engine,
        base_url: resolved.base_url,
        url_problem: resolved.problem,
        credentials,
    }
}

/// The embedder this app's settings select. Every call site about to embed
/// goes through here rather than naming a client. The cloud embedder refuses
/// until the student has confirmed their Voyage opt-out, before any key is read.
pub fn backend() -> Result<Box<dyn Embedder>, EmbedError> {
    let config = embed_config();
    config.ensure_url()?;
    match config.engine {
        Engine::Cloud => {
            if !voyage_opt_out_confirmed() {
                return Err(EmbedError::OptOutUnconfirmed);
            }
            Ok(Box::new(voyage::client::VoyageCloud::with_config(&config)?))
        }
        // No local client exists in this process. `NotReady`, never a fallback
        // to the cloud: that would embed into a space the user did not choose.
        Engine::Local => Err(EmbedError::NotReady {
            backend: "local".into(),
        }),
    }
}

/// The `embed` row, decoded.
fn stored_settings() -> Option<StoredEmbedSettings> {
    // Reached from async Tauri commands, where a `block_on` would panic; see
    // `store::setting_blocking`.
    serde_json::from_str(&crate::db::store::setting_blocking("embed")?).ok()
}
