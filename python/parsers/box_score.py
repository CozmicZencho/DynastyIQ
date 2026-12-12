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
    "Turnovers": (("turnovers",), lambda t: (v.parse_int(t),)),
    "Fumble Lost": (("fumbles_lost",), lambda t: (v.parse_int(t),)),
    "Interceptions": (("interceptions_thrown",), lambda t: (v.parse_int(t),)),
    "PR Yards": (("punt_return_yards",), lambda t: (v.parse_int(t),)),
    "KR Yards": (("kick_return_yards",), lambda t: (v.parse_int(t),)),
    "Total Yards": (("total_yards",), lambda t: (v.parse_int(t),)),
    "Punts - Avg": (("punts", "punt_average"), v.parse_punts),
    "Penalties - Yards": (("penalties", "penalty_yards"), v.parse_pair),
    "T.O.P": (("time_of_possession_seconds",), lambda t: (v.parse_clock(t),)),
}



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
    if not columns:
        return []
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
    first_stat_y = None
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
        columns = _score_columns(rows, final, stats_top)
        periods = columns[:-1]
        spacing = min((b - a for a, b in zip(columns, columns[1:])), default=100.0)

        score_rows = []
        for row in rows:
            if row[0].cy <= final.cy or row[0].cy >= stats_top:
                continue
            cells = {}
            for b in row:
                if not _is_number(b.text):
                    continue
                if not columns:
                    break
                col = min(range(len(columns)), key=lambda i: abs(columns[i] - b.cx))
                if abs(columns[col] - b.cx) < spacing / 2:
                    cells[col] = b
            if len(cells) >= 2:
                score_rows.append((row, cells))
        scoreboard_left = min((b.x0 for row, cells in score_rows for b in cells.values()), default=final.x0)

        for index, (row, cells) in enumerate(score_rows[:2]):
            team = teams[index]
            side = "left" if index == 0 else "right"
            team["quarters"] = [v.parse_int(cells[i].text) if i in cells else None for i in range(len(periods))]
            team["final"] = v.parse_int(cells[len(periods)].text) if len(periods) in cells else None
            scoreboard_confidence[index] = [
                round(cells[i].confidence, 4) if i in cells else None for i in range(len(periods) + 1)]
            if None in team["quarters"] or team["final"] is None:
                issues.append(Issue(f"scoreboard[{side}]", "a period score was not found", "missing"))
            for b in cells.values():
                if b.confidence < LOW_CONFIDENCE:
                    issues.append(Issue(f"scoreboard[{side}]", f"low recognition confidence ({b.confidence:.2f}) for {b.text!r}"))
            names = [b for b in row if b.x1 <= scoreboard_left and len(b.text) >= 2 and not _is_number(b.text)]
            if names:
                team["short_name"] = max(names, key=lambda b: len(b.text)).text
        if len(score_rows) < 2:
            issues.append(Issue("scoreboard", "could not find both teams' scores", "missing"))

        # Team panels on either side of the scoreboard: rank circle at the top, full name at the bottom.
        panel_left_edge = min((b.x0 for row, _ in score_rows for b in row), default=final.x0)
        panel_right_edge = final.x1
        top = min((b.y0 for b in boxes), default=0)
        for b in boxes:
            if b.cy >= stats_top:
                continue
            if b.x1 < panel_left_edge:
                index = 0
            elif b.x0 > panel_right_edge:
                index = 1
            else:
                continue
            if _is_number(b.text) and b.cy < final.cy + (final.cy - top):
                teams[index]["rank"] = int(b.text)
            elif re.fullmatch(r"[A-Z][A-Z .&'-]+", b.text) and len(b.text) >= 2:
                teams[index]["name"] = b.text

        # Consistency: quarter scores add up to the final score.
        for index, team in enumerate(teams):
            side = "left" if index == 0 else "right"
            if team["final"] is not None and team["quarters"] and None not in team["quarters"]:
                if sum(team["quarters"]) != team["final"]:
                    issues.append(Issue(f"scoreboard[{side}]",
                                        f"period scores add up to {sum(team['quarters'])}, not the final score {team['final']}"))

    return ParseResult("box_score", {"teams": teams, "stats": stats}, issues,
                       {"stats": stat_confidence, "scoreboard": scoreboard_confidence})


def merge_box_scores(parts: list[ParseResult]) -> ParseResult:
    """Combines box score screenshots of the same game (the table spans two screens)."""
    if not parts:
        raise ValueError("no box score parts to merge")
    teams = parts[0].data["teams"]
    stats: dict[str, list] = {}
    confidence: dict[str, list] = {}
    scoreboard: list[list] = [[], []]
    issues: list[Issue] = []
    for part in parts:
        issues.extend(part.issues)
        part_confidence = part.confidence.get("stats", {})
        # The scoreboard's confidence comes from the first screenshot that read it.
        for index, team_confidence in enumerate(part.confidence.get("scoreboard", [[], []])):
            if not any(c is not None for c in scoreboard[index]):
                scoreboard[index] = list(team_confidence)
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
    # Missing-value issues are resolved if the other screenshot had the value.
    issues = [i for i in issues if not (i.kind == "missing" and _resolved(i, stats))]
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
