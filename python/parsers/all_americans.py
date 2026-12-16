"""Parser for the All-Americans screen.

Layout: the page title (ALL-AMERICANS), a header bar with the scope on the left (NATIONAL or a
conference, changed with LCTRL), the team on the right (1ST TEAM, 2ND TEAM, FRESHMAN, PRESEASON
1ST TEAM, PRESEASON 2ND TEAM, changed with LSHIFT), and sometimes the sort column ("Position") in
between. Then a row of column headers (POS, NAME, TEAM, YEAR) and one row per player. A player card
can be open on the right. The list scrolls, so one team takes two or more screenshots.

- TEAM is the school's logo, then its rank if it is ranked, then its name ("1 Maryland"). OCR reads
  some logos as text ("LSU", "WF", "Pt"), sometimes in the same box as the rank or the name
  ("LSU6 LSU", "M1Maryland", "A Alabama").
- YEAR is the class, with "(RS)" once the player has used their redshirt ("SO (RS)").
- The highlighted row is only where the cursor is. A row can be faded while the list is still
  scrolling into place; OCR reads nothing but its logo, so it is reported, not guessed.
"""

from __future__ import annotations

import re
import statistics

from parsers.common import LOW_CONFIDENCE, Issue, ParseResult
from parsers.roster import CLASS, POSITIONS, _name
from parsers.team_stats import KEY_HINTS, _header_key
from recognition.boxes import TextBox, group_rows

# The teams the screen's right-hand label switches between, as the app stores them.
TEAMS = {"1ST TEAM": "first", "2ND TEAM": "second", "FRESHMAN": "freshman",
         "PRESEASON 1ST TEAM": "preseason_first", "PRESEASON 2ND TEAM": "preseason_second"}
# Text in the header bar that is neither the scope nor the team: the sort column.
SORT_LABELS = {"POSITION", "NAME", "TEAM", "YEAR"}
RANKED = re.compile(r"(\d{1,2})\s*([A-Za-z&'.()\- ]+)$")
SHORT_POSITION = re.compile(r"^[A-Z]{1,4}$")


def _team_label(text: str) -> str | None:
    """The team key for a header label, allowing "IST" for "1ST" and missing spaces."""
    key = re.sub(r"\s+", " ", text.upper().replace("IST", "1ST")).strip()
    squashed = key.replace(" ", "")
    return next((value for label, value in TEAMS.items() if label.replace(" ", "") == squashed), None)


def _school(boxes: list[TextBox], text_x: float, slack: float) -> tuple[str | None, int | None, float, bool]:
    """The school, its rank, the confidence, and whether a logo had to be cut off the name.

    `text_x` is where the rank or the school name starts in this table; the logo sits left of it.
    """
    if not boxes:
        return None, None, 0.0, False
    confidence = min(b.confidence for b in boxes)
    text = " ".join(" ".join(b.text for b in boxes).split())
    match = RANKED.search(text)
    if match:
        return match.group(2).strip(), int(match.group(1)), confidence, False
    # Unranked: drop the logo, a box of its own left of the name or the first word of a box that starts there.
    named = [b for b in boxes if b.x0 >= text_x - slack]
    if named:
        return " ".join(" ".join(b.text for b in named).split()), None, confidence, False
    last = boxes[-1]
    words = last.text.split()
    if len(words) > 1:
        return " ".join(words[1:]), None, confidence, True
    return None, None, confidence, False


