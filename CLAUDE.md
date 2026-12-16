# DynastyIQ — notes for Claude

A free, offline-first desktop app that tracks EA Sports College Football dynasty statistics from screenshots. Tauri v2 (Rust) + React/TypeScript, with a Python OCR engine (RapidOCR). Read `README.md` (roadmap and scope) and `docs/data-model.md` (schema and rules) before changing behavior.

## Layout

- `src/`: React 19 + TypeScript frontend (Vite, Tailwind v4, hand-written shadcn-style components in `src/components/ui`). Every backend call goes through `src/services/tauri.ts`, which turns backend errors into `CommandError { kind, message, field }`.
- `src-tauri/`: Rust backend.
  - `migrations/`: SQL schema, embedded with `sqlx::migrate!`.
  - `src/models/`: records and inputs; inputs validate themselves.
  - `src/database/`: one module per area, plus `backup.rs`.
  - `src/commands/`: Tauri commands.
  - `tests/`: database integration tests.
- `python/`: OCR engine. It has its own virtual environment (`python/.venv`) and README. `python/packaging/` freezes it for the installer.
- `scripts/`: `version.mjs` (`version:set`), `release.mjs`, and the third-party notices scripts.
- `docs/`: `data-model.md`, `releasing.md`, and `brand/` (logo, colours, icons).
- `.claude/skills/page-screenshot/`: screenshots pages with a fake backend (see `src/CLAUDE.md`).

Each part has its own `CLAUDE.md` with its conventions and pitfalls: `src/CLAUDE.md` (frontend), `src-tauri/CLAUDE.md` (backend), and `python/CLAUDE.md` (recognition engine). Keep project-wide rules here, and put rules about one part in that part's file. When a change makes a note wrong, or you hit a pitfall the notes don't mention, update the matching `CLAUDE.md` in the same commit. Keep each file short: conventions and traps, not a code tour.

## Commands

| What | Command |
| --- | --- |
| Run the app | `npm run tauri dev` |
| Frontend tests | `npm test` |
| Type check | `npm run typecheck` |
| Rust tests | `cargo test` (in `src-tauri/`) |
| Rust lint and format | `cargo clippy --all-targets -- -D warnings` and `cargo fmt` (in `src-tauri/`) |
| Python tests | `npm run test:python` |
| Everything | `npm run test:all` |
| Bundled OCR engine | `npm run build:engine` (venv active, `pip install -r python/requirements-build.txt`) |
| Installer with the engine | `npm run build:installer` |
| License notices for the installer | `npm run notices` (writes the git-ignored `THIRD_PARTY_NOTICES.txt`) |
| Set the app version | `npm run version:set -- 0.5.2` (all five version files) |
| Publish a release | `npm run release -- patch` (sets the version, commits on `main`, tags, pushes); see `docs/releasing.md` |

Run the checks for the parts you changed before committing.

Keep the READMEs true as well: the root `README.md` (roadmap checkboxes and the v0.5.x release list, repository tree, commands), `python/README.md` (output format and schema version), and `python/packaging/README.md`. Tick a roadmap item in the pull request that finishes it.

## Rules that are easy to break

- **Never edit a migration that has shipped.** Add a new numbered file in `src-tauri/migrations/`. Existing databases upgrade on startup, after a pre-upgrade backup. Add an upgrade test like `a_v0_2_database_upgrades_and_keeps_its_data` in `tests/database_open.rs`.
- **Screenshots are never stored or uploaded.** Only a SHA-256 fingerprint is kept, for duplicate detection.
- **The repository is public.** Never commit screenshot images. Commit only hand-checked expected values and recorded OCR text (`python/tests/fixtures/`).
- **User-facing messages are plain English** and name the field (`AppError::validation(field, message)`).
- **Validation lives in Rust,** in `models` and the `database` modules, with SQL `CHECK` constraints as a second line of defense. Values the game calculates (percentages, averages) are not stored; they are used to cross-check recognized values.
- **Recognition flags, never guesses.** If a value can't be read or doesn't add up, the engine reports it for review instead of filling it in.
- **CI checks every pull request** (`.github/workflows/ci.yml`): tests, Clippy, `cargo fmt --check`, and dependency audits (`npm audit`, `cargo deny` with `src-tauri/deny.toml`, `pip-audit`). A Rust dependency under a license not in `deny.toml`'s `allow` list fails the check: ask before adding the license.
- **Releases and updates:** the version lives in five files, so change it only with `npm run version:set`. The updater installs only installers signed with the key in the `TAURI_SIGNING_PRIVATE_KEY` secret; never change `plugins.updater.pubkey` without a plan for installed copies (they would stop updating).
- **Keep `SECURITY.md` and `PRIVACY.md` true.** A change to what the app stores, logs, or sends over the network must update them in the same commit.
- **Records never link across dynasties.** `database::ownership` and `same_dynasty` enforce this.

## Scope (see the README roadmap)

- v1.0 is single-player and offline.
- v1.0 records only the user's own team's games and players, plus both box scores.
- Other teams' results and opponent player stats are v2.0.
- Other teams' rosters (class, position, overall, team ratings) are kept on the Scouting page (v0.7), apart from the coach's roster: `scouted_player` rows are names, never `player` rows. The Roster page turns another team's roster screens away, and the Scouting page turns away the coach's own.
- v0.7 is planned in the README roadmap (7a to 7g, in order).
- Accounts and cloud backup are v1.x.
