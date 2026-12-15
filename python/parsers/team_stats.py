"""Parser for the season team statistics tables: Offense, Defense, and Turnovers.

Layout: a header bar (the scope, such as NATIONAL or a conference, then the sort
column and the category), a row of column headers starting with TEAM, and one
row per team. A team's name may have its current rank in front ("2 Maryland")
and its logo, read as stray letters, to the left. The tables scroll right, so a
table can take more than one screenshot; the app joins them.

Every team's row is read. The app keeps only its own team's row (other teams'
statistics are v2.0). Values the game calculates (per-game averages, totals of
other columns) are read too, but only to cross-check the values kept.
"""

from __future__ import annotations

import difflib
import re

from parsers import values as v
from parsers.common import LOW_CONFIDENCE, Issue, ParseResult
from recognition.boxes import TextBox, group_rows

# Screen type -> column header on screen -> field name. Fields in CALCULATED are only cross-checked.
COLUMNS = {
    "team_offense": {
        "GP": "games", "PPG": "points_per_game", "PTS": "points", "OFF": "total_yards", "YPG": "yards_per_game",
        "YPP": "yards_per_play", "PASS": "pass_yards", "PYPG": "pass_yards_per_game", "PTD": "pass_tds",
        "RUSH": "rush_yards", "RYPG": "rush_yards_per_game", "RTD": "rush_tds", "FDS": "first_downs",
        "FDPG": "first_downs_per_game",
    },
    "team_defense": {
        "GP": "games", "DPPG": "points_allowed_per_game", "PTS": "points_allowed", "TOTAL": "yards_allowed",
        "YPGA": "yards_allowed_per_game", "PASS": "pass_yards_allowed", "DPYGA": "pass_yards_allowed_per_game",
        "RUSH": "rush_yards_allowed", "RYPGA": "rush_yards_allowed_per_game", "SACK": "sacks",
    },
    "team_turnovers": {
        "GP": "games", "DIFF": "turnover_margin", "GIVE": "giveaways", "INT": "interceptions_thrown",
        "FUM LOST": "fumbles_lost", "TAKE": "takeaways", "D INT": "interceptions", "FUM REC": "fumbles_recovered",
    },
}
CALCULATED = {
    "points_per_game", "yards_per_game", "yards_per_play", "pass_yards_per_game", "rush_yards_per_game",
    "first_downs_per_game", "points_allowed_per_game", "yards_allowed_per_game", "pass_yards_allowed_per_game",
    "rush_yards_allowed_per_game", "turnover_margin", "giveaways", "takeaways",
}
# Fields read as decimals; the rest are whole numbers.
DECIMAL = CALCULATED - {"turnover_margin", "giveaways", "takeaways"}

# (per-game field, total field): the screen's per-game value is the total over games played, to one decimal.
# The game sometimes rounds and sometimes cuts off the second decimal (356 / 9 shows 39.5), so either passes.
PER_GAME = [
    ("points_per_game", "points"), ("yards_per_game", "total_yards"), ("pass_yards_per_game", "pass_yards"),
    ("rush_yards_per_game", "rush_yards"), ("first_downs_per_game", "first_downs"),
    ("points_allowed_per_game", "points_allowed"), ("yards_allowed_per_game", "yards_allowed"),
    ("pass_yards_allowed_per_game", "pass_yards_allowed"), ("rush_yards_allowed_per_game", "rush_yards_allowed"),
]
# (total field, [parts], label): the total is the sum of its parts.
SUMS = [
    ("total_yards", ["pass_yards", "rush_yards"], "total yards should be passing plus rushing yards"),
    ("yards_allowed", ["pass_yards_allowed", "rush_yards_allowed"],
     "yards allowed should be passing plus rushing yards allowed"),
    ("giveaways", ["interceptions_thrown", "fumbles_lost"], "giveaways should be interceptions plus fumbles lost"),
    ("takeaways", ["interceptions", "fumbles_recovered"],
     "takeaways should be interceptions plus fumbles recovered"),
]

KEY_HINTS = {"LCTRL", "LSHIFT", "RCTRL", "RSHIFT", "LB", "RB", "L1", "R1"}
RANKED = re.compile(r"(?:^|\s)\d{1,2}\s+(\D.*)$")


THOUSANDS = re.compile(r"-?\d{1,3}(?:,\d{3})+")


def _whole(text: str) -> int:
    """A whole number, which season totals show with thousands separators ("6,234")."""
    compact = text.replace(" ", "")
    if THOUSANDS.fullmatch(compact):
        return int(compact.replace(",", ""))
    return v.parse_int(text)


def _header_key(text: str) -> str:
    return re.sub(r"\s+", " ", text.upper().replace("▼", "").replace("▲", "").strip())


