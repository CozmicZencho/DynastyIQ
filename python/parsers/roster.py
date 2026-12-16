"""Parser for the team roster screens.

The game shows a roster two ways, read by the same parser:

- the roster screen (the coach's team): RS, NAME, YEAR, POS, OVR, NIL, DEV, then the ratings;
- the Rosters screen (any team, picked with the team selector): RS, NAME, YEAR, POS, OVR,
  then the ratings (SPD, ACC, AGI, ...), with no NIL or DEV.

Layout: the team's title (school, nickname, record, and its OVR, OFF and DEF ratings in
circles), a header bar (the team, the sort column, and ROSTER), a row of column headers,
and one row per player. A player card can be open on the right; it has its own "OVR"
circle. Only the columns up to DEV (or OVR) are read: the ratings (SPD, ACC, ...) belong
to the player, not the roster. The highlighted row is only where the cursor is.

- RS is empty unless the player is redshirting this season.
- YEAR is the class, with "(RS)" once the player has used their redshirt ("SO (RS)").
- OVR can have a small green arrow after it (the rating went up); it isn't kept.
- NIL has a diamond icon before the number, which OCR sometimes reads as a character.
- DEV is an icon, so it is measured from the image (`recognition.icons`) instead of read.
"""

from __future__ import annotations

import re
import statistics
from typing import Callable

from parsers.common import LOW_CONFIDENCE, Issue, ParseResult
from parsers.team_stats import KEY_HINTS, _header_key
from classifiers.screen import RATING_HEADERS
from recognition.boxes import TextBox, group_rows

# The positions the game uses (src/lib/positions.ts has the same list).
POSITIONS = {"QB", "HB", "FB", "WR", "TE", "LT", "LG", "C", "RG", "RT", "LEDG", "REDG", "DT", "SAM", "MIKE",
             "WILL", "CB", "FS", "SS", "K", "P"}
CLASS = re.compile(r"^(FR|SO|JR|SR)\s*(\(\s*RS\s*\))?$")
NUMBER = re.compile(r"\d[\d,]*")

# The dev trait icons (Cozmic's legend, 2026-12-15): a plain hooded figure (Normal), a figure
# with orange-brown streaks behind it (Impact), a figure flexing its arms with silver streaks
# (Star), and a flexing figure with a gold crown and gold sparks (Elite). In the game's
# legend about 5% of the Elite icon is gold, and about 8% on roster screenshots (sample-06),
# against none for the others. An icon that doesn't fit is flagged, not guessed.
DEV_ICONS = {"plain": "normal", "streaks": "impact", "flex": "star", "gold": "elite"}
DEV_TRAITS = ("normal", "impact", "star", "elite")

# Measures the icon in a rectangle (x0, y0, x1, y1); see `recognition.icons.measure_icon`.
Measure = Callable[[tuple[float, float, float, float]], "dict | None"]


def dev_icon(measured: dict | None) -> str | None:
    """Which dev trait icon was measured: "plain", "streaks", "flex" or "gold", or None when it isn't clear."""
    if measured is None or measured["colour"] > 0.05:
        return None
    gold = measured.get("gold", 0.0)
    if gold >= 0.03 and gold > measured["orange"]:
        return "gold"
    if gold > 0.01:
        return None
    if measured["orange"] >= 0.03:
        return "streaks"
    if measured["orange"] > 0.01:
        return None
    if measured["aspect"] < 0.95:
        return "plain"
    if measured["aspect"] >= 1.1:
        return "flex"
    return None


def _name(text: str) -> tuple[str, bool]:
    """The name with OCR's digit-for-letter mix-ups fixed ("J.0luwatimi"), and whether any were."""
    name = " ".join(text.split())
    # An initial is never a digit ("0.Washington").
    fixed = re.sub(r"^0(?=\.)", "O", name)
    fixed = re.sub(r"(?<=[A-Za-z.])0|0(?=[a-z])", "O", fixed)
    fixed = re.sub(r"(?<=[a-z])1|1(?=[a-z])", "l", fixed)
    return fixed, fixed != name


def _number(boxes: list[TextBox], pick_last: bool) -> tuple[int | None, TextBox | None]:
    """The number in a cell. Other marks (the NIL diamond, the OVR arrow) are skipped."""
    found = [(b, m) for b in boxes for m in NUMBER.findall(b.text.replace(" ", ""))]
    if not found:
        return None, None
    box, digits = found[-1] if pick_last else found[0]
    return int(digits.replace(",", "")), box


RATING = re.compile(r"^\d{1,2}$")
TEAM_RATINGS = (("overall", "OVR"), ("offense", "OFF"), ("defense", "DEF"))


