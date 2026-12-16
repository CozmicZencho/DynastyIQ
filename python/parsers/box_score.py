"""Parser for the post-game box score (team stats) screen.

Layout: a scoreboard (team rank circles, quarter-by-quarter scores, and the
final score) above a table with one row per statistic: the left team's
value, the statistic's name, and the right team's value. The table is
usually split across two screenshots; `merge_box_scores` combines them.

Teams are reported in screen order: index 0 is the left team, index 1 the
right team.
"""

from __future__ import annotations

import difflib
import re
import statistics
from collections.abc import Callable

from parsers import values as v
from parsers.common import LOW_CONFIDENCE, Issue, ParseResult
from recognition.boxes import TextBox, group_rows

# label on screen -> (field names, parser returning one value per field)
Parser = Callable[[str], tuple]
STAT_ROWS: dict[str, tuple[tuple[str, ...], Parser]] = {
    "Score": (("score",), lambda t: (v.parse_int(t),)),
    "First Downs": (("first_downs",), lambda t: (v.parse_int(t),)),
    "Total Offense": (("total_offense",), lambda t: (v.parse_int(t),)),
    "Total Plays": (("total_plays",), lambda t: (v.parse_int(t),)),
    "Yards Per Play": (("yards_per_play",), lambda t: (v.parse_float(t),)),
    "Rushes - Yards - TDs": (("rush_attempts", "rush_yards", "rush_tds"), v.parse_triple),
    "Yards Per Rush": (("yards_per_rush",), lambda t: (v.parse_float(t),)),
    "Comp - Att - TDs": (("completions", "pass_attempts", "pass_tds"), v.parse_triple),
    "Yards Per Pass": (("yards_per_pass",), lambda t: (v.parse_float(t),)),
    "Passing Yards": (("passing_yards",), lambda t: (v.parse_int(t),)),
    "3rd Down Conv.": (("third_down_conversions", "third_down_attempts"), v.parse_conversions),
    "4th Down Conv.": (("fourth_down_conversions", "fourth_down_attempts"), v.parse_conversions),
    "2-Point Conv.": (("two_point_conversions", "two_point_attempts"), v.parse_conversions),
    "Red Zone TD-FG-%": (("red_zone_tds", "red_zone_fgs", "red_zone_pct"), v.parse_red_zone),
    "Turnovers": (("turnovers",), lambda t: (v.parse_turnovers(t),)),
    "Fumble Lost": (("fumbles_lost",), lambda t: (v.parse_int(t),)),
    "Interceptions": (("interceptions_thrown",), lambda t: (v.parse_int(t),)),
    "PR Yards": (("punt_return_yards",), lambda t: (v.parse_int(t),)),
    "KR Yards": (("kick_return_yards",), lambda t: (v.parse_int(t),)),
    "Total Yards": (("total_yards",), lambda t: (v.parse_int(t),)),
    "Punts - Avg": (("punts", "punt_average"), v.parse_punts),
    "Penalties - Yards": (("penalties", "penalty_yards"), v.parse_pair),
    "T.O.P": (("time_of_possession_seconds",), lambda t: (v.parse_clock(t),)),
    # The same screen shown right after a game names a few rows differently, and its
    # Punts row gives only the average.
    "Punts": (("punt_average",), lambda t: (v.parse_float(t),)),
    "Penalties": (("penalties", "penalty_yards"), v.parse_pair),
    "Possession Time": (("time_of_possession_seconds",), lambda t: (v.parse_clock(t),)),
}
# Column headers above the table on the screen shown right after a game.
TABLE_HEADERS = {"RESULT", "STAT"}



def match_label(text: str) -> str | None:
    """Matches recognized text to a statistic name, tolerating small misreads ("T.0.P")."""
    key = re.sub(r"[^a-z0-9]", "", text.lower().replace("0", "o"))
    if not key:
        return None
    candidates = {re.sub(r"[^a-z0-9]", "", k.lower().replace("0", "o")): k for k in STAT_ROWS}
    if key in candidates:
        return candidates[key]
    close = difflib.get_close_matches(key, candidates, n=1, cutoff=0.85)
    return candidates[close[0]] if close else None


def _is_number(text: str) -> bool:
    return re.fullmatch(r"\d+", text.replace("O", "0")) is not None


def _cluster(values: list[float], tolerance: float) -> list[float]:
    """Groups nearby numbers; returns the center of each group, in order."""
    groups: list[list[float]] = []
    for value in sorted(values):
        if groups and value - groups[-1][-1] <= tolerance:
            groups[-1].append(value)
        else:
            groups.append([value])
    return [sum(g) / len(g) for g in groups]


