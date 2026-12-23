//! Which backend parses: the engine the student chose in Settings, kept where
//! an agent cannot change it (`crate::providers::engine_url`).

use super::{ParseError, Parser};
use crate::providers::engine_url::{self, Problem, Which};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// Which backend *is* the parser. Only the student's confirmed choice selects
/// one, never the `parse` row's `engine` (an agent can edit that file, and
/// `Local` keeps PDFs on this Mac where `Cloud` uploads them) nor its legacy
/// `backend` key (`local | cloud | auto`, a fallback policy whose "local"
/// named a different program). None chosen means `Cloud`.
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

    /// Where this engine lives when nothing overrides it; also the settings
    /// page's placeholder, so the two cannot differ.
    pub fn default_base_url(self) -> &'static str {
        match self {
            Engine::Cloud => CLOUD_BASE_URL,
            Engine::Local => LOCAL_BASE_URL,
        }
    }

    /// Anything that is not one of the two names — `"auto"` included — is not
    /// an engine, and is treated as if the field were absent.
    pub(super) fn parse(value: &str) -> Option<Self> {
        match value.trim() {
            "cloud" => Some(Engine::Cloud),
            "local" => Some(Engine::Local),
            _ => None,
        }
    }
}

/// Where a backend's token comes from, if it needs one.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CredentialSource {
    /// `oculus-keyd` when it is installed and the API root is MinerU's own,
    /// else the macOS keychain via `crate::providers::mineru`
    /// (`MinerUCloud::with_config`). The token never enters SQLite or the
    /// WebView.
    Keychain,
    /// Loopback to a server on this machine: nothing to authenticate.
    None,
}

impl CredentialSource {
    /// The keychain's token, for the path that runs with keyd absent. A
    /// refusal is `UnreadableCredentials`, never "no token".
    pub fn token(self) -> Result<Option<String>, ParseError> {
        match self {
            CredentialSource::Keychain => {
                crate::providers::mineru::fetch_api_key().map_err(ParseError::UnreadableCredentials)
            }
            CredentialSource::None => Ok(None),
        }
    }
}

#[derive(Debug, Clone)]
pub struct ParseConfig {
    pub engine: Engine,
    /// API root for the chosen engine: the address the student confirmed in
    /// Settings, else the default. Never the settings blob's `engineUrl`,
    /// which an agent can edit (`crate::providers::engine_url`).
    pub base_url: String,
    /// Set when `base_url` must not be used yet; `ensure_url` refuses then.
    pub(crate) url_problem: Option<Problem>,
    pub credentials: CredentialSource,
    /// Download results through the CDN's expired certificate (see
    /// `super::mineru::result_tls`). Off unless the student turns it on.
    pub accept_expired_result_cert: bool,
}

/// MinerU's published API root.
pub const CLOUD_BASE_URL: &str = "https://mineru.net/api/v4";

/// The local parse server's default origin: where MinerU's own server binds
/// by default. `engineUrl` overrides it.
pub const LOCAL_BASE_URL: &str = "http://127.0.0.1:8000";

/// The `parse` row, as far as this seam cares. Every field is optional; the
/// blob's other keys are ignored.
#[derive(Debug, Default, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub(super) struct StoredParseSettings {
    /// A string, not `Engine`: a stale value costs this field, not the row.
    /// What an earlier build kept the choice in: read once, to carry a
    /// `local` choice over to the confirmed record ([`adopt_chosen_engine`]),
    /// and never to decide a parse.
    pub(super) engine: Option<String>,
    pub(super) engine_url: Option<String>,
    pub(super) accept_expired_result_cert: Option<bool>,
}

impl ParseConfig {
    /// A client is built only from a config whose address is settled: the
    /// student confirmed it, or it is the default. Checked where a client
    /// takes a token or a PDF, so no path skips it.
    pub fn ensure_url(&self) -> Result<(), ParseError> {
        match &self.url_problem {
            None => Ok(()),
            Some(problem) => Err(ParseError::EngineAddress(
                problem.describe("the MinerU server"),
            )),
        }
    }
}

impl StoredParseSettings {
    /// Only an explicit opt-in excuses an expired certificate: missing or
    /// unreadable is off, so a result download is checked like any other.
    pub(super) fn accepts_expired_result_cert(&self) -> bool {
        self.accept_expired_result_cert == Some(true)
    }
}

