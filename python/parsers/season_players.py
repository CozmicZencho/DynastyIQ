"""Parser for the season player tables: Passing, Rushing, Receiving, and Defense.

Layout: a header bar (the team, the sort column, and the category), a row of column
headers starting with NAME, POS, and GP, and one row per player. Values are
left-aligned under their headers, which is how cells are matched to columns. Totals
show thousands separators ("2,822"). The tables may have more columns to the right;
columns not listed here are skipped.

Values the game calculates (percentages, averages, total tackles) are read too, but
only to cross-check the values kept. When they don't agree, the row gets a note.

The same tables switched to NATIONAL (the header bar's first label) list the
country's leaders, sorted by one column marked with an arrow that OCR doesn't
read. `sort` is the column whose values never go up from row to row; the app
counts ranks from it. With more than one such column, the arrow's room in the
header (the header starts further left than its values) decides; otherwise
`sort` is null and the screen says so.
"""

from __future__ import annotations

import difflib
import re
import statistics

from parsers import values as v
from parsers.common import LOW_CONFIDENCE, Issue, ParseResult
from parsers.team_stats import KEY_HINTS, _whole
from recognition.boxes import TextBox, group_rows

# Screen type -> column header on screen -> field name.
COLUMNS = {
    "season_passing": {
        "GP": "games", "COMP": "completions", "ATT": "attempts", "COMP%": "completion_pct", "YARDS": "yards",
        "TD": "tds", "TD %": "td_pct", "INT": "interceptions", "INT %": "int_pct", "TD:INT": "td_int_ratio",
    },
    "season_rushing": {
        "GP": "games", "CAR": "carries", "YARDS": "yards", "AVG": "average", "TD": "tds",
        "AVG G": "yards_per_game", "20+": "runs_20_plus", "BTK": "broken_tackles",
        "YAC": "yards_after_contact", "LONG": "long",
    },
    "season_receiving": {
        "GP": "games", "REC": "receptions", "YARDS": "yards", "AVG": "average", "TD": "tds",
        "AVG G": "yards_per_game", "LONG": "long", "RAC": "run_after_catch",
        "RAC AVG": "run_after_catch_average", "DROPS": "drops", "DROP": "drops",
    },
    "season_defense": {
        "GP": "games", "SOLO": "solo", "ASSISTS": "assists", "TAK": "tackles", "TFL": "tackles_for_loss",
        "SACK": "sacks", "INT": "interceptions", "INT YDS": "interception_yards",
        "INT AVG": "interception_average", "INT LG": "interception_long",
    },
}
# Fields the game calculates: read only to cross-check the others.
CALCULATED = {"completion_pct", "td_pct", "int_pct", "td_int_ratio", "average", "yards_per_game",
              "run_after_catch_average", "tackles", "interception_average"}
# Fields read as decimals (sacks come in halves); percentages end in "%"; the rest are whole numbers.
DECIMAL = (CALCULATED | {"sacks"}) - {"tackles", "completion_pct"}
PERCENT = {"completion_pct"}

# (shown field, numerator, denominator, scale, tolerance, label): the shown value is numerator over
# denominator times scale. The game sometimes rounds and sometimes cuts off, so a difference below the
# tolerance passes. Rows with a zero denominator show 0 and aren't checked.
RATIOS = {
    "season_passing": [
        ("completion_pct", "completions", "attempts", 100, 1, "completion percentage"),
        ("td_pct", "tds", "attempts", 100, 0.1, "touchdown percentage"),
        ("int_pct", "interceptions", "attempts", 100, 0.1, "interception percentage"),
        ("td_int_ratio", "tds", "interceptions", 1, 0.1, "touchdowns per interception"),
    ],
    "season_rushing": [
        ("average", "yards", "carries", 1, 0.1, "yards per carry"),
        ("yards_per_game", "yards", "games", 1, 0.1, "yards per game"),
    ],
    "season_receiving": [
        ("average", "yards", "receptions", 1, 0.1, "yards per catch"),
        ("yards_per_game", "yards", "games", 1, 0.1, "yards per game"),
        ("run_after_catch_average", "run_after_catch", "receptions", 1, 0.1, "run after catch per catch"),
    ],
    "season_defense": [
        ("interception_average", "interception_yards", "interceptions", 1, 0.1, "yards per interception"),
    ],
}
# (part, whole, label): the part can't be more than the whole.
NOT_MORE_THAN = {
    "season_passing": [("completions", "attempts", "completions can't be more than attempts")],
    "season_rushing": [("runs_20_plus", "carries", "20+ yard runs can't be more than carries")],
    "season_receiving": [],
    "season_defense": [],
}


