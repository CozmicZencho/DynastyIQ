//! Finds and runs the recognition engine: the Python program in `python/`.
//!
//! In an installed app the engine is the PyInstaller build that the
//! installer puts in the resource folder (`engine/dynastyiq-engine`), so no
//! system Python is needed. In a debug build it falls back to
//! `python/.venv` and `main.py`. `DYNASTYIQ_ENGINE` overrides both with the
//! path of an engine executable, to try a frozen build under `tauri dev`.
//!
//! The engine is started once per request, prints one JSON document on
//! stdout, and exits. See `python/packaging/README.md`.

use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use serde::Serialize;

/// The engine's folder inside the app's resource folder.
pub const ENGINE_DIR: &str = "engine";
/// The engine executable's name, without the platform's suffix (`.exe`).
pub const ENGINE_NAME: &str = "dynastyiq-engine";
/// Overrides where the engine is found, for testing a frozen build.
pub const ENGINE_ENV: &str = "DYNASTYIQ_ENGINE";
/// Loading the OCR models takes a few seconds; a cold start on a slow disk,
/// or an antivirus scan of a new install, can take much longer.
pub const SELFTEST_TIMEOUT: Duration = Duration::from_secs(60);
/// Reading a game's screenshots: loading the models, then a second or two per image.
pub const RECOGNIZE_TIMEOUT: Duration = Duration::from_secs(180);

/// How to start the engine.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum EngineLocation {
    /// The frozen engine shipped with the app (or named by `DYNASTYIQ_ENGINE`).
    Bundled(PathBuf),
    /// A developer's checkout: the virtual environment's Python and `main.py`.
    Development { python: PathBuf, script: PathBuf },
}

impl EngineLocation {
    pub fn source(&self) -> &'static str {
        match self {
            Self::Bundled(_) => "bundled",
            Self::Development { .. } => "development",
        }
    }

    fn command(&self, args: &[&str], stdin: Stdio) -> tokio::process::Command {
        let mut command = match self {
            Self::Bundled(exe) => tokio::process::Command::new(exe),
            Self::Development { python, script } => {
                let mut command = tokio::process::Command::new(python);
                command.arg(script);
                command
            }
        };
        command
            .args(args)
            .stdin(stdin)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);
        #[cfg(windows)]
        {
            // The engine is a console program; don't flash a console window.
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            command.creation_flags(CREATE_NO_WINDOW);
        }
        command
    }
}

/// The engine executable's file name on this platform.
pub fn engine_file_name() -> String {
    format!("{ENGINE_NAME}{}", std::env::consts::EXE_SUFFIX)
}

/// Finds the engine. `override_path` is `DYNASTYIQ_ENGINE`, `resource_dir`
/// the app's resource folder, and `checkout` the repository's `python/`
/// folder (debug builds only).
pub fn locate(
    override_path: Option<&Path>,
    resource_dir: Option<&Path>,
    checkout: Option<&Path>,
) -> Option<EngineLocation> {
    if let Some(path) = override_path {
        return Some(EngineLocation::Bundled(path.to_path_buf()));
    }
    if let Some(dir) = resource_dir {
        let exe = dir.join(ENGINE_DIR).join(engine_file_name());
        if exe.is_file() {
            return Some(EngineLocation::Bundled(exe));
        }
    }
    let python_dir = checkout?;
    let python = if cfg!(windows) {
        python_dir.join(".venv").join("Scripts").join("python.exe")
    } else {
        python_dir.join(".venv").join("bin").join("python")
    };
    let script = python_dir.join("main.py");
    (python.is_file() && script.is_file()).then_some(EngineLocation::Development { python, script })
}

/// The repository's `python/` folder, for debug builds run from a checkout.
pub fn development_checkout() -> Option<PathBuf> {
    if cfg!(debug_assertions) {
        Some(
            Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("..")
                .join("python"),
        )
    } else {
        None
    }
}

/// Why the engine could not give an answer. Messages are for the log and the
/// Settings page.
#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum EngineError {
    #[error("the recognition engine could not be started: {0}")]
    Start(String),
    #[error("the recognition engine did not finish within {0} seconds")]
    Timeout(u64),
    #[error("the recognition engine stopped with an error: {0}")]
    Failed(String),
    #[error("the recognition engine's answer could not be read: {0}")]
    Output(String),
}

/// Runs the engine with `args` and parses the JSON it prints.
///
/// A non-zero exit still returns the JSON when there is some, because the
/// self-test reports a failed read that way; the caller decides.
pub async fn run(
    location: &EngineLocation,
    args: &[&str],
    timeout: Duration,
) -> Result<serde_json::Value, EngineError> {
    run_with_input(location, args, None, timeout).await
}