def _score_columns(rows: list[list[TextBox]], final: TextBox, stats_top: float) -> list[float]:
    """Horizontal centers of the score columns (each period, then the final score).

    Found from where the two teams' scores line up rather than from the
    column headers, which are small and easy to miss.
    """
    numbers = [
        b for row in rows if final.cy < row[0].cy < stats_top
        for b in row if _is_number(b.text) and b.x0 < final.x1 + final.height
    ]
    width = statistics.median(b.x1 - b.x0 for b in numbers) if numbers else final.height
    centers = _cluster([b.cx for b in numbers], tolerance=max(width, final.height))
    # Columns hold a score in both teams' rows; keep the run ending at the final score.
    counts = [sum(1 for b in numbers if abs(b.cx - c) <= max(width, final.height)) for c in centers]
    columns = [c for c, n in zip(centers, counts) if n >= 2]
    # The final score's column is under "Final", even when its grey box was misread.
    columns = [c for c in columns if abs(c - final.cx) > max(width, final.height)] + [final.cx]
    spacing = statistics.median([b - a for a, b in zip(columns, columns[1:])]) if len(columns) > 1 else 0
    run = [columns[-1]]
    for c in reversed(columns[:-1]):
        if spacing and run[-1] - c > 1.6 * spacing:
            break
        run.append(c)
    return list(reversed(run))


def parse_box_score(boxes: list[TextBox]) -> ParseResult:
    issues: list[Issue] = []
    rows = group_rows(boxes)

    # --- statistics table -------------------------------------------------
    stats: dict[str, list] = {}
    stat_confidence: dict[str, list] = {}
    first_stat_y = min((b.y0 for b in boxes if b.text.strip().upper() in TABLE_HEADERS), default=None)
    for row in rows:
        labelled = [(b, match_label(b.text)) for b in row]
        labelled = [(b, lab) for b, lab in labelled if lab]
        if not labelled:
            continue
        label_box, label = labelled[0]
        first_stat_y = label_box.y0 if first_stat_y is None else min(first_stat_y, label_box.y0)
        fields, parser = STAT_ROWS[label]
        sides = (
            [b for b in row if b.x1 <= label_box.x0],
            [b for b in row if b.x0 >= label_box.x1],
        )
        per_side: list[tuple | None] = []
        side_confidence: list[float | None] = []
        for side_index, side in enumerate(sides):
            team = "left" if side_index == 0 else "right"
            text = " ".join(b.text for b in side)
            if not side:
                issues.append(Issue(f"{fields[0]}[{team}]", f"no value found for {label}", "missing"))
                per_side.append(None)
                side_confidence.append(None)
                continue
            try:
                per_side.append(tuple(parser(text)))
            except v.ValueFormatError as error:
                issues.append(Issue(f"{fields[0]}[{team}]", f"{label}: {error}"))
                per_side.append(None)
                side_confidence.append(None)
                continue
            low = min(b.confidence for b in side)
            side_confidence.append(round(low, 4))
            if low < LOW_CONFIDENCE:
                issues.append(Issue(f"{fields[0]}[{team}]", f"{label}: low recognition confidence ({low:.2f}) for {text!r}"))
        if label == "Punts":
            for side_index, side in enumerate(per_side):
                if side is not None:
                    team = "left" if side_index == 0 else "right"
                    issues.append(Issue(f"punts[{team}]", f"Punts: only the average ({side[0]}) is shown here, "
                                        "not the number of punts", "missing"))
        for i, name in enumerate(fields):
            stats[name] = [side[i] if side else None for side in per_side]
            stat_confidence[name] = [c if v is not None else None for v, c in zip(stats[name], side_confidence)]

    # --- scoreboard ---------------------------------------------------------
    teams = [{"name": None, "short_name": None, "rank": None, "quarters": [], "final": None},
             {"name": None, "short_name": None, "rank": None, "quarters": [], "final": None}]
    # Per team: each period's confidence, then the final score's.
    scoreboard_confidence: list[list] = [[], []]
    final = next((b for b in boxes if b.text.lower() == "final"), None)
    if final is None:
        issues.append(Issue("scoreboard", "scoreboard not found", "missing"))
    else:
        stats_top = first_stat_y if first_stat_y is not None else float("inf")
        _read_scoreboard(boxes, rows, final, stats_top, teams, scoreboard_confidence, issues)

    _finals_from_table(teams, stats, stat_confidence, scoreboard_confidence)
    return ParseResult("box_score", {"teams": teams, "stats": stats}, issues,
                       {"stats": stat_confidence, "scoreboard": scoreboard_confidence})


def _score_rows(numbers: list[TextBox]) -> list[list[TextBox]]:
    """The teams' rows of scores, top to bottom. A tall box covering both rows is left out."""
    if not numbers:
        return []
    height = statistics.median(b.height for b in numbers)
    numbers = [b for b in numbers if b.height <= 1.8 * height]
    centers = _cluster([b.cy for b in numbers], tolerance=0.6 * height)
    rows: list[list[TextBox]] = [[] for _ in centers]
    for b in numbers:
        rows[min(range(len(centers)), key=lambda i: abs(centers[i] - b.cy))].append(b)
    return [sorted(row, key=lambda b: b.x0) for row in rows if len(row) >= 2]