def _header_key(text: str) -> str:
    return re.sub(r"\s+", " ", text.upper().replace("▼", "").replace("▲", "").strip())


def _parse(field: str, text: str) -> int | float:
    if field in PERCENT:
        return v.parse_percent(text)
    if field in DECIMAL:
        return v.parse_float(text)
    return _whole(text)


def check_player(screen_type: str, name: str, row: dict) -> list[Issue]:
    """Values that should agree but don't. The game's own tables can disagree, so these are notes."""
    issues = []
    for shown_field, top, bottom, scale, tolerance, label in RATIOS[screen_type]:
        shown, numerator, denominator = row.get(shown_field), row.get(top), row.get(bottom)
        if None in (shown, numerator, denominator) or denominator == 0:
            continue
        worked_out = numerator / denominator * scale
        if abs(worked_out - shown) >= tolerance:
            issues.append(Issue(f"{name}.{top}",
                                f"{label}: {numerator} over {denominator} is {worked_out:.1f}, "
                                f"but the screen shows {shown:g}"))
    if screen_type == "season_defense":
        solo, assists, tackles = row.get("solo"), row.get("assists"), row.get("tackles")
        if None not in (solo, assists, tackles) and solo + assists != tackles:
            issues.append(Issue(f"{name}.solo", f"total tackles ({tackles}) should be solo plus assists "
                                                f"({solo + assists})"))
    for part, whole, label in NOT_MORE_THAN[screen_type]:
        a, b = row.get(part), row.get(whole)
        if a is not None and b is not None and a > b:
            issues.append(Issue(f"{name}.{part}", f"{label} ({a} and {b})"))
    return issues


