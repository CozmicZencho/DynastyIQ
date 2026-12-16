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
Sample 7 (`../expected/sample-07.json`): Kansas at #5 Cincinnati, College Football 27, reopened from the schedule after the game. Each screenshot is cropped differently on purpose. The coach's name in the full-window ones was taken out of the recordings.

| File | Screen |
| --- | --- |
| `sample-07_box-score-1.png` | Box score, scoreboard and top of the table, no title bar (the final scores' grey box is read as one tall "18") |
| `sample-07_box-score-2.png` | Box score, full window, bottom of the table |
| `sample-07_passing.png` | Cincinnati passing, full window with a player card open |
| `sample-07_rushing.png` | Cincinnati rushing, cut off on the right |
| `sample-07_receiving.png` | Cincinnati receiving, the table alone |
| `sample-07_defense.png` | Cincinnati defense (recognized, not read) |
| `sample-07_kick-return.png` | Cincinnati kick returns (recognized, not read) |
| `sample-07_punt-return.png` | Cincinnati punt returns (recognized, not read) |

Sample 8 (`../expected/sample-08.json`): Georgia Tech at #25 Auburn, College Football 27, the stats screen shown right after the game. Player tables there list only players with yards.

| File | Screen |
| --- | --- |
| `sample-08_box-score-1.png` | Team stats, top (Score to Yards Per Pass); "GT" logo read as tall text |
| `sample-08_box-score-2.png` | Team stats, middle (3rd Down Conv. to KR Yards), full window |
| `sample-08_box-score-3.png` | Team stats, bottom (Turnovers to Possession Time), controller hints |
| `sample-08_passing.png` | Auburn passing, TEAM and PLAYER columns, cut off at LONG |
| `sample-08_rushing.png` | Auburn rushing |
| `sample-08_receiving.png` | Auburn receiving, full window with a player card |

Sample 10 (`../expected/sample-10.json`): the end of a Virginia Tech dynasty's 2031 season, College Football 27, shared by Cozmic. The coach's name and gamertag were taken out of the recordings.

| File | Screen |
| --- | --- |
| `sample-10_top-25-recap.png` | End of Season Recap > Final Top 25, full window with the menu on the left |
| `sample-10_top-25-cropped.png` | The same Top 25 grid, cropped to the grid |
| `sample-10_media-poll.png` | Media poll, ranks 1-12, table only; Maryland's row highlighted |
| `sample-10_coaches-poll-1.png` | Coaches poll, ranks 1-12, with the title bar and Maryland's team card on the right |
| `sample-10_coaches-poll-2.png` | Coaches poll scrolled, ranks 11-22; BYU's row highlighted |
| `sample-10_cfp-bracket.png` | 2031-32 College Football Playoff bracket with the champion's banner; Nebraska's seed "1" isn't read by OCR |

Sample 12 (`../expected/sample-12.json`): the game's Rosters screen (any team; ratings after OVR, no NIL or DEV), Maryland viewed from a Virginia Tech dynasty, College Football 27. The coach's name and gamertag were taken out of the recordings.

| File | Screen |
| --- | --- |
| `sample-12_rosters-full.png` | Full window with the menu title and a player card ("98 OVR") open; top of the list |
| `sample-12_rosters-card.png` | Cropped to the table and the player card; one player redshirting |
| `sample-12_rosters-cropped.png` | Cropped to the table, freshmen, eight redshirting; "O.Washington" reads as "0.Washington" |
