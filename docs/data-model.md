# DynastyIQ Data Model

This document defines how DynastyIQ stores a dynasty, from the dynasty itself down to the statistics of a single game. It is the basis for the local SQLite schema built in v0.2.

**Status:** Draft for v1.0 (single-player, offline). Open questions are listed at the end.

---

## 1. The Dynasty in Plain Terms

```text
Dynasty  ("My Maryland Dynasty", started 2026)
│
├── Coach  (the user's coach; one per dynasty in v1.0)
│   └── Coaching Stints  (which team the coach led, and when)
│         2026–2028  Maryland   (Head Coach)  → hired away
│         2029–      Oregon     (Head Coach)  → current
│
├── Teams  (every team that appears in the dynasty, with name aliases)
│
└── Seasons  (2026, 2027, …)
    └── Schedule  (Week 0 → Week 14 → Conference Championships → Bowls / Playoff)
        └── Games  (opponent, home/away, result)
            ├── Team box score  (both teams)
            ├── Player passing / rushing / receiving lines
            └── Screenshots  (the original evidence)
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
    GAME ||--o{ SCREENSHOT : "evidence for"
```

---

## 3. Tables

### Dynasty structure

| Table | Purpose | Key fields |
| --- | --- | --- |
| `dynasty` | One saved dynasty. A user can have several. | name, game title (e.g. "College Football 26"), starting year, created date |
| `coach` | The user's coach. The schema allows more than one per dynasty so multiplayer can be added later without changes. | dynasty, first name, last name, archetype, notes |
| `coaching_stint` | A period a coach spent at one team in one role. A new stint starts when the coach is hired somewhere else or changes role. | coach, team, role (head coach / offensive coordinator / defensive coordinator), start season, start week, end season, end week (empty while current), how it ended (hired away, fired, retired, promoted) |
| `team` | A school in this dynasty. | dynasty, school name ("Maryland"), nickname ("Terrapins"), abbreviation |
| `team_alias` | Other names the game shows for a team, used to match screenshots. | team, alias ("TERPS", "MARYLAND", "UMD") |
| `season` | One year of the dynasty. | dynasty, year (2026), dynasty year number (1, 2, 3…) |
| `team_season` | A team in a given season: things that change every year. | team, season, conference, preseason rank, final rank, conference title, national title |

### Schedule and games

| Table | Purpose | Key fields |
| --- | --- | --- |
| `game` | One scheduled or played game. | season, week number, phase (see section 5), home team, away team, neutral site, game name (e.g. "Rose Bowl", "CFP Quarterfinal"), home and away rank at kickoff, status (scheduled / played), home score, away score, overtime periods |
| `game_period_score` | Points per quarter and overtime period. | game, team, period (1–4, then OT1, OT2…), points |

A **bye week** is a week with no game for the coach's team; it is shown in the schedule but not stored.

### Game statistics (v1.0 scope)

| Table | Purpose | Fields (from the post-game screens) |
| --- | --- | --- |
| `game_team_stats` | The team box score. One row per team per game. | first downs, total offense, total plays, rush attempts / yards / TDs, completions / attempts / passing TDs, passing yards, 3rd-down conversions / attempts, 4th-down conversions / attempts, 2-point conversions / attempts, red zone TDs / FGs / percentage, turnovers, fumbles lost, interceptions thrown, punt return yards, kick return yards, total yards, punts, punt average, penalties, penalty yards, time of possession (seconds) |
| `player_game_passing` | One passer in one game. | rating, yards, TDs, INTs, long, sacks, completions, attempts |
| `player_game_rushing` | One rusher in one game. | carries, yards, TDs, fumbles, broken tackles, yards after contact, long, 20+ yard runs |
| `player_game_receiving` | One receiver in one game. | receptions, yards, TDs, run after catch, long, drops |

Values the game shows but that can be calculated (yards per play, yards per rush, completion percentage, averages) are **not stored**; they are calculated when displayed. They are still read from screenshots and used to check that the stored values were read correctly.

### Players

| Table | Purpose | Key fields |
| --- | --- | --- |
| `player` | A person, tracked across seasons. | dynasty, first name, last name, position |
| `player_season` | A player on a team's roster in a season. Tracks transfers and class year. | player, team season, jersey number, class (FR / SO / JR / SR, redshirt), position, overall rating |

Game screens show abbreviated names such as "R.Phenix". These are matched to `player` records through the roster; when the match is uncertain the user is asked.

### Evidence

| Table | Purpose | Key fields |
| --- | --- | --- |
| `screenshot` | An imported image, kept on disk as evidence. | game, file path, file hash (duplicate detection), screen type (box score, passing, rushing, receiving), team shown, import date, recognition status |

---

## 4. Cumulative Views

All summaries are calculated from games, at every level of the dynasty.

| Level | Examples |
| --- | --- |
| **Coach career** | Overall record, record at each school, conference titles, bowl and playoff record, national titles, record against ranked teams |
| **Coaching stint** | Record and statistics for one school |
| **Season** | Overall and conference record, final ranking, team statistics and per-game averages, statistical leaders |
| **Week / game** | The full box score and player lines for one game, with its screenshots |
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

The phases and week numbers are stored as data, not hard-coded, so they can be adjusted if a future game changes its calendar.

---

## 6. Open Questions

1. **Coordinator careers.** The game lets a coach start as an offensive or defensive coordinator. Should v1.0 track those years, or only head coaching? (The schema supports both.)
2. **Opponents' games.** Should v1.0 record only the coach's own games, or also other teams' results (for standings and opponent scouting)?
3. **Rankings.** Is the rank at kickoff enough, or should the full weekly Top 25 be recorded?
4. **Opponent player statistics.** Should player lines be recorded for the opposing team too, or only the coach's team?
