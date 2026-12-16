# Frontend (`src/`): notes for Claude

React 19 + TypeScript, Vite, Tailwind v4, React Router, Zustand. The root `CLAUDE.md` has the project-wide rules.

## Where things go

- `pages/<area>/`: one folder per page. Its tests sit next to it (`schedule.test.tsx`, `game.test.tsx`).
- `services/<area>.ts`: one function per Tauri command, always through `invoke` in `services/tauri.ts`. Never call `@tauri-apps/api` directly.
- `types/<area>.ts`: mirror the Rust models by hand. The first line names the Rust file. Field names are camelCase, because Rust serializes with `rename_all = "camelCase"`.
- `lib/`: pure helpers with their own tests.
  - `statFormats.ts` (box score values) mirrors `python/parsers/values.py`.
  - `playerColumns.ts` (player columns) mirrors `COLUMNS` in `python/parsers/player_stats.py`.
  - `seasonPlayerColumns.ts` (season player table columns) mirrors `COLUMNS` in `python/parsers/season_players.py` and `SEASON_CATEGORIES` in `src-tauri/src/models/season_players.rs`.

  - `allAmericans.ts` (All-American scopes and team labels) mirrors `CONFERENCES` in `src-tauri/src/models/fbs.rs` and `AllAmericanTeam` in `models/all_americans.rs`.

  Change both sides together.
- `components/ui/`: hand-written shadcn-style primitives. Use `NativeSelect`, not a custom dropdown.
- Shared pieces to reuse before writing new ones:
  - `CategoryTable`, `NewPlayerForm` and `matchNote` in `pages/games/PlayerStats.tsx`: player line tables with a roster select, shared by the game page and the Season stats page's player totals.
  - `FormCard` and `useFormErrors`: a form in a card, with backend messages placed by field.
  - `NoDynasty`, `SeasonPicker` and `useSeasons`: pages that depend on a season.
  - `TeamSelect`: team options grouped by conference.
  - `pages/schedule/gameParts.tsx`: opponent name, location prefix, result cell.
  - `recordText` and `winPercentage` in `pages/career/CareerDashboard.tsx`: "5–2" and ".714" for a win–loss record.
  - `components/TeamBanner.tsx`: the broadcast-style page header in the school's colors (the Dashboard's). Its colors come from `bannerColors` in `lib/teamTheme.ts`, not the theme tokens: the darker school color fills it, darkened until white text reads. It holds the page's `<h1>` on its small top line; the school name is a `<p>`, and a big faded copy of it is `aria-hidden`. The Dashboard's Dynasty overview (`pages/dashboard/DynastyOverview.tsx`) draws a smaller banner per coaching job, in that job's school colors, with `useBannerColors` and `BANNER_TEXTURE` from the same file; reuse those rather than calling `bannerColors` again. The tiles under the Dashboard's banner (`pages/dashboard/StatTiles.tsx`, values from `statTiles.ts`, worked out from the dynasty overview) count up with `hooks/useCountUp.ts`, which honors `prefers-reduced-motion` and plays once per mount (they are keyed by dynasty). The moving number is `aria-hidden` next to an `sr-only` final value, so a tile's text holds the final value twice. In jsdom there is no `matchMedia`, so counts show their final values at once. Fonts: Montserrat 700 and 900 italic are bundled in `index.css`; add a weight there before using it.
  - `pages/roster/PlayerHeroCard.tsx`: a player's hero card (the Roster page's Cards view, `RosterCards.tsx`), in `useBannerColors` school colors. What it shows comes from `lib/heroCards.ts`: the stat line for the position (season totals, else summed game lines; rates worked out, never stored), All-American badges matched by name (All-American rows keep names, not player ids: a name that fits two players goes to nobody), and the change in overall since last season. Its count-up (the OVR ring and stats) stops at once under Reduce Motion and in jsdom (no `matchMedia`), so tests see final values; the animated number is `aria-hidden` with an `sr-only` final copy beside it. Dev trait badge colors are fixed, not theme tokens, so a trait reads the same for every school. The Roster view (Cards or Table) is `rosterView` in `uiStore`; roster tests that edit set it to `"table"`.
  - `components/TeamBanner.tsx`: the broadcast-style page header in the school's colors (the Dashboard's). Its colors come from `bannerColors` in `lib/teamTheme.ts`, not the theme tokens: the darker school color fills it, darkened until white text reads. It holds the page's `<h1>` on its small top line; the school name is a `<p>`, and a big faded copy of it is `aria-hidden`. The Dashboard's Dynasty overview (`pages/dashboard/DynastyOverview.tsx`) draws a smaller banner per coaching job, in that job's school colors, with `useBannerColors` and `BANNER_TEXTURE` from the same file; reuse those rather than calling `bannerColors` again. Fonts: Montserrat 700 and 900 italic are bundled in `index.css`; add a weight there before using it.

## Conventions

- Errors from the backend are `CommandError { kind, message, field }`. Put the message next to the field it names. Compound field names are used:
  - `team.firstDowns` (box score side);
  - `passing.0.yards` (player line row);
  - `week5.opponentId` (schedule row).
