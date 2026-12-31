# DynastyIQ Data Model

This document defines how DynastyIQ stores a dynasty, from the dynasty itself down to the statistics of a single game. It is the basis for the local SQLite schema built in v0.2.

**Status:** Agreed for v1.0 (single-player, offline). Scope decisions are listed at the end.

---

## 1. The Dynasty in Plain Terms

```text
Dynasty  ("My Maryland Dynasty", started 2026)
│
├── Coach  (the user's coach; one per dynasty in v1.0)
│   └── Coaching Stints  (which team, in which role, and when)
│         2026–2027  Maryland   (Offensive Coordinator)  → promoted
│         2028       Maryland   (Head Coach)             → hired away
│         2029–      Oregon     (Head Coach)             → current
│
├── Teams  (every team that appears in the dynasty, with name aliases)
│
└── Seasons  (2026, 2027, …)
    └── Schedule  (Week 0 → Week 14 → Conference Championships → Bowls / Playoff)
        └── Games  (opponent, home/away, result)
            ├── Team box score  (both teams)
            ├── Player passing / rushing / receiving lines
            └── Imports  (a fingerprint of each screenshot read; images are not kept)
```

Everything a user sees as a summary — a coach's career record, a season record, a team's history — is **calculated from the games**. Totals are never typed in or stored separately, so they can never disagree with the games they come from.

---

## 2. Entity Relationship Diagram

```mermaid
erDiagram
    DYNASTY ||--o{ COACH : has
    DYNASTY ||--o{ TEAM : contains
    DYNASTY ||--o{ SEASON : contains
    COACH ||--o{ COACHING_STINT : holds
    TEAM ||--o{ COACHING_STINT : "is coached in"
    TEAM ||--o{ TEAM_ALIAS : "is also called"
    SEASON ||--o{ TEAM_SEASON : has
    TEAM ||--o{ TEAM_SEASON : plays
    SEASON ||--o{ GAME : schedules
    TEAM ||--o{ GAME : "home / away"
    GAME ||--|{ GAME_TEAM_STATS : "box score (one per team)"
    GAME ||--o{ GAME_PERIOD_SCORE : "scoring by quarter"
    DYNASTY ||--o{ PLAYER : contains
    PLAYER ||--o{ PLAYER_SEASON : "roster entry"
    TEAM_SEASON ||--o{ PLAYER_SEASON : roster
    GAME ||--o{ PLAYER_GAME_PASSING : has
    GAME ||--o{ PLAYER_GAME_RUSHING : has
    GAME ||--o{ PLAYER_GAME_RECEIVING : has
    PLAYER ||--o{ PLAYER_GAME_PASSING : records
    PLAYER ||--o{ PLAYER_GAME_RUSHING : records
    PLAYER ||--o{ PLAYER_GAME_RECEIVING : records
    GAME ||--o{ SCREENSHOT_IMPORT : "imported from"
    DYNASTY ||--o{ DYNASTY_POLL : keeps
    TEAM_SEASON ||--o{ TEAM_SEASON_RANK : "preseason / final rank"
    SEASON ||--o{ POLL_RELEASE : "weekly / final Top 25"
    POLL_RELEASE ||--o{ POLL_ENTRY : ranks
    SEASON ||--o{ PLAYOFF_SEED : "12 seeds"
    SEASON ||--o{ PLAYOFF_RESULT : "bracket results"
    GAME |o--o| PLAYOFF_RESULT : "the user's playoff game"
    TEAM_SEASON ||--o{ SCOUTED_PLAYER : "scouted roster"
```

---

## 3. Tables

### Dynasty structure