/// Like [`run`], writing `input` to the engine's standard input. Screenshots
/// are sent this way, so they are never written to disk.
pub async fn run_with_input(
    location: &EngineLocation,
    args: &[&str],
    input: Option<Vec<u8>>,
    timeout: Duration,
) -> Result<serde_json::Value, EngineError> {
    use tokio::io::AsyncWriteExt;

    let stdin = if input.is_some() {
        Stdio::piped()
    } else {
        Stdio::null()
    };
    let mut child = location
        .command(args, stdin)
        .spawn()
        .map_err(|e| EngineError::Start(e.to_string()))?;
    let writer = match (input, child.stdin.take()) {
        (Some(bytes), Some(mut pipe)) => Some(tokio::spawn(async move {
            // An engine that stops reading early reports its own error; ignore the broken pipe.
            let _ = pipe.write_all(&bytes).await;
            let _ = pipe.shutdown().await;
        })),
        _ => None,
    };
    let output = tokio::time::timeout(timeout, child.wait_with_output())
        .await
        .map_err(|_| EngineError::Timeout(timeout.as_secs()))?
        .map_err(|e| EngineError::Start(e.to_string()))?;
    if let Some(writer) = writer {
        writer.abort();
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    match serde_json::from_str(stdout.trim()) {
        Ok(value) => Ok(value),
        Err(_) if !output.status.success() => {
            let stderr = String::from_utf8_lossy(&output.stderr);
            let last_line = stderr.lines().rev().find(|l| !l.trim().is_empty());
            Err(EngineError::Failed(
                last_line.unwrap_or("no error message").trim().to_owned(),
            ))
        }
        Err(e) => Err(EngineError::Output(e.to_string())),
    }
}

/// Whether screenshot recognition can run, for the Settings page.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineStatus {
    pub available: bool,
    /// `bundled`, `development`, or `missing`.
    pub source: String,
    pub engine_version: Option<String>,
    pub message: String,
}

impl EngineStatus {
    fn missing() -> Self {
        Self {
            available: false,
            source: "missing".into(),
            engine_version: None,
            message: "The recognition engine is not installed. Reinstall DynastyIQ to restore it."
                .into(),
        }
    }
}

/// Runs the engine's self-test: it draws a line of text and reads it back,
/// which proves Python, ONNX Runtime, OpenCV, and the OCR models all load.
pub async fn check(location: Option<&EngineLocation>, timeout: Duration) -> EngineStatus {
    let Some(location) = location else {
        return EngineStatus::missing();
    };
    let source = location.source().to_owned();
    match run(location, &["selftest"], timeout).await {
        Ok(json) => {
            let ok = json.get("ok").and_then(|v| v.as_bool()) == Some(true);
            let version = json
                .get("engine_version")
                .and_then(|v| v.as_str())
                .map(str::to_owned);
            let message = if ok {
                "Screenshot recognition is ready.".to_owned()
            } else {
                let read = json.get("read").and_then(|v| v.as_str()).unwrap_or("");
                log::warn!("recognition self-test misread its test text as {read:?}");
                "The recognition engine started but could not read its test text.".to_owned()
            };
            EngineStatus {
                available: ok,
                source,
                engine_version: version,
                message,
            }
        }
        Err(error) => {
            log::error!("{error}");
            EngineStatus {
                available: false,
                source,
                engine_version: None,
                message: format!("{}.", capitalize(&error.to_string())),
            }
        }
    }
}