def _read_scoreboard(boxes, rows, final, stats_top, teams, scoreboard_confidence, issues) -> None:
    """Reads both teams' period scores, final scores, names and ranks around the "Final" header."""
    columns = _score_columns(rows, final, stats_top)
    periods = columns[:-1]
    spacing = min((b - a for a, b in zip(columns, columns[1:])), default=100.0)

    # Scores sit below the column headers (the period numbers beside "Final").
    numbers = [b for b in boxes if _is_number(b.text) and final.y1 < b.cy < stats_top
               and columns and abs(columns[min(range(len(columns)), key=lambda i: abs(columns[i] - b.cx))] - b.cx)
               < spacing / 2]
    score_rows = []
    for row in _score_rows(numbers):
        cells = {}
        for b in row:
            col = min(range(len(columns)), key=lambda i: abs(columns[i] - b.cx))
            if col not in cells or b.confidence > cells[col].confidence:
                cells[col] = b
        score_rows.append(cells)
    scoreboard_left = min((b.x0 for cells in score_rows for b in cells.values()), default=final.x0)

    for index, cells in enumerate(score_rows[:2]):
        team = teams[index]
        side = "left" if index == 0 else "right"
        team["quarters"] = [v.parse_int(cells[i].text) if i in cells else None for i in range(len(periods))]
        team["final"] = v.parse_int(cells[len(periods)].text) if len(periods) in cells else None
        scoreboard_confidence[index] = [
            round(cells[i].confidence, 4) if i in cells else None for i in range(len(periods) + 1)]
        if None in team["quarters"]:
            issues.append(Issue(f"scoreboard[{side}]", "a period score was not found", "missing"))
        for b in cells.values():
            if b.confidence < LOW_CONFIDENCE:
                issues.append(Issue(f"scoreboard[{side}]", f"low recognition confidence ({b.confidence:.2f}) for {b.text!r}"))
        # The short name ("KU", "TERPS") is on the same line, left of the scores.
        names = [b for b in boxes if b.x1 <= scoreboard_left and _on_line(b, cells)
                 and len(b.text) >= 2 and not _is_number(b.text)]
        if names:
            team["short_name"] = max(names, key=lambda b: b.x1).text
    if len(score_rows) < 2:
        issues.append(Issue("scoreboard", "could not find both teams' scores", "missing"))

    # Team panels on either side of the scoreboard: the rank circle in the top
    # corner, level with the column headers, and the school's name at the bottom.
    # A big logo read as text ("GT") can sit on a score line; it is far taller than the line.
    line_boxes = [b for b in boxes for cells in score_rows[:2]
                  if _on_line(b, cells) and b.height < 1.5 * statistics.median(c.height for c in cells.values())]
    panel_left_edge = min([b.x0 for b in line_boxes] + [scoreboard_left - spacing])
    panel_right_edge = final.x1
    panel_top = final.y0 - 2 * final.height
    ranks: list[list[TextBox]] = [[], []]
    names: list[list[TextBox]] = [[], []]
    for b in boxes:
        if not panel_top <= b.cy < stats_top:
            continue
        if b.x1 < panel_left_edge:
            index = 0
        elif b.x0 > panel_right_edge:
            index = 1
        else:
            continue
        if _is_number(b.text) and b.cy < final.y1:
            ranks[index].append(b)
        elif re.fullmatch(r"[A-Z][A-Z .&'-]+", b.text) and len(b.text) >= 2 and b.cy > final.y1:
            names[index].append(b)
    for index, team in enumerate(teams):
        side = "left" if index == 0 else "right"
        if names[index]:
            team["name"] = max(names[index], key=lambda b: b.cy).text
        if len(ranks[index]) > 1:
            issues.append(Issue(f"rank[{side}]", "more than one rank found"))
        elif ranks[index]:
            box = ranks[index][0]
            rank = v.parse_int(box.text)
            if not 1 <= rank <= 25:
                issues.append(Issue(f"rank[{side}]", f"{rank} is not a Top 25 rank"))
            else:
                team["rank"] = rank
                if box.confidence < LOW_CONFIDENCE:
                    issues.append(Issue(f"rank[{side}]", f"low recognition confidence ({box.confidence:.2f}) for {box.text!r}"))

    # Consistency: period scores add up to the final score.
    for index, team in enumerate(teams):
        side = "left" if index == 0 else "right"
        if team["final"] is not None and team["quarters"] and None not in team["quarters"]:
            if sum(team["quarters"]) != team["final"]:
                issues.append(Issue(f"scoreboard[{side}]",
                                    f"period scores add up to {sum(team['quarters'])}, not the final score {team['final']}"))


