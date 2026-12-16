# DynastyIQ Recognition Engine

Reads College Football screenshots (the post-game box score and player
screens, and the team schedule) and outputs the statistics as JSON. The
desktop app runs it as a sidecar program: once per request, with the
screenshots on standard input and one JSON document on standard output. It
also works as a command-line tool.

It runs PaddleOCR's PP-OCR models through [RapidOCR](https://github.com/RapidAI/RapidOCR)
on ONNX Runtime. The models ship inside the `rapidocr` package, so recognition
works offline.

## Setup

```powershell
cd python
python -m venv .venv
.venv\Scripts\Activate.ps1      # Linux and macOS: source .venv/bin/activate
pip install -r requirements-dev.txt
```

## Usage

```bash
python main.py recognize box-1.png box-2.png passing.png rushing.png receiving.png --pretty
python main.py recognize schedule-1.png schedule-2.png --pretty
python main.py recognize media-poll.png cfp-bracket.png --pretty
python main.py recognize --stdin < images   # images sent on standard input (how the app does it)
python main.py selftest    # reads back a line of test text; exits 1 if it can't
```

The installer ships a frozen build of this program, so users need no Python.
See [packaging/README.md](packaging/README.md).

Output:

```jsonc
{
  "schema_version": 12,
  "screens": [            // one entry per screenshot, in the order given
    { "file": "box-1.png", "sha256": "9f2c…", "screen_type": "box_score", "data": { ... }, "issues": [ ... ],
      "confidence": { ... }, "summary": { "values": 34, "fairly_sure": 2, "unclear": 1, "lowest": 0.57 } },
    { "file": "passing.png", "screen_type": "passing", "data": { "team": "MARYLAND", "players": [ ... ] }, "issues": [] }
  ],
  "box_score": { ... },   // the box score screenshots merged into one, or null
  "schedule": { ... },    // the schedule screenshots merged into one season, or null
  "polls": [ ... ],       // Top 25 screenshots, joined per poll (schema version 10)
  "bracket": { ... },     // the CFP bracket screen, or null (schema version 10)
  "checks": [ ... ]       // consistency checks across screens
}
```