pub fn capitalize(text: &str) -> String {
    let mut chars = text.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().chain(chars).collect(),
        None => String::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn touch(path: &Path) {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, "").unwrap();
    }

    fn venv_python(python_dir: &Path) -> PathBuf {
        if cfg!(windows) {
            python_dir.join(".venv/Scripts/python.exe")
        } else {
            python_dir.join(".venv/bin/python")
        }
    }

    #[test]
    fn the_bundled_engine_wins_over_a_checkout() {
        let dir = tempfile::tempdir().unwrap();
        let resources = dir.path().join("resources");
        let checkout = dir.path().join("python");
        let exe = resources.join(ENGINE_DIR).join(engine_file_name());
        touch(&exe);
        touch(&venv_python(&checkout));
        touch(&checkout.join("main.py"));

        let found = locate(None, Some(&resources), Some(&checkout));
        assert_eq!(found, Some(EngineLocation::Bundled(exe)));
    }

    #[test]
    fn a_checkout_is_used_when_nothing_is_bundled() {
        let dir = tempfile::tempdir().unwrap();
        let checkout = dir.path().join("python");
        touch(&venv_python(&checkout));
        touch(&checkout.join("main.py"));

        let found = locate(None, Some(dir.path()), Some(&checkout)).unwrap();
        assert_eq!(found.source(), "development");
    }

    #[test]
    fn the_override_wins_and_nothing_found_is_none() {
        let dir = tempfile::tempdir().unwrap();
        let custom = dir.path().join("my-engine");
        assert_eq!(
            locate(Some(&custom), Some(dir.path()), None),
            Some(EngineLocation::Bundled(custom))
        );
        assert_eq!(locate(None, Some(dir.path()), Some(dir.path())), None);
    }

    #[tokio::test]
    async fn a_missing_engine_is_reported_not_raised() {
        let status = check(None, SELFTEST_TIMEOUT).await;
        assert!(!status.available);
        assert_eq!(status.source, "missing");
        assert!(status.message.ends_with('.'));
    }

    #[tokio::test]
    async fn an_engine_that_cannot_start_is_reported() {
        let location = EngineLocation::Bundled(PathBuf::from("/no/such/dynastyiq-engine"));
        let status = check(Some(&location), SELFTEST_TIMEOUT).await;
        assert!(!status.available);
        assert_eq!(status.source, "bundled");
        assert!(
            status
                .message
                .starts_with("The recognition engine could not be started")
        );
    }

    /// Fake engines written as shell scripts, so these run without Python.
    #[cfg(unix)]
    mod fake_engine {
        use super::*;

        /// Runs the script through `/bin/sh` rather than executing it: a file
        /// just written can fail to start with "Text file busy" while another
        /// test thread is spawning a process.
        fn script(dir: &Path, body: &str) -> EngineLocation {
            let path = dir.join(ENGINE_NAME);
            std::fs::write(&path, format!("{body}\n")).unwrap();
            EngineLocation::Development {
                python: PathBuf::from("/bin/sh"),
                script: path,
            }
        }

        #[tokio::test]
        async fn a_passing_selftest_is_ready() {
            let dir = tempfile::tempdir().unwrap();
            let engine = script(
                dir.path(),
                r#"[ "$1" = selftest ] || exit 2
echo '{"ok": true, "engine_version": "0.1.0", "read": "DYNASTY 2026"}'"#,
            );
            let status = check(Some(&engine), SELFTEST_TIMEOUT).await;
            assert!(status.available, "{status:?}");
            assert_eq!(status.source, "development");
            assert_eq!(status.engine_version.as_deref(), Some("0.1.0"));
            assert_eq!(status.message, "Screenshot recognition is ready.");
        }

        #[tokio::test]
        async fn a_misread_selftest_is_not_ready() {
            let dir = tempfile::tempdir().unwrap();
            let engine = script(
                dir.path(),
                r#"echo '{"ok": false, "engine_version": "0.1.0", "read": "DYNA"}'; exit 1"#,
            );
            let status = check(Some(&engine), SELFTEST_TIMEOUT).await;
            assert!(!status.available);
            assert_eq!(status.engine_version.as_deref(), Some("0.1.0"));
        }

        #[tokio::test]
        async fn a_crash_reports_the_last_error_line() {
            let dir = tempfile::tempdir().unwrap();
            let engine = script(
                dir.path(),
                "echo 'Traceback ...' >&2; echo 'ImportError: onnxruntime' >&2; exit 1",
            );
            let error = run(&engine, &["selftest"], SELFTEST_TIMEOUT)
                .await
                .unwrap_err();
            assert_eq!(
                error,
                EngineError::Failed("ImportError: onnxruntime".into())
            );
        }

        #[tokio::test]
        async fn a_hung_engine_times_out() {
            let dir = tempfile::tempdir().unwrap();
            let engine = script(dir.path(), "sleep 30");
            let error = run(&engine, &["selftest"], Duration::from_millis(200))
                .await
                .unwrap_err();
            assert_eq!(error, EngineError::Timeout(0));
        }

        #[tokio::test]
        async fn input_reaches_the_engine_on_stdin() {
            let dir = tempfile::tempdir().unwrap();
            let engine = script(
                dir.path(),
                r#"[ "$1 $2" = "recognize --stdin" ] || exit 2
read line
echo "{\"got\": \"$line\"}""#,
            );
            let json = run_with_input(
                &engine,
                &["recognize", "--stdin"],
                Some(b"hello\n".to_vec()),
                SELFTEST_TIMEOUT,
            )
            .await
            .unwrap();
            assert_eq!(json, serde_json::json!({ "got": "hello" }));
        }

        #[tokio::test]
        async fn garbage_output_is_an_output_error() {
            let dir = tempfile::tempdir().unwrap();
            let engine = script(dir.path(), "echo hello");
            let error = run(&engine, &["selftest"], SELFTEST_TIMEOUT)
                .await
                .unwrap_err();
            assert!(matches!(error, EngineError::Output(_)));
        }
    }

    /// Runs the real engine from this checkout (or `DYNASTYIQ_ENGINE`).
    /// Ignored by default: it needs `python/.venv` set up and takes a few seconds.
    /// `cargo test -- --ignored the_real_engine`
    #[tokio::test]
    #[ignore]
    async fn the_real_engine_passes_its_selftest() {
        let override_path = std::env::var_os(ENGINE_ENV).map(PathBuf::from);
        let location = locate(
            override_path.as_deref(),
            None,
            development_checkout().as_deref(),
        )
        .expect("no engine: set up python/.venv or set DYNASTYIQ_ENGINE");
        let status = check(Some(&location), SELFTEST_TIMEOUT).await;
        assert!(status.available, "{status:?}");
    }
}
