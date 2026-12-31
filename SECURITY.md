# Security policy

## Supported versions

DynastyIQ is in early development. Security fixes go into the newest release
only. Update to the latest version before reporting a problem.

## Reporting a vulnerability

Please report security problems privately, not in a public issue.

1. Open the repository's **Security** tab and choose **Report a vulnerability**.
2. Describe the problem, the version you used, and the steps to reproduce it.
   Don't attach screenshots of other people's data.

You'll get a reply within 7 days. Once a fix is released, the report is
published as a security advisory, with credit to you if you'd like.

## What DynastyIQ protects

- **Your data stays on your computer.** The app has no accounts and no
  telemetry. Its only network request is the update check, which downloads
  `latest.json` from the project's GitHub releases and sends nothing about you
  (see `PRIVACY.md`). The database and its backups live in the app's data
  folder (shown on the Settings page).
- **Signed updates.** The app only installs an update whose signature matches
  the public key built into it (`plugins.updater` in
  `src-tauri/tauri.conf.json`). The private key is kept out of the repository,
  in a GitHub Actions secret. Updates are checked and installed by the Rust
  backend, so the window has no updater permissions.
- **Screenshots are never stored.** The window only gets the image files you
  pick or drop, and passes their bytes to the recognition engine in memory
  (at most 12 images of 40 MB each). They are read, then discarded. Only a
  SHA-256 fingerprint is kept, to spot duplicates.
- **Minimal permissions.** The app window can only reach DynastyIQ's own
  commands. It can't read files, open programs, or load remote content
  (see `src-tauri/capabilities/` and the Content Security Policy in
  `src-tauri/tauri.conf.json`). CSV export opens the folder window from the
  Rust backend (`tauri-plugin-dialog`), so the window gets no file or dialog
  permissions, and export only creates a new folder, never writing over files.
- **Checked restores.** A backup is checked for damage and version before it
  replaces your data, and a safety copy is taken first.

## How the project stays secure

- Every pull request runs the tests, Clippy, and dependency audits for npm,
  Rust (`cargo deny`, settings in `src-tauri/deny.toml`), and Python
  (`pip-audit`). See `.github/workflows/ci.yml`.
- Dependabot opens weekly update pull requests (`.github/dependabot.yml`).
- Releases are built and published by GitHub Actions from a version tag
  (`.github/workflows/release.yml`, see `docs/releasing.md`), never from a
  personal computer.
- The Windows installer is built in GitHub Actions from the repository, with
  the license notices for everything it ships (`THIRD_PARTY_NOTICES.txt`,
  made by `npm run notices`).
