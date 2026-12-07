use std::path::Path;

use serde::Serialize;
use tauri::{AppHandle, Manager, Runtime};

use crate::error::{AppError, AppResult};

/// Application details shown on the Settings page.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub data_dir: String,
    pub log_dir: String,
    pub os: String,
    pub arch: String,
}

impl AppInfo {
    pub fn new(name: &str, version: &str, data_dir: &Path, log_dir: &Path) -> Self {
        Self {
            name: name.to_owned(),
            version: version.to_owned(),
            data_dir: data_dir.display().to_string(),
            log_dir: log_dir.display().to_string(),
            os: std::env::consts::OS.to_owned(),
            arch: std::env::consts::ARCH.to_owned(),
        }
    }
}

#[tauri::command]
pub fn get_app_info<R: Runtime>(app: AppHandle<R>) -> AppResult<AppInfo> {
    let paths = app.path();
    let data_dir = paths
        .app_data_dir()
        .map_err(|e| AppError::Path("data", e.to_string()))?;
    let log_dir = paths
        .app_log_dir()
        .map_err(|e| AppError::Path("log", e.to_string()))?;
    let package = app.package_info();

    Ok(AppInfo::new(
        &package.name,
        &package.version.to_string(),
        &data_dir,
        &log_dir,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn app_info_reports_paths_and_platform() {
        let data = PathBuf::from("data").join("com.dynastyiq.app");
        let logs = PathBuf::from("logs");
        let info = AppInfo::new("DynastyIQ", "0.1.0", &data, &logs);

        assert_eq!(info.name, "DynastyIQ");
        assert_eq!(info.version, "0.1.0");
        assert_eq!(info.data_dir, data.display().to_string());
        assert_eq!(info.log_dir, "logs");
        assert_eq!(info.os, std::env::consts::OS);
        assert_eq!(info.arch, std::env::consts::ARCH);
    }

    #[test]
    fn app_info_serializes_with_frontend_field_names() {
        let info = AppInfo::new("DynastyIQ", "0.1.0", Path::new("d"), Path::new("l"));
        let json = serde_json::to_value(&info).unwrap();

        for key in ["name", "version", "dataDir", "logDir", "os", "arch"] {
            assert!(json.get(key).is_some(), "missing field {key}");
        }
    }

    #[test]
    fn errors_reach_the_frontend_as_messages() {
        let error = AppError::Path("data", "no home directory".into());
        assert_eq!(
            serde_json::to_value(&error).unwrap(),
            "could not resolve the data folder: no home directory"
        );
    }
}