- Values the game calculates (averages, percentages, yards per play) are shown, never typed or stored.
- A command that streams messages back (update download progress) takes a `channel(onMessage)` from `services/tauri.ts`. Update state lives in `stores/updateStore.ts`, shared by `UpdateBanner` and Settings; the launch check never runs in tests or `npm run dev`.
- Values read from screenshots fill the normal forms and stay unsaved until the card's Save. Mark them with `data-read` (brand gold tint), `data-unsure` (dashed amber, the reader was only fairly sure; see `lib/confidence.ts`) and `data-flagged` (solid amber, things to check), using `READ_CLASSES` from `lib/readMarks.ts`. Don't set `data-unsure` on a flagged field: the two outline styles would clash. `services/recognition.ts` sends images as raw bytes (`invoke` accepts a `Uint8Array`).
- `components/ScreenshotReader.tsx` is the Import screenshots card, shared by the game page (`pages/games/ReadScreenshots.tsx`), the schedule editor (`pages/schedule/scheduleRead.ts` turns a read schedule into grid rows) the Season stats page (`pages/season/`, whose one reader fills both the team totals and the player totals cards) the Roster page (`pages/roster/RosterImport.tsx`, a review table of the players read, saved together), the Rankings page (`pages/rankings/RankingsImport.tsx`, one review card per poll read, where the user picks the poll and week, and one for the bracket) and the Awards page (`pages/awards/`, one `AllAmericanEditor` per list read, saved list by list; the same editor edits a saved list or a new one); each page passes its own `read` call and summary. It collects dropped, chosen and pasted images (a `paste` listener on `window`, which ignores clipboards without images so text pasting still works) and reads them together on its button. Previews are `blob:` URLs; revoke them when an image leaves the list. Every page that reads screenshots puts `components/ImportButton.tsx` in its `PageHeader` actions and passes `open`/`onOpenChange` to the reader: it stays mounted but hidden until opened (so it keeps what it read), and pasting an image anywhere opens it. On Schedule the reader is inside the editor, so Import opens the editor too. In tests, click the Import button before using the reader: role queries skip hidden elements.
- Drag and drop uses HTML5 events, so `dragDropEnabled` is off in `tauri.conf.json`; Tauri's own drop handler would swallow them.
- Labels, messages and aria-labels are plain English. Tests find elements by role and label, so keep labels stable and specific (`"Maryland Total Offense"`, `"Rushing player 1"`).
- Colours: gold on black by default, but the accent and sidebar tokens (`--primary`, `--ring`, `--accent`, `--sidebar*`, `--team-secondary`) take the coach's current school colors at run time: `lib/teamColors.ts` (one line per school in `src-tauri/src/models/fbs.rs`, checked by its test), made readable by `lib/teamTheme.ts`, applied by `hooks/useTeamTheme.ts` in `AppLayout`, with overrides in `uiStore`. So `primary` can be any hue, red included: use `text-primary` for accents only, and `text-destructive`/`text-warning`/`text-success` for meaning. The brand gold (`text-brand`, `bg-brand`) never changes; it marks the logo and values read from screenshots. Use theme tokens, not raw colours. Amber/warning means "to review, not an error".
- Charts use Recharts, loaded lazily (`lazy(() => import("./ProfileRadarChart"))`) so it stays out of the first bundle: a chart file default-exports the chart, and its formatters and table live in other files. Colour series with theme tokens (`var(--primary)` for the season shown, `var(--muted-foreground)` dashed for a comparison), never fixed hues, and show the same values in a table next to the chart. In jsdom the chart draws nothing (no `ResizeObserver`), so tests check the table and the figure's label. Every radar (team efficiency, and the Players tab's quarterback, running back and receiver profiles) is `pages/analytics/ProfileRadarChart.tsx` with `ProfileTable.tsx` beside it; both take a named series of measures and an optional one to compare, so add new radars through them. The Analytics page's Team and Players tabs are routes (`/analytics`, `/analytics/players`) linked by `AnalyticsNav`. The Rankings page's rank-by-week chart (`pages/rankings/RankByWeekChart.tsx`, data from `weeklyRanks.ts`) is a Recharts line per poll with the axis reversed so No. 1 is on top; a week without the team leaves a gap, never a guessed rank. A heatmap is a plain HTML table (`pages/analytics/WeeklyHeatmap.tsx`), not Recharts: cells mix `var(--primary)` into `var(--card)` with `color-mix`, so the scale follows the school colors and the number stays in the cell.
- Pages scroll inside `AppLayout`'s `<main>`, which is `relative` so absolutely positioned children (`sr-only` captions) stay inside it. Without that they stretch the window and it shows a second scroll bar. A scroll area of your own needs `relative` too.
- Formatting: there is no Prettier config and Prettier is not a dependency. The code is wrapped at about 120 columns. If you run Prettier, use `--print-width 120` and run it only on files you changed. It will otherwise rewrap unrelated code.

## Tests (Vitest + Testing Library)

- Render through the real router: `renderApp("/games/5")` from `test/renderApp.tsx`.
- Mock services with `vi.mock("@/services/x", () => ({ ... }))`. The factory must list every function the rendered pages import from that module, not just the ones the test uses.
- The home page (`/welcome`) gates every other route until `useSessionStore` has a sign-in. `test/setup.ts` signs in locally before each test; set `mode: null` to test the home page.
- Reset the store in `beforeEach`: `useDynastyStore.setState({ activeId: 1, dynasties: [], status: "idle", error: null })`, and mock `listDynasties` to return `[summary]`.
- Shared records live in `test/fixtures.ts`: `team()`, `maryland`, `oregon`, `byu`, `fcs`, `coach`, `summary`, `seasons`, `calendar`.
- The constructor is `new CommandError(message, kind, field)`, with the message first.
- Run `npm test` and `npm run typecheck`. Run `npm run build` before a PR.

## Checking layout

Tests don't show layout. Use the `page-screenshot` skill (`.claude/skills/page-screenshot/`). It runs the frontend with a fake backend full of sample data and screenshots any route, for example `node .claude/skills/page-screenshot/screenshot.cjs /games/1 --full --out <scratchpad>/shots`.

When you add a backend command or change a type in `types/`, update `.claude/skills/page-screenshot/mock-backend.js` to match. Then run `node .claude/skills/page-screenshot/check-mock.cjs`, which type-checks the mock against `types/`.
