//! `purge_retired`: deletes what keyd still holds for a removed feature.

use serde_json::{json, Value};

use super::{Client, KeydError, OP_TIMEOUT};

/// What one purge did, by name only.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct Purged {
    /// Vault entries and keychain items (`service/account`) that were deleted.
    pub removed: Vec<String>,
    /// What could not be deleted, and why.
    pub failed: Vec<String>,
}

impl Client {
    pub fn purge_retired(&self) -> Result<Purged, KeydError> {
        let (reply, _) = self.exchange(&json!({"op": "purge_retired"}), &[], Some(OP_TIMEOUT))?;
        let list = |key: &str| {
            reply
                .get(key)
                .and_then(Value::as_array)
                .map(|a| {
                    a.iter()
                        .filter_map(|v| v.as_str().map(str::to_string))
                        .collect()
                })
                .ok_or_else(|| KeydError::Broken("purge_retired: no answer".into()))
        };
        Ok(Purged {
            removed: list("removed")?,
            failed: list("failed")?,
        })
    }
}
