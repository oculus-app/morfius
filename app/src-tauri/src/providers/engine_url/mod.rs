//! The engine the student chose and the address they confirmed for it, for
//! the parser and the embedder: the one place an engine and its API root are
//! decided, so a key or a PDF goes only where the student said.
//!
//! The record is kept by `oculus-keyd`, which accepts a change from the app
//! alone (`keyd_core::engine_url`), or in a keychain item while keyd is
//! absent. The `parse` and `embed` rows in `oculus.db` hold an `engine` and an
//! `engineUrl` too, but an agent can edit that file, so the row's `engine` is
//! never what runs (none chosen is the cloud) and a value in `engineUrl` is
//! never used: it is reported (`Problem::Unconfirmed`) and refused until the
//! student confirms or clears it in Settings.

use std::sync::Mutex;

use keyd_core::engine_url::{Address, Record};

pub(crate) use keyd_core::engine_url::Which;

use crate::providers::credentials::{Credentialed, KeydError, Secret};

/// Why an engine has no address it may be sent to.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Problem {
    /// The settings row names an address the student never confirmed.
    Unconfirmed(String),
    /// The confirmed address could not be read, so none is assumed.
    Unreadable(String),
}

impl Problem {
    /// One sentence for the student. `what` names the engine: "the MinerU
    /// server".
    pub(crate) fn describe(&self, what: &str) -> String {
        match self {
            Problem::Unconfirmed(_) => format!(
                "The address saved for {what} was never confirmed, so nothing was sent to it. \
                 Open Settings → Library to confirm it, or clear it."
            ),
            Problem::Unreadable(detail) => format!(
                "The confirmed address for {what} could not be read ({detail}), so nothing was \
                 sent."
            ),
        }
    }
}

/// An engine's API root, and why it is not usable if it is not.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Resolved {
    pub(crate) base_url: String,
    pub(crate) problem: Option<Problem>,
}

/// The engine the student chose (`confirmed`, from `confirmed(which)`), `None`
/// while they have chosen none, and for a record that cannot be read: those
/// run as the cloud default, and an unreadable one is refused besides
/// (`resolve_with`).
pub(crate) fn chosen(confirmed: &Result<Option<Record>, String>) -> Option<&str> {
    match confirmed {
        Ok(Some(record)) => Some(record.engine.as_str()),
        _ => None,
    }
}

/// The API root for `engine`: the address the student confirmed for that
/// engine (`confirmed`, from `confirmed(which)`), else `default`. `stored` is
/// the `engineUrl` the settings row holds; it is judged, never adopted.
pub(crate) fn resolve_with(
    confirmed: Result<Option<Record>, String>,
    engine: &str,
    default: &str,
    stored: Option<&str>,
) -> Resolved {
    let base_url = match &confirmed {
        Ok(Some(record)) if record.engine == engine => {
            record.url.clone().unwrap_or_else(|| default.to_string())
        }
        _ => default.to_string(),
    };
    let problem = match confirmed {
        Err(detail) => Some(Problem::Unreadable(detail)),
        Ok(_) => stored
            .map(|url| url.trim().trim_end_matches('/'))
            .filter(|url| !url.is_empty() && *url != base_url && *url != default)
            .map(|url| Problem::Unconfirmed(url.to_string())),
    };
    Resolved { base_url, problem }
}

impl Problem {
    /// The address the settings row holds that nobody confirmed, for the
    /// Settings page to show.
    pub(crate) fn unconfirmed(problem: &Option<Problem>) -> Option<String> {
        match problem {
            Some(Problem::Unconfirmed(url)) => Some(url.clone()),
            _ => None,
        }
    }
}

/// What the process last learned of each record. Only a successful read is
/// kept, so a keyd that was briefly unreachable is asked again.
static CACHE: Mutex<[Option<Option<Record>>; 2]> = Mutex::new([None, None]);

fn slot(which: Which) -> usize {
    match which {
        Which::Parse => 0,
        Which::Embed => 1,
    }
}

fn cache() -> std::sync::MutexGuard<'static, [Option<Option<Record>>; 2]> {
    CACHE.lock().unwrap_or_else(|e| e.into_inner())
}

/// Forget what was read, after a write or in a test.
pub(crate) fn invalidate() {
    *cache() = [None, None];
}

/// The address confirmed for `which`, with the engine it was confirmed for.
pub(crate) fn confirmed(which: Which) -> Result<Option<Record>, String> {
    if let Some(known) = cache()[slot(which)].clone() {
        return Ok(known);
    }
    let read = read_confirmed(which)?;
    cache()[slot(which)] = Some(read.clone());
    Ok(read)
}

