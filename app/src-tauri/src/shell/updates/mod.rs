//! Updates: the installed app asks GitHub's latest release for `latest.json`,
//! and installs a newer signed build on the student's say-so
//! (`docs/updater.md`). The check and the install are commands of our own, so
//! no `updater:*` permission is granted to the webview.

mod config;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{AppHandle, State};
use tauri_plugin_updater::{Update, UpdaterExt};

/// A check that gets no answer says so rather than spinning. A download has no
/// such limit: the bundle is large and a slow connection is not a failure.
const CHECK_TIMEOUT: Duration = Duration::from_secs(20);

/// The update a check found, held until the student installs it.
#[derive(Default)]
pub struct Updates {
    pending: Mutex<Option<Update>>,
    installing: AtomicBool,
}

#[derive(Serialize)]
#[serde(tag = "state", rename_all = "camelCase")]
pub enum Checked {
    /// The Microsoft Store updates this copy.
    Managed,
    /// No signing key is configured, so this build cannot verify an update.
    Unconfigured,
    UpToDate,
    #[serde(rename_all = "camelCase")]
    Available {
        version: String,
        current_version: String,
        notes: Option<String>,
        /// The release's `pub_date`, as `latest.json` gives it.
        published: Option<String>,
    },
}

#[derive(Clone, Serialize)]
#[serde(tag = "event", rename_all = "camelCase")]
pub enum Progress {
    Downloading { downloaded: u64, total: Option<u64> },
    Installing,
}

#[tauri::command]
pub async fn update_check(app: AppHandle, updates: State<'_, Updates>) -> Result<Checked, String> {
    if config::store_managed() {
        return Ok(Checked::Managed);
    }
    if !config::is_configured(&app) {
        return Ok(Checked::Unconfigured);
    }
    let updater = app
        .updater_builder()
        .timeout(CHECK_TIMEOUT)
        .build()
        .map_err(|e| e.to_string())?;
    let found = updater.check().await.map_err(|e| e.to_string())?;
    let checked = match &found {
        None => Checked::UpToDate,
        Some(update) => Checked::Available {
            version: update.version.clone(),
            current_version: update.current_version.clone(),
            notes: update.body.clone().filter(|notes| !notes.trim().is_empty()),
            published: update
                .raw_json
                .get("pub_date")
                .and_then(|d| d.as_str())
                .map(str::to_owned),
        },
    };
    *updates.pending.lock().unwrap() = found;
    Ok(checked)
}

/// Downloads the update the last check found, verifies its signature, installs
/// it and restarts. Returns only when something failed; on success the app is
/// already on its way out.
#[tauri::command]
pub async fn update_install(
    app: AppHandle,
    updates: State<'_, Updates>,
    on_progress: Channel<Progress>,
) -> Result<(), String> {
    let update = updates.pending.lock().unwrap().clone();
    let Some(update) = update else {
        return Err("No update is waiting. Check for updates first.".into());
    };
    if updates.installing.swap(true, Ordering::SeqCst) {
        return Err("An update is already installing.".into());
    }
    let result = install(&app, &update, &on_progress).await;
    if result.is_err() {
        updates.installing.store(false, Ordering::SeqCst);
    }
    result
}

async fn install(
    app: &AppHandle,
    update: &Update,
    on_progress: &Channel<Progress>,
) -> Result<(), String> {
    let mut downloaded = 0u64;
    let mut sent = 0u64;
    let bytes = update
        .download(
            |chunk, total| {
                downloaded += chunk as u64;
                // About 200 messages over the whole download, however large.
                let step = total.map_or(512 * 1024, |t| (t / 200).max(64 * 1024));
                if downloaded - sent >= step {
                    sent = downloaded;
                    let _ = on_progress.send(Progress::Downloading { downloaded, total });
                }
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())?;
    // Installing replaces the folder the running binary sits in: for a dev
    // build, `target/debug`. It stops once the download is verified.
    if tauri::is_dev() {
        return Err("The download is verified, but a dev build doesn't replace itself.".into());
    }
    let _ = on_progress.send(Progress::Installing);

    // Windows' installer ends the process itself, past `RunEvent::Exit`, so
    // what the app must not leave behind is stopped first.
    #[cfg(windows)]
    crate::shutdown_children(app);

    update.install(&bytes).map_err(|e| e.to_string())?;
    // From this thread a restart runs `RunEvent::Exit`, which stops them.
    app.restart()
}