def parse_all_americans(boxes: list[TextBox]) -> ParseResult:
    issues: list[Issue] = []
    rows = group_rows(boxes)
    empty = {"scope": None, "team": None, "players": [], "faded_rows": 0}
    header_row = next((r for r in rows if {"POS", "NAME", "TEAM", "YEAR"} <= {_header_key(b.text) for b in r}), None)
    if header_row is None:
        return ParseResult("all_americans", empty, [Issue("table", "column headers not found", "missing")])
    headers = {_header_key(b.text): b for b in header_row}
    name_h, team_h, year_h = headers["NAME"], headers["TEAM"], headers["YEAR"]
    slack = 0.5 * name_h.height
    # The player card, when open, starts well right of the YEAR column.
    table_end = year_h.x0 + (year_h.x0 - team_h.x0)

    def column(box: TextBox) -> str | None:
        if box.x0 >= table_end:
            return None
        if box.x0 < name_h.x0 - slack:
            return "POS"
        if box.x0 < team_h.x0 - 2 * slack:
            return "NAME"
        if box.x0 < year_h.x0 - slack:
            return "TEAM"
        return "YEAR"

    scope, team, team_confidence = None, None, None
    for row in rows:
        if row[0].cy >= name_h.cy:
            break
        labels = [b for b in row if b.text.upper() not in KEY_HINTS and _header_key(b.text) not in SORT_LABELS]
        found = [(b, _team_label(b.text)) for b in labels]
        if any(key for _, key in found) or any(b.text.upper() in KEY_HINTS for b in row):
            for box, key in found:
                if key:
                    team, team_confidence = key, box.confidence
            rest = [b for b, key in found if not key]
            if rest and scope is None:
                scope = " ".join(rest[0].text.split())
    if scope is None:
        issues.append(Issue("scope", "the National or conference label was not found", "missing"))
    if team is None:
        issues.append(Issue("team", "the team label (1st Team, 2nd Team, ...) was not found", "missing"))
    elif team_confidence < LOW_CONFIDENCE:
        issues.append(Issue("team", f"team label: low recognition confidence ({team_confidence:.2f})"))

    table_rows = []
    for row in rows:
        if row[0].cy <= name_h.cy + slack:
            continue
        cells: dict[str, list[TextBox]] = {}
        for b in row:
            key = column(b)
            if key is not None:
                cells.setdefault(key, []).append(b)
        if cells.get("NAME") or cells.get("TEAM"):
            table_rows.append(cells)
    centers = [statistics.mean(b.cy for b in (c.get("NAME") or c["TEAM"])) for c in table_rows]
    gaps = [b - a for a, b in zip(centers, centers[1:])]
    pitch = statistics.median(gaps) if gaps else 2 * name_h.height
    # The table ends at the first wide gap; below it is the controller hint bar.
    end = next((i + 1 for i, gap in enumerate(gaps) if gap > 1.6 * pitch), len(table_rows))
    table_rows = table_rows[:end]

    # Where the rank or school name starts: the boxes that begin with the rank show it.
    starts = [b.x0 for c in table_rows for b in c.get("TEAM", []) if re.match(r"\d", b.text)]
    text_x = statistics.median(starts) if starts else team_h.x0 + 0.8 * (team_h.x1 - team_h.x0)

    players: list[dict] = []
    confidences: list[dict] = []
    faded = 0
    for cells in table_rows:
        name_boxes = cells.get("NAME", [])
        if not name_boxes or not (cells.get("POS") or cells.get("YEAR")):
            # Only the logo (or only a name) was read: a faded row, or something that isn't a row.
            if cells.get("TEAM") and not name_boxes:
                faded += 1
            continue
        name, fixed = _name(" ".join(b.text for b in name_boxes))
        name_confidence = min(b.confidence for b in name_boxes)
        if fixed:
            name_confidence = min(name_confidence, LOW_CONFIDENCE + 0.05)
        player: dict = {"name": name}
        confidence: dict = {"name": round(name_confidence, 4)}

        def low(field: str, label: str, value: float, text: str) -> None:
            if value < LOW_CONFIDENCE:
                issues.append(Issue(f"{name}.{field}", f"{label}: low recognition confidence ({value:.2f}) for {text!r}"))

        pos_boxes = cells.get("POS", [])
        player["position"], confidence["position"] = None, None
        text = "".join(b.text for b in pos_boxes).upper().replace(" ", "")
        if pos_boxes and SHORT_POSITION.match(text):
            player["position"] = text
            pos_confidence = min(b.confidence for b in pos_boxes)
            if text not in POSITIONS:
                pos_confidence = min(pos_confidence, LOW_CONFIDENCE - 0.01)
                issues.append(Issue(f"{name}.position", f"POS: {text!r} is not a position seen before"))
            else:
                low("position", "POS", pos_confidence, text)
            confidence["position"] = round(pos_confidence, 4)
        elif pos_boxes:
            issues.append(Issue(f"{name}.position", f"POS: not a position: {text!r}"))
        else:
            issues.append(Issue(f"{name}.position", "POS value not found", "missing"))

        school, rank, school_confidence, cut = _school(cells.get("TEAM", []), text_x, slack)
        player["school"], player["rank"] = school, rank
        confidence["school"] = confidence["rank"] = None
        if school is None:
            issues.append(Issue(f"{name}.school", "TEAM value not found", "missing"))
        else:
            if cut:
                # The logo was read into the name's box and cut off by guesswork: mark it to look at.
                school_confidence = min(school_confidence, LOW_CONFIDENCE + 0.05)
            confidence["school"] = round(school_confidence, 4)
            confidence["rank"] = round(school_confidence, 4) if rank is not None else None
            low("school", "TEAM", school_confidence, school)
            if rank is not None and not 1 <= rank <= 25:
                issues.append(Issue(f"{name}.rank", f"TEAM: {rank} is not a rank from 1 to 25"))
                player["rank"], confidence["rank"] = None, None

        year_boxes = cells.get("YEAR", [])
        player["year"], player["redshirted"], confidence["year"] = None, None, None
        if year_boxes:
            raw = re.sub(r"\s+", " ", " ".join(b.text for b in year_boxes).upper().replace("0", "O")).strip()
            # OCR sometimes reads SO as "SD".
            text = re.sub(r"^SD\b", "SO", raw)
            match = CLASS.match(text)
            if match:
                player["year"], player["redshirted"] = match.group(1), match.group(2) is not None
                year_confidence = min(b.confidence for b in year_boxes)
                if text != raw:
                    year_confidence = min(year_confidence, LOW_CONFIDENCE + 0.05)
                confidence["year"] = round(year_confidence, 4)
                low("year", "YEAR", year_confidence, raw)
            else:
                issues.append(Issue(f"{name}.year", f"YEAR: not a class: {raw!r}"))
        else:
            issues.append(Issue(f"{name}.year", "YEAR value not found", "missing"))

        players.append(player)
        confidences.append(confidence)

    if faded:
        issues.append(Issue("rows", f"{faded} faded row{'s' if faded > 1 else ''} (the list was still scrolling) "
                                    f"could not be read; another screenshot that shows "
                                    f"{'them' if faded > 1 else 'it'} fills the gap"))
    if not players:
        issues.append(Issue("players", "no player rows found", "missing"))
    data = {"scope": scope, "team": team, "players": players, "faded_rows": faded}
    return ParseResult("all_americans", data, issues, {"players": confidences})
