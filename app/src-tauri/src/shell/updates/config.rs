//! What `plugins.updater` in `tauri.conf.json` says, read without building an
//! updater: whether this build can verify an update at all (`docs/updater.md`).

use tauri::AppHandle;

/// The pubkey the repository ships until the owner generates a signing key.
/// `app/scripts/updater-key.mjs` holds the same string and fails a release
/// that still carries it; `scripts/updater.test.mjs` keeps the two equal.
pub(super) const PUBKEY_PLACEHOLDER: &str = "REPLACE_WITH_UPDATER_PUBLIC_KEY";

/// The configured public key, if the config names one.
fn pubkey(app: &AppHandle) -> Option<String> {
    let config = app.config().plugins.0.get("updater")?;
    Some(config.get("pubkey")?.as_str()?.to_owned())
}

/// A build with no real key can never verify an update, so it never asks for one.
pub(super) fn is_configured(app: &AppHandle) -> bool {
    pubkey(app).is_some_and(|key| usable(&key))
}

/// A copy installed from the Microsoft Store (an MSIX package) sits in a
/// read-only `WindowsApps` folder and is updated by the Store, never by us.
pub(super) fn store_managed() -> bool {
    cfg!(windows) && std::env::current_exe().is_ok_and(|exe| in_windows_apps(&exe))
}

fn in_windows_apps(exe: &std::path::Path) -> bool {
    // Split on both separators, so the test reads a Windows path on any OS.
    exe.to_string_lossy()
        .split(['\\', '/'])
        .any(|part| part.eq_ignore_ascii_case("WindowsApps"))
}

pub(super) fn usable(pubkey: &str) -> bool {
    let key = pubkey.trim();
    !key.is_empty() && key != PUBKEY_PLACEHOLDER
}

#[cfg(test)]
mod tests {
    use super::{in_windows_apps, usable, PUBKEY_PLACEHOLDER};
    use base64::Engine;
    use std::path::Path;

    const CONFIG: &str = include_str!("../../../tauri.conf.json");

    fn updater() -> serde_json::Value {
        let config: serde_json::Value =
            serde_json::from_str(CONFIG).expect("tauri.conf.json parses");
        config["plugins"]["updater"].clone()
    }

    #[test]
    fn the_placeholder_and_a_blank_key_are_not_usable() {
        assert!(!usable(PUBKEY_PLACEHOLDER));
        assert!(!usable("  "));
        assert!(usable(
            "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IEQxOTBCMUJDQTU4NjQwRDAK"
        ));
    }

    #[test]
    fn a_store_package_is_told_by_its_folder() {
        assert!(in_windows_apps(Path::new(
            r"C:\Program Files\WindowsApps\Oculus_1.0.0.0_x64__abc\oculus-app.exe"
        )));
        assert!(in_windows_apps(Path::new(
            "/c/Program Files/windowsapps/Oculus/oculus-app.exe"
        )));
        assert!(!in_windows_apps(Path::new(
            r"C:\Users\a\AppData\Local\Oculus\oculus-app.exe"
        )));
        assert!(!in_windows_apps(Path::new(
            "/Applications/Oculus.app/Contents/MacOS/app"
        )));
    }

    #[test]
    fn the_shipped_pubkey_is_the_placeholder_or_a_minisign_key() {
        let config = updater();
        let key = config["pubkey"].as_str().expect("plugins.updater.pubkey");
        if key == PUBKEY_PLACEHOLDER {
            return;
        }
        let decoded = base64::engine::general_purpose::STANDARD
            .decode(key)
            .expect("the pubkey is base64, as `tauri signer generate` prints it");
        let text = String::from_utf8(decoded).expect("the pubkey decodes to text");
        assert!(text.starts_with("untrusted comment: minisign public key"));
    }

    #[test]
    fn updates_come_from_the_latest_releases_manifest_over_https() {
        let config = updater();
        let endpoints = config["endpoints"]
            .as_array()
            .expect("plugins.updater.endpoints");
        assert_eq!(
            endpoints.len(),
            1,
            "one endpoint: a second would be a second place to trust"
        );
        let url = endpoints[0].as_str().unwrap();
        assert!(url.starts_with("https://github.com/"), "{url}");
        assert!(
            url.ends_with("/releases/latest/download/latest.json"),
            "{url}"
        );
        assert_eq!(config["windows"]["installMode"], "passive");
    }
}
