---
name: page-screenshot
description: Screenshot DynastyIQ pages in a browser with a fake backend full of sample data, to check a layout change or show the user a page. Use after changing anything under src/ that affects how a page looks, or when asked to show, check, or screenshot a page. Starts Vite itself; no Tauri or Rust build needed.
---

# Screenshot a DynastyIQ page

Tests check behaviour, not layout. This skill shows what a page looks like. It runs the frontend in Vite, fakes every backend command with the sample data in `mock-backend.js`, and screenshots the route you ask for.

## Run it

From the repository root:

```bash
node .claude/skills/page-screenshot/screenshot.cjs /games/1 --full --out <scratchpad>/shots
```

- `--out` is required and must be outside the repository (it is public). Use the session scratchpad.
- Give one or more routes. Each becomes `<route>.png` (`/` is `dashboard.png`).
- `--full` grows the window to fit the whole page. The app scrolls inside `<main>`, so a plain screenshot stops at the window's height.
- `--scale 2` for a screenshot the user will see; the default, 1, for one only you look at.
- `--empty` shows the app with no dynasty yet (first-run screens).
- `--pdf` also prints the page to `<route>.pdf` (US Letter) with the print styles, as the Reports page's Print button would. Turn its pages into PNGs to look at with `pdftoppm -r 60 -png <file>.pdf <prefix>`.
- To interact before the shot (one route only), use these flags; they run in order:
  - `--click TEXT` clicks the first button or link whose accessible name contains TEXT. Use `/regex/` to anchor: `--click "/^2026/"`, because "2026" alone also matches "Maryland · Head coach 2026–2027". If a click misses, the script lists the page's buttons and links.
  - `--select "Label=value"` picks an option in a labelled select (the value, not the text). `--select "Season=1"` switches to the 2026 season.
  - `--fill "Label=text"` replaces the text in a labelled field, for example `--fill "Maryland Q4=0" --click "Save score"` on `/games/1` to show the quarter-score pop-up.
  - `--upload Screenshots` gives the page's screenshot picker four made-up files, which wait in a list. The picker is hidden until the header's Import button opens it, so start with `--click "/^Import$/"`. Add `--click "/^Read \d/"` to read them; the mock answers with a sample read (best on `/games/23`, which has nothing saved).

Then look at the PNG with the Read tool. Crop with Python (PIL) to zoom in on one part.

The script prints, for each route:
- page errors and console errors;
- warnings and errors the app logged;
- `no mock answer for: …`, meaning the page called a command `mock-backend.js` doesn't answer. Add it (see below); the page is showing empty or broken data until you do.

## The sample data

One fictional dynasty, "Terps": coach Cam Cosmic, Maryland head coach since 2026. Player names are invented.

| Route | What it shows |
| --- | --- |
| `/welcome` | The home page shown at launch (Login Locally, Login Online greyed out). Every other route opens already signed in. |
| `/` | Dashboard, the 2027 season story strip, and dynasty overview (one job, so one school banner): 2026 (8–5, Holiday Bowl loss) and 2027 (1–1, two games not played yet) |
| `/games/1` | 2026 Week 1 at BYU, with everything recorded: quarter scores, both box scores, passing, rushing and receiving lines, one flagged check, and the bowl rematch under "Other games" |
| `/games/1 --click "Save score"` | The same game after a save: two corner messages (a program record and a career high), since `get_game_moments` answers with moments only once game 1 has been saved |
| `/games/23` | A game not played yet (2027 Week 3 at Virginia) |
| `/schedule` | 2027; `--select "Season=1"` for the full 2026 season |
| `/season-stats` | 2027 is empty (add `--click "/^Import$/" --upload Screenshots --click "/^Read \d/"` for a sample read); `--select "Season=1"` shows saved team and player totals, with a game-lines note on Hale |
| `/season-stats/leaders` | The National leaders tab: 2027 has no ranks yet (add `--click "/^Import$/" --upload Screenshots --click "/^Read \d/"` for a sample read: Hale's passing yards rank, flagged against his saved totals, and a team table turned away); `--select "Season=1"` shows 2026's ranks for Hale, Brooks, Reed and Price |
| `/awards` | 2027: Maryland's players on the National 1st Team and Big Ten Freshman lists; add `--click "/^Import$/" --upload Screenshots --click "/^Read \d/"` for a sample read (a National 2nd Team list with an unmatched school, other schools left out, and a faded-row note) |
| `/roster` | 2027 roster as player cards, with two 2026 players ready to return; `--select "Season=1"` for 2026 (stat lines and All-American badges); `--click Table` for the editable table. Add `--wait 1800` so the cards finish counting up |
| `/rankings` | 2027; `--select "Season=1"` for 2026's final ranks, Maryland's rank by week (AP and CFP), an AP Week 8 Top 25 with points, and a seeded playoff bracket. Add `--click "/^Import$/" --upload Screenshots --click "/^Read \d/"` for a read Coaches poll (one school not matched, one value to check) and bracket |
| `/analytics` | The 2027 team efficiency radar (four games; passing is past the top of the scale, so it gets a star); `--select "Compare with=1"` overlays 2026. Below it, the game scatter plot and weekly heatmap (two games in 2027; `--select "Season=1"` for 13, one of them not plotted) |
| `/analytics/players` | Quarterback, running back and receiver radars. 2027 (game lines, four games): Hale is past the top of two scales; no receivers yet. `--select "Season=1"` for 2026 (season totals) with three receivers; add `--select "Compare with=16"` to overlay Reed on Brooks (2026 has one quarterback, so the first "Compare with" is the running backs') |
| `/timeline` | The dynasty timeline: 2026 and 2027, the latest picked. `--click "/^2026:/"` for the full 2026 season (story strip, job start, Holiday Bowl, final rank); `--click "Records set"` adds the records set that season |
| `/teams`, `/career`, `/settings`, `/dynasties` | The teams by conference (2027: Texas new to the SEC from the Big 12; `--select "Season=2026"` for before), with aliases; the coach's one job; and app and database details |

Game ids: 2026 is 1–13 (13 is the bowl), 2027 is 21–24. Season ids: 1 is 2026, 2 is 2027.

## When the app changes

- **A new backend command or a new page:** add a handler to `reads` (or `writes`, which answer with what the page reloads) in `mock-backend.js`.
- **A changed model in `src/types`:** update the data, then run the type check:

  ```bash
  node .claude/skills/page-screenshot/check-mock.cjs
  ```

  It checks `mock-backend.js` against `src/types` and must pass. Run it whenever you edit the mock or the types.
- **New sample data:** keep it plausible College Football 26 data, and keep player names invented.

## Notes

- Port 5199 by default (`--port`). An already-running Vite on that port is reused and left running; one the script starts, it stops.
- Writes change nothing: saving a form answers with the same data, so the page after "Save" looks like before.
- This is the frontend only. It can't show Rust behaviour, real validation messages, or the native window. Use `npm run tauri dev` for that, on a machine with a display.