def _on_line(box: TextBox, cells: dict) -> bool:
    """Whether a box is on the same line as a team's scores."""
    row_cy = statistics.median(b.cy for b in cells.values())
    row_height = statistics.median(b.height for b in cells.values())
    return abs(box.cy - row_cy) < 0.35 * row_height


def _finals_from_table(teams, stats, stat_confidence, scoreboard_confidence) -> None:
    """Takes a final score the scoreboard didn't give from the table's Score row, which shows the same number.

    The scoreboard's final score sits in a grey box that the engine sometimes
    reads as one tall number across both teams, or not at all.
    """
    scores = stats.get("score")
    if not scores:
        return
    for index, team in enumerate(teams):
        if team["final"] is not None or scores[index] is None:
            continue
        team["final"] = scores[index]
        periods = len(team["quarters"])
        row = scoreboard_confidence[index] or [None] * (periods + 1)
        row[periods] = stat_confidence.get("score", [None, None])[index]
        scoreboard_confidence[index] = row


def merge_box_scores(parts: list[ParseResult]) -> ParseResult:
    """Combines box score screenshots of the same game (the table spans two screens)."""
    if not parts:
        raise ValueError("no box score parts to merge")
    # Which screenshots read each team's period scores, before the first one's teams take in the others'.
    had_periods = [[bool(t.get("quarters")) for t in p.data["teams"]] for p in parts]
    teams = parts[0].data["teams"]
    stats: dict[str, list] = {}
    confidence: dict[str, list] = {}
    scoreboard: list[list] = [[], []]
    issues: list[Issue] = []
    for part in parts:
        issues.extend(part.issues)
        part_confidence = part.confidence.get("stats", {})
        if part.data["teams"] != teams:
            for index, team in enumerate(part.data["teams"]):
                for key, value in team.items():
                    if teams[index][key] in (None, []) and value not in (None, []):
                        teams[index][key] = value
            same_game = all(
                p["final"] == t["final"] for p, t in zip(part.data["teams"], teams) if p["final"] is not None
            )
            if not same_game:
                issues.append(Issue("scoreboard", "screenshots appear to be from different games"))
        for name, pair in part.data["stats"].items():
            if name in stats and stats[name] != pair:
                if None in stats[name]:
                    later = part_confidence.get(name, [None, None])
                    confidence[name] = [ca if a is not None else cb
                                        for a, ca, cb in zip(stats[name], confidence[name], later)]
                    stats[name] = [a if a is not None else b for a, b in zip(stats[name], pair)]
                elif None not in pair:
                    issues.append(Issue(name, f"screenshots disagree: {stats[name]} vs {pair}"))
            else:
                stats[name] = list(pair)
                confidence[name] = list(part_confidence.get(name, [None, None]))
    # The scoreboard's confidence comes from the first screenshot that read it, preferring
    # one with the period scores (a table-only screenshot gives only the final score).
    for index in range(2):
        readings = [p.confidence.get("scoreboard", [[], []])[index] for p in parts]
        with_periods = [r for had, r in zip(had_periods, readings) if had[index]]
        scoreboard[index] = list(next((r for r in with_periods + readings if any(c is not None for c in r)), []))
    # Missing-value issues are resolved if the other screenshot had the value.
    scoreboard_read = all(t.get("final") is not None for t in teams)
    issues = [i for i in issues if not (i.kind == "missing" and (_resolved(i, stats) or
                                                                  (i.field == "scoreboard" and scoreboard_read) or
                                                                  _periods_read(i, teams)))]
    unique: dict[tuple[str, str], Issue] = {}
    for issue in issues:
        unique.setdefault((issue.field, issue.message), issue)
    issues = list(unique.values())
    ordered = {f: stats[f] for fields, _ in STAT_ROWS.values() for f in fields if f in stats}
    ordered_confidence = {f: confidence[f] for f in ordered}
    return ParseResult("box_score", {"teams": teams, "stats": ordered}, issues,
                       {"stats": ordered_confidence, "scoreboard": scoreboard})


def _resolved(issue: Issue, stats: dict[str, list]) -> bool:
    m = re.fullmatch(r"(\w+)\[(left|right)\]", issue.field)
    if not m or m.group(1) not in stats:
        return False
    return stats[m.group(1)][0 if m.group(2) == "left" else 1] is not None


def _periods_read(issue: Issue, teams: list[dict]) -> bool:
    """Whether another screenshot gave the period scores this one missed."""
    m = re.fullmatch(r"scoreboard\[(left|right)\]", issue.field)
    if not m:
        return False
    quarters = teams[0 if m.group(1) == "left" else 1].get("quarters")
    return bool(quarters) and None not in quarters
