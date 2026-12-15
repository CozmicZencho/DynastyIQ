# Releasing DynastyIQ

Each release is a GitHub Release with the Windows installer. Installed copies
check the newest release when they start (and from Settings > Updates) and
offer to update themselves. The update keeps the user's data: the database and
backups live in the app's data folder, which the installer doesn't touch, and
a backup is taken before a new version upgrades the database.

## Publish a release

### In one command

From an up-to-date `main` with no uncommitted changes:

```bash
npm run release -- patch      # 0.5.4 -> 0.5.5 (or minor, major, or a version like 0.6.0)
```

It shows what it will do and asks before changing anything. Then it sets the
version in all five files, commits `Release 0.5.5` on `main`, tags it
`v0.5.5`, and pushes `main` and the tag together (both or neither), which
starts the Release workflow below. If `main` already holds the version (say,
from a merged version pull request), it only tags and pushes.

Add `--dry-run` to see the plan without changing anything, or `--yes` to skip
the question. If the push fails, nothing is published, and the script prints
how to push again or undo the local commit and tag.

### By hand

1. Set the version everywhere, on a branch, and merge it:

   ```bash
   npm run version:set -- 0.5.2
   ```

   This updates `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml` and
   `Cargo.lock`, `package.json` and `package-lock.json`.

2. Tag the merged commit on `main` and push the tag:

   ```bash
   git checkout main && git pull
   git tag v0.5.2
   git push origin v0.5.2
   ```

3. The **Release** workflow (`.github/workflows/release.yml`, about 15 minutes)
   checks the tag against the version files, builds the engine and the
   installer, signs the installer for the updater, and publishes the release
   with three files:

   | File | What it's for |
   | --- | --- |
   | `DynastyIQ_<version>_x64-setup.exe` | The installer, for new installs and the download page |
   | `DynastyIQ_<version>_x64-setup.exe.sig` | The updater signature for the installer |
   | `latest.json` | What installed copies read to find the new version |

   The release notes are generated from the merged pull requests. Edit them on
   GitHub afterwards if you like; the app shows the notes that were in
   `latest.json` when it was published.

A version with a suffix, such as `0.6.0-beta.1`, is published as a
pre-release. The updater doesn't offer pre-releases, because it reads
`releases/latest`, which skips them.

If the workflow fails after it created the draft release, delete the draft on
GitHub and re-run the workflow.

The download page for new users is
<https://github.com/CozmicZencho/DynastyIQ/releases/latest>.

## Updater signing key (one-time setup)

The updater only installs a download signed with the project's private key. The
matching public key (minisign key ID `808F07B71FB969DF`) is built into the app (`plugins.updater.pubkey` in
`src-tauri/tauri.conf.json`). This is separate from Windows code signing:
Windows SmartScreen may still warn about the installer until it is
code-signed.

1. Make a key pair on your own computer, from the repository folder. Choose a
   password when asked:

   ```bash
   npx tauri signer generate -w ~/.tauri/dynastyiq.key
   ```

   This writes `dynastyiq.key` (private) and `dynastyiq.key.pub` (public).

2. Put the contents of `dynastyiq.key.pub` in `plugins.updater.pubkey` in
   `src-tauri/tauri.conf.json`, and commit it. The public key is safe to
   publish.

3. In the repository's **Settings > Secrets and variables > Actions**, add two
   repository secrets:
   - `TAURI_SIGNING_PRIVATE_KEY`: the contents of `dynastyiq.key`.
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: the password.

4. Back up `dynastyiq.key` and its password somewhere safe, such as a password
   manager. **Never commit the private key.** If it is lost, installed copies
   can't be updated any more: their users would have to download a new
   installer by hand once, from a release built with a new key.

## How an update runs

- `check_for_update` (Rust, `src-tauri/src/commands/updates.rs`) reads
  `latest.json` from the endpoint in `tauri.conf.json`. Nothing about the user
  or their data is sent.
- `install_update` downloads the installer, verifies its signature, and runs it
  in passive mode (a progress window, no questions). The installer closes
  DynastyIQ, replaces the program files, and opens the new version.
- On the first start of the new version, the database is backed up and then
  upgraded if its schema changed.
- Development builds (`npm run tauri dev`) never check on their own.
