# DynastyIQ

DynastyIQ is a free, desktop-first sports analytics application designed to record, process, visualize, and analyze statistics from EA Sports College Football dynasties.

The application uses optical character recognition (OCR) and computer vision to extract statistics from in-game screenshots, reducing manual data entry while providing comprehensive historical analysis for both single-player and multiplayer dynasties.

**Project Status:** Planning / Pre-Alpha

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
- Support single-player and multiplayer dynasties.
- Enable offline functionality with optional cloud synchronization.
- Maintain a lightweight, secure desktop application.
- Eliminate reliance on paid APIs and development services.
- Provide an extensible architecture for future sports titles.

---

## 1. Technology Stack

DynastyIQ utilizes open-source technologies and free-tier services to minimize development and operational costs.

| Category | Technology |
| --- | --- |
| Desktop Framework | Tauri v2 |
| Frontend | React |
| Frontend Language | TypeScript |
| Build Tool | Vite |
| Styling | Tailwind CSS |
| UI Components | shadcn/ui |
| State Management | Zustand |
| Application Backend | Rust |
| Local Database | SQLite |
| Database Interface | SQLx |
| Remote Database | PostgreSQL |
| Authentication | Supabase Auth |
| Cloud Services | Supabase |
| Computer Vision | OpenCV |
| OCR | PaddleOCR |
| Statistical Processing | Python, Pandas, NumPy |
| Data Visualization | Recharts |
| Frontend Testing | Vitest |
| Backend Testing | Cargo Test |
| Python Testing | Pytest |
| Python Packaging | PyInstaller |
| Version Control | Git / GitHub |
| Development Environment | Visual Studio Code |
| Windows Installer | Tauri / NSIS |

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
│       │   ├── SQLite
│       │   └── Screenshot Storage
│       │
│       ├── Image Processing Sidecar
│       │   ├── Python
│       │   ├── OpenCV
│       │   └── PaddleOCR
│       │
│       └── Cloud Synchronization
│           └── Supabase
│               ├── Authentication
│               ├── PostgreSQL
│               ├── Row-Level Security
│               └── Real-Time Updates
```

### Application Communication

The application uses Tauri's interprocess communication (IPC) system to communicate between the TypeScript frontend and Rust backend.

Rust serves as the primary application backend, handling business logic, database operations, filesystem management, and cloud synchronization.

Python operates as a specialized sidecar executable responsible for computer vision and OCR, eliminating the need for a continuously running local HTTP server.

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
Optional Cloud Synchronization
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
- Authentication session management
- Filesystem management
- Data validation
- Screenshot directory monitoring
- Python sidecar management
- Statistical calculations
- Cloud synchronization
- Data importing and exporting
- Error handling and logging

### Python — Image Processing Layer

Python serves as a specialized computer vision and statistical processing engine.

- Screenshot preprocessing
- Optical character recognition
- Screenshot classification
- Statistical field identification
- Table and value extraction
- Recognition confidence scoring
- Advanced statistical modeling

---

## 4. Multiplayer and Data Management

DynastyIQ will support both offline single-player dynasties and synchronized multiplayer dynasties.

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

Original screenshots are retained locally to preserve statistical evidence and allow future reprocessing as recognition algorithms improve.

### Cloud Storage

Supabase provides:

- User authentication
- Remote PostgreSQL database
- Row-level security policies
- Multiplayer synchronization
- Real-time database updates

Cloud functionality is optional for single-player dynasties. Multiplayer functionality requires an internet connection for synchronization.

Original screenshots will remain local by default to minimize cloud storage requirements.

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
├── src/
│   ├── assets/
│   ├── components/
│   ├── pages/
│   │   ├── auth/
│   │   ├── dashboard/
│   │   ├── dynasties/
│   │   ├── games/
│   │   ├── players/
│   │   └── analytics/
│   ├── hooks/
│   ├── services/
│   ├── stores/
│   ├── types/
│   ├── utils/
│   ├── App.tsx
│   └── main.tsx
│
├── src-tauri/
│   ├── src/
│   │   ├── commands/
│   │   ├── database/
│   │   ├── models/
│   │   ├── auth/
│   │   ├── analytics/
│   │   ├── ingestion/
│   │   ├── synchronization/
│   │   ├── lib.rs
│   │   └── main.rs
│   ├── binaries/
│   ├── capabilities/
│   ├── migrations/
│   ├── Cargo.toml
│   └── tauri.conf.json
│
├── python/
│   ├── preprocessing/
│   ├── recognition/
│   ├── classifiers/
│   ├── parsers/
│   │   ├── team_stats.py
│   │   ├── player_stats.py
│   │   ├── box_score.py
│   │   └── season_stats.py
│   ├── models/
│   ├── tests/
│   ├── main.py
│   └── requirements.txt
│
├── supabase/
│   ├── migrations/
│   └── seed.sql
│
├── docs/
├── tests/
├── package.json
├── vite.config.ts
├── tsconfig.json
├── .gitignore
└── README.md
```