#[cfg(not(test))]
fn read_confirmed(which: Which) -> Result<Option<Record>, String> {
    read_in(
        &Credentialed::at(&crate::library::paths::data_dir()),
        which,
        || keychain_item(which).fetch(),
    )
}

/// Tests never reach the machine's keyd or keychain.
#[cfg(test)]
fn read_confirmed(_which: Which) -> Result<Option<Record>, String> {
    Ok(None)
}

/// The record keyd holds; only an absent keyd leaves it to the keychain item.
/// Any other keyd error surfaces: a refusal is not "nothing confirmed".
pub(crate) fn read_in(
    broker: &Credentialed,
    which: Which,
    keychain: impl FnOnce() -> Result<Option<String>, String>,
) -> Result<Option<Record>, String> {
    match broker.engine_url(which) {
        Err(KeydError::Absent) => match keychain()? {
            None => Ok(None),
            Some(raw) => serde_json::from_str::<serde_json::Value>(&raw)
                .ok()
                .as_ref()
                .and_then(Record::from_wire)
                .map(Some)
                .ok_or_else(|| "the saved engine address is unreadable".to_string()),
        },
        other => other.map_err(|e| e.to_string()),
    }
}

/// What Settings shows before the student confirms an address.
#[derive(serde::Serialize)]
pub struct Review {
    /// The address that would be kept.
    pub url: String,
    /// `host` or `host:port`: the name the confirmation shows, and the one
    /// `confirm` insists on being handed back.
    pub host: String,
    /// This computer: nothing leaves it, so no confirmation is asked.
    pub loopback: bool,
}

/// Reads an address the way `confirm` will, so the dialog names the host the
/// save will check.
#[tauri::command]
pub fn engine_url_review(url: String) -> Result<Review, String> {
    let address = keyd_core::engine_url::review(&url)?;
    Ok(Review {
        url: address.url,
        host: address.host,
        loopback: address.loopback,
    })
}

/// Keeps `engine` as the student's choice for `which`, with what they typed
/// as its address; an empty `url` is the engine's default address. An address away from this computer is kept only when
/// `confirmed_host` is the host it names: the student has been told that the
/// API key and the files go there. The Settings commands are the only callers.
pub(crate) fn confirm(
    which: Which,
    engine: &str,
    url: &str,
    confirmed_host: Option<&str>,
) -> Result<(), String> {
    confirm_with(which, engine, url, confirmed_host, save)
}

fn confirm_with(
    which: Which,
    engine: &str,
    url: &str,
    confirmed_host: Option<&str>,
    save: impl FnOnce(Which, &str, Option<&Address>) -> Result<(), String>,
) -> Result<(), String> {
    let url = url.trim();
    if url.is_empty() {
        save(which, engine, None)?;
        crate::elog!(
            "[oculus] {} engine set: {engine}, default address",
            which.wire()
        );
        return Ok(());
    }
    let address = keyd_core::engine_url::review(url)?;
    if !address.loopback
        && confirmed_host.map(|h| h.trim().to_lowercase()) != Some(address.host.clone())
    {
        return Err(format!(
            "{} was not confirmed. Your API key and files are sent to the address you save, so \
             it is saved only after you confirm its host.",
            address.host
        ));
    }
    save(which, engine, Some(&address))?;
    crate::elog!(
        "[oculus] {} engine address set: host={} loopback={}",
        which.wire(),
        address.host,
        address.loopback
    );
    Ok(())
}

/// Keeps `engine` as `which`'s, with `address` as its address or with `None`
/// its default. The app only: keyd refuses anyone else, and this runs only
/// from `confirm`.
pub(crate) fn save(which: Which, engine: &str, address: Option<&Address>) -> Result<(), String> {
    let broker = Credentialed::at(&crate::library::paths::data_dir());
    let result = save_in(&broker, which, engine, address, |record| {
        let item = keychain_item(which);
        match record {
            Some(json) => item.write(&json),
            None => item.delete(),
        }
    });
    invalidate();
    result
}

pub(crate) fn save_in(
    broker: &Credentialed,
    which: Which,
    engine: &str,
    address: Option<&Address>,
    keychain: impl FnOnce(Option<String>) -> Result<(), String>,
) -> Result<(), String> {
    match broker.engine_url_set(which, engine, address.map(|a| a.url.as_str())) {
        Err(KeydError::Absent) => keychain(Some(
            Record {
                engine: engine.to_string(),
                url: address.map(|a| a.url.clone()),
            }
            .to_wire()
            .to_string(),
        )),
        other => other.map_err(|e| e.to_string()),
    }
}

fn keychain_item(which: Which) -> Secret<'static> {
    Secret::new("com.tchan.oculus.engine-url", which.wire())
}

#[cfg(test)]
mod tests;
