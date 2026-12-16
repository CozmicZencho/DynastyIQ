# Backend (`src-tauri/`): notes for Claude

Rust (edition 2024), Tauri v2, sqlx 0.9 on SQLite, jiff for times (UTC `Timestamp`). The root `CLAUDE.md` has the project-wide rules. Read `docs/data-model.md` before changing the schema or the rules it describes.

## Layers

- `models/`: records, inputs, and pure rules.
  - Inputs validate themselves (`validate()` / `validated()`). Use the helpers in `models/validate.rs`: `required_text`, `optional_text`, `in_range`, `optional_in_range`, `not_negative`, `not_more_than`.
  - Pure logic with unit tests lives here too, for example `checks.rs` (consistency checks) and `calendar.rs` (weeks and labels).
- `database/`: one module per area. Functions take `&SqlitePool`.
  - Use a transaction (`pool.begin()`, `&mut *tx`) when several writes must land together.
  - Otherwise, validate everything first, then write, so a bad input saves nothing.
- `commands/`: thin `#[tauri::command]` wrappers around `database::` functions. Register each new command in `lib.rs`'s `generate_handler!`, and add a matching function in `src/services/`.
- `recognition.rs`: finds and runs the Python engine (bundled resource, `DYNASTYIQ_ENGINE`, or `python/.venv` in debug builds). See `python/packaging/README.md`.
- Reading screenshots: `read_screenshots` takes a raw request body (`tauri::ipc::Request`, not JSON) parsed by `models::recognized::parse_upload` and piped to the engine's stdin. `models/recognized.rs` turns the engine's output into the coach's side (team names first, then "away team on the left"); `database::imports::recognized_for_game` adds duplicate lookups. Nothing is saved until the page's normal save commands run. `read_schedule_screenshots` does the same for a season (the upload header has `seasonId` instead of `gameId`): `models/recognized_schedule.rs` turns the engine's `schedule` into grid rows and `imports::recognized_for_season` matches team names; schedule screenshots aren't fingerprinted. Team names go through `teams::find_by_name` (school, unique nickname, abbreviation, alias; any "FCS …" region is the FCS opponent). `Season::has_week_15` is false for years of the game without a Week 15: `get` still lists the week (the editor can turn it back on) and the frontend hides it with `lib/calendar.ts`. `read_season_screenshots` reads the season team and player tables: `models/recognized_season.rs` picks the coach's team's row from each team table (matched by name), joins the tables, and keeps only the fields `team_season_stats` stores; the Season stats page saves them with `save_season_totals`. Player tables of another team are turned away; their rows go through `recognized::add_lines` like game player screens, and save with `save_season_player_totals`. The four season player categories share one shape, described by `SEASON_CATEGORIES` in `models/season_players.rs` (columns, kinds, game-line sums) instead of a struct each. `read_roster_screenshots` reads the roster screen: `models/recognized_roster.rs` turns its rows into `RosterEntryInput`s matched to the dynasty's players (roster screens of another team are turned away), and the Roster page saves the reviewed rows at once with `save_roster_import` (`roster::save_import`: every row is validated and career-checked first, errors are `rows.N.field`, then all are written in one transaction). Player rows are matched to the roster by `models/player_names.rs`: exact last name plus initial, this season's roster before last season's; anything else is `Several` or `None` for the user to choose, never a fuzzy guess.
- `tests/`: integration tests against a real temporary database (`mod common; common::open().await`). A new file's name must not clash with an existing one: `rosters.rs` and `season_roster.rs` are different suites.

## Rules that are easy to break

- **Migrations:** never edit a shipped file in `migrations/`. Add a new numbered one, plus an upgrade test in `tests/database_open.rs`.
- **Errors:** `AppError::validation(field, message)`. The field is the frontend's camelCase name. Prefix it when a form has repeated parts (`team.completions`, `rushing.2.carries`, `week5.opponentId`). The message is a plain-English sentence ending in a period. Use `Conflict` for "can't do that now" and `not_found` for missing records.
- **Dynasties:** records never link across dynasties. Check with `ownership::*` and `same_dynasty`.
- **The coach's team:** for a season it is `schedule::stint_for_season`. The earliest stint that covers the season wins, because a new job starts the next season. `schedule::coach_team_season_id(pool, season_id, what)` creates the team-season record when first needed (roster, ranks).
- **Games:**
  - A game is stored home/away. The UI speaks from the coach's side, so map with `ScheduleGame::from_game`.
  - `game_page::save_score` writes both ranks too (`GameScoreInput::team_rank`/`opponent_rank`, filled from the box score's rank circles). A missing rank means unranked, so every caller must send the ranks it wants kept.
  - Games after a firing are shown but not counted (`career::coached`).
  - The Analytics page's team efficiency profile (`models/team_efficiency.rs`, pure; `database/team_efficiency.rs` gathers the coach's games' box scores) counts a game toward a measure only when every value that measure needs was recorded. Its benchmarks (`BENCHMARKS`) are mirrored in the page-screenshot mock. `by_game` scores each counted game alone with the same `efficiency_measures` (one-game slice) for the game charts; keep it that way so the heatmap and radar never disagree on a scale.
  - The Players tab's profiles (`models/player_profiles.rs`, pure; `database/player_profiles.rs` gathers the lines) reuse `EfficiencyMeasure` (flattened into `PlayerMeasure`, plus `from_season_totals`). Each measure takes the player's season totals when they have every value it needs, otherwise the coached games' lines that do. Their benchmarks are mirrored in the page-screenshot mock too.
  - The Career page's dashboard (`models/career_dashboard.rs`) is a pure function of the dynasty overview plus each season's playoff final winner, so it counts games exactly as the schedule does. Add new career splits there, with a case in `tests/career_dashboard.rs`.
- **Checks, not rejections:** values that should agree but don't (box score parts, player totals against the box score) are returned as `StatCheck`s for review. They must never block a save, and they mirror `python/validation/checks.py`. Hard rules, such as quarter scores summing to the final, are validation errors.
- **New struct fields:** test files build some inputs with struct literals. A new field breaks them, so add `..Default::default()` or the field.
- **Dynamic SQL:** sqlx 0.9 only takes `&'static str` queries directly. Build a query with `format!` only from compile-time constants (table names, `SELECT_*` prefixes, `upsert_sql`), never from user input, and wrap it in `AssertSqlSafe(...)`. Values always go through `.bind()`.
- `Serialize` structs that hold `Schedule` or `CareerJob` can't derive `PartialEq`.

- **Updates:** `commands/updates.rs` checks and installs through `tauri-plugin-updater` on the Rust side, so `capabilities/` grants the window nothing for it. The plugin is built with `native-tls` (Windows' own Schannel, so no bundled crypto crates for `cargo deny` to vet) and without `zip`. `createUpdaterArtifacts` is only in `tauri.release.conf.json`, because it makes `tauri build` fail without the signing key.
- **Engine bundle:** `tauri.engine.conf.json` adds the engine to `bundle.resources`. Keep it out of `tauri.conf.json`: Tauri checks resources exist on every compile, which would break `tauri dev` and `cargo test` without a built engine.

## Commands

Run these in `src-tauri/`: `cargo test`, `cargo clippy --all-targets -- -D warnings`, `cargo fmt`. Clippy runs with warnings as errors, and let-chains (`if let … && …`) are fine in this edition. `cargo test -- --ignored the_real_engine` runs the real engine's self-test (needs `python/.venv`, or `DYNASTYIQ_ENGINE`). Tests that fake the engine run a script through `/bin/sh`; executing a file just written fails at random with "Text file busy" under parallel tests.
