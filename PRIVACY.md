# Privacy

DynastyIQ collects nothing. This page explains what the app stores and where.

## What stays on your computer

| What | Where | Notes |
| --- | --- | --- |
| Your dynasties, games, players, and stats | `dynastyiq.db` in the app's data folder | Plain SQLite, not encrypted. It holds game data, not personal data. |
| Backups | The `backups` folder next to the database | Full copies of the database. Delete them from the Settings page. |
| Preferences | The app window's local storage, under `%LOCALAPPDATA%\com.dynastyiq.app` on Windows | Sidebar, update check, schedule ranks, and team color choices. No game data. |
| CSV exports | A new folder in the place you pick on the Reports page's CSV export tab | Copies of your game data for a spreadsheet. DynastyIQ writes them only when you export, never reads them back, and doesn't delete them. |
| Log | `DynastyIQ.log` in the app's log folder | Errors and events. It can include file paths, which contain your computer's user name, so check it before sharing it in a bug report. |

The Settings page shows both folders. To remove everything, uninstall
DynastyIQ and delete these folders if they are still there.

## Screenshots

Screenshots are read on your computer and then discarded. DynastyIQ never
copies, stores, or uploads them. The app hands each image to its
recognition engine in memory, through a pipe, so no copy is written to
disk, and your original files are left as they are. A screenshot you paste
is handled the same way: DynastyIQ reads the clipboard only when you paste
into the game page, the schedule editor, the Season stats page, the
Roster page, the Scouting page, or the Awards page with Ctrl+V, and only
takes images from it.

When you save values read from a game's screenshot, DynastyIQ keeps a
SHA-256 fingerprint of that screenshot, so it can warn you if you read the
same screenshot again. A fingerprint can't be turned back into the image.
Schedule, season table (team totals and national leaders), roster (yours
and other teams'), and All-Americans screenshots leave no fingerprint.

## Network

DynastyIQ makes one kind of network request: checking for updates. When it
starts, and when you press **Check for updates** in Settings, it downloads
`latest.json` from the newest DynastyIQ release on GitHub. Nothing about you
or your dynasties is sent. GitHub sees your IP address, as it does for any
download; see [GitHub's privacy statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement).
If you choose to update, the installer is downloaded from the same release.
To stop the check at start-up, untick **Check for updates when DynastyIQ
starts** in Settings.

There are no accounts, analytics, telemetry, or ads. Screenshot recognition
runs entirely on your computer, with the OCR models included in the installer.

## Future versions

Accounts and cloud backup are planned for a later version. They will be
optional, and this page will be updated before any data leaves your computer.
