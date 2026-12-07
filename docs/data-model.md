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
```

---

## 3. Tables

### Dynasty structure

| Table | Purpose | Key fields |
| --- | --- | --- |
| `dynasty` | One saved dynasty. A user can have several. | name, game title (e.g. "College Football 26"), starting year, created date |
| `coach` | The user's coach. The schema allows more than one per dynasty so multiplayer can be added later without changes. | dynasty, first name, last name, archetype, notes |
| `coaching_stint` | A period a coach spent at one team in one role. A new stint starts when the coach is hired somewhere else or changes role (for example, promoted from coordinator to head coach). The role is required, because it changes what the coach controls: only a head coach can retain players. | coach, team, role (head coach / offensive coordinator / defensive coordinator), start season, start week, end season, end week (empty while current), how it ended (hired away, promoted, fired, resigned, retired). A coach's stints cannot overlap. |
| `team` | A school in this dynasty. | dynasty, school name ("Maryland"), nickname ("Terrapins"), abbreviation |
| `team_alias` | Other names the game shows for a team, used to match screenshots. | team, alias ("TERPS", "MARYLAND", "UMD") |
| `season` | One year of the dynasty. | dynasty, year (2026). The dynasty year number (1, 2, 3…) is calculated from the dynasty's starting year, not stored. |
| `team_season` | A team in a given season: things that change every year. | team, season, conference, preseason rank, final rank, conference title, national title |

### Schedule and games

| Table | Purpose | Key fields |
| --- | --- | --- |
| `game` | One scheduled or played game. | season, week number, phase (see section 5), home team, away team, neutral site, game name (e.g. "Rose Bowl", "CFP Quarterfinal"), home and away rank at kickoff, status (scheduled / final), home score, away score, overtime periods |
| `game_period_score` | Points per quarter and overtime period. Each team's periods must add up to its final score. | game, team, period (1–4, then 5 for OT1, 6 for OT2…), points |

In v1.0, only the coach's own team's games are recorded. A **bye week** is a week with no game for the coach's team; it is shown in the schedule but not stored.

Rankings are recorded only as each team's rank at kickoff. Weekly Top 25 polls are not stored.

### Game statistics (v1.0 scope)

| Table | Purpose | Fields (from the post-game screens) |
| --- | --- | --- |
| `game_team_stats` | The team box score. One row per team per game; both teams are recorded because both appear on the box score screen. | first downs, total offense, total plays, rush attempts / yards / TDs, completions / attempts / passing TDs, passing yards, 3rd-down conversions / attempts, 4th-down conversions / attempts, 2-point conversions / attempts, red zone TDs / FGs / percentage, turnovers, fumbles lost, interceptions thrown, punt return yards, kick return yards, total yards, punts, punt average, penalties, penalty yards, time of possession (seconds) |
| `player_game_passing` | One passer in one game. | rating, yards, TDs, INTs, long, sacks, completions, attempts |
| `player_game_rushing` | One rusher in one game. | carries, yards, TDs, fumbles, broken tackles, yards after contact, long, 20+ yard runs |
| `player_game_receiving` | One receiver in one game. | receptions, yards, TDs, run after catch, long, drops |

Values the game shows but that can be calculated (yards per play, yards per rush, completion percentage, averages) are **not stored**; they are calculated when displayed. They are still read from screenshots and used to check that the stored values were read correctly.

### Players

| Table | Purpose | Key fields |
| --- | --- | --- |
| `player` | A person, tracked across seasons. | dynasty, first name, last name, position |
| `player_season` | A player on a team's roster in a season. Tracks transfers and class year. | player, team season, jersey number, class (FR / SO / JR / SR, redshirt), position, overall rating |

In v1.0, players and player statistics are recorded only for the coach's own team.

Game screens show abbreviated names such as "R.Phenix". These are matched to `player` records through the roster; when the match is uncertain the user is asked.

### Imports

Screenshots are read once and discarded; the images are never stored. Each import keeps only a fingerprint, so the same screenshot cannot be imported twice.

| Table | Purpose | Key fields |
| --- | --- | --- |
| `screenshot_import` | A record that a screenshot was read into a game. | game, image hash (duplicate detection), screen type (box score, passing, rushing, receiving), team shown, import date |

---

## 4. Cumulative Views

All summaries are calculated from games, at every level of the dynasty.

| Level | Examples |
| --- | --- |
| **Coach career** | Overall record, split by role (head coach, offensive coordinator, defensive coordinator); record at each school; conference titles; bowl and playoff record; national titles; record against ranked teams |
| **Coaching stint** | Record and statistics for one school in one role |
| **Season** | Overall and conference record, final ranking, team statistics and per-game averages, statistical leaders |
| **Week / game** | The full box score and player lines for one game |
| **Player** | Single-game, season, and career totals |
| **Opponent** | All-time record and results against each opponent |

A coach's games are the games played by their team **while a stint was active**. The stint's start and end weeks make this exact even if a coach changes jobs before a bowl game.

---

## 5. Season Calendar

| Phase | Weeks | Notes |
| --- | --- | --- |
| Regular season | Week 0 – Week 14 | Week 0 is optional; most teams have one or two byes |
| Conference championships | Week 15 | Only for teams that qualify |
| Bowl season | After Week 15 | Bowl games, recorded with the bowl's name |
| College Football Playoff | After Week 15 | First round, quarterfinals, semifinals, national championship |

Each game stores its week as a plain number (0–30) and its phase as one of `regular_season`, `conference_championship`, `bowl`, or `playoff`. Week numbers after Week 15 follow the game's own calendar, so a future game that changes its calendar needs no schema change. A team can play only one game per week.

---

## 6. Storage, Migrations, and Backups

The schema lives in `src-tauri/migrations/` and is applied automatically when the app starts. Before a new version changes an existing database, a backup is taken. A database created by a newer version of DynastyIQ is not opened, so its data cannot be damaged.

Rules the database enforces itself (in addition to validation in the Rust code): foreign keys, allowed values for roles, phases, and screen types, ranks 1–25, weeks 0–30, unique team names within a dynasty, and one import per screenshot per game. Deleting a dynasty deletes everything in it.

Backup timing and retention are described in the [README](../README.md#backups).

---

## 7. Scope Decisions

| Question | v1.0 | Later |
| --- | --- | --- |
| Coaching roles | Head coach, offensive coordinator, and defensive coordinator are all tracked. Records can be shown by role. | — |
| Other teams' games | Only the coach's own team's games are recorded. | v2.0: results of other games, for standings and opponent scouting |
| Rankings | Each team's rank at kickoff. | — |
| Opponent player statistics | Player statistics are recorded only for the coach's team. Both teams' box scores are recorded. | v2.0: opponent player statistics |
