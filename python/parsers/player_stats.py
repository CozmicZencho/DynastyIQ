"""Parser for the player passing, rushing, and receiving screens.

Layout: a header bar (team name, sort column, category), a row of column
headers starting with NAME (or TEAM and PLAYER on the screen shown right after
a game, `POSTGAME_COLUMNS`), and one row per player. Values are
left-aligned under their column headers, which is how cells are matched to
columns; a cell the engine did not read is reported as missing rather than
shifting the rest of the row.
"""

from __future__ import annotations

import difflib
import re
import statistics

from parsers import values as v
from parsers.common import LOW_CONFIDENCE, Issue, ParseResult
from recognition.boxes import TextBox, group_rows

# column header on screen -> (field name, parser)
COLUMNS = {
    "passing": {
        "RATING": ("rating", v.parse_float), "YARDS": ("yards", v.parse_int), "TD": ("tds", v.parse_int),
        "INT": ("interceptions", v.parse_int), "LONG": ("long", v.parse_int), "SACKS": ("sacks", v.parse_int),
        "COMP": ("completions", v.parse_int), "ATT": ("attempts", v.parse_int),
        "COMP%": ("completion_pct", v.parse_percent), "YPC": ("yards_per_completion", v.parse_float),
    },
    "rushing": {
        "CAR": ("carries", v.parse_int), "YARDS": ("yards", v.parse_int), "AVG": ("average", v.parse_float),
        "TD": ("tds", v.parse_int), "FUMB": ("fumbles", v.parse_int), "BTK": ("broken_tackles", v.parse_int),
        "YAC": ("yards_after_contact", v.parse_int), "LONG": ("long", v.parse_int),
        "20+": ("runs_20_plus", v.parse_int),
    },
    "receiving": {
        "REC": ("receptions", v.parse_int), "YARDS": ("yards", v.parse_int), "AVG": ("average", v.parse_float),
        "TD": ("tds", v.parse_int), "RAC": ("run_after_catch", v.parse_int),
        "RAC AVG": ("run_after_catch_average", v.parse_float), "LONG": ("long", v.parse_int),
        "DROPS": ("drops", v.parse_int),
    },
}

# The screen shown right after a game has TEAM and PLAYER columns instead of NAME,
# its own column order and names, and no SACKS column. Passing AVG there is
# yards per attempt, which the game calculates.
POSTGAME_COLUMNS = {
    "passing": {
        "RATING": ("rating", v.parse_float), "COMP": ("completions", v.parse_int), "ATT": ("attempts", v.parse_int),
        "YDS": ("yards", v.parse_int), "COMP%": ("completion_pct", v.parse_percent), "TD": ("tds", v.parse_int),
        "INT": ("interceptions", v.parse_int), "AVG": ("yards_per_attempt", v.parse_float),
        "LONG": ("long", v.parse_int),
    },
    "rushing": {
        "ATT": ("carries", v.parse_int), "YDS": ("yards", v.parse_int), "AVG": ("average", v.parse_float),
        "TD": ("tds", v.parse_int), "FUMB": ("fumbles", v.parse_int), "BTK": ("broken_tackles", v.parse_int),
        "YAC": ("yards_after_contact", v.parse_int), "20+YDS": ("runs_20_plus", v.parse_int),
        "LONG": ("long", v.parse_int),
    },
    "receiving": {
        "REC": ("receptions", v.parse_int), "YDS": ("yards", v.parse_int), "AVG": ("average", v.parse_float),
        "TD": ("tds", v.parse_int), "RAC": ("run_after_catch", v.parse_int),
        "RAC AVG": ("run_after_catch_average", v.parse_float), "DROPS": ("drops", v.parse_int),
        "LONG": ("long", v.parse_int),
    },
}

# Words in the header bar that are not the team name: controller/keyboard hints and categories.
HEADER_BAR_WORDS = ["LCTRL", "LSHIFT", "RCTRL", "RSHIFT", "LB", "RB", "L1", "R1",
                    "PASSING", "RUSHING", "RECEIVING"]


def _normalize_header(text: str) -> str:
    return re.sub(r"\s+", " ", text.upper().replace("▼", "").strip())


def _is_header_bar_word(text: str) -> bool:
    return bool(difflib.get_close_matches(text.upper(), HEADER_BAR_WORDS, n=1, cutoff=0.4))


def _team_name(rows: list[list[TextBox]], name_header: TextBox, category: str) -> str | None:
    """The team name in the header bar above the column headers.

    The bar is the row with the category ("PASSING"); a full-window screenshot
    also has the screen's title ("TEAM STATS") further up, which is not a team.
    """
    above = [row for row in rows if row[0].cy < name_header.cy]
    bar = next((row for row in reversed(above) if any(_normalize_header(b.text) == category.upper() for b in row)),
               None)
    for row in [bar] if bar else above:
        for b in row:
            if not _is_header_bar_word(b.text) and re.fullmatch(r"[A-Z][A-Z .&'-]+", b.text):
                return b.text
    return None


