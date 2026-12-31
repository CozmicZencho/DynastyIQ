<p align="center">
  <img src="docs/brand/dynastyiq-logo.webp" alt="DynastyIQ" width="240">
</p>

# DynastyIQ

DynastyIQ is a free, desktop-first sports analytics application designed to record, process, visualize, and analyze statistics from EA Sports College Football dynasties.

The application uses optical character recognition (OCR) and computer vision to extract statistics from in-game screenshots, reducing manual data entry while providing comprehensive historical analysis for both single-player and multiplayer dynasties.

**Project Status:** Pre-Alpha. Manual statistics entry (v0.4.0) is complete, and screenshot recognition (v0.5.x) is being released in small steps. Installers are on [GitHub Releases](https://github.com/CozmicZencho/DynastyIQ/releases/latest).

---

## Table of Contents

1. [Project Objectives](#project-objectives)
2. [Technology Stack](#1-technology-stack)
3. [System Architecture](#2-system-architecture)
4. [Language Responsibilities](#3-language-responsibilities)
5. [Multiplayer and Data Management](#4-multiplayer-and-data-management)
6. [Repository Structure](#5-repository-structure)
7. [Development Environment](#6-development-environment)
8. [Operating Costs](#7-operating-costs)
9. [Development Roadmap](#8-development-roadmap)
10. [Design Principles](#design-principles)
11. [License](#license)

---

## Project Objectives

- Automate statistical extraction from in-game screenshots.
- Maintain historical game, player, team, and coaching statistics.
- Provide advanced statistical analysis and interactive dashboards.
- Support single-player dynasties fully offline (v1.0), with multiplayer dynasties to follow.
- Enable offline functionality with optional cloud synchronization after v1.0.
- Maintain a lightweight, secure desktop application.
- Eliminate reliance on paid APIs and development services.
- Provide an extensible architecture for future sports titles.

---

## 1. Technology Stack

DynastyIQ utilizes open-source technologies and free-tier services to minimize development and operational costs.

| Category | Technology |
| --- | --- |
| Desktop Framework | Tauri v2 |
| Frontend | React 19, React Router |
| Frontend Language | TypeScript |
| Build Tool | Vite |
| Styling | Tailwind CSS |
| UI Components | shadcn/ui-style components (written in the repository) and Lucide icons |
| State Management | Zustand |
| Application Backend | Rust |
| Local Database | SQLite |
| Database Interface | SQLx |
| Remote Database | PostgreSQL (planned, v1.x) |
| Authentication | Supabase Auth (planned, v1.x) |
| Cloud Services | Supabase (planned, v1.x) |
| Image Handling | OpenCV, NumPy |
| OCR | RapidOCR (PaddleOCR PP-OCR models on ONNX Runtime) |
| Data Visualization | Recharts (loaded only on pages with charts) |
| Frontend Testing | Vitest |
| Backend Testing | Cargo Test |
| Python Testing | Pytest |
| Python Packaging | PyInstaller |
| Version Control | Git / GitHub |
| Development Environment | Visual Studio Code |
| Windows Installer | Tauri / NSIS |
| In-App Updates | Tauri updater plugin, signed installers on GitHub Releases |
| Continuous Integration | GitHub Actions |

---

## 2. System Architecture

DynastyIQ follows a modular, desktop-first architecture that separates presentation, application logic, image processing, and data persistence.

```text
DynastyIQ Desktop Application
│
├── Presentation Layer
│   └── React / TypeScript
│
├── Application Layer
│   └── Tauri / Rust
│       │
│       ├── Local Persistence
│       │   └── SQLite
│       │
│       ├── Image Processing Sidecar
│       │   ├── Python
│       │   ├── OpenCV
│       │   └── RapidOCR (PaddleOCR models)
│       │
│       └── Cloud Synchronization (planned, v1.x)
│           └── Supabase
│               ├── Authentication
│               ├── PostgreSQL
│               ├── Row-Level Security
│               └── Real-Time Updates
```

### Application Communication

The application uses Tauri's interprocess communication (IPC) system to communicate between the TypeScript frontend and Rust backend.

Rust serves as the primary application backend, handling business logic, database operations, filesystem management, and cloud synchronization.

Python operates as a specialized sidecar executable responsible for computer vision and OCR, eliminating the need for a continuously running local HTTP server. The app starts it once per request and sends the screenshots on its standard input, so images are never written to disk; it prints the statistics as one JSON document. The installer ships it as a frozen program, so users need no Python (see [python/packaging/README.md](python/packaging/README.md)).

### Screenshot Processing Pipeline

```text
Screenshot Import
        │
        ▼
Image Preprocessing
        │
        ▼
Screenshot Classification
        │
        ▼
Optical Character Recognition
        │
        ▼
Statistical Field Extraction
        │
        ▼
Data Validation
        │
        ▼
User Review / Correction
        │
        ▼
Local Database Storage
        │
        ▼
Optional Cloud Synchronization (planned, v1.x)
        │
        ▼
Statistical Analysis
```

---

## 3. Language Responsibilities

### TypeScript — Presentation Layer

TypeScript is responsible for the application interface and user experience.

- User interface and navigation
- Authentication interfaces
- Interactive statistical dashboards
- Screenshot import interfaces
- Dynasty management
- Roster management
- Statistical validation and correction forms
- Application state management
- Communication with Rust through Tauri IPC

### Rust — Application Layer

Rust serves as the primary application backend.

- Core business logic
- Database operations
- Filesystem management
- Data validation and consistency checks
- Python sidecar management
- Matching recognized teams and players to dynasty records
- Database backups, CSV export, and in-app updates
- Error handling and logging
- Planned: screenshot directory monitoring (v1.0), authentication sessions, and cloud synchronization

### Python — Image Processing Layer

Python serves as a specialized computer vision and statistical processing engine.

- Screenshot preprocessing
- Optical character recognition
- Screenshot classification
- Statistical field identification
- Table and value extraction
- Recognition confidence scoring
- Consistency checks between screens

---

## 4. Multiplayer and Data Management

DynastyIQ will support both offline single-player dynasties and synchronized multiplayer dynasties.

> **Planned for after v1.0.** Version 1.0 is single-player and fully offline. Authentication, cloud storage, and multiplayer features in this section are future work (see the [roadmap](#8-development-roadmap)). Local storage applies from v1.0.

### Authentication

Authentication will be managed through Supabase Auth.

Planned functionality includes:

- Account registration
- User login and logout
- Password recovery
- Secure session persistence
- Account management
- Optional offline access

### Multiplayer Features

- Dynasty creation and invitations
- Commissioner, coach, and spectator permissions
- Shared game and player statistics
- League standings and rankings
- Head-to-head comparisons
- Automated opponent scouting
- Real-time league updates
- Historical league records

### User Permissions

| Permission | Commissioner | Coach | Spectator |
| --- | :---: | :---: | :---: |
| Manage Dynasty | Yes | No | No |
| Invite Users | Yes | No | No |
| Manage Teams | Yes | No | No |
| Upload Own Statistics | Yes | Yes | No |
| Edit Own Statistics | Yes | Yes | No |
| Manage Other Teams | Yes | No | No |
| View League Statistics | Yes | Yes | Yes |
| Generate Scouting Reports | Yes | Yes | Yes |
| Manage Season Progression | Yes | No | No |

Server-side authorization and row-level security policies will enforce multiplayer permissions.

### Local Storage

SQLite provides persistent local storage for:

- Dynasty information
- Coach profiles
- Team records
- Player records
- Game statistics
- Seasonal statistics
- Career statistics
- Historical records
- Application preferences
- Pending synchronization operations

Screenshots are not stored. Each screenshot is read once, its statistics are reviewed and saved, and the image is discarded. Only a fingerprint of the image (a hash) is kept, so importing the same screenshot twice can be detected.

The database is a single file, `dynastyiq.db`, in the application's data folder (shown on the Settings page; on Windows, `%APPDATA%\com.dynastyiq.app`).

#### Backups

Backups are complete copies of the database, kept in the `backups` folder next to it. The Settings page lists them and can take, restore, or delete one.

| Backup | When | Kept |
| --- | --- | --- |
| Automatic | Every 6 hours while the app is running, and at startup if one is due | The 4 newest (one full day) |
| Manual | When you choose **Back up now** | Until you delete them |
| Before update | Before a new version of DynastyIQ changes the database | The 3 newest |
| Before restore | Before a backup replaces your current data, so a restore can be undone | The 3 newest |

A backup is checked before it is restored. Damaged files and backups from a newer version of DynastyIQ are refused, and your current data is left unchanged.

### Cloud Storage

Supabase provides:

- User authentication
- Remote PostgreSQL database
- Row-level security policies
- Multiplayer synchronization
- Real-time database updates

Cloud functionality is optional for single-player dynasties. Multiplayer functionality requires an internet connection for synchronization.

Screenshots are never uploaded; only recognized statistics are synchronized.

### Offline and Online Functionality

| Feature | Offline | Online |
| --- | :---: | :---: |
| Single-Player Dynasties | Yes | Yes |
| Screenshot Recognition | Yes | Yes |
| Manual Statistics Entry | Yes | Yes |
| Statistical Analysis | Yes | Yes |
| Historical Records | Yes | Yes |
| Account Registration | No | Yes |
| Multiplayer Synchronization | No | Yes |
| League Rankings | Cached | Live |
| Shared Scouting Reports | Cached | Live |

---

## 5. Repository Structure

```text
DynastyIQ/
│
├── src/                      React and TypeScript frontend
│   ├── components/
│   │   ├── layout/           sidebar, dynasty switcher, update banner
│   │   └── ui/               shadcn/ui-style primitives
│   ├── hooks/
│   ├── lib/                  pure helpers (stat formats, player columns, confidence,
│   │                         school colors and the team theme)
│   ├── pages/                one folder per page: home, dashboard, dynasties,
│   │                         schedule, season (stats), games, roster, scouting, opponents, teams,
│   │                         rankings, awards, records, career, timeline,
│   │                         analytics, reports (and CSV export), settings
│   ├── services/             one function per backend command
│   ├── stores/               Zustand stores
│   ├── test/                 test setup and shared fixtures
│   ├── types/                mirrors of the Rust models
│   ├── App.tsx
│   ├── routes.tsx
│   └── main.tsx
│
├── src-tauri/                Rust backend and desktop application
│   ├── src/
│   │   ├── commands/         Tauri commands
│   │   ├── database/         one module per area, plus backups
│   │   ├── models/           records, inputs, validation, and checks
│   │   ├── recognition.rs    finds and runs the recognition engine
│   │   ├── lib.rs
│   │   └── main.rs
│   ├── capabilities/
│   ├── icons/
│   ├── migrations/           SQL schema
│   ├── tests/                database integration tests
│   ├── deny.toml             dependency license and advisory rules
│   ├── tauri.conf.json
│   ├── tauri.engine.conf.json    adds the engine to the installer
│   └── tauri.release.conf.json   signed updater artifacts for releases
│
├── python/                   recognition engine (OCR)
│   ├── preprocessing/
│   ├── recognition/
│   ├── classifiers/
│   ├── parsers/              box score, player tables, schedule, season team
│   │                         tables, roster, Top 25 polls and bracket, value formats
│   ├── validation/
│   ├── packaging/            PyInstaller build for the installer
│   ├── tools/                accuracy report and OCR recording
│   ├── tests/
│   │   └── fixtures/         hand-checked values and recorded OCR output
│   ├── main.py
│   └── requirements.txt
│
├── scripts/                  version, release, and license-notice scripts
├── docs/                     data model, release process, brand assets
├── .github/workflows/        CI, releases, Windows installer check
├── package.json
├── vite.config.ts
└── README.md
```

### Directory Responsibilities

| Directory | Responsibility |
| --- | --- |
| `src/` | React and TypeScript frontend |
| `src-tauri/` | Rust backend and desktop application |
| `python/` | Computer vision and OCR engine |
| `scripts/` | Setting the version, publishing releases, writing third-party notices |
| `docs/` | Technical documentation and brand assets |

Each of `src/`, `src-tauri/`, and `python/` has a `CLAUDE.md` with its conventions, for contributors and AI assistants alike.

---

## 6. Development Environment

### Prerequisites

The following development tools are required or recommended for Windows development:

- [Visual Studio Code](https://code.visualstudio.com/)
- [Rust and Cargo](https://rustup.rs/)
- [Node.js LTS](https://nodejs.org/)
- [Python](https://www.python.org/)
- [Git](https://git-scm.com/)
- [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)
- [Microsoft Edge WebView2](https://developer.microsoft.com/en-us/microsoft-edge/webview2/)

Microsoft C++ Build Tools should include the Desktop Development with C++ workload.

### Get the Code

```bash
git clone https://github.com/CozmicZencho/DynastyIQ.git
cd DynastyIQ
```

### Install Dependencies

```bash
npm install
```

On Linux, Tauri also needs the WebKitGTK development libraries; see the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

### Run Development Application

```bash
npm run tauri dev
```

### Build Production Application

```bash
npm run build:installer
```

This builds the recognition engine, writes the third-party license notices, and builds the Windows installer (NSIS) with the engine inside, in `src-tauri/target/release/bundle/`. It needs the Python virtual environment below, activated, with `pip install -r python/requirements-build.txt`. `npm run tauri build` builds the app alone, without the engine. See [python/packaging/README.md](python/packaging/README.md).

### Releases and Updates

Installers are published on [GitHub Releases](https://github.com/CozmicZencho/DynastyIQ/releases/latest). Installed copies check for a newer release when they start and offer to update themselves; your dynasties are kept. `npm run release -- patch` (or `minor`, `major`, or a version number) sets the version, commits, tags, and pushes, and the tag publishes the release; see [docs/releasing.md](docs/releasing.md).

### Application Logs

Rust and frontend messages are written to the terminal during development and to `DynastyIQ.log` in the application's log folder (shown on the Settings page; on Windows, `%LOCALAPPDATA%\com.dynastyiq.app\logs`).

### Python Virtual Environment

Create a dedicated virtual environment for the OCR engine:

```powershell
cd python
python -m venv .venv
```

Activate the virtual environment:

```powershell
.venv\Scripts\Activate.ps1      # Windows
source .venv/bin/activate        # Linux and macOS
```

Install the engine and its test dependencies:

```powershell
pip install -r requirements-dev.txt
```

See [python/README.md](python/README.md) for usage, output format, and accuracy tools.

### Testing

Run every test suite:

```bash
npm run test:all
```

Or one suite at a time:

| Suite | Command |
| --- | --- |
| Frontend (Vitest) | `npm run test` |
| Frontend type check | `npm run typecheck` |
| Rust backend and database | `npm run test:rust` (database integration tests are in `src-tauri/tests/`) |
| Recognition engine | `npm run test:python` (uses the virtual environment's Python when activated) |
| Recognition accuracy report | `cd python && python -m tools.accuracy` (needs the test screenshots, which are not in the repository) |

Every pull request runs these in CI, with Clippy, `cargo fmt --check`, and dependency audits (`.github/workflows/ci.yml`).

---

## 7. Operating Costs

DynastyIQ is designed to remain free to develop and operate locally.

| Resource | Expected Cost |
| --- | ---: |
| Development Tools | $0 |
| Frameworks and Libraries | $0 |
| Local Database | $0 |
| Local Application Hosting | $0 |
| OCR Processing | $0 per image |
| Version Control | $0 |
| Initial Multiplayer Hosting | $0/month |
| Application Packaging | $0 |

### Potential Future Expenses

- Cloud usage exceeding free-tier limitations.
- Custom domains.
- Dedicated server infrastructure.
- Additional cloud storage.
- Trusted application code-signing certificates.

Core application functionality will not require paid APIs or AI subscriptions.

Cloud functionality will initially utilize Supabase's free tier, subject to its usage limits and service availability.

---

## 8. Development Roadmap

DynastyIQ v1.0 is a **single-player, fully offline** release. Accounts, cloud synchronization, and multiplayer dynasties are planned for after v1.0 and are not required to use any v1.0 feature.

The roadmap is ordered by risk and dependency:

- **Prove screenshot recognition first.** Reading in-game screenshots is the hardest part of the project, so it is tested on real screenshots before anything depends on it.
- **Build the data model before automating it.** Manual statistics entry comes before recognition, so recognized statistics flow into the same storage, validation, and correction forms.
- **Defer anything that needs the internet.** Accounts and multiplayer come last, so the offline application is never blocked by them.

### Roadmap Overview

| Version | Milestone | Status |
| --- | --- | --- |
| v0.1.0 | Application Foundation and Recognition Prototype | Complete |
| v0.2.0 | Local Database | Complete |
| v0.2.1 | Rankings, Redshirts, and Playoff Bracket | Complete |
| v0.3.0 | Dynasty Management | Complete |
| v0.4.0 | Manual Game Statistics | Complete |
| v0.5.x | Screenshot Recognition | Complete |
| v0.6.x | Statistical Analytics | Complete |
| v0.7.x | Advanced Analytics and Automation | Next |
| v0.8.0 | Release Preparation | Planned |
| v1.0.0 | Initial Release (Single-Player, Offline) | Planned |
| v1.x | Accounts and Cloud Backup | Future |
| v2.0.0 | Multiplayer Dynasties | Future |

### Version 1.0 Statistics Scope

Version 1.0 focuses on the screens most dynasty players use to review a game:

| Screen | Contents |
| --- | --- |
| Post-game box score | Quarter-by-quarter and final score, plus team statistics for both teams (first downs, total offense, rushing, passing, down conversions, red zone, turnovers, return yards, punts, penalties, time of possession). The box score spans two screenshots. |
| Player passing | Rating, yards, TD, INT, long, sacks, completions, attempts, completion %, yards per completion |
| Player rushing | Carries, yards, average, TD, fumbles, broken tackles, yards after contact, long, 20+ yard runs |
| Player receiving | Receptions, yards, average, TD, run after catch, RAC average, long, drops |
| Team schedule | Each week's opponent, home or away, and final score. The schedule spans two screenshots. |
| Season team tables | Your team's row of the Offense, Defense, and Turnovers tables: games, points, yards, touchdowns, first downs, points and yards allowed, sacks, and turnovers. |

Version 1.0 records the coach's own team's games, both teams' box scores, the coach's team's player statistics, and each team's rank at kickoff. Season screens (the team schedule, the coach's team's row of the national team tables, and season player totals) are read in v0.5.5 to v0.5.7. Defensive and kicking game screens are added after these are reliable.

The full structure of a dynasty (coach, coaching stints, seasons, schedules, games, and statistics) is described in the [data model](docs/data-model.md).

### v0.1.0 — Application Foundation and Recognition Prototype

Establish the desktop application and confirm that screenshot recognition is accurate enough to build on.

- [x] Initialize Tauri in the repository root.
- [x] Initialize React and TypeScript.
- [x] Configure Rust backend.
- [x] Configure Tailwind CSS.
- [x] Configure shadcn/ui.
- [x] Establish repository structure.
- [x] Implement application navigation.
- [x] Establish UI design system.
- [x] Configure frontend-to-backend communication.
- [x] Establish application logging.
- [x] Configure development and build scripts.
- [x] Build a recognition prototype in `python/`.
- [x] Add hand-verified values and recorded OCR output for the first sample game.
- [x] Keep test screenshots out of the repository (only hand-verified values and recorded OCR output are committed).
- [x] Add an accuracy script that scores recognition against the test set.
- [x] Choose the OCR runtime: RapidOCR (PaddleOCR models on ONNX Runtime), for its accuracy on the test set and smaller installer.

### v0.2.0 — Local Database

Establish persistent local data storage.

- [x] Configure SQLite (write-ahead logging, foreign keys enforced).
- [x] Configure SQLx.
- [x] Implement the relational schema described in the [data model](docs/data-model.md).
- [x] Implement database migrations, with a backup taken before each upgrade.
- [x] Implement CRUD operations.
- [x] Implement database error handling.
- [x] Implement data validation.
- [x] Implement database backup and restore.
- [x] Establish database integration tests.

### v0.2.1 — Rankings, Redshirts, and Playoff Bracket

Record the details a dynasty season needs beyond the games themselves.

- [x] Choose which polls each dynasty keeps: AP (default), Coaches, CFP rankings, any combination, or none.
- [x] Record each team's preseason and final rank per poll, including "unranked".
- [x] Optionally record weekly Top 25s (a tick box per week, empty spots allowed) and the full final Top 25.
- [x] Record redshirts the way the game shows them ("FR (RS)") and check that each player's classes fit together.
- [x] Record the 12-team playoff bracket: seeds, first-round byes, and winners through the championship.
- [x] Record team ratings (overall, offense, defense) each season.
- [x] Upgrade v0.2 databases automatically, keeping their data.

### v0.3.0 — Dynasty Management

Implement the foundational dynasty management system. Built in five steps, each usable on its own.

**3a. Start a dynasty**

- [x] Start a dynasty: name, game, first season, coach, and the coach's first team and role.
- [x] Add the 138 FBS teams (College Football 26 with 2025 conferences, plus North Dakota State and Sacramento State, which moved up for 2026) to every new dynasty. Existing dynasties get the two new schools on upgrade. Other schools can be added on the Teams page, in a conference from a season on.
- [x] Support multiple dynasties, with a switcher in the sidebar.
- [x] Rename and delete dynasties.

**3b. Season schedule**

- [x] Manage each season's schedule from Week 0 through Week 15, the conference championship, and Bowl Weeks 1–4 (bowls and the College Football Playoff), in one grid.
- [x] Show bye weeks, results, the win–loss and conference records, and games not played yet.
- [x] Mark games the CPU simulated.
- [x] Add a generic FCS opponent.
- [x] Make ranks optional (shown in the grid only when turned on).

**3c. Coaching career**

- [x] Track coaching stints: the coach's team and role (head coach, offensive coordinator, or defensive coordinator) over time, including promotions and job changes. A new job (or promotion) starts in Week 0 of the season after the hire.
- [x] Record firings (possibly mid-season), resignations, and retirements; games after a firing are greyed out and left out of the coach's record.
- [x] Advance to the next season with an empty schedule.
- [x] Delete the latest season if you advanced too far (on the Schedule page), after a confirmation that lists what goes with it.
- [x] Show the coach's record per job and for the whole career, and undo the latest job change.

**3d. Teams, rosters, and polls**

- [x] Manage team information and team name aliases (for example, "TERPS" and "MARYLAND").
- [x] Manage rosters, with redshirts. Players are added as they show up; returning players move up a class.
- [x] Enter polls, Top 25s, and the playoff bracket on the Rankings page, by hand or from screenshots of the game's Top 25 and CFP Bracket screens.

**3e. Dynasty overview**

- [x] Implement the dynasty overview: coach career, coaching stints, and seasons, expandable to weeks and individual games (on the Dashboard). Each job is a banner in that school's colors with its role, years, record, seasons, and best final rank, newest job first.

### v0.4.0 — Manual Game Statistics

Record games by hand before automating recognition. In v0.5, a screenshot fills these same forms, and you review and approve the values before they are saved.

**4a. Game page**

- [x] Give each game its own page, opened from the Schedule and the Dashboard overview.
- [x] Record the final score. Quarter-by-quarter and overtime scores are optional.
- [x] Record both teams' box scores. Every statistic is optional and can be filled in later.
- [x] Type combined values the way the screen shows them (for example, "27-101-1" and "4-12 (33%)"). Yards per play, rush, and pass are calculated, not typed.
- [x] Edit a game's score and box scores at any time.
- [x] Fix the schedule after a game has statistics: a wrong opponent, site, or score can be changed in the schedule grid, and the game keeps its box scores (the opponent's moves to the new opponent). Removing a game with statistics, or changing a final score that has quarter scores (which are then cleared), asks first.

**4b. Player statistics**

- [x] Record your team's player passing, rushing, and receiving statistics on the game page, in the columns the game's screens use. Players are chosen from that season's roster, brought back from last season's, or added as new players.

**4c. Checks and history**

- [x] Implement consistency checks: box score parts add up (total offense, total yards, total plays, turnovers), and your players' totals match the box score (passing, rushing, and receiving against passing). Mismatches are flagged for review on the game page, not rejected, because the game's own screens do not always agree. Quarter scores must add up to the final score; that one is enforced, and a pop-up shows the sums when they don't.
- [x] Prevent duplicate game entries: one game per team per week, and a team plays an opponent only once in the regular season (the generic FCS opponent excepted; postseason rematches are allowed).
- [x] Implement game history: the dynasty overview on the Dashboard, and each game page lists your other games against that opponent.

### v0.5.x — Screenshot Recognition

Automate statistical extraction from in-game screenshots.

Recognition ships in small steps (v0.5.0, v0.5.1, and so on) rather than one release, with fixes released as they come up while it is tested on real screenshots.

- **v0.5.0:** the recognition engine ships inside the installer; Settings shows whether it works.
- **v0.5.1:** read box score screenshots on the game page. The score, quarters, and both box scores are filled in for review, with unclear values marked, and saved only when you save. A screenshot read before is pointed out.
- **v0.5.2:** read player passing, rushing, and receiving screens into the player statistics card. Short names like "R.Phenix" are matched to the roster (or to last season's, to bring a player back); a name that fits nobody, or several players, is left for you to choose. Rows repeated across screenshots of a scrolling table are kept once, and the opponent's player screens are left out.
- **v0.5.3:** paste screenshots with Ctrl+V. Dropped, chosen, and pasted screenshots collect in a list with previews, so a box score's two screenshots can be added one at a time and read together.
- **v0.5.4:** confidence scoring. Every value read carries how sure the reader was; values it was only fairly sure of get a dashed amber outline, hovering shows the confidence, and each screenshot lists how many of its values were read less surely.
- **v0.5.5:** read the team schedule screen on the Schedule page. Its two screenshots fill the schedule grid with each week's opponent, home or away, and final score for review. An opponent that matches no team, a bye where a game is already scheduled, or a game whose statistics fix its opponent is pointed out rather than changed. Season statistics screens are recognized, so they are no longer mistaken for a game's screens.
- **v0.5.6:** a new Season stats page holds your team's season totals. Screenshots of the national (or conference) Offense, Defense, and Turnovers tables fill it from your team's row for review; other teams' rows wait for v2.0. Averages and turnover margin are worked out, not stored, and a total that doesn't add up on the game's own screen is pointed out.
- **v0.5.7:** the Season stats page also holds your players' season totals. Screenshots of your team's season Passing, Rushing, Receiving, and Defense tables fill it for review, with names matched to the roster as on the game page and screenshots of another team's players turned away. Percentages, averages, and total tackles are worked out, not stored, and each player's totals are compared with what their recorded games add up to.
- **v0.5.8:** every page that reads screenshots (a game, Schedule, Season stats) has an Import button at the top right that opens its screenshot reader; the reader stays out of the way until then, and pasting a screenshot anywhere on the page opens it. The Roster page gets one when roster screens can be read.
- **v0.5.9:** read the game's roster screen on the Roster page. Each player's name, class and "(RS)", redshirting this season, position, overall, NIL, and dev trait are read for review (the ratings columns are skipped). Names are matched to this season's roster, or last season's to bring a player back; anyone else can be added as a new player or left out, and the chosen players are saved together. The roster also keeps NIL and dev trait now. The dev trait is an icon, so it is told apart by its shape and colour; an icon it doesn't know is left for you to pick.
- **v0.5.92:** fix reading a roster screenshot cropped so that DEV is its last column, which stopped the recognition engine. A bug while reading one screenshot no longer stops the others from being read.
- **v0.5.92:** schedule reading fixes from real screenshots. Bowl week labels ("16", "Bowl 2"…) and "Nat'l Champ" land in the right bowl weeks, with the national championship as a neutral-site playoff game; a team logo read as text (UCLA's) no longer ends up in the opponent's name; "FCS East" and other FCS regions count as the FCS opponent. Years of the game without a Week 15 are recognized from the schedule screen, and the week is hidden for that season (a Week 15 checkbox in the schedule editor changes it by hand).

- [x] Configure Python sidecar.
- [x] Establish Rust-to-Python communication.
- [x] Implement screenshot importing.
- [x] Implement drag-and-drop importing.
- [x] Implement clipboard importing.
- [x] Implement image preprocessing (small screenshots are enlarged and read again).
- [x] Implement screenshot classification (box score, passing, rushing, receiving, schedule, the season screens, and the roster).
- [x] Develop box score parser, including merging the two box score screenshots.
- [x] Develop player passing, rushing, and receiving parsers, including tables that span multiple screenshots.
- [x] Match abbreviated player names (for example, "R.Phenix") to roster players.
- [x] Detect missing table cells and flag them for review.
- [x] Implement recognition confidence scoring.
- [x] Send recognized statistics through the v0.4 review and correction forms.
- [x] Discard screenshots after recognition; never store or upload them.
- [x] Detect duplicate imports from a stored image fingerprint.
- [ ] Run the accuracy test set in automated tests (moved to v0.8.0).
- [x] Read the team schedule screen (opponents, home or away, and final scores) into the season schedule.
- [x] Read your team's row of the national Offense, Defense, and Turnovers tables, which scroll right across several screenshots.
- [x] Read the season Passing, Rushing, Receiving, and Defense player tables into season totals.
- [x] Read each team's rank at the game from the box score's rank circle into the game's Score card, and read game screenshots however they are cropped (full window, scoreboard only, table only), both from the stats screen shown right after a game and from the game reopened from the schedule. Post-game Defense, Kick Return, and Punt Return screens are recognized and skipped with a note until they are recorded per game.
- [x] Read the Top 25 screens on the Rankings page: the Media and Coaches poll tables (rank, team, first-place votes, points), the End of Season Recap's Final Top 25, and the CFP bracket (seeds, CFP ranks, scores, champion). A poll is saved as the week you choose, with points and first-place votes; the final poll sets your team's final rank, a weekly poll can set the ranks of your game that week, and the bracket replaces the season's bracket and links your own playoff games (filling their ranks from the CFP ranks).

### v0.6.x — Statistical Analytics

Develop statistical dashboards and historical analysis. The items still open when v0.6 shipped moved to v0.7.

- [x] Develop main dashboard (the Dashboard: school banner, career stat tiles, and the dynasty overview).
- [x] Develop team analytics dashboard (the Analytics page's Team tab).
- [x] Develop player analytics dashboard (the Analytics page's Players tab).
- [x] Develop coaching career dashboard (overall, per-role, per-school, bowl, playoff, and ranked-opponent records).
- [x] Theme the app in the coach's current school colors (v0.6.1): buttons, links, page titles, and the sidebar take the school's primary and secondary colors, adjusted to stay readable, and change when the coach takes a new job. Settings turns it off or picks other colors for the school.
- [x] Show a team efficiency profile on the Analytics page: a radar chart of eight measures from the recorded box scores (passing and rushing yards per play, third-down and red-zone rates, the same allowed on defense, and turnover margin), each scored 0 to 100 against fixed benchmarks (a star marks a value past the top), with another season to compare.
- [x] Chart each game of a season on the Analytics page: a scatter plot of yards per play gained against yards per play allowed (quadrants split at a typical FBS team: dominant, defensive battle, shootout, struggle; wins filled, losses hollow), and a weekly heatmap of the efficiency profile's eight measures, scored game by game on the same 0 to 100 benchmarks.
- [x] Head the Dashboard with four career stat tiles under the school banner: win rate, best final rank, wins over ranked teams, and bowl and playoff wins. Their numbers count up when the page opens (shown at once when the system asks for reduced motion), with a bar in the school's color.
- [x] Chart your team's trends season by season on the Analytics page: points scored and allowed, total yards gained and allowed, passing and rushing yards (all per game), and turnover margin per game, each from the saved season totals where they have the numbers and the recorded games otherwise, with the same values in a table.
- [x] Chart your team's rank in each recorded weekly Top 25 on the Rankings page (a line per poll, No. 1 at the top), with the same ranks in a table.
- [x] Show player profile radars on the Analytics page's Players tab: quarterbacks (completion %, yards per attempt, touchdown and interception rates, passer rating), running backs (yards per carry, yards after contact, broken tackles, runs of 20+ yards, fumbles), and receivers (yards per catch, yards after the catch, touchdown rate, drop rate, yards per game), each scored 0 to 100 against fixed benchmarks, with another player to compare. Season totals are used where saved, game lines otherwise.
- [x] Show the roster as player hero cards (the Roster page's Cards view, beside the editable Table): each card is in the school's colors with the overall in a ring, the dev trait with the player's NIL in blue under it, a big faded jersey number, the season stat line for the player's position (season totals, or recorded game lines), the change in overall since last season, and the individual awards won and All-American teams the player made. The ring and numbers count up when the cards appear (not with Reduce Motion on).
- [x] Track seasonal records: the Records page's records book lists the top five team and player seasons (wins, points, yards, turnover margin; passing, rushing, receiving, and defensive totals), from saved season totals or, where those are missing, the recorded games.
- [x] Show season statistics in two tabs: team totals, and national leaders. The National leaders tab ranks the coach's players in the country (passing, rushing and receiving yards and touchdowns, receptions, tackles, tackles for loss, sacks and interceptions), read from the game's season player tables switched to National (the reader finds the sorted column and counts each player's place, joining scrolled screenshots) or entered by hand. Only your team's players are kept; the rest of the country waits for v2.0.
- [x] Track career records: the records book also keeps single-game team and player records, career player totals, and coach records (longest winning streak, highest-ranked win, most ranked wins in a season), for the current program or the coach's whole career. Each holder links to the game it was set in.
- [x] Record All-American teams on the Awards page: National and conference 1st Team, 2nd Team, Freshman, and Preseason 1st and 2nd Teams, read from the game's All-Americans screen (any crop, an open player card, faded or highlighted rows) or entered by hand. Only your team's players are kept; other teams' players wait for v2.0.
- [x] Generate historical performance reports: a printable Reports page with a season report (record, conference record, preseason, final and highest ranks, titles, playoff seed, every result, scoring, saved team totals, the statistical leaders, individual awards, and All-Americans) and a career report (record, coaching stops, records by kind of game, season by season, the postseason, individual awards, and National All-Americans). Print it, or save it as a PDF from the print window.

### v0.7.x — Advanced Analytics and Automation

Expand analysis and reduce manual work, all without an internet connection. Like v0.5 and v0.6, it ships in small releases, in this order:

**7a. Export**

- [x] Implement statistical exporting (CSV): the Reports page's CSV export tab saves the games (from the coach's side, as the Schedule shows them), both teams' box scores, passing, rushing and receiving game lines, team and player season totals, and the roster, for one season or all of them. Each table is one file in a new folder in the place chosen; blank cells were not recorded, and percentages and averages are left out, as they are not stored.

**7b. Hands-free importing** moved to v1.0 (see below).

**7c. Rosters**

- [x] Read the game's Rosters screen (the one that shows any team, with the ratings columns SPD, ACC, AGI, and so on) for the coach's team on the Roster page: name, class and "(RS)", redshirting this season, position, and overall. NIL and dev trait, which that screen doesn't show, keep what the roster already has. The team's overall, offense and defense ratings in the screen's title are read too and saved with the players; the Roster page shows them for each season, and they can be typed in or changed there.
- [x] Read other teams' rosters from the same screen on the new Scouting page (team overall, offense and defense ratings, and each player's class, redshirt, position, and overall), kept apart from the coach's roster, for the scouting reports. Screenshots of several teams can be read together; each team is checked and saved on its own, and more screenshots add to a team's saved list.
- [ ] Track depth chart positions (for example SUBLB and nickel) alongside each player's roster position.
- [x] Follow conference realignment season by season: the Teams page groups schools by their conference in the season picked, moves a school to another conference from that season on (with the + by the conference, or in its editor), and adds a new school to a conference. Earlier seasons keep their conferences, and a game counts as a conference game by both teams' conferences that season (two independents never play one).
- [x] Custom teams (made in the game's Team Builder): as in the game, a custom team takes a school's place, with its conference and schedule. Start a dynasty at one (New Dynasty), or replace a school that has nothing recorded on the Teams page, and bring the school back while the custom team has nothing recorded. Screens naming the custom team match it by its school name, abbreviation, or other names. It uses the app's own colors (pick some in Settings).

**7d. Opponents and rivalries**

- [x] Develop opponent scouting reports from games against each opponent: series record, streaks, last meeting, how the games went, and the opponent's best players when their roster was read.
- [x] Build in the game's rivalries (for example, the Iron Bowl) with series records, from the coach's own games.

**7e. Efficiency and situations**

- [x] Implement offensive, defensive, and possession efficiency analysis, and calculate advanced efficiency metrics: the Analytics page's Advanced efficiency card lists points per play, yards per point, first-down rate, red-zone scoring, fourth-down conversions, giveaways per 100 plays, points, yards and plays per minute of possession, return yards and penalty yards per game, for your team beside its opponents (what the defense allowed), with the edge between them. Points come from the final scores; the rest from the box scores. The Compare tab lists them for both seasons too.
- [x] Implement situational performance analysis: close games, home and away, ranked opponents, by quarter, and third and fourth down. The Analytics page's Situations tab splits each season's record, scoring, yards per play, third downs and turnover margin by kind of game (home, away, neutral, conference, ranked, top 10, unranked, close games (7 points or fewer), clear results (8 to 14), blowouts (15 or more), overtime, postseason), charts points by quarter with the record when leading, tied or trailing at halftime and after three quarters, and lists third-down, fourth-down and two-point conversions both ways.
- [x] Add an offensive identity chart: each season's runs and passes as a share of plays (run-first at 55% runs or more, pass-first at 45% or less), with yards per carry and per attempt, plays per game and time of possession.
- [x] Add a coaching progression chart: the Career page charts each season's winning percentage with the career percentage after it, and the final rank (No. 1 at the top), with a dashed line at each new job, and lists the career record season by season.
- [x] Implement team comparisons (two seasons side by side): the Analytics page's Compare tab puts two seasons in one table (school, record, conference record, final rank, titles; points, yards and turnover margin per game; run share, yards per carry and per attempt, plays per game, time of possession; the eight efficiency measures), with the change between them and the better value in bold, beside both seasons' efficiency radars.
- [x] Implement player comparisons: the same tab puts two player seasons on one quarterback, running back or receiver profile, from any seasons (the same player a year apart, or two players), with the measures in a table.

**7f. Players and more charts**

- [x] Implement player dependency analysis on the Analytics page's Players tab: each player's share of the team's yards from scrimmage (rushing plus receiving) and of the touchdowns scored running or catching, as a treemap with the same numbers in a table, how much the offense leaned on its top players (the top player, the top three, and how many players it took to reach 75%), and the biggest shares season by season over the dynasty. Saved season totals are used where they exist, the recorded game lines otherwise.
- [x] Keep recorded games within the season totals: the Season stats page shows what your recorded games add up to wherever no season total is saved, and a game can be recorded after the season totals are saved as long as the games don't add up to more than them (the season totals are never changed by it).
- [x] Add more charts: player share of yards and touchdowns (treemap, with player dependency), and a new Roster tab on the Analytics page with roster overall ratings (histogram), development traits (donut), year-over-year roster changes (waterfall), each returning player's overall change between two seasons (dumbbell), stat leaders (bar), a player's cumulative career totals (area), and how consistent each season's scoring was (box plot). Player contributions over time are a season-by-season heatmap table with player dependency.
- [x] Rank the coach's own seasons (custom power rankings) on the Career page: each season scored out of 100 from winning percentage, final rank, scoring margin per game, and titles. Ranking the whole country needs other teams' results, which wait for v2.0.
- [x] Track championships: a trophy case on the Career page with every conference title, national title, and bowl win, linked to the game that won it.
- [x] Track the individual trophies and awards the game hands out: an Individual awards card on the Awards page records which of your players won the Heisman Trophy and the other national player awards each season (entered by hand, winners chosen from that season's roster). They show as trophies on the player's hero card and in the season and career reports. The award list started from the real national awards and will be matched to the game's Award Winners screen, which can be read from screenshots later.

**7g. Moments**

- [x] Show small corner messages for new career highs and records: after a save on a game's page, a message in the window's corner (in the school's colors, gone after a few seconds) names each new program or coaching career record the game set or tied, and each player's new single-game career high (passing, rushing and receiving yards and touchdowns, receptions), with the best before it.
- [x] Add a season story strip (each game's result in a row) and an interactive dynasty timeline: the Dashboard tells the current season game by game (wins in the school's colors, losses muted, games to play outlined; each tile opens its game), and the new Timeline page puts every season in a row with its school, record, and final rank. Pick a season (or move with the arrow keys) for its story strip and its moments: job changes, conference and national titles, postseason games, the final rank, and the career records set that season, each kind shown or hidden.
- [x] Implement interactive data visualizations (hovering and clicking through from charts to games and players): every chart's tooltip says what a click does. A game's dot on the Analytics game chart, and each game in the weekly heatmap and game table, opens the game. A player's tile in the yards and touchdowns treemap, a stat leader's bar, a season on a player's career totals chart, and the players in the share-by-season, overall change, and share tables open the player's card on the Roster page for that season, ringed and scrolled to. A season on the team trend, offensive identity, and scoring consistency charts shows that season on the page, and a season on the Career page's coaching progression opens it on the Timeline.

### v0.8.0 — Release Preparation

Harden and package the application.

- [ ] Complete frontend, backend, and recognition testing.
- [ ] Run the accuracy test set in automated tests.
- [ ] Add screenshots of the app to the READMEs.
- [ ] Add each school's third (tertiary) color, for a design that needs more than two school colors (for example, a trim line on banners or hero cards). Until then, every school has a primary and a secondary color.
- [ ] Complete integration testing.
- [ ] Conduct performance optimization.
- [ ] Conduct security review.
- [ ] Review database integrity, migrations, and backups.
- [x] Package the Python runtime and OCR models (v0.5.0).
- [x] Generate Windows installer.
- [ ] Test installation, upgrade, and uninstallation.
- [ ] Complete user and technical documentation.
- [x] Establish release process: tagged releases on GitHub with signed in-app updates.

### v1.0.0 — Initial Release (Single-Player, Offline)

Hands-free importing, moved here from v0.7 (7b):

- [ ] Implement automatic screenshot directory monitoring: watch the folder where the console or PC saves screenshots, and read new ones into the page they belong to for review. Screenshots are still read on this computer and never kept.
- [ ] Implement native desktop notifications (for example, "Box score vs. Auburn ready to review").
- [ ] Implement system tray functionality.

- [ ] Publish the first stable release.

### Future — Accounts and Cloud Backup (v1.x)

Optional, for users who want an account. The application remains fully usable offline without one.

- [ ] Configure Supabase.
- [ ] Implement registration, login, logout, and password recovery.
- [ ] Implement secure session persistence.
- [ ] Implement account management.
- [ ] Implement optional cloud backup of dynasty data.

### Future — Multiplayer Dynasties and League Tracking (v2.0)

Shared dynasties with cloud synchronization, and tracking beyond the coach's own team. See [Multiplayer and Data Management](#4-multiplayer-and-data-management).

- [ ] Record results of other teams' games.
- [ ] Record opponent player statistics.
- [ ] Implement conference standings.
- [ ] Implement opponent tendency analysis.

- [ ] Establish remote PostgreSQL schema.
- [ ] Implement dynasty invitations.
- [ ] Establish commissioner, coach, and spectator permissions.
- [ ] Configure row-level security policies.
- [ ] Implement cloud synchronization and offline synchronization queue.
- [ ] Implement synchronization conflict resolution.
- [ ] Develop shared league dashboards and standings.
- [ ] Implement real-time updates.
- [ ] Implement shared scouting reports.
- [ ] Test multiplayer authorization.

---

## Design Principles

### Desktop First

Provide a native desktop experience using modern web technologies without requiring users to manually operate a web server or browser.

### Offline First

Preserve core application functionality without requiring continuous internet access.

### Modularity

Maintain clear boundaries between the frontend, application backend, image processing engine, and cloud infrastructure.

### Separation of Concerns

Assign responsibilities to TypeScript, Rust, and Python according to their respective strengths.

### Data Integrity

Validate extracted statistics, let the user review them before saving, and prevent duplicate or inconsistent records. Screenshots are processed and discarded, never stored.

### Security

Protect user information, securely manage authentication sessions, minimize application permissions, and enforce server-side authorization.

### Extensibility

Support future statistical categories, game versions, sports titles, and analytical capabilities without requiring major architectural changes.

### Cost Efficiency

Prioritize open-source technologies, local processing, and free-tier services.

### Performance

Minimize unnecessary resource consumption while maintaining a responsive application interface.

### Maintainability

Establish consistent coding standards, documentation, automated testing, and modular application components.

---

## License

DynastyIQ is released under the [MIT License](LICENSE).

## Disclaimer

DynastyIQ is an independent, unofficial project and is not affiliated with, endorsed by, or sponsored by Electronic Arts or EA Sports.

All game names, trademarks, team names, and associated intellectual property belong to their respective owners.