| Table | Purpose | Key fields |
| --- | --- | --- |
| `dynasty` | One saved dynasty. A user can have several. | name, game title (e.g. "College Football 26"), starting year, created date |
| `coach` | The user's coach. The schema allows more than one per dynasty so multiplayer can be added later without changes. | dynasty, first name, last name, archetype, notes |
| `coaching_stint` | A period a coach spent at one team in one role. A new stint starts when the coach is hired somewhere else or changes role (for example, promoted from coordinator to head coach). The role is required, because it changes what the coach controls: only a head coach can retain players. | coach, team, role (head coach / offensive coordinator / defensive coordinator), start season, start week, end season, end week (empty while current), how it ended (hired away, promoted, fired, resigned, retired). A coach's stints cannot overlap. |
| `team` | A school in this dynasty. Every new dynasty starts with the 138 FBS teams (`src-tauri/src/models/fbs.rs`: College Football 26's 136, plus North Dakota State and Sacramento State, which moved up for 2026; existing dynasties got those two in schema version 13) and one generic **FCS** opponent that stands for every FCS school (it cannot be the coach's team). A **custom team** (made in the game's Team Builder) takes a school's place, as in the game: the school's row takes the custom team's names and keeps its conference history and any coaching job, the school's other names are dropped, and `replaced school` keeps the name of the school it replaced. A dynasty can start at a custom team; otherwise a school can be replaced (and a custom team changed back) only while nothing is recorded for it (no games, polls, playoff spots, All-Americans, or season rows). A custom team has no built-in colors or rivalries. | dynasty, school name ("Maryland"), nickname ("Terrapins"), abbreviation, conference now ("Big Ten"; earlier seasons' are in `team_conference`), replaced school (custom teams only, schema version 16) |
| `team_alias` | Other names the game shows for a team, used to match screenshots. | team, alias ("TERPS", "MARYLAND", "UMD") |
| `season` | One year of the dynasty. | dynasty, year (2026). The dynasty year number (1, 2, 3…) is calculated from the dynasty's starting year, not stored. `has_week_15`: whether that year's calendar has a Week 15 (v0.5.10). |
| `team_season` | A team in a given season: things that change every year. | team, season, conference, conference title, national title, team ratings (overall, offense, defense, 1–99). Ranks are in `team_season_rank`. |
| `team_conference` | A team's conference history (realignment), set on the Teams page: one row per change, holding the conference from a season on until the team's next row. The first row is the team's conference when the dynasty began; a team with no rows has always been in `team.conference`, which is kept equal to its last row. A season before the first row takes the first row's. Moving a team adds or replaces the row for that season, drops rows that change nothing (so moving a team back undoes a move), and brings the team's recorded `team_season` conferences in step. A conference game needs both teams in the same conference that season, other than Independent. A school added in a later season has no FBS conference before it. Schema version 15 built the history of existing teams from their recorded seasons where those disagreed with the team's conference. | team, first season (`from_year`), conference (one of the FBS conferences, or none) |

### Schedule and games

| Table | Purpose | Key fields |
| --- | --- | --- |
| `game` | One scheduled or played game. | season, week number, phase (see section 5), home team, away team, neutral site, game name (e.g. "Rose Bowl", "CFP Quarterfinal"), home and away rank at kickoff, status (scheduled / final), home score, away score, overtime periods, simulated (the CPU played it, not the user) |
| `game_period_score` | Points per quarter and overtime period. Each team's periods must add up to its final score. | game, team, period (1–4, then 5 for OT1, 6 for OT2…), points |

In v1.0, only the coach's own team's games are recorded. A **bye week** is a week with no game for the coach's team; it is shown in the schedule but not stored.

Each game stores both teams' rank at kickoff. They are entered in the schedule grid or in the game page's Score card, where reading a box score screenshot fills them from the rank circle by each team's logo (a team with no circle keeps what was entered). A weekly poll read from screenshots can fill them for that week's game, and a CFP bracket for the coach's playoff games, but only where no ranks are entered. Season rankings and Top 25 polls are described in [Rankings and polls](#rankings-and-polls).

### Rankings and polls

Polls are set up and recorded on the Rankings page. Each dynasty chooses which polls it keeps: the **AP poll** (the default for a new dynasty), the **Coaches poll**, and the **CFP rankings**, any combination, or none.

