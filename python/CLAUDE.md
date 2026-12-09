# Recognition engine (`python/`): notes for Claude

Reads post-game screenshots with RapidOCR (PaddleOCR's PP-OCR models on ONNX Runtime) and prints the statistics as JSON. It is a command-line tool now and becomes the app's sidecar in v0.5. `README.md` here covers setup and the output format. The root `CLAUDE.md` has the project-wide rules.

## Layout

- `recognition/`: the OCR engine wrapper and text-box grouping.
- `preprocessing/`: image loading and scaling.
- `classifiers/`: which screen a screenshot is.
- `parsers/`:
  - `box_score.py` holds `STAT_ROWS` in screen order, and merges the two box score screenshots.
  - `player_stats.py` holds `COLUMNS` per category.
  - `values.py` parses combined values like `27-101-1` and `4-12 (33%)`.
- `validation/checks.py`: consistency checks.
- `main.py`: the CLI. Bump `SCHEMA_VERSION` when the JSON output changes shape.

## Keep in step with the app

The app reimplements three pieces of this package. Change both sides together:

| Python | App |
| --- | --- |
| `parsers/values.py` | `src/lib/statFormats.ts` |
| `parsers/player_stats.py` `COLUMNS` | `src/lib/playerColumns.ts` |
| `validation/checks.py` | `src-tauri/src/models/checks.rs` |

## Rules

- **Flag, never guess.** A value that can't be read or doesn't add up is reported as an issue for review, never filled in. Checks never block an import, because the game's own screens sometimes disagree.
- **Screenshots never enter git.** `tests/fixtures/screenshots/` is git-ignored except its README. Commit only:
  - hand-checked expected values in `tests/fixtures/expected/`;
  - recorded OCR output in `tests/fixtures/ocr/`.
- Parser tests read the recorded OCR output, so they run without the engine or the screenshots. After changing the engine or preprocessing, re-record with `python -m tools.capture_ocr`, which needs the local screenshots. `tests/test_ocr_accuracy.py` skips itself when they're missing.

## Commands

The engine's packages live in the virtual environment `python/.venv` (setup in `README.md`). `npm run test:python` runs `python -m pytest` in `python/` with whichever `python` comes first on the PATH, so it works only with the virtual environment activated. Without activating it, run the tests with that environment's interpreter, from `python/`:

- Linux and macOS, including the cloud container: `.venv/bin/python -m pytest`
- Windows: `.venv\Scripts\python -m pytest`
