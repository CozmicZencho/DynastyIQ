# Recognition engine (`python/`): notes for Claude

Reads post-game, schedule, and season statistics screenshots with RapidOCR (PaddleOCR's PP-OCR models on ONNX Runtime) and prints the statistics as JSON. The app runs it as a sidecar: once per request, images on standard input, one JSON document on standard output. `README.md` here covers setup and the output format. The root `CLAUDE.md` has the project-wide rules.

## Layout

- `recognition/`: the OCR engine wrapper, text-box grouping, and `icons.py`, which measures icons OCR can't read (the roster's dev trait) from the image itself. `read` callables in `main.py` may return `(boxes, measure)`; only the roster uses `measure`.
- `preprocessing/`: image loading and scaling.
- `classifiers/`: which screen a screenshot is. Season player tables look like the post-game ones plus `GP` and `POS` columns; check for those first, or a season screen is read as one game's statistics.
- `parsers/`:
  - `box_score.py` holds `STAT_ROWS` in screen order, and merges the box score screenshots, which can be cropped any way (scoreboard alone, table alone, full window). The scoreboard is found from "Final": score rows are the numbers below it (the period headers beside it are not), and a team's rank is the number in its panel level with "Final" (the header bar's coin count is higher up, the panel's striped edge lower down). The final score's grey box is sometimes read as one tall number covering both rows; it is dropped and `final` comes from the table's Score row. Right after a game the table has "RESULT"/"STAT" headers (the top of the table, not team names), "|" separators (`values._clean` turns them into "-"), and rows named differently (`Punts`, `Penalties`, `Possession Time` in `STAT_ROWS`).
  - `player_stats.py` holds `COLUMNS` per category. The team name comes from the header bar's row (the one with the category), because a full-window screenshot also shows "TEAM STATS" above it; when every column was found, text more than one column past the last (an open player card) is skipped. The screen shown right after a game has TEAM and PLAYER columns and its own order and names (`POSTGAME_COLUMNS`, chosen when the header says PLAYER); the TEAM cell ("AUB") is not part of the name. Its TEAM column must not make it a season team table, so the classifier checks for PLAYER.
  - `schedule.py` reads the team schedule screen and merges its two screenshots by week.
  - `team_stats.py` reads every row of the season Offense, Defense and Turnovers tables (`COLUMNS`, `CALCULATED`) and cross-checks each row; the app picks its own team's row and joins scrolled screenshots.
  - `season_players.py` reads the season Passing, Rushing, Receiving and Defense player tables (`COLUMNS`, `CALCULATED`, `RATIOS`). The header bar can show the sort column ("Name"), so the column header row is the one with both NAME and GP. Switched to NATIONAL, the tables list the country's leaders with no rank or school column; `sort` is the column that never goes up (`_sort_column`; the ▼ isn't read, but widens the header's box to the left, which breaks ties). Ranks are the app's job. Fixtures: `sample-11_national-*` (a VT dynasty, CFB 27).
  - `roster.py` reads both roster screens: the roster screen (RS, NAME, YEAR, POS, OVR, NIL, DEV; ratings skipped) and the Rosters screen (any team; RS, NAME, YEAR, POS, OVR, then the ratings, no NIL or DEV, so their absence isn't flagged). The classifier knows the second by two of `RATING_HEADERS` (`ACC` alone is also the conference logo). The header bar can show the sort column ("Name", "Redshirt Status"). The team's OVR/OFF/DEF (`team_ratings`) are the numbers above those labels in the title; a player card has its own "OVR" circle further right, so the OVR nearest to the left of OFF is used. `DEV_ICONS` maps the icon shapes to dev traits; check new icons with real screenshots before changing its thresholds. Fixtures: `sample-12_rosters-*` (Maryland viewed while coaching VT, CFB 27).
  - `rankings.py` reads the Top 25 screens: the Media/Coaches poll tables, the End of Season Recap's Top 25 grid (screen type `poll` for both), and the CFP bracket (`cfp_bracket`). A poll table's rank sits beside an arrow that often hides it from OCR, so ranks come from the rows' order (evenly spaced, consecutive), anchored by the ranks that were read; keep it that way rather than trusting each rank box. Only columns left of LAST WEEK are read, which drops the selected team's side panel. The bracket is placed by seed (`FIRST_ROUND_SLOT`, `BYE_SLOT`, matching `src-tauri/src/models/playoff.rs`), never by drawing order. The classifier checks for these screens first: the poll table's LW and W-L columns and the bracket's round headings.
  - `all_americans.py` reads the All-Americans screen (POS, NAME, TEAM, YEAR; scope and team from the header bar's labels). The classifier must not require the absence of OVR: an open player card shows "95 OVR". The rank and school share a box with OCR's reading of the logo; `_school` finds where the rank or name starts from the rows that begin with a digit. Faded rows (the list scrolling in) give only the logo and are counted, not read.
  - `values.py` parses combined values like `27-101-1` and `4-12 (33%)`.
- `validation/checks.py`: consistency checks.
- `main.py`: the CLI (`recognize`, `recognize --stdin`, `selftest`). Bump `SCHEMA_VERSION` when the JSON output changes shape, together with `ENGINE_SCHEMA_VERSION` in `src-tauri/src/models/recognized.rs`: the app refuses any other version. Describe the change in `README.md`'s output section, which notes the version each field arrived in. Keep `ENGINE_VERSION` equal to `pyproject.toml`'s version (a test checks).
- The app always uses `recognize --stdin` (images in memory, never on disk). The stream format is in `read_image_stream` and `README.md`; `parse_upload` in `recognized.rs` writes it.
- `packaging/`: the PyInstaller spec that freezes the engine for the installer, and `README.md` with how it's built and found. `.gitignore` ignores `*.spec`, so `engine.spec` is un-ignored by name.

## Keep in step with the app

The app reimplements these pieces of this package. Change both sides together:

| Python | App |
| --- | --- |
| `parsers/values.py` | `src/lib/statFormats.ts` |
| `parsers/player_stats.py` `COLUMNS` | `src/lib/playerColumns.ts` |
| `validation/checks.py` | `src-tauri/src/models/checks.rs` |
| `LOW_CONFIDENCE`, `REVIEW_CONFIDENCE` in `parsers/common.py` | `src/lib/confidence.ts` |
| `POSITIONS` in `parsers/roster.py` | `src/lib/positions.ts` |
| `FIRST_ROUND_SLOT`, `BYE_SLOT` in `parsers/rankings.py` | `feeders` in `src-tauri/src/models/playoff.rs` |
| `TEAMS` in `parsers/all_americans.py` | `AllAmericanTeam` in `src-tauri/src/models/all_americans.rs`, `src/lib/allAmericans.ts` |

## Rules

- **Flag, never guess.** A value that can't be read or doesn't add up is reported as an issue for review, never filled in. Checks never block an import, because the game's own screens sometimes disagree.
- **Screenshots never enter git.** `tests/fixtures/screenshots/` is git-ignored except its README. Commit only:
  - hand-checked expected values in `tests/fixtures/expected/`;
  - recorded OCR output in `tests/fixtures/ocr/`.

  Full-window screenshots show the player's gamertag in the corner and the coach's name in the header; remove those boxes from a recording before committing it (`sample-03_roster-4.json` and `sample-10_top-25-recap.json` had them). `tools.capture_ocr` doesn't do this for you.
- Parser tests read the recorded OCR output, so they run without the engine or the screenshots. Roster recordings also hold each dev icon's measurements (`icons`), looked up by the exact rectangle the parser asks for. After changing the engine or preprocessing, re-record with `python -m tools.capture_ocr`, which needs the local screenshots. `tests/test_ocr_accuracy.py` skips itself when they're missing.

## Bundling

- The installer ships `dist/dynastyiq-engine/`, built by `npm run build:engine` (needs `requirements-build.txt`). It must work with no network: RapidOCR downloads any model it can't find, so the spec collects `rapidocr/models/*.onnx`. A new runtime dependency may need adding to the spec; check with `dist/dynastyiq-engine/dynastyiq-engine selftest`.
- `main.py` must print exactly one JSON document on stdout. A parser that raises is caught per screenshot (`_recognize`): that screenshot gets an `error`, the rest are still read, and the traceback goes to stderr. Before this, one bug crashed the frozen engine with only "[PYI-…] Failed to execute script 'main'". Logs go to stderr; the app reads the last stderr line when the engine fails.

## Commands

The engine's packages live in the virtual environment `python/.venv` (setup in `README.md`). `npm run test:python` runs `python -m pytest` in `python/` with whichever `python` comes first on the PATH, so it works only with the virtual environment activated. Without activating it, run the tests with that environment's interpreter, from `python/`:

- Linux and macOS, including the cloud container: `.venv/bin/python -m pytest`
- Windows: `.venv\Scripts\python -m pytest`
- CI's `pip-audit` ignores CVE-2026-137940 (Pillow 13.0.0, no fix released as of 2026-12-27). Drop `--ignore-vuln` in `.github/workflows/ci.yml` once a fixed Pillow is out.
