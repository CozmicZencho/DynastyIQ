//! Checking for and installing new versions of DynastyIQ.
//!
//! The updater reads `latest.json` from the newest GitHub release (see
//! `plugins.updater` in `tauri.conf.json`). A download is only installed if
//! its signature matches the public key built into the app.

use serde::Serialize;
use tauri::ipc::Channel;
use tauri::{AppHandle, Runtime, State};
use tauri_plugin_updater::{Update, UpdaterExt};
use tokio::sync::Mutex;

use crate::error::{AppError, AppResult};

/// The update found by the last check, kept so the install uses exactly what was offered.
#[derive(Default)]
pub struct PendingUpdate(Mutex<Option<Update>>);

/// A newer version the user can install.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AvailableUpdate {
    pub version: String,
    pub current_version: String,
    /// What changed, from the GitHub release notes.
    pub notes: Option<String>,
}

impl From<&Update> for AvailableUpdate {
    fn from(update: &Update) -> Self {
        Self {
            version: update.version.clone(),
            current_version: update.current_version.clone(),
            notes: update
                .body
                .as_deref()
                .map(str::trim)
                .filter(|notes| !notes.is_empty())
                .map(str::to_owned),
        }
    }
}

/// Download progress sent to the page while an update downloads.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgress {
    pub downloaded: u64,
    /// Total size in bytes, when the server reports it.
    pub total: Option<u64>,
}

/// Sends progress at most about once per percent (or per 1 MB when the size is unknown).
struct ProgressThrottle {
    downloaded: u64,
    last_sent: u64,
}

impl ProgressThrottle {
    const UNKNOWN_SIZE_STEP: u64 = 1024 * 1024;

    fn new() -> Self {
        Self {
            downloaded: 0,
            last_sent: 0,
        }
    }

    /// Adds a chunk and returns the progress to send, if enough has changed.
    fn add(&mut self, chunk: usize, total: Option<u64>) -> Option<DownloadProgress> {
        self.downloaded += chunk as u64;
        let step = match total {
            Some(total) if total > 0 => (total / 100).max(1),
            _ => Self::UNKNOWN_SIZE_STEP,
        };
        let finished = total.is_some_and(|total| self.downloaded >= total);
        if finished || self.downloaded - self.last_sent >= step {
            self.last_sent = self.downloaded;
            Some(DownloadProgress {
                downloaded: self.downloaded,
                total,
            })
        } else {
            None
        }
    }
}

/// Logs the updater's own error and returns a plain-English one for the page.
fn unavailable(action: &str, message: &str, error: tauri_plugin_updater::Error) -> AppError {
    log::warn!("{action} failed: {error}");
    AppError::Unavailable(message.to_owned())
}

/// Asks GitHub whether a newer version is out. Returns `None` when this is the newest.
#[tauri::command]
pub async fn check_for_update<R: Runtime>(
    app: AppHandle<R>,
    pending: State<'_, PendingUpdate>,
) -> AppResult<Option<AvailableUpdate>> {
    const MESSAGE: &str =
        "DynastyIQ couldn't check for updates. Check your internet connection and try again.";
    let updater = app
        .updater()
        .map_err(|e| unavailable("update check", MESSAGE, e))?;
    let update = updater
        .check()
        .await
        .map_err(|e| unavailable("update check", MESSAGE, e))?;

    let available = update.as_ref().map(AvailableUpdate::from);
    match &available {
        Some(found) => log::info!("update available: {}", found.version),
        None => log::info!("no update available"),
    }
    *pending.0.lock().await = update;
    Ok(available)
}

/// Downloads the update found by the last check, checks its signature, and runs
/// the installer. On Windows the installer closes DynastyIQ and opens the new version.
#[tauri::command]
pub async fn install_update<R: Runtime>(
    app: AppHandle<R>,
    pending: State<'_, PendingUpdate>,
    on_progress: Channel<DownloadProgress>,
) -> AppResult<()> {
    let Some(update) = pending.0.lock().await.take() else {
        return Err(AppError::Conflict(
            "There is no update to install. Check for updates first.".into(),
        ));
    };

    log::info!("installing update {}", update.version);
    let mut throttle = ProgressThrottle::new();
    let result = update
        .download_and_install(
            |chunk, total| {
                if let Some(progress) = throttle.add(chunk, total) {
                    // The page may have been closed; the download carries on regardless.
                    let _ = on_progress.send(progress);
                }
            },
            || log::info!("update downloaded"),
        )
        .await;

    if let Err(error) = result {
        // Keep the update so the user can try again without checking first.
        *pending.0.lock().await = Some(update);
        return Err(unavailable(
            "update install",
            "The update couldn't be downloaded or installed. Your data hasn't changed. Try again later.",
            error,
        ));
    }

    // Windows exits during `install`. Elsewhere, start the new version ourselves.
    app.restart();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn progress_is_sent_about_once_per_percent() {
        let mut throttle = ProgressThrottle::new();
        let total = Some(10_000);

        assert_eq!(throttle.add(50, total), None);
        assert_eq!(
            throttle.add(50, total),
            Some(DownloadProgress {
                downloaded: 100,
                total
            })
        );
        assert_eq!(throttle.add(99, total), None);
        assert_eq!(
            throttle.add(9_801, total).map(|p| p.downloaded),
            Some(10_000)
        );
    }

    #[test]
    fn the_last_chunk_is_always_sent() {
        let mut throttle = ProgressThrottle::new();
        assert_eq!(
            throttle.add(10, Some(1_000)),
            Some(DownloadProgress {
                downloaded: 10,
                total: Some(1_000)
            })
        );
        assert_eq!(
            throttle.add(985, Some(1_000)).map(|p| p.downloaded),
            Some(995)
        );
        assert_eq!(
            throttle.add(5, Some(1_000)).map(|p| p.downloaded),
            Some(1_000)
        );
    }

    #[test]
    fn unknown_sizes_are_reported_per_megabyte() {
        let mut throttle = ProgressThrottle::new();
        assert_eq!(throttle.add(512 * 1024, None), None);
        assert_eq!(
            throttle.add(512 * 1024, None),
            Some(DownloadProgress {
                downloaded: 1024 * 1024,
                total: None
            })
        );
    }

    #[test]
    fn the_updater_reads_the_newest_github_release_over_https() {
        let config: serde_json::Value =
            serde_json::from_str(include_str!("../../tauri.conf.json")).unwrap();
        let updater: tauri_plugin_updater::Config =
            serde_json::from_value(config["plugins"]["updater"].clone()).unwrap();

        assert_eq!(
            updater
                .endpoints
                .iter()
                .map(|url| url.as_str())
                .collect::<Vec<_>>(),
            ["https://github.com/CozmicZencho/DynastyIQ/releases/latest/download/latest.json"]
        );
        assert!(
            updater
                .pubkey
                .starts_with("dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6"),
            "plugins.updater.pubkey must be the base64 of a minisign public key file"
        );
        assert!(!updater.dangerous_insecure_transport_protocol);
        assert!(!updater.dangerous_accept_invalid_certs);
    }

    #[test]
    fn progress_serializes_with_frontend_field_names() {
        let json = serde_json::to_value(DownloadProgress {
            downloaded: 5,
            total: None,
        })
        .unwrap();
        assert_eq!(json, serde_json::json!({ "downloaded": 5, "total": null }));
    }
}