### Directory Responsibilities

| Directory | Responsibility |
| --- | --- |
| `src/` | React and TypeScript frontend |
| `src-tauri/` | Rust backend and desktop application |
| `python/` | Computer vision and OCR engine |
| `supabase/` | Remote database configuration and migrations |
| `docs/` | Technical and user documentation |
| `tests/` | Application integration tests |

The repository structure is subject to change throughout development.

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

### Project Initialization

Initialize the Tauri application in the repository root (not in a new subdirectory), so that `src/` and `src-tauri/` match the [repository structure](#5-repository-structure). From the root of a fresh clone:

```bash
npm create tauri-app@latest . -- --template react-ts --manager npm
```

The scaffolder will warn that the directory is not empty; choose to keep the existing files (`README.md`, `LICENSE`, `.gitignore`).

This corresponds to the following interactive selections:

```text
Project Name: dynastyiq
Package Manager: npm
Frontend Language: TypeScript / JavaScript
UI Template: React
UI Flavor: TypeScript
```

### Install Dependencies

```bash
npm install
```

### Run Development Application

```bash
npm run tauri dev
```

### Build Production Application

```bash
npm run tauri build
```

Production builds will generate platform-specific application binaries and installers.

### Python Virtual Environment

Create a dedicated virtual environment for the OCR engine:

```powershell
cd python
python -m venv .venv
```

Activate the virtual environment:

```powershell
.venv\Scripts\Activate.ps1
```

Install Python dependencies once the requirements file has been established:

```powershell
pip install -r requirements.txt
```

### Testing

Frontend:

```bash
npm run test
```

Rust backend:

```bash
cd src-tauri
cargo test
```

Python OCR engine:

```bash
cd python
python -m pytest
```

Testing commands require the corresponding test dependencies and configuration to be implemented.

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

### Roadmap Overview

| Version | Milestone | Status |
| --- | --- | --- |
| v0.1.0 | Application Foundation | Planned |
| v0.2.0 | Authentication | Planned |
| v0.3.0 | Database Infrastructure | Planned |
| v0.4.0 | Dynasty Management | Planned |
| v0.5.0 | Game Statistics | Planned |
| v0.6.0 | Screenshot Recognition | Planned |
| v0.7.0 | Statistical Analytics | Planned |
| v0.8.0 | Multiplayer Integration | Planned |
| v0.9.0 | Advanced Analytics | Planned |
| v1.0.0 | Initial Release | Planned |

### v0.1.0 — Application Foundation

Establish the fundamental desktop application and development environment.

- [ ] Initialize Tauri.
- [ ] Initialize React and TypeScript.
- [ ] Configure Rust backend.
- [ ] Configure Tailwind CSS.
- [ ] Configure shadcn/ui.
- [ ] Establish repository structure.
- [ ] Implement application navigation.
- [ ] Establish UI design system.
- [ ] Configure frontend-to-backend communication.
- [ ] Establish application logging.
- [ ] Configure development and build scripts.

### v0.2.0 — Authentication

Establish user accounts and application access.

- [ ] Configure Supabase.
- [ ] Implement login page.
- [ ] Implement registration page.
- [ ] Implement password recovery.
- [ ] Implement account management.
- [ ] Implement secure session persistence.
- [ ] Implement logout functionality.
- [ ] Implement protected application routes.
- [ ] Implement optional offline access.

### v0.3.0 — Database Infrastructure

Establish persistent local data storage.

- [ ] Configure SQLite.
- [ ] Configure SQLx.
- [ ] Establish relational database schema.
- [ ] Implement database migrations.
- [ ] Establish CRUD operations.
- [ ] Implement database error handling.
- [ ] Implement data validation.
- [ ] Implement database backup functionality.
- [ ] Establish database integration tests.

### v0.4.0 — Dynasty Management

Implement the foundational dynasty management system.

- [ ] Create and manage dynasties.
- [ ] Create and manage coaching profiles.
- [ ] Assign coaches to teams.
- [ ] Manage seasons.
- [ ] Manage schedules.
- [ ] Manage team information.
- [ ] Manage rosters.
- [ ] Maintain historical dynasty records.
- [ ] Support multiple dynasties per user.
- [ ] Implement dynasty selection interface.

### v0.5.0 — Game Statistics

Establish manual statistical recording before implementing OCR.

- [ ] Implement manual game statistics entry.
- [ ] Record final scores.
- [ ] Record quarterly scoring.
- [ ] Record offensive team statistics.
- [ ] Record defensive team statistics.
- [ ] Record special teams statistics.
- [ ] Record individual player statistics.
- [ ] Validate statistical records.
- [ ] Prevent duplicate game entries.
- [ ] Implement game record editing.
- [ ] Implement game history interface.

### v0.6.0 — Screenshot Recognition

Automate statistical extraction from in-game screenshots.

- [ ] Configure Python sidecar.
- [ ] Establish Rust-to-Python communication.
- [ ] Implement screenshot importing.
- [ ] Implement drag-and-drop functionality.
- [ ] Implement clipboard importing.
- [ ] Implement OpenCV preprocessing.
- [ ] Integrate PaddleOCR.
- [ ] Implement screenshot classification.
- [ ] Develop team statistics parser.
- [ ] Develop player statistics parser.
- [ ] Develop box score parser.
- [ ] Develop season statistics parser.
- [ ] Implement recognition confidence scoring.
- [ ] Implement manual correction interfaces.
- [ ] Preserve original screenshots.
- [ ] Implement screenshot duplicate detection.
- [ ] Test OCR accuracy against verified game statistics.

### v0.7.0 — Statistical Analytics

Develop statistical dashboards and historical analysis.

- [ ] Develop main dashboard.
- [ ] Develop team analytics dashboard.
- [ ] Develop player analytics dashboard.
- [ ] Develop coaching analytics dashboard.
- [ ] Implement team comparisons.
- [ ] Implement player comparisons.
- [ ] Calculate advanced efficiency metrics.
- [ ] Track seasonal records.
- [ ] Track career records.
- [ ] Track championships and awards.
- [ ] Implement interactive data visualizations.
- [ ] Generate historical performance reports.

### v0.8.0 — Multiplayer Integration

Establish shared dynasties and cloud synchronization.

- [ ] Establish remote PostgreSQL schema.
- [ ] Implement dynasty invitations.
- [ ] Establish commissioner permissions.
- [ ] Establish coach permissions.
- [ ] Establish spectator permissions.
- [ ] Configure row-level security policies.
- [ ] Implement cloud synchronization.
- [ ] Implement synchronization conflict resolution.
- [ ] Develop shared league dashboards.
- [ ] Implement real-time updates.
- [ ] Implement offline synchronization queue.
- [ ] Test multiplayer authorization.

### v0.9.0 — Advanced Analytics

Expand DynastyIQ beyond traditional statistical tracking.

- [ ] Develop automated scouting reports.
- [ ] Implement opponent tendency analysis.
- [ ] Implement custom power rankings.
- [ ] Develop coaching performance comparisons.
- [ ] Implement offensive efficiency analysis.
- [ ] Implement defensive efficiency analysis.
- [ ] Implement possession efficiency analysis.
- [ ] Implement player dependency analysis.
- [ ] Implement situational performance analysis.
- [ ] Implement statistical exporting.
- [ ] Implement automatic screenshot directory monitoring.
- [ ] Implement native desktop notifications.
- [ ] Implement system tray functionality.

### v1.0.0 — Initial Release

Prepare DynastyIQ for its first stable public release.

- [ ] Complete frontend testing.
- [ ] Complete backend testing.
- [ ] Complete OCR testing.
- [ ] Complete integration testing.
- [ ] Conduct performance optimization.
- [ ] Conduct security review.
- [ ] Review database integrity.
- [ ] Package Python runtime and OCR models.
- [ ] Generate Windows installer.
- [ ] Test installation and uninstallation.
- [ ] Complete user documentation.
- [ ] Complete technical documentation.
- [ ] Establish release process.
- [ ] Publish initial stable release.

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

Preserve original screenshots, validate extracted statistics, and prevent duplicate or inconsistent records.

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