def _team_ratings(boxes: list[TextBox], above: float) -> tuple[dict | None, dict, list[Issue]]:
    """The team's OVR, OFF and DEF ratings from the title, above the y `above`.

    Each rating is the number in the circle above its label. A player card's "98 OVR"
    circle sits further right, so the OVR used is the one nearest to the left of OFF.
    Without the title (a cropped screenshot) there are no ratings, and nothing to flag.
    """
    title = [b for b in boxes if b.cy < above]
    labels = {key: [b for b in title if b.text.strip().upper() == key] for _, key in TEAM_RATINGS}
    if not labels["OFF"] or not labels["DEF"]:
        return None, {}, []
    off = min(labels["OFF"], key=lambda b: b.x0)
    chosen = {"OFF": off, "DEF": min(labels["DEF"], key=lambda b: abs(b.cy - off.cy) + abs(b.x0 - off.x0))}
    left = [b for b in labels["OVR"] if b.cx < off.cx]
    if left:
        chosen["OVR"] = max(left, key=lambda b: b.cx)
    ratings: dict = {}
    confidence: dict = {}
    issues: list[Issue] = []
    for field, key in TEAM_RATINGS:
        label = chosen.get(key)
        ratings[field], confidence[field] = None, None
        if label is None:
            issues.append(Issue(f"team_ratings.{field}", f"team {key} not found", "missing"))
            continue
        # The number sits right above its label, about as wide.
        above_label = [b for b in title if RATING.match(b.text.strip()) and b.cy < label.cy
                       and label.cy - b.cy < 2.5 * label.height and b.x0 < label.x1 and b.x1 > label.x0]
        if not above_label:
            issues.append(Issue(f"team_ratings.{field}", f"team {key} not found", "missing"))
            continue
        box = max(above_label, key=lambda b: b.cy)
        value = int(box.text.strip())
        if not 1 <= value <= 99:
            issues.append(Issue(f"team_ratings.{field}", f"team {key}: {box.text!r} is not a rating from 1 to 99"))
            continue
        ratings[field], confidence[field] = value, round(box.confidence, 4)
        if box.confidence < LOW_CONFIDENCE:
            issues.append(Issue(f"team_ratings.{field}",
                                f"team {key}: low recognition confidence ({box.confidence:.2f}) for {box.text!r}"))
    return ratings, confidence, issues