def _match_headers(headers: list[TextBox], known: list[str]) -> list[str | None]:
    """Matches recognized column headers to the screen's known columns.

    When every header was found, they are matched by position, which is
    immune to misread labels ("TD" read as "TO"). Otherwise each header is
    matched by spelling.
    """
    texts = [_normalize_header(b.text) for b in headers]
    if len(texts) == len(known):
        return list(known)
    matched: list[str | None] = []
    for text in texts:
        if text in known:
            matched.append(text)
            continue
        close = difflib.get_close_matches(text, known, n=1, cutoff=0.5)
        matched.append(close[0] if close else None)
    return matched


def parse_player_table(boxes: list[TextBox], category: str) -> ParseResult:
    columns_for = COLUMNS[category]
    issues: list[Issue] = []
    rows = group_rows(boxes)

    header_row = next((r for r in rows if any(b.text.upper() in ("NAME", "PLAYER") for b in r)), None)
    if header_row is None:
        return ParseResult(category, {"team": None, "players": []},
                           [Issue("table", "column headers not found", "missing")])
    name_header = next(b for b in header_row if b.text.upper() in ("NAME", "PLAYER"))
    if name_header.text.upper() == "PLAYER":
        columns_for = POSTGAME_COLUMNS[category]
    headers = [b for b in header_row if b.x0 > name_header.x1]

    columns: list[tuple[float, str, str, object]] = []  # (left edge, header, field, parser)
    for b, key in zip(headers, _match_headers(headers, list(columns_for))):
        if key is None or key in {c[1] for c in columns}:
            issues.append(Issue(_normalize_header(b.text).lower(), f"unrecognized {category} column {b.text!r}"))
            continue
        field_name, parser = columns_for[key]
        columns.append((b.x0, key, field_name, parser))
    for key, (field_name, _) in columns_for.items():
        if key not in {c[1] for c in columns}:
            issues.append(Issue(field_name, f"column {key} not found", "missing"))

    team = _team_name(rows, name_header, category)

    # A value belongs to the column whose left edge is closest at or before it.
    slack = 0.5 * (name_header.y1 - name_header.y0)
    first_column_x = columns[0][0] if columns else float("inf")
    # A player card can be open on the right of the table. When every column was
    # found, text further right than one column past the last is not the table's.
    table_right = float("inf")
    if len(columns) == len(columns_for) and len(columns) > 1:
        lefts = [c[0] for c in columns]
        table_right = lefts[-1] + statistics.median(b - a for a, b in zip(lefts, lefts[1:]))

    players = []
    player_confidence: list[dict] = []
    for row in rows:
        if row is header_row or row[0].cy <= name_header.cy:
            continue
        # Left of the first statistic, and not in the TEAM column ("AUB") before PLAYER.
        names = [b for b in row if b.x1 < first_column_x - slack and b.x1 > name_header.x0 - slack]
        if not names:
            continue
        name = " ".join(b.text for b in names)
        player: dict = {"name": name}
        confidence: dict = {}
        cells: dict[str, TextBox] = {}
        for b in row:
            if b in names or b.x0 > table_right:
                continue
            index = max((i for i, c in enumerate(columns) if c[0] - slack <= b.x0), default=None)
            if index is None:
                continue
            field_name = columns[index][2]
            if field_name in cells:
                issues.append(Issue(f"{name}.{field_name}", f"two values found: {cells[field_name].text!r} and {b.text!r}"))
                continue
            cells[field_name] = b
        for _, key, field_name, parser in columns:
            box = cells.get(field_name)
            confidence[field_name] = None
            if box is None:
                player[field_name] = None
                issues.append(Issue(f"{name}.{field_name}", f"{key} value not found", "missing"))
                continue
            try:
                player[field_name] = parser(box.text)
            except v.ValueFormatError as error:
                player[field_name] = None
                issues.append(Issue(f"{name}.{field_name}", f"{key}: {error}"))
                continue
            confidence[field_name] = round(box.confidence, 4)
            if box.confidence < LOW_CONFIDENCE:
                issues.append(Issue(f"{name}.{field_name}",
                                    f"{key}: low recognition confidence ({box.confidence:.2f}) for {box.text!r}"))
        players.append(player)
        player_confidence.append(confidence)

    if not players:
        issues.append(Issue("players", "no player rows found", "missing"))
    return ParseResult(category, {"team": team, "players": players}, issues, {"players": player_confidence})