/// The backend selection: the student's confirmed engine and address, and the
/// `parse` row's other settings. Nothing chosen, or a record that cannot be
/// read, resolves to the cloud default (an unreadable record also refuses the
/// parse, `ParseConfig::ensure_url`).
pub fn parse_config() -> ParseConfig {
    let stored = stored_settings().unwrap_or_default();
    config_from(stored, engine_url::confirmed(Which::Parse))
}

/// `parse_config` with its two inputs given: the `parse` row, and the record
/// of what the student chose.
pub(super) fn config_from(
    stored: StoredParseSettings,
    confirmed: Result<Option<keyd_core::engine_url::Record>, String>,
) -> ParseConfig {
    let accept_expired_result_cert = stored.accepts_expired_result_cert();
    let engine = engine_url::chosen(&confirmed)
        .and_then(Engine::parse)
        .unwrap_or(Engine::Cloud);
    let resolved = engine_url::resolve_with(
        confirmed,
        engine.as_str(),
        engine.default_base_url(),
        stored.engine_url.as_deref(),
    );
    let credentials = match engine {
        Engine::Cloud => CredentialSource::Keychain,
        Engine::Local => CredentialSource::None,
    };
    ParseConfig {
        engine,
        base_url: resolved.base_url,
        url_problem: resolved.problem,
        credentials,
        accept_expired_result_cert,
    }
}

/// The parser this install is configured for; every caller about to parse
/// comes through here. `MinerUCloud` refuses to exist without a token, so
/// `MissingCredentials` surfaces before a file is touched. A local server that
/// is not running is the first parse's `Offline`, not a construction error.
pub fn backend() -> Result<Box<dyn Parser>, ParseError> {
    let config = parse_config();
    config.ensure_url()?;
    match config.engine {
        Engine::Cloud => Ok(Box::new(super::mineru::client::MinerUCloud::with_config(
            &config,
        )?)),
        Engine::Local => Ok(Box::new(super::mineru::local::MinerULocal::new(
            &config.base_url,
        ))),
    }
}

/// Carries a `local` choice an earlier build kept only in the `parse` row over
/// to the confirmed record, once, at launch: without it that student's next
/// parse would upload PDFs to the cloud. Only while nothing is chosen; after
/// that the row is never consulted. Cloud is the default and needs no record.
pub fn adopt_chosen_engine() {
    let stored = stored_settings().unwrap_or_default();
    if !adopts_local(&stored, &engine_url::confirmed(Which::Parse)) {
        return;
    }
    match engine_url::confirm(Which::Parse, Engine::Local.as_str(), "", None) {
        Ok(()) => invalidate_config_cache(),
        Err(e) => elog!("[oculus] could not keep the local parse engine as chosen: {e}"),
    }
}

/// Whether the row's `local` is to be kept as the student's choice: only while
/// nothing is chosen. A record that cannot be read adopts nothing.
pub(super) fn adopts_local(
    stored: &StoredParseSettings,
    confirmed: &Result<Option<keyd_core::engine_url::Record>, String>,
) -> bool {
    stored.engine.as_deref().and_then(Engine::parse) == Some(Engine::Local)
        && matches!(confirmed, Ok(None))
}

/// Process-wide cache of the `parse` settings row, keyed by the database path.
/// Avoids spawning a blocking DB reader thread per PDF during a parallel sync.
static CACHED: Mutex<Option<(PathBuf, Option<StoredParseSettings>)>> = Mutex::new(None);

/// Drop the cached `parse` settings row after a settings command updates it.
pub(super) fn invalidate_config_cache() {
    engine_url::invalidate();
    *CACHED.lock().unwrap_or_else(|p| p.into_inner()) = None;
}

/// The `parse` row, decoded — cached per database path, falling back to
/// `store::setting_blocking` on a cold cache.
pub(super) fn stored_settings() -> Option<StoredParseSettings> {
    let db = crate::db::store::db_path();
    stored_settings_with(&db, |path| {
        crate::db::store::setting_blocking_at(path, "parse")
    })
}

pub(super) fn stored_settings_with(
    db: &Path,
    read: impl FnOnce(&Path) -> Option<String>,
) -> Option<StoredParseSettings> {
    let mut cache = CACHED.lock().unwrap_or_else(|p| p.into_inner());
    if let Some((cached_db, stored)) = cache.as_ref() {
        if cached_db == db {
            return stored.clone();
        }
    }
    if !db.is_file() {
        return None;
    }
    let parsed = read(db).and_then(|raw| serde_json::from_str::<StoredParseSettings>(&raw).ok());
    *cache = Some((db.to_path_buf(), parsed.clone()));
    parsed
}