def parse_season_players(boxes: list[TextBox], screen_type: str) -> ParseResult:
    known = COLUMNS[screen_type]
    issues: list[Issue] = []
    rows = group_rows(boxes)
    empty = {"team": None, "sort": None, "players": []}
    # The header bar can show "Name" as the sort column, so the column header row is the one with GP too.
    header_row = next((r for r in rows if {"NAME", "GP"} <= {_header_key(b.text) for b in r}), None)
    if header_row is None:
        return ParseResult(screen_type, empty, [Issue("table", "column headers not found", "missing")])
    name_header = next(b for b in header_row if _header_key(b.text) == "NAME")
    pos_header = next((b for b in header_row if _header_key(b.text) == "POS"), None)
    slack = 0.5 * name_header.height

    columns: list[tuple[float, str, str]] = []  # (left edge, header, field)
    for b in header_row:
        if b is name_header or b is pos_header:
            continue
        key = _header_key(b.text)
        if key not in known:
            close = difflib.get_close_matches(key, list(known), n=1, cutoff=0.75)
            key = close[0] if close else None
        if key is not None and known[key] not in {c[2] for c in columns}:
            columns.append((b.x0, key, known[key]))
    if not columns:
        return ParseResult(screen_type, empty, [Issue("table", "no known columns found", "missing")])
    first_column_x = min(c[0] for c in columns)
    # A player card can be open on the right of the table. When every column was
    # found, text further right than one column past the last is not the table's.
    table_right = float("inf")
    lefts = sorted(c[0] for c in columns)
    if {c[2] for c in columns} == set(known.values()) and len(lefts) > 1:
        table_right = lefts[-1] + statistics.median(b - a for a, b in zip(lefts, lefts[1:]))
    for key, field in known.items():
        if field not in {c[2] for c in columns} and key != "DROP":
            issues.append(Issue(field, f"column {key} not found", "missing"))

    # The team: the first word after the controller hint in the header bar.
    team = None
    for row in rows:
        if row[0].cy >= name_header.cy:
            break
        if any(b.text.upper() in KEY_HINTS for b in row):
            words = [b.text.strip() for b in row if b.text.upper() not in KEY_HINTS]
            team = words[0] if words else None

    players: list[dict] = []
    confidences: list[dict] = []
    cell_boxes: list[dict[str, TextBox]] = []
    for row in rows:
        if row[0].cy <= name_header.cy + slack:
            continue
        left = [b for b in row if b.x1 < first_column_x - slack]
        if pos_header is not None:
            names = [b for b in left if b.x1 < pos_header.x0 - slack]
            positions = [b for b in left if b.x1 >= pos_header.x0 - slack]
        else:
            names, positions = left, []
        if not names:
            continue
        name = " ".join(" ".join(b.text for b in names).split())
        player: dict = {"name": name, "position": " ".join(b.text for b in positions) or None}
        confidence: dict = {"name": round(min(b.confidence for b in names), 4)}
        if positions:
            confidence["position"] = round(min(b.confidence for b in positions), 4)
        cells: dict[str, TextBox] = {}
        row_issues: list[Issue] = []
        for b in row:
            if b.x1 < first_column_x - slack or b.x0 > table_right:
                continue
            column = max((c for c in columns if c[0] - slack <= b.x0), key=lambda c: c[0], default=None)
            if column is None:
                continue
            if column[2] in cells:
                row_issues.append(Issue(f"{name}.{column[2]}",
                                    f"two values found: {cells[column[2]].text!r} and {b.text!r}"))
                continue
            cells[column[2]] = b
        for _, header, field in columns:
            box = cells.get(field)
            player[field] = None
            confidence[field] = None
            if box is None:
                row_issues.append(Issue(f"{name}.{field}", f"{header} value not found", "missing"))
                continue
            try:
                player[field] = _parse(field, box.text)
            except v.ValueFormatError as error:
                row_issues.append(Issue(f"{name}.{field}", f"{header}: {error}"))
                continue
            confidence[field] = round(box.confidence, 4)
            if box.confidence < LOW_CONFIDENCE:
                row_issues.append(Issue(f"{name}.{field}",
                                    f"{header}: low recognition confidence ({box.confidence:.2f}) for {box.text!r}"))
        # A row with no values at all is not a player: the button hints below a full-window table.
        if all(player[field] is None for _, _, field in columns):
            continue
        issues += row_issues
        issues += check_player(screen_type, name, player)
        players.append(player)
        confidences.append(confidence)
        cell_boxes.append(cells)

    if not players:
        issues.append(Issue("players", "no player rows found", "missing"))
    sort = None
    if team is not None and team.upper() == "NATIONAL":
        sort = _sort_column(columns, header_row, players, cell_boxes)
        if sort is None and len(players) > 1:
            issues.append(Issue("sort", "the column the table is sorted by is unclear"))
    data = {"team": team, "sort": sort, "players": players}
    return ParseResult(screen_type, data, issues, {"players": confidences})


def _sort_column(columns, header_row, players: list[dict], cells: list[dict[str, TextBox]]) -> str | None:
    """The field the table is sorted by: its values never go up from row to row (see the module notes)."""
    if len(players) < 2:
        return None
    sorted_fields = []
    for _, _, field in columns:
        if field == "games":
            continue
        column = [p[field] for p in players]
        if any(value is None for value in column) or len(set(column)) == 1:
            continue
        if all(a >= b for a, b in zip(column, column[1:])):
            sorted_fields.append(field)
    if len(sorted_fields) == 1:
        return sorted_fields[0]
    # The arrow sits in front of the sorted column's header, which then starts left of its values.
    headers = {field: next(b for b in header_row if _header_key(b.text) == key) for _, key, field in columns
               if any(_header_key(b.text) == key for b in header_row)}
    marked = []
    for field in sorted_fields:
        lefts = [c[field].x0 for c in cells if field in c]
        header = headers.get(field)
        if header is not None and lefts and statistics.median(lefts) - header.x0 > 0.25 * header.height:
            marked.append(field)
    return marked[0] if len(marked) == 1 else None