def parse_roster(boxes: list[TextBox], measure: Measure | None = None) -> ParseResult:
    issues: list[Issue] = []
    rows = group_rows(boxes)
    empty = {"team": None, "team_ratings": None, "players": []}
    header_row = next((r for r in rows if {"NAME", "YEAR", "POS", "OVR"} <= {_header_key(b.text) for b in r}), None)
    if header_row is None:
        return ParseResult("roster", empty, [Issue("table", "column headers not found", "missing")])
    headers = {_header_key(b.text): b for b in header_row}
    name_header = headers["NAME"]
    slack = 0.5 * name_header.height
    # Column edges: each column starts a little left of its header.
    order = [key for key in ("NAME", "YEAR", "POS", "OVR", "NIL", "DEV") if key in headers]
    # The Rosters screen (any team) has the ratings right after OVR, and no NIL or DEV.
    after_ovr = None
    if "OVR" in headers:
        later = [b for b in header_row if b.x0 > headers["OVR"].x1]
        after_ovr = min(later, key=lambda b: b.x0) if later else None
    ratings_view = after_ovr is not None and _header_key(after_ovr.text) in RATING_HEADERS
    if not ratings_view:
        for key in ("NIL", "DEV"):
            if key not in headers:
                issues.append(Issue(key.lower(), f"column {key} not found", "missing"))
    after_dev = None
    if "DEV" in headers:
        later = [b for b in header_row if b.x0 > headers["DEV"].x1]
        after_dev = min(later, key=lambda b: b.x0) if later else None
    edges = [(headers[key].x0 - slack, key) for key in order]
    table_end = after_dev.x0 - slack if after_dev else float("inf")
    if ratings_view:
        table_end = after_ovr.x0 - slack

    def column(box: TextBox) -> str | None:
        if box.x0 < name_header.x0 - slack:
            return "RS"
        if box.x0 >= table_end:
            return None
        return max((e for e in edges if e[0] <= box.x0), key=lambda e: e[0])[1]

    team = None
    selector_cy = name_header.cy
    for row in rows:
        if row[0].cy >= name_header.cy:
            break
        if any(b.text.upper() in KEY_HINTS for b in row):
            words = [b.text.strip() for b in row if b.text.upper() not in KEY_HINTS]
            team = words[0] if words else None
            selector_cy = min(b.cy for b in row)
    team_ratings, ratings_confidence, ratings_issues = _team_ratings(boxes, selector_cy)
    issues += ratings_issues

    player_rows = []
    for row in rows:
        if row[0].cy <= name_header.cy + slack:
            continue
        cells: dict[str, list[TextBox]] = {}
        for b in row:
            key = column(b)
            if key is not None:
                cells.setdefault(key, []).append(b)
        if cells.get("NAME"):
            player_rows.append(cells)
    centers = [statistics.mean(b.cy for b in cells["NAME"]) for cells in player_rows]
    gaps = [b - a for a, b in zip(centers, centers[1:])]
    pitch = statistics.median(gaps) if gaps else 2 * name_header.height
    # The table ends at the first wide gap; below it is the controller hint bar.
    end = next((i + 1 for i, gap in enumerate(gaps) if gap > 1.6 * pitch), len(player_rows))
    player_rows, centers = player_rows[:end], centers[:end]

    players: list[dict] = []
    confidences: list[dict] = []
    for cells, cy in zip(player_rows, centers):
        name_boxes = cells["NAME"]
        name, fixed = _name(" ".join(b.text for b in name_boxes))
        name_confidence = min(b.confidence for b in name_boxes)
        if fixed:
            # A letter read as a digit was put back; mark the name to look at.
            name_confidence = min(name_confidence, LOW_CONFIDENCE + 0.05)
        player: dict = {"name": name}
        confidence: dict = {"name": round(name_confidence, 4)}

        def low(field: str, label: str, box: TextBox) -> None:
            if box.confidence < LOW_CONFIDENCE:
                issues.append(Issue(f"{name}.{field}",
                                    f"{label}: low recognition confidence ({box.confidence:.2f}) for {box.text!r}"))

        rs = cells.get("RS", [])
        player["redshirting"] = bool(rs)
        confidence["redshirting"] = round(min(b.confidence for b in rs), 4) if rs else None

        year_boxes = cells.get("YEAR", [])
        player["year"], player["redshirted"] = None, None
        confidence["year"] = None
        if year_boxes:
            text = re.sub(r"\s+", " ", " ".join(b.text for b in year_boxes).upper().replace("0", "O")).strip()
            match = CLASS.match(text)
            if match:
                player["year"], player["redshirted"] = match.group(1), match.group(2) is not None
                confidence["year"] = round(min(b.confidence for b in year_boxes), 4)
                low("year", "YEAR", min(year_boxes, key=lambda b: b.confidence))
            else:
                issues.append(Issue(f"{name}.year", f"YEAR: not a class: {text!r}"))
        else:
            issues.append(Issue(f"{name}.year", "YEAR value not found", "missing"))

        pos_boxes = cells.get("POS", [])
        player["position"] = None
        confidence["position"] = None
        if pos_boxes:
            text = "".join(b.text for b in pos_boxes).upper().replace(" ", "")
            if text in POSITIONS:
                player["position"] = text
                confidence["position"] = round(min(b.confidence for b in pos_boxes), 4)
                low("position", "POS", min(pos_boxes, key=lambda b: b.confidence))
            else:
                issues.append(Issue(f"{name}.position", f"POS: not a position: {text!r}"))
        else:
            issues.append(Issue(f"{name}.position", "POS value not found", "missing"))

        for field, key, label, pick_last, top in (("overall", "OVR", "OVR", False, 99),
                                                  ("nil", "NIL", "NIL", True, None)):
            player[field] = None
            confidence[field] = None
            if key not in headers:
                continue
            value, box = _number(cells.get(key, []), pick_last)
            if box is None:
                issues.append(Issue(f"{name}.{field}", f"{label} value not found", "missing"))
                continue
            if top is not None and not 1 <= value <= top:
                issues.append(Issue(f"{name}.{field}", f"{label}: {box.text!r} is not a rating from 1 to {top}"))
                continue
            player[field] = value
            confidence[field] = round(box.confidence, 4)
            low(field, label, box)

        player["dev_trait"] = None
        confidence["dev_trait"] = None
        if "DEV" in headers and measure is not None:
            dev = headers["DEV"]
            # Half a column's width: up to the next header, or as far as NIL is from DEV
            # when DEV is the last column on the screenshot.
            if after_dev:
                half = (after_dev.x0 - dev.x0) / 2
            elif "NIL" in headers:
                half = (dev.x0 - headers["NIL"].x0) / 2
            else:
                half = 1.5 * (dev.x1 - dev.x0)
            rect = (round(dev.cx - half, 1), round(cy - 0.38 * pitch, 1), round(dev.cx + half, 1),
                    round(cy + 0.38 * pitch, 1))
            icon = dev_icon(measure(rect))
            if icon is None:
                issues.append(Issue(f"{name}.dev_trait", "DEV: the dev trait icon wasn't recognized"))
            else:
                player["dev_trait"] = DEV_ICONS[icon]
                confidence["dev_trait"] = 1.0

        players.append(player)
        confidences.append(confidence)

    if not players:
        issues.append(Issue("players", "no player rows found", "missing"))
    return ParseResult("roster", {"team": team, "team_ratings": team_ratings, "players": players}, issues,
                       {"team_ratings": ratings_confidence or None, "players": confidences})
