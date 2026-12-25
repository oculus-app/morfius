//! Deletes the Okta username, password and TOTP secret an earlier build saved.
//! keyd holds the vault and deletes both its entries and the old keychain
//! items; with keyd absent the app deletes the items itself. Runs on every
//! launch and says nothing when there is nothing to delete.

use keyd_core::client::retired::Purged;
use keyd_core::names::{RETIRED_ACCOUNTS, RETIRED_SERVICE};

use crate::providers::credentials::{Credentialed, KeydError, Secret};

/// Blocking (keyd, the keychain): runs on the startup thread.
pub fn run() {
    let keyd = Credentialed::at(&crate::library::paths::data_dir());
    let done = purge(keyd.purge_retired(), |account| {
        Secret::new(RETIRED_SERVICE, account).remove()
    });
    if !done.removed.is_empty() {
        elog!(
            "[oculus] deleted the saved Okta sign-in details: {}",
            done.removed.join(", ")
        );
    }
    for why in done.failed {
        elog!("[oculus] could not delete saved Okta sign-in details: {why}");
    }
}

/// keyd's answer, or, only when it is absent, `remove` over each old item.
fn purge(
    keyd: Result<Purged, KeydError>,
    mut remove: impl FnMut(&str) -> Result<bool, String>,
) -> Purged {
    match keyd {
        Ok(done) => done,
        Err(KeydError::Absent) => {
            let mut done = Purged::default();
            for account in RETIRED_ACCOUNTS {
                let item = format!("{RETIRED_SERVICE}/{account}");
                match remove(account) {
                    Ok(true) => done.removed.push(item),
                    Ok(false) => {}
                    Err(e) => done.failed.push(format!("{item}: {e}")),
                }
            }
            done
        }
        Err(e) => Purged {
            removed: Vec::new(),
            failed: vec![e.to_string()],
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keyds_answer_stands_and_the_keychain_is_not_touched() {
        let done = Purged {
            removed: vec!["okta.password".into()],
            failed: vec![],
        };
        let out = purge(Ok(done), |_| panic!("keychain"));
        assert_eq!(out.removed, ["okta.password"]);

        let out = purge(Err(KeydError::Broken("x".into())), |_| panic!("keychain"));
        assert_eq!(out.failed.len(), 1);
    }

    #[test]
    fn without_keyd_the_old_items_go_once() {
        let mut held = vec!["username", "password"];
        let mut remove = |account: &str| {
            let found = held.contains(&account);
            held.retain(|a| *a != account);
            Ok(found)
        };
        let first = purge(Err(KeydError::Absent), &mut remove);
        assert_eq!(
            first.removed,
            [
                "com.oculus.unimelb-sso/username",
                "com.oculus.unimelb-sso/password"
            ]
        );
        assert_eq!(
            purge(Err(KeydError::Absent), &mut remove),
            Purged::default()
        );
    }
}
