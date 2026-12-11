# Privacy

DynastyIQ collects nothing. This page explains what the app stores and where.

## What stays on your computer

| What | Where | Notes |
| --- | --- | --- |
| Your dynasties, games, players, and stats | `dynastyiq.db` in the app's data folder | Plain SQLite, not encrypted. It holds game data, not personal data. |
| Backups | The `backups` folder next to the database | Full copies of the database. Delete them from the Settings page. |
| Log | `DynastyIQ.log` in the app's log folder | Errors and events. It can include file paths, which contain your computer's user name, so check it before sharing it in a bug report. |

The Settings page shows both folders. To remove everything, uninstall
DynastyIQ and delete these folders if they are still there.

## Screenshots

Screenshots are read on your computer and then discarded. DynastyIQ never
copies, stores, or uploads them. The app hands each image to its
recognition engine in memory, through a pipe, so no copy is written to
disk, and your original files are left as they are.

When you save values read from a box score screenshot, DynastyIQ keeps a
SHA-256 fingerprint of that screenshot, so it can warn you if you read the
same screenshot again. A fingerprint can't be turned back into the image.

## Network

DynastyIQ makes no network requests. There are no accounts, analytics,
telemetry, ads, or automatic updates. Screenshot recognition runs entirely
on your computer, with the OCR models included in the installer.

## Future versions

Accounts and cloud backup are planned for a later version. They will be
optional, and this page will be updated before any data leaves your computer.
