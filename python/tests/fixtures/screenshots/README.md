# Test Screenshots

Screenshots used by the end-to-end accuracy test (`tests/test_ocr_accuracy.py`)
and `python -m tools.accuracy`. Image files in this folder are not committed;
copy them here locally to run those tests.

Expected files for sample game 1 (BYU at Maryland):

| File | Screen |
| --- | --- |
| `sample-01_box-score-1.webp` | Post-game box score, top half |
| `sample-01_box-score-2.webp` | Post-game box score, bottom half |
| `sample-01_passing.png` | Maryland passing |
| `sample-01_rushing.png` | Maryland rushing |
| `sample-01_receiving.webp` | Maryland receiving |

The hand-checked values for these screenshots are in `../expected/`, and the
OCR engine's recorded output is in `../ocr/` (used by the fast parser tests).

Expected files for sample 2 (Maryland's season screens, `../expected/sample-02.json`):

| File | Screen |
| --- | --- |
| `sample-02_schedule-1.png` | Team schedule, weeks 0–8 |
| `sample-02_schedule-2.png` | Team schedule, weeks 8–Conf Champ |
| `sample-02_national-offense-1.png` | National team offense, first columns |
| `sample-02_national-offense-2.png` | National team offense, scrolled right |
| `sample-02_national-defense.png` | National team defense |
| `sample-02_national-turnovers.png` | National turnovers |
| `sample-02_season-passing.png` | Maryland season passing |
| `sample-02_season-rushing.png` | Maryland season rushing |
| `sample-02_season-receiving.png` | Maryland season receiving |
| `sample-02_season-defense.png` | Maryland season defense |

Expected files for sample 3 (Virginia Tech's roster, `../expected/sample-03.json`):

| File | Screen |
| --- | --- |
| `sample-03_roster-1.png` | Roster, top (sorted by OVR) |
| `sample-03_roster-2.png` | Roster, scrolled; "Redshirt Status" in the header bar |
| `sample-03_roster-3.png` | Roster, scrolled, with a player card open |
| `sample-03_roster-4.png` | Roster, scrolled, full-window screenshot with the controller hints |

Sample 4 (the end of a later Maryland season; hand-checked values are in `tests/test_schedule.py`):

| File | Screen |
| --- | --- |
| `sample-04_schedule-start.png` | Team schedule, weeks 0–8 (UCLA's logo is read into its name) |
| `sample-04_schedule-end.png` | Team schedule, week 11 to Nat'l Champ, with the bowl weeks |

Sample 5 (`../expected/sample-05.json`): `sample-05_roster-cropped.png`, a cropped Maryland roster (no title bar, DEV is the last column, five players redshirting).

Sample 6 (`../expected/sample-06.json`): `sample-06_roster-1.png` and `sample-06_roster-2.png`, Maryland's roster ending at DEV (the second without the title bar), with the first Elite icons (K.Rourke, C.Sams).

Sample 9 (`../expected/sample-09.json`): All-Americans screens from a CFB 27 dynasty (Maryland ranked 1st).

| File | Screen |
| --- | --- |
| `sample-09_all-americans-full.png` | National 1st Team, offense, full window with a player card open ("SO" reads as "SD") |
| `sample-09_all-americans-faded.png` | The same list, cropped with the title, its first row faded (still scrolling) |
| `sample-09_all-americans-card.png` | The same list, cropped, player card open, last row highlighted |
| `sample-09_all-americans-defense.png` | National 1st Team, defense; "Position" in the header bar; "Pt Pittsburgh" |
| `sample-09_all-americans-2nd-defense.png` | National 2nd Team, defense |
| `sample-09_all-americans-acc-2nd.png` | ACC 2nd Team, offense |
| `sample-09_all-americans-acc-freshman.png` | ACC Freshman, offense |
| `sample-09_all-americans-preseason-1st.png` | National Preseason 1st Team ("M1Maryland") |
| `sample-09_all-americans-preseason-2nd.png` | National Preseason 2nd Team |
