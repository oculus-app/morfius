//! `purge_retired`: deletes the saved Okta sign-in details
//! (`names::RETIRED_*`) from the vault and from the keychain items that
//! preceded it. Running it again finds nothing.

use std::sync::PoisonError;

use serde_json::json;

use super::{OpError, Reply, State};
use crate::names;
use crate::vault::KeyError;

impl State {
    /// Best effort: a vault that will not open does not keep the keychain
    /// items. The reply and the log note carry names, never values.
    pub(super) fn purge_retired(&self) -> Reply {
        let mut removed = Vec::new();
        let mut failed = Vec::new();
        match self.purge_vault() {
            Ok(names) => removed = names,
            Err(e) => failed.push(e.detail),
        }
        let _one = self
            .importing
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        for account in names::RETIRED_ACCOUNTS {
            let item = format!("{}/{account}", names::RETIRED_SERVICE);
            match self.legacy.remove(names::RETIRED_SERVICE, account) {
                Ok(true) => removed.push(item),
                Ok(false) => {}
                // Stop, so a person who said no is not asked again.
                Err(KeyError::Refused(e)) => {
                    failed.push(format!("{item}: {e}"));
                    break;
                }
                Err(KeyError::Platform(e)) => failed.push(format!("{item}: {e}")),
            }
        }
        let note = (!removed.is_empty()).then(|| format!("removed={}", removed.join(",")));
        Reply {
            note,
            ..json!({"removed": removed, "failed": failed}).into()
        }
    }

    /// The entries deleted. With no vault on disk the master key is not asked
    /// for, so this never creates one.
    fn purge_vault(&self) -> Result<Vec<String>, OpError> {
        if !crate::paths::vault(&self.data_dir).exists()
            && !crate::paths::unmoved_vault(&self.data_dir).exists()
        {
            return Ok(Vec::new());
        }
        Ok(self.vault()?.update(|entries| {
            let found: Vec<String> = entries
                .names()
                .filter(|n| n.starts_with(names::RETIRED_PREFIX))
                .map(str::to_string)
                .collect();
            for name in &found {
                entries.remove(name);
            }
            found
        })?)
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::super::testing::{call, key, state_in};
    use super::super::State;
    use crate::names;
    use crate::test_support::{OldItems, Reads, Scratch, BUILD};
    use crate::vault::{KeyError, StaticKey, Vault};

    const VOYAGE: (&str, &str) = ("com.tchan.oculus.voyage", "voyage");

    fn state_over(dir: &Scratch, items: OldItems) -> State {
        State::new(
            BUILD,
            dir.0.clone(),
            Box::new(StaticKey(key())),
            Box::new(items),
        )
    }

    fn items(refusing: bool) -> OldItems {
        let held = names::RETIRED_ACCOUNTS
            .iter()
            .map(|a| ((names::RETIRED_SERVICE, *a), Ok(Some("old".to_string()))))
            .chain([(VOYAGE, Ok(Some("pa-old".to_string())))])
            .collect();
        let items = OldItems::new(held, Reads::default());
        if refusing {
            items.failing_removal(KeyError::Refused("OSStatus -128".into()))
        } else {
            items
        }
    }

    fn vault_of(dir: &Scratch) -> Vault {
        Vault::new(crate::paths::vault(&dir.0), key())
    }

    fn fill(dir: &Scratch) {
        vault_of(dir)
            .update(|e| {
                for name in ["okta.username", "okta.password", "okta.totp_secret"] {
                    e.insert(name, "old");
                }
                e.insert(names::VOYAGE, "pa-kept");
                e.insert(names::SESSION_SSO, "kept");
            })
            .unwrap();
    }

    #[test]
    fn only_the_okta_secrets_go_and_a_second_run_finds_nothing() {
        let dir = Scratch::new("retired-purge");
        fill(&dir);
        let items = items(false);
        let gone = items.removed();
        let state = state_over(&dir, items);

        let reply = call(&state, "purge_retired", json!({})).unwrap();
        assert_eq!(
            reply,
            json!({
                "removed": [
                    "okta.password",
                    "okta.totp_secret",
                    "okta.username",
                    "com.oculus.unimelb-sso/username",
                    "com.oculus.unimelb-sso/password",
                    "com.oculus.unimelb-sso/totp_secret",
                ],
                "failed": [],
            })
        );
        let left = vault_of(&dir).load().unwrap();
        assert_eq!(
            left.names().collect::<Vec<_>>(),
            [names::SESSION_SSO, names::VOYAGE]
        );
        assert_eq!(gone.lock().unwrap().len(), 3);
        assert!(gone
            .lock()
            .unwrap()
            .iter()
            .all(|(service, _)| service == names::RETIRED_SERVICE));

        let again = call(&state, "purge_retired", json!({})).unwrap();
        assert_eq!(again, json!({"removed": [], "failed": []}));
    }

    #[test]
    fn a_refused_keychain_stops_there_and_the_vault_entries_still_go() {
        let dir = Scratch::new("retired-refused");
        fill(&dir);
        let state = state_over(&dir, items(true));

        let reply = call(&state, "purge_retired", json!({})).unwrap();
        assert_eq!(reply["removed"].as_array().unwrap().len(), 3);
        assert_eq!(reply["failed"].as_array().unwrap().len(), 1);
        assert!(!vault_of(&dir).has("okta.password").unwrap());
    }

    #[test]
    fn with_no_vault_none_is_created() {
        let dir = Scratch::new("retired-none");
        let reply = call(&state_in(&dir), "purge_retired", json!({})).unwrap();
        assert_eq!(reply, json!({"removed": [], "failed": []}));
        assert!(!crate::paths::vault(&dir.0).exists());
    }
}