| Table | Purpose | Key fields |
| --- | --- | --- |
| `dynasty_poll` | A poll the dynasty keeps. | dynasty, poll (`ap` / `coaches` / `cfp`), whether the whole final Top 25 is recorded (off by default) |
| `team_season_rank` | A team's preseason or final rank in one poll. | team season, poll, moment (`preseason` / `final`), rank 1–25 or **unranked** |
| `poll_release` | A Top 25 the user chose to record: a weekly poll (any week of the calendar) or the final poll. | season, poll, week (0–20, or empty for the final poll) |
| `poll_entry` | One spot in a recorded Top 25. Spots can be left empty, so the user can record only the teams they want to remember. | poll release, rank 1–25, team, poll points and first-place votes (optional; read from the game's poll table) |

**Reading polls from screenshots.** The Rankings page reads the game's Media and Coaches poll tables and the End of Season Recap's Final Top 25 (whose order is the Media poll's, recorded as the AP poll). The poll tables don't show their week, so the user picks it ("Final" is preselected for the recap). Saving a read poll turns that poll on for the dynasty (and its full final Top 25, for the final poll), saves its ranks, teams, points and first-place votes, and: for the final poll, records the coach's team's final rank (unranked when the whole Top 25 was read without it); for a weekly poll, optionally sets the ranks at kickoff of the coach's game that week, only when that game has no ranks entered. Records and last week's ranks are shown for review but not stored.

"Unranked" and "not recorded" are different: a rank row with no rank means the team finished unranked; no row means nothing was entered. The final rank of the user's team is the important one. The full final Top 25 is optional and, when recorded, must agree with any team's recorded final rank.

### College Football Playoff

The playoff is optional: it is filled in only for seasons where the user wants it, usually because their team made it. It is part of the Rankings page. The user enters the 12 seeds by hand, exactly as the game set them; the app does not work out the seeding rules.

| Table | Purpose | Key fields |
| --- | --- | --- |
| `playoff_seed` | The 12 seeded teams. Seeds 1–4 have a first-round bye. | season, seed 1–12, team |
| `playoff_result` | The winner of one bracket game. | season, round (first round, quarterfinal, semifinal, championship), game number in the round, winner, scores (optional), bowl name (optional, e.g. "Rose Bowl"), the user's own game (optional) |

Who plays in each game is worked out from the seeds and earlier winners, so it is not stored and the bracket cannot disagree with itself:

| Round | Games |
| --- | --- |
| First round | 8 v 9, 5 v 12, 6 v 11, 7 v 10 (higher seed at home) |
| Quarterfinals | 1 v (8/9), 4 v (5/12), 3 v (6/11), 2 v (7/10) |
| Semifinals | (1 side) v (4 side), (3 side) v (2 side) |
| Championship | Semifinal winners |

The user's own playoff game is a normal `game` with full statistics, linked to its bracket spot. The game's CFP Bracket screen can be read instead of entering the bracket by hand: saving it replaces the season's seeds and results at once (or saves nothing if they don't hold together). A result keeps its bowl name and linked game when its winner is unchanged; otherwise the coach's playoff game between the same two teams is linked when there is exactly one and its score agrees, and a linked game with no ranks entered takes both teams' CFP ranks from the bracket. The bracket's final winner counts as the national title (see Coach career). Seeds cannot change after results are entered, and a winner cannot change while a later round depends on it.

### Game statistics (v1.0 scope)

| Table | Purpose | Fields (from the post-game screens) |
| --- | --- | --- |
| `game_team_stats` | The team box score. One row per team per game; both teams are recorded because both appear on the box score screen. | first downs, total offense, total plays, rush attempts / yards / TDs, completions / attempts / passing TDs, passing yards, 3rd-down conversions / attempts, 4th-down conversions / attempts, 2-point conversions / attempts, red zone TDs / FGs / percentage, turnovers, fumbles lost, interceptions thrown, punt return yards, kick return yards, total yards, punts, punt average, penalties, penalty yards, time of possession (seconds) |
| `player_game_passing` | One passer in one game. | rating, yards, TDs, INTs, long, sacks, completions, attempts |
| `player_game_rushing` | One rusher in one game. | carries, yards, TDs, fumbles, broken tackles, yards after contact, long, 20+ yard runs |
| `player_game_receiving` | One receiver in one game. | receptions, yards, TDs, run after catch, long, drops |

Values the game shows but that can be calculated (yards per play, yards per rush, completion percentage, averages) are **not stored**; they are calculated when displayed. They are still read from screenshots and used to check that the stored values were read correctly.

**Consistency checks** (`src-tauri/src/models/checks.rs`, mirroring `python/validation/checks.py`) compare values that should agree: total offense = rushing + passing yards; total yards = total offense + punt and kick return yards; total plays = rushes + pass attempts; turnovers = fumbles lost + interceptions; and the coach's team's player totals against its box score (passing yards, TDs, completions, attempts, interceptions; rushing yards, TDs, carries; receiving yards, receptions, and TDs against passing). A check runs only when every value it needs is recorded. A failed check is shown for review on the game page and never blocks saving. Quarter scores adding up to the final score is a rule, not a check: it is enforced, and the game page shows a pop-up with each team's sum when it fails.

### Players

| Table | Purpose | Key fields |
| --- | --- | --- |
| `player` | A person, tracked across seasons. | dynasty, first name, last name, position |
| `player_season` | A player on a team's roster in a season. Tracks transfers and class year. | player, team season, jersey number, class (FR / SO / JR / SR), redshirting this season, has redshirted, position, overall rating, NIL, dev trait (normal / impact / star / elite) |

In v1.0, players and player statistics are recorded only for the coach's own team.

**Positions.** A player's position is one of the game's roster positions (QB, HB, FB, WR, TE, LT, LG, C, RG, RT, LEDG, REDG, DT, SAM, MIKE, WILL, CB, FS, SS, K, P). Depth chart positions such as SUBLB or nickel are not recorded yet.

**Adding players.** Players are added as they show up in games, or from screenshots of the game's roster screen (v0.5.9), which are reviewed and then saved together: each row updates a player already in the dynasty or adds a new one. The roster screen shows no jersey numbers, so a matched player keeps the number on file. From the second season on, last season's players with eligibility left are offered as returning players, one class up or with "(RS)" after a redshirt year. Removing a player added by mistake removes them from the dynasty; a player with statistics in a season's games stays on that season's roster.

**Classes and redshirts.** A player has at most five seasons: four classes plus one redshirt year. The redshirt year keeps the same class, and from the next season the class is shown with "(RS)":

| Season | Class | Redshirting | Has redshirted | Shown as |
| --- | --- | --- | --- | --- |
| 2026 | FR | yes | no | FR |
| 2027 | FR | no | yes | FR (RS) |
| 2028 | SO | no | yes | SO (RS) |
| 2029 | JR | no | yes | JR (RS) |
| 2030 | SR | no | yes | SR (RS) |

The app checks that a player's seasons fit together: one team per season, at most one redshirt year, "(RS)" shown only after it, and the class going up one each year except after the redshirt year. Seasons that were not recorded are allowed, and a player can already show "(RS)" when the dynasty starts. The season before a player first shows "(RS)" counts as the redshirt year even when it wasn't marked as redshirting, because the game can grant a redshirt at the end of a season (a player who played only a few games), after the roster was recorded.

Game screens show abbreviated names such as "R.Phenix". These are matched to `player` records through the roster; when the match is uncertain the user is asked.

### Season totals (v0.5.6)

| Table | Purpose | Fields (from the season team tables) |
| --- | --- | --- |
| `team_season_stats` | The coach's team's season totals, as the game's Offense, Defense, and Turnovers tables show them. One row per team-season; every value is optional. Entered on the Season stats page, by hand or from screenshots. | games, points, total yards, passing yards / TDs, rushing yards / TDs, first downs, points allowed, yards allowed, passing / rushing yards allowed, sacks, interceptions thrown, fumbles lost, interceptions, fumbles recovered |

**Recorded games stay within the season totals.** The season totals are the game's own count of the whole season, so every recorded game is part of them: the games may add up to less (games not recorded yet) but never to more. Saving a game is turned away when it would push a sum past a saved season total (`models/season_sums.rs`): games with a final score past games played; scores past points and points allowed; box scores past total, passing and rushing yards, passing and rushing TDs, first downs, and the turnovers (the opponent's interceptions thrown and fumbles lost are the team's interceptions and fumbles recovered); and a player's game lines past their season line in that category (the longest game past the season's longest, and lines in more games than games played). Saving season totals is turned away the same way when a changed value falls below what the games already add up to. Only a sum the save makes bigger (or a season value it changes) is checked, so a total that was already out of line never blocks other saves. The season totals are never changed by saving a game. Where no season total is saved, the Season stats page shows what the recorded games add up to, unsaved (sacks aren't in box scores, so they never are).

These are the game's own totals, kept as shown, so a season can be recorded without entering every game. Per-game averages, giveaways, takeaways, and turnover margin are calculated, not stored. Other teams' rows of these tables are not kept (v2.0).

### Player season totals (v0.5.7)

| Table | Purpose | Fields (from the season player tables) |
| --- | --- | --- |
| `player_season_passing` | A player's season passing line, as the game's season Passing table shows it. | games, completions, attempts, yards, TDs, interceptions |
| `player_season_rushing` | A player's season rushing line. | games, carries, yards, TDs, 20+ yard runs, broken tackles, yards after contact, long |
| `player_season_receiving` | A player's season receiving line. | games, receptions, yards, TDs, long, run after catch, drops |
| `player_season_defense` | A player's season defense line. | games, solo tackles, assists, tackles for loss, sacks (in halves), interceptions, interception yards, longest interception return |

Each is keyed by team-season and player, and every value is optional. A player needs to be on that season's roster. Saving replaces every line of the team-season at once. These are the game's own totals, kept as shown; they are not worked out from game lines, which may be missing some games. The Season stats page shows what a player's recorded game lines add up to when it differs. Percentages, averages, yards per game, total tackles, and TD:INT are calculated, not stored. Other teams' players are not kept (v2.0).

### National ranks (v0.6)

| Table | Purpose | Key fields |
| --- | --- | --- |
| `player_national_rank` | Where one of the coach's players ranks in the country in one statistic, as the game's national season player tables show it. Entered on the Season stats page's National leaders tab, by hand or from screenshots of those tables switched to National. | team-season, player, statistic (passing yards and TDs, rushing yards and TDs, receptions, receiving yards and TDs, tackles, tackles for loss, sacks, interceptions), rank (1 to 999) |

Only the rank is stored; the value shown beside it is the player's season total, or what the recorded games add up to. A player needs to be on that season's roster and has at most one rank per statistic; saving replaces every rank of the team-season. The national tables show no rank and no school: a rank is the row's place in the list sorted by that statistic (rows with the same value share a rank), counted from the top, and a row is the coach's player when its name fits one player on that season's roster and the position agrees. Other teams' players are not kept (v2.0).

### All-American teams (v0.6)

| Table | Purpose | Key fields |
| --- | --- | --- |
| `all_american` | One of the coach's players on one of the game's All-American lists. A list is a season, a scope (`National` or a conference, named as the app names it), and a team (1st Team, 2nd Team, Freshman, Preseason 1st Team, Preseason 2nd Team). Entered on the Awards page, by hand or from screenshots of the All-Americans screen. | season, scope, team, order on the list, position, full name ("Alex Lopez"), school (the coach's team that season, set on save), the team's rank as shown, class, has redshirted |

Only the coach's team's players are kept (other teams' players wait for v2.0): reading screenshots leaves out the players of other schools, and a school that matches no team is flagged for the user to keep or remove. Saving a list replaces every row of that list. Rows are shown in the game's position order (QB, HB, … K, P). They are kept by name and not linked to `player`.

### Individual awards (v0.7)

| Table | Purpose | Key fields |
| --- | --- | --- |
| `player_award` | An individual award (the Heisman Trophy, the Doak Walker Award, …) won by one of the coach's players in a season. Entered by hand on the Awards page. | team-season, award (a key from `AWARDS` in `models/player_awards.rs`), player |

An award has one winner a season, so a team-season holds each award at most once; one player can win several. The winner must be on that season's roster. Saving replaces every award of the team-season. Award keys are not listed in a `CHECK`, so the award list can follow the game without a migration; the app turns away keys it doesn't know, and never renames a key that has shipped. Other teams' winners are not kept (v2.0).

### Scouted rosters (v0.7)

| Table | Purpose | Key fields |
| --- | --- | --- |
| `scouted_player` | A player on another team's roster in a season, as the game's Rosters screen shows it. Entered on the Scouting page, from screenshots or by editing a saved roster. | team-season, name as shown ("G.Godleveske", unique per team-season whatever its case), class, has redshirted, redshirting this season, position, overall (1–99) |

Other teams' rosters are kept apart from the coach's roster: a scouted player is a name on one team's list for one season, never a `player` of the dynasty, so it never mixes with the coach's players, their statistics, or their careers. The team's overall, offense, and defense ratings from the same screen go in `team_season`'s ratings. The coach's own team's ratings go there too, read with the coach's roster on the Roster page (a rating not read keeps the one saved) or typed in. The coach's own team and the generic FCS opponent can't be scouted. Saving a team replaces its list; reading more screenshots adds to the list already saved (a player read again is updated). Deleting a season deletes its scouted rosters.

### Imports

Screenshots are read once and discarded; the images are never stored. Each game screenshot whose values are saved keeps only a fingerprint: reading it again into any game of the dynasty is pointed out for review, and it is recorded once per game. Season screenshots (the schedule and the season team and player tables) fill the season's forms and are not fingerprinted.

| Table | Purpose | Key fields |
| --- | --- | --- |
| `screenshot_import` | A record that a screenshot was read into a game, added when the values read from it are saved. | game, image hash (duplicate detection), screen type (box score, passing, rushing, receiving), team shown, import date |

---

## 4. Cumulative Views

All summaries are calculated from games, at every level of the dynasty.

| Level | Examples |
| --- | --- |
| **Coach career** | Overall record, split by role (head coach, offensive coordinator, defensive coordinator); record at each school; conference titles; bowl and playoff record; national titles; record against ranked teams. Shown on the Career page (`models/career_dashboard.rs`): a conference title is a won conference championship game; a national title is the playoff final won: the bracket's recorded final winner when the bracket has one, otherwise a won playoff game in Bowl Week 4 (the "Nat'l Champ" game a schedule import brings in), counted once per season and only if the coach still held the job at the end of that season. Records against ranked teams use the ranks entered on each game (rank at kickoff); while no coached game has a rank entered, the dashboard shows those records as not entered rather than 0–0. Final ranks are the first poll with one recorded (AP, then Coaches, then CFP). |
| **Coaching stint** | Record and statistics for one school in one role |
| **Season** | Overall and conference record, final ranking, team statistics and per-game averages, statistical leaders. The team efficiency profile on the Analytics page (`models/team_efficiency.rs`) sums both box scores of the coach's games that season into eight measures and scores each 0–100 against fixed benchmarks (higher is better). A value past the benchmark that scores 100 stays at 100 and is marked with a star on the chart and in the table. A game counts toward a measure only when every value it needs was recorded. Red-zone trips are worked back from the box score's TD-FG-% (scores per trip); a 0-0-0% game counts as no trips, because the screen shows the same for trips that all failed. The same page charts each such game on its own: yards per play both ways (total offense over total plays, or rushing plus passing yards over carries plus attempts when the totals weren't recorded), placed in quadrants split at a typical FBS team's 5.8 yards per play, and the eight measures scored from that game alone (the weekly heatmap). The Players tab (`models/player_profiles.rs`) scores the coach's team's quarterbacks, running backs, and receivers on five measures each, the same way. Each measure comes from the player's saved season totals when they have every value it needs, otherwise from the sum of the game lines that do (games the coach coached only). The passer rating is the NCAA formula, (8.4 × yards + 330 × TDs + 100 × completions − 200 × interceptions) / attempts, worked out rather than stored. Where the app doesn't record what an axis names, a stand-in is used: explosive runs are runs of 20+ yards (the game's own count); ball security is fumbles per carry, from game lines only (season totals have no fumbles column); drop rate is drops over catches plus drops (targets aren't recorded); receiving production is yards per game played. The Situations tab (`models/situations.rs`) splits the coached games played to a final score by kind of game: a close game is decided by 7 points or fewer, a clear result by 8 to 14, and a blowout by 15 or more (the bands College Football 27's recruiting pitches use, Cozmic's choice); the ranked splits use the opponent's rank at kickoff and are left out until some game has a rank entered, since an empty rank can mean "not entered". Points come from the final scores; yards per play, third downs and turnover margin from the games with box scores. Quarter averages count a quarter only where both teams' points for it were entered; overtime adds up every overtime period. Offensive identity is the share of plays that were runs (carries over carries plus pass attempts, so sacks count as runs, as the game's box score counts them), from the games whose box score has carries, attempts and both yardages: 55% or more is run-first, 45% or less pass-first. Advanced efficiency (`models/advanced_efficiency.rs`) works out eleven measures from the same games for the coach's team and, from the opponents' box scores, for its opponents: points per play, yards per point, first-down rate, red-zone scoring (touchdowns and field goals per trip), fourth-down rate, giveaways per 100 plays, points, yards and plays per minute of possession, and return and penalty yards per game. Plays and yards are the totals the game shows, or carries plus attempts and rushing plus passing yards. Points come from the final score, so a game without one counts only toward the measures that don't use points. They aren't scored against benchmarks; each is shown beside the opponents' value. The Compare tab stores nothing and adds no command: it lays two seasons' values from those commands (and the career dashboard's records and final ranks) side by side, and two player seasons' profiles on one radar. |
| **Week / game** | The full box score and player lines for one game, on the game page (`/games/:id`). Every statistic is optional; combined values are typed the way the screen shows them ("27-101-1") and parsed by `src/lib/statFormats.ts`, which mirrors `python/parsers/values.py`. Player lines are saved together and replace the lines already recorded; every player must be on that season's roster. |
| **Records book** | The Records page (`models/records_book.rs`): the top five single games, seasons, and careers of one of the coach's programs, or of the whole career. Only coached games with a final score count. Team season values come from the saved season totals when they have the value, otherwise from the season's games, but only when every counted game has it (a partial sum would understate the season); per-game values divide by the saved games count or the games counted. A player's season value comes from their saved season totals, otherwise from the sum of their recorded game lines (noted as such); defensive records need season totals (tackles = solo + assists). A career is the sum of a player's season values. Coach records: the longest winning streak (across seasons, in game order), the highest-ranked opponent beaten, and the most wins over ranked teams in a season. Ties share a rank and are listed in the order they were set; a list runs past five only for a tie on fifth. |
| **Player** | Single-game, season, and career totals |
| **Opponent** | The Opponents page (`models/opponents.rs`, `/opponents` and `/opponents/:teamId`): the coach's series against each team, over every school they led. Only played games the coach coached count (not games after a firing). The streak is the current run of wins or losses; the next meeting is the first scheduled game not yet played; the biggest win and toughest loss are the widest margins (the earliest on a tie). Yards and turnover margin per game come only from counted games with both box scores holding the value. The report shows the latest season with the opponent's roster or ratings saved on the Scouting page (its ten best players by overall). Rivalries are a built-in list of well-known rivalries and trophy games (`RIVALRIES`, by school name); a rivalry counts only games coached at one of its two schools, so a school's rivals are listed for the coach's latest school always, and for past schools once a game was scheduled. Nothing is stored. |

A coach's games are the games played by their team **while a stint was active**. The stint's start and end weeks make this exact even if a coach changes jobs before a bowl game.

---

## 5. Season Calendar

The calendar follows College Football 26 (`src-tauri/src/models/calendar.rs`):

| Week number | Shown as | Games |
| --- | --- | --- |
| 0–15 | Week 0 – Week 15 | Regular season. Army–Navy is played in Week 15. A week without a game is a **bye**, including an empty Week 0. Some years of the game have no Week 15 (Week 14 is followed by the conference championships); such a season is marked `has_week_15 = 0` and its schedule leaves the week out, unless it has a game. |
| 16 | Conference Championship | Conference championship games |
| 17–20 | Bowl Week 1 – Bowl Week 4 | Bowl games and College Football Playoff games, through the national championship |

Each game stores its week as a plain number and its phase as one of `regular_season`, `conference_championship`, `bowl`, or `playoff`. The phase must fit the week; only the bowl weeks let the user choose (bowl or playoff). A team can play only one game per week.

**Whose schedule.** The schedule shows the coach's team for that season. A coach who takes a new job during a season stays with the old team until the season ends, so the earliest coaching stint that covers a season decides the team.

**Changing jobs.** A coach is hired by a new team only at the end of a season, and the new job starts in Week 0 of the following season. A coach can be fired during a season, which ends the job that week; the team's later games stay on the schedule, greyed out, and are not part of the coach's record. A promotion (a new role at the same school) follows the same rule as a new hire. A season in which the coach has no job has no schedule. Advancing to a new season starts an empty schedule; only career totals (a coach's win–loss record, a player's career yards) carry over, and those are calculated from the seasons, not copied.

**Deleting a season.** A user who advanced too far can delete the dynasty's latest season from the Schedule page (never an earlier one, and never the dynasty's first, which holds the coach's first job; delete the dynasty to start over). Everything recorded in it goes too: games with their box scores and player lines, rosters, team and player season totals, national ranks, ranks, polls, the playoff, individual awards, and All-Americans. A player who is on that season's roster only, with no game lines in another season, is removed from the dynasty. Coaching jobs are fixed first: a job that starts in the season is removed, and the job before it is reopened when the coach was hired away or promoted out of it (as undoing the move would); a job that ended in the season (fired, resigned, retired) is reopened. The confirmation lists what will be removed and how the jobs change.

**Fixing the schedule.** Every game in the schedule grid can be changed after it has statistics, so a mistake can be fixed. A game whose opponent changes stays the same game: its score, its box scores, and its player lines are kept, and the old opponent's side of the box score and quarter scores moves to the new opponent (a playoff bracket result linked to the game is unlinked, since it named the old two teams). Two changes lose recorded data and are made only after the user confirms them: removing a game with statistics deletes its box scores and player lines, and a new final score on a game with quarter scores clears those quarter scores, which must add up to the final score. A change of site keeps them.

**Reading the calendar from screenshots.** The game labels the postseason rows of the schedule screen "Conf Champ", then "16" for the first bowl week (or "Bowl 1"), "Bowl 2" to "Bowl 4", and "Nat'l Champ" for the last, which is read as a neutral-site playoff game. A read that reaches "Conf Champ" without a Week 15 row marks the season as skipping Week 15. An opponent named "FCS" followed by a region ("FCS East") is the generic FCS opponent.

**Results.** Scores are optional. A game without scores has not been played yet; a game with them is final. Games cannot end in a tie. Each game records whether the user played it or the CPU simulated it.

---

## 6. Storage, Migrations, and Backups

The schema lives in `src-tauri/migrations/` and is applied automatically when the app starts. Before a new version changes an existing database, a backup is taken. A database created by a newer version of DynastyIQ is not opened, so its data cannot be damaged.

Rules the database enforces itself (in addition to validation in the Rust code): foreign keys, allowed values for roles, phases, and screen types, ranks 1–25, weeks 0–30 (the app itself accepts weeks 0–20; see the calendar), unique team names within a dynasty, and one import per screenshot per game. Deleting a dynasty deletes everything in it.

Backup timing and retention are described in the [README](../README.md#backups).

---

## 7. Scope Decisions

| Question | v1.0 | Later |
| --- | --- | --- |
| Coaching roles | Head coach, offensive coordinator, and defensive coordinator are all tracked. Records can be shown by role. | — |
| Other teams' games | Only the coach's own team's games are recorded. | v2.0: results of other games, for standings and opponent scouting |
| Rankings | Each team's rank at kickoff; each team's preseason and final rank per poll (or unranked); optional weekly and final Top 25s, in the AP poll, Coaches poll, or CFP rankings as the user chooses. | — |
| Teams | The 138 FBS teams and one generic FCS opponent, added to every new dynasty. A nickname shared by several teams ("Tigers") is not used to match screenshots. | Custom teams |
| FCS opponents | One generic "FCS" opponent. | Individual FCS schools |
| Ranks | Optional everywhere: at kickoff, weekly, preseason, and final, only if the user wants them. | — |
| Season statistics | Two tabs: team totals, and national leaders (the coach's players' national ranks). | v2.0: the rest of the country's leaders |
| Other teams' rosters | Kept apart from the coach's roster on the Scouting page (v0.7): each player's class, redshirt, position and overall, and the team's ratings, from the game's Rosters screen. Not linked to the dynasty's players. | Opponent pages show the latest one (v0.7, 7d) |
| Postseason | The 12-team playoff bracket (seeds and winners) when the user fills it in. Other teams' bowl games are not recorded. | — |
| Opponent player statistics | Player statistics are recorded only for the coach's team. Both teams' box scores are recorded. All-American lists and individual awards keep only the coach's players. | v2.0: other teams' All-Americans and award winners | v2.0: opponent player statistics |