def _team_name(boxes: list[TextBox]) -> tuple[str, int | None, float] | None:
    """The team's name, its rank if shown, and the confidence, from the boxes left of the first value column.

    The logo is read as one or two stray characters ("M", "WF") left of the name, so the name is the
    rightmost piece of text there.
    """
    if not boxes:
        return None
    box = boxes[-1]
    text = " ".join(box.text.split())
    match = RANKED.search(text)
    if match:
        rank_text = text[: match.start(1)].split()[-1]
        return match.group(1).strip(), int(rank_text), box.confidence
    return text, None, box.confidence


def check_row(team: str, row: dict) -> list[Issue]:
    """Values that should agree but don't. The game's own tables sometimes disagree, so these are notes."""
    issues = []
    games = row.get("games")
    for per_game, total in PER_GAME:
        shown, value = row.get(per_game), row.get(total)
        if games and shown is not None and value is not None and abs(value / games - shown) >= 0.1:
            issues.append(Issue(f"{team}.{total}",
                                f"{total.replace('_', ' ')} ({value}) over {games} games is {value / games:.1f}, "
                                f"but the screen shows {shown} per game"))
    for total, parts, label in SUMS:
        value = row.get(total)
        part_values = [row.get(p) for p in parts]
        if value is not None and all(p is not None for p in part_values) and value != sum(part_values):
            issues.append(Issue(f"{team}.{total}", f"{label} ({value} shown, {sum(part_values)} added up)"))
    take, give, margin = row.get("takeaways"), row.get("giveaways"), row.get("turnover_margin")
    if None not in (take, give, margin) and margin != take - give:
        issues.append(Issue(f"{team}.turnover_margin",
                            f"turnover margin ({margin}) should be takeaways minus giveaways ({take - give})"))
    return issues


def parse_team_table(boxes: list[TextBox], screen_type: str) -> ParseResult:
    known = COLUMNS[screen_type]
    issues: list[Issue] = []
    rows = group_rows(boxes)
    header_row = next((r for r in rows if any(_header_key(b.text) == "TEAM" for b in r)), None)
    if header_row is None:
        return ParseResult(screen_type, {"scope": None, "teams": []},
                           [Issue("table", "column headers not found", "missing")])
    team_header = next(b for b in header_row if _header_key(b.text) == "TEAM")
    slack = 0.5 * team_header.height

    # Columns not in COLUMNS (a table may scroll further right) are skipped.
    columns: list[tuple[float, str, str]] = []  # (left edge, header, field)
    for b in header_row:
        if b is team_header:
            continue
        key = _header_key(b.text)
        if key not in known:
            close = difflib.get_close_matches(key, list(known), n=1, cutoff=0.75)
            key = close[0] if close else None
        if key is not None and key not in {c[1] for c in columns}:
            columns.append((b.x0, key, known[key]))
    if not columns:
        return ParseResult(screen_type, {"scope": None, "teams": []},
                           [Issue("table", "no known columns found", "missing")])
    first_column_x = min(c[0] for c in columns)

    scope = None
    for row in rows:
        if row[0].cy >= team_header.cy:
            break
        if any(b.text.upper() in KEY_HINTS for b in row):
            words = [b.text.strip() for b in row if b.text.upper() not in KEY_HINTS]
            scope = words[0] if words else None

    teams: list[dict] = []
    confidences: list[dict] = []
    for row in rows:
        if row[0].cy <= team_header.cy + slack:
            continue
        named = _team_name([b for b in row if b.x1 < first_column_x - slack])
        if named is None:
            continue
        name, rank, name_confidence = named
        entry: dict = {"name": name, "rank": rank}
        confidence: dict = {"name": round(name_confidence, 4)}
        cells: dict[str, TextBox] = {}
        for b in row:
            if b.x1 < first_column_x - slack:
                continue
            column = max((c for c in columns if c[0] - slack <= b.x0), key=lambda c: c[0], default=None)
            if column is None or column[2] in cells:
                continue
            cells[column[2]] = b
        for _, header, field in columns:
            box = cells.get(field)
            entry[field] = None
            confidence[field] = None
            if box is None:
                issues.append(Issue(f"{name}.{field}", f"{header} value not found", "missing"))
                continue
            try:
                entry[field] = v.parse_float(box.text) if field in DECIMAL else _whole(box.text)
            except v.ValueFormatError as error:
                issues.append(Issue(f"{name}.{field}", f"{header}: {error}"))
                continue
            confidence[field] = round(box.confidence, 4)
            if box.confidence < LOW_CONFIDENCE:
                issues.append(Issue(f"{name}.{field}",
                                    f"{header}: low recognition confidence ({box.confidence:.2f}) for {box.text!r}"))
        issues += check_row(name, entry)
        teams.append(entry)
        confidences.append(confidence)

    if not teams:
        issues.append(Issue("teams", "no team rows found", "missing"))
    return ParseResult(screen_type, {"scope": scope, "teams": teams}, issues, {"teams": confidences})