- **Teams** in a box score are in screen order: index 0 is the left team, index 1 the right team. Each statistic is a `[left, right]` pair. A team is `{"name": "CINCINNATI", "short_name": "CIN", "rank": 5, "quarters": [10, 38, 21, 14], "final": 83}`. `rank` is the number in the circle in the team's panel, or null when there is none (unranked, or cropped out); one outside 1 to 25 is an issue (`rank[right]`), not a rank. When the final score's grey box can't be read (it is sometimes read as one tall number across both rows), `final` comes from the table's Score row, which shows the same number.
- **Crops:** a box score screenshot can be the full window, the scoreboard and table without the title bar, the scoreboard alone, or part of the table alone; the parts are merged, and something missing from one is no longer reported once another screenshot has it. Player tables can be the full window (an open player card on the right is skipped, and the screen title "TEAM STATS" is not the team name), cut off on the right, or the table alone.
- **Right after a game** the same screens look different, and both are read. The box score takes three screenshots, separates values with "|" ("24 | 106 | 1"), adds the turnover margin ("2 (-1)", dropped because it is calculated), says "Possession Time" and "Penalties", and its "Punts" row shows only the average: `punt_average` is read and `punts` is reported missing (`punts[left]`), never guessed. Player tables have TEAM and PLAYER columns instead of NAME, list only players with yards, say YDS (and ATT for carries, 20+YDS), have no SACKS, and show COMP% without the sign; passing AVG is `yards_per_attempt`, which the game calculates.
- **Issues** mark values for review and never stop recognition. `kind` is `missing` (a value was not found) or `review` (low recognition confidence, an unreadable value, or a failed consistency check). A missing value is `null`; other values are never guessed.
- **`error`** on a screen: it couldn't be read (an unreadable image, not a statistics screen, or a bug in the reader, which is logged to stderr; the other screenshots are still read).
- **`sha256`** is the SHA-256 of the image file (null if the file couldn't be read). The app keeps it to spot a screenshot read twice. Added in schema version 2.
- **`confidence`** gives the recognition confidence (0 to 1) of every value in `data`, or null for a value not read. A box score has `{"stats": {field: [left, right]}, "scoreboard": [[each period..., final], [...]]}`; a player table has `{"players": [{field: confidence}, ...]}` in row order. A combined value like `27-101-1` gives all its parts the same confidence. Added in schema version 3.
- **`summary`** counts the values a screen gave, leaving out the ones the game calculates: `fairly_sure` were read below `REVIEW_CONFIDENCE` (0.97), and `unclear` below `LOW_CONFIDENCE` (0.90), which also come with an issue.
- **`--stdin`:** the app sends screenshots on standard input instead of as files, so they are never written to disk: one line of JSON, `{"images": [{"name": "box-1.png", "size": 123456}, ...]}`, then each image's bytes, back to back. `name` is only used for `file` in the output.
- **Screen types:** `box_score`, `passing`, `rushing`, `receiving`, `schedule`, or `unknown`. `team_offense`, `team_defense`, and `team_turnovers` are the season team tables (schema version 5). `season_passing`, `season_rushing`, `season_receiving`, and `season_defense` are the season player tables (recognized in schema version 4, read since schema version 6). Added in schema version 4. `defense`, `kick_return`, and `punt_return` are post-game player screens the app doesn't record per game yet: recognized so the app can say so, with empty `data` (schema version 8). `all_americans` is the All-Americans screen (schema version 9). `poll` (the Top 25 poll tables and grid) and `cfp_bracket` (schema version 10).
- **`schedule`** (schema version 4): `{"team": "MARYLAND", "weeks": [{"label": "1", "week": 1, "bye": false, "location": "home", "opponent": "Florida", "result": "win", "team_score": 49, "opponent_score": 10}, ...]}`. Scores are from the team's side; a game not yet played has null scores, and a bye has only `label`, `week` and `bye`. `week` is the app's week number, or null for a label not recognized: "Conf Champ" is 16, and the bowl weeks after it are 17 to 20, which the game labels with a plain number for the first one ("16"), then "Bowl 2", "Bowl 3" and "Nat'l Champ". An opponent's logo read into the name ("Uela 16 UCLA") is left out. The opponent's rank on the screen is today's rank, not the rank at kickoff, so it is left out. Confidence is `{"weeks": [{"location": ..., "opponent": ..., "result": ...}, ...]}`; "vs" and "at" never look alike, so an exact match counts as sure. Overlapping screenshots keep a week's first reading and report a disagreement as an issue.
- **Team tables** (schema version 5): `{"scope": "NATIONAL", "teams": [{"name": "Maryland", "rank": 2, "games": 11, "points": 739, "points_per_game": 67.2, ...}, ...]}` with every team's row in screen order; the app keeps only its own team's. The fields are `COLUMNS` in `parsers/team_stats.py`; a table scrolled right shows only some of them, and columns not listed there are skipped. Season totals show thousands separators ("6,234"). The values the game calculates (per-game averages, giveaways, takeaways, turnover margin) are read only to cross-check the rest: a failed check is an issue on the row (`"Maryland.takeaways"`). Per-game values pass whether the game rounded or cut off the second decimal. Confidence is `{"teams": [{field: confidence}, ...]}` in row order.
- **Roster** (schema version 7): screen type `roster`, `{"team": "VIRGINIA TECH", "team_ratings": {"overall": 80, "offense": 81, "defense": 79}, "players": [{"name": "G.Leamon", "redshirting": false, "year": "SR", "redshirted": true, "position": "WR", "overall": 86, "nil": 70, "dev_trait": "impact"}, ...]}` in screen order. `redshirting` is a mark in the RS column (redshirting this season); `year` and `redshirted` come from YEAR ("SR (RS)"). The rating columns (SPD, ACC, ...) and an open player card are skipped, and the table ends at the first wide gap (the controller hints below it). `dev_trait` (`normal`, `impact`, `star`, `elite`) is an icon, measured from the image instead of read (`recognition/icons.py`, `DEV_ICONS` in `parsers/roster.py`): a plain figure is Normal, orange-red streaks Impact, a figure flexing with silver streaks Star, and flexing with a gold crown and sparks Elite (about 8% gold on a roster screenshot). An icon it doesn't know is null with an issue. A digit OCR put in a name ("J.0luwatimi") is put back as a letter and the name's confidence is lowered. Confidence is `{"players": [{field: confidence}, ...]}`, with `name`; `redshirting` has one only when a mark was read. Since schema version 12 the game's Rosters screen (any team, picked with the team selector; the ratings SPD, ACC, ... right after OVR, no NIL or DEV) is a `roster` too: `nil` and `dev_trait` are null there and their columns aren't flagged as missing, and a name's initial read as a zero ("0.Washington") is put back. `team_ratings` (schema version 12) is the team's OVR, OFF and DEF from the circles in its title, on both screens; an open player card's own "OVR" circle is left out, and a screenshot cropped without the title has null `team_ratings` and no issue. Confidence adds `team_ratings: {field: confidence}`.
- **All-Americans** (schema version 9): screen type `all_americans`, `{"scope": "NATIONAL", "team": "first", "faded_rows": 0, "players": [{"position": "QB", "name": "Alex Lopez", "school": "Maryland", "rank": 1, "year": "FR", "redshirted": true}, ...]}` in screen order. `scope` is the left label as shown (NATIONAL or a conference); `team` is the right label: `first`, `second`, `freshman`, `preseason_first` or `preseason_second` (null with an issue when not read). The sort column the header bar sometimes shows ("Position") is skipped. `rank` is the school's rank on the screen, null when unranked. A logo OCR read as text ("LSU6 LSU", "Pt Pittsburgh", "M1Maryland") is cut off the school; when it had to be cut from the name's own box, the school's confidence is lowered. "SD" is read as SO, with a lower confidence. A position the roster's `POSITIONS` doesn't list is kept and flagged. An open player card and the controller hints are skipped. A faded row (the list still scrolling in) gives only its logo: it is counted in `faded_rows` with an issue, never guessed. Confidence is `{"players": [{field: confidence}, ...]}` with `name`, `position`, `school`, `rank`, `year`. The engine reads every row; the app joins scrolled screenshots of the same list and keeps only its own team's players.
- **Season player tables** (schema version 6): `{"team": "MARYLAND", "players": [{"name": "A.Lopez", "position": "QB", "games": 11, "completions": 145, "attempts": 193, "completion_pct": 75.0, "yards": 2822, ...}, ...]}` in screen order. The fields are `COLUMNS` in `parsers/season_players.py`; columns further right are skipped. Sacks keep their halves (0.5). The values the game calculates (`CALCULATED`: percentages, averages, yards per game, total tackles, TD:INT) are read only to cross-check the rest, and a failed check is an issue on the player (`"A.Lopez.completions"`); a zero denominator isn't checked. Confidence is `{"players": [{field: confidence}, ...]}` in row order, with `name` and `position` too. The same tables switched to National list the country's leaders (`"team": "NATIONAL"`); there `sort` (schema version 11) is the field the table is sorted by, found as the one column whose values never go up from row to row (the arrow beside its header isn't read as text; with several such columns, the room the arrow takes in front of the header decides), or null with a `sort` issue when it can't be told. `sort` is null on a team's table. An open player card and the controller hints below a full-window table are skipped.

## How It Works

```text
preprocessing/  load images (PNG, JPEG, WebP)
recognition/    OCR engine wrapper; small screenshots are enlarged and read again
classifiers/    which screen a screenshot shows
parsers/        box score, player tables, and schedule; value formats such as "27-101-1"
validation/     consistency checks (total yards = offense + returns, player totals vs. box score, ...)
main.py         command-line entry point
tools/          accuracy report and OCR recording
```

Parsers work from the screen's layout: box score values are matched to the
statistic name on the same row, player values to the column header above
them, and schedule rows to their week label. A cell the engine misses is reported as missing instead of
shifting the rest of the row.
- **Polls** (schema version 10): screen type `poll`, for the Media and Coaches poll tables (EA Sports Network > Top 25) and the End of Season Recap's Top 25 grid. `data` is `{"layout": "table", "poll": "ap", "final": null, "season": null, "entries": [{"rank": 1, "name": "Maryland", "first_place_votes": 65, "points": 1625, "last_week": 3, "record": "16-0"}, ...]}`. `poll` is `ap` (the game's "MEDIA"), `coaches`, `cfp`, or null when the screen doesn't say (the grid, whose order is the Media poll's). `final` is true when "END OF SEASON RECAP, 2031" is on the screenshot (then `season` is 2031); the poll tables don't show their week. A rank's arrow often hides the number from OCR, so a table's ranks come from the rows' order, anchored by the ranks that were read: several that agree make every rank sure, one alone makes them "fairly sure", and ranks that disagree are an issue. The logo read as text ("ATM") and a side panel with the selected team's card are left out. Points never go up down a table; one that does is an issue. Per-row issues are named by rank (`rank.8.points`). The top-level `polls` joins scrolled screenshots of one poll by rank (a row on both keeps its surer reading; two teams at one rank is an issue). Confidence is `{"entries": [{"rank": ..., "name": ..., "points": ...}, ...]}`.
- **Playoff bracket** (schema version 10): screen type `cfp_bracket`, `{"season": 2031, "seeds": [{"seed": 12, "name": "UCLA", "rank": 14, "automatic": true}, ...], "games": [{"round": "first_round", "slot": 2, "teams": [{"seed": 5, "score": 30}, {"seed": 12, "score": 28}], "winner_seed": 5}, ...], "champion": "MARYLAND"}`. Seeds are the big numbers; `rank` is the CFP rank in front of the name ("14UCLA*"), and `automatic` is the `*` of an automatic qualifier. Games are placed in the app's slots by seed (`models/playoff.rs`), not by where they are drawn, higher seed first. The winner is the team that moved on to the next round, else the higher score; a score that disagrees with who moved on is an issue. A seed OCR missed (a thin "1") is filled in only when it is the one seed left and the one team without a seed, and it fits where the team is drawn (seeds 1-4 skip the first round); its confidence is then "fairly sure". The champion's banner is cross-checked against the final. Confidence is `{"seeds": [{"seed": ..., "rank": ..., "name": ...}], "games": [{"scores": [..., ...]}]}`.

## Tests and Accuracy

```bash
python -m pytest                   # all tests
python -m pytest -m "not ocr"      # fast tests only (no OCR engine needed)
python -m tools.accuracy           # score recognition against hand-checked values
python -m tools.accuracy --degrade 0.5   # same, on shrunken and compressed screenshots
python -m tools.capture_ocr        # re-record OCR output after changing the engine
```

Accuracy on the sample game (December 2026):

| Screenshots | Statistics correct | Teams and players |
| --- | --- | --- |
| As captured | 163 / 163 | 22 / 22 |
| Half size, JPEG quality 60 | 161 / 163 (both misses flagged for review) | 22 / 22 |

To add a test game, put its screenshots in `tests/fixtures/screenshots/`,
write its hand-checked values in `tests/fixtures/expected/`, and run
`python -m tools.capture_ocr`.
