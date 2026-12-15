"""Parser for the team schedule screen.

Layout: the team banner (name, record), a header bar with the team name, column
headers (WEEK, DATE, OPPONENT, TIME(ET)/RESULT, OPP W-L, TV, FORCE WIN), and one
row per week. A week without a game says BYE. A played game shows its result
from the team's side ("W 49-10"); a game not yet played shows its kickoff time.
The screen scrolls, so a season takes two screenshots; `merge_schedules` joins them.

Only what the app stores is kept: the week, home or away, the opponent, and the
final score. The date, TV channel and opponent's record are left out. The rank
next to an opponent's name is today's rank, not the rank at kickoff, so it is
left out too.
"""

from __future__ import annotations

import re

from parsers.common import LOW_CONFIDENCE, Issue, ParseResult
from recognition.boxes import TextBox, group_rows

SCREEN = "schedule"
HEADER_BAR_WORDS = {"LCTRL", "LSHIFT", "RCTRL", "RSHIFT", "LB", "RB", "L1", "R1"}

# Week labels other than plain numbers, as the app numbers them (src-tauri/src/models/calendar.rs).
NAMED_WEEKS = {"CONF CHAMP": 16, "CONFERENCE CHAMPIONSHIP": 16}
RESULT = re.compile(r"^([WL])\s*(\d{1,3})\s*[-–]\s*(\d{1,3})$")
RANKED_NAME = re.compile(r"^(\d{1,2})\s+(\S.*)$")


def _header(row: list[TextBox], word: str) -> TextBox | None:
    return next((b for b in row if b.text.upper().replace(" ", "").startswith(word)), None)


def _week_number(text: str) -> int | None:
    label = " ".join(text.upper().split())
    if label.isdigit():
        return int(label)
    return NAMED_WEEKS.get(label)


def _team(rows: list[list[TextBox]], header_y: float) -> str | None:
    """The team name in the header bar, next to the LCTRL key hint."""
    for row in rows:
        if row[0].cy >= header_y:
            break
        if any(b.text.upper() in HEADER_BAR_WORDS for b in row):
            for b in row:
                if b.text.upper() not in HEADER_BAR_WORDS and re.fullmatch(r"[A-Z][A-Z .&'()-]+", b.text.strip()):
                    return b.text.strip()
    return None


def parse_schedule(boxes: list[TextBox]) -> ParseResult:
    issues: list[Issue] = []
    rows = group_rows(boxes)
    header_row = next((r for r in rows if _header(r, "OPPONENT") and _header(r, "WEEK")), None)
    if header_row is None:
        return ParseResult(SCREEN, {"team": None, "weeks": []}, [Issue("table", "column headers not found", "missing")])

    week_header = _header(header_row, "WEEK")
    date_header = _header(header_row, "DATE")
    opponent_header = _header(header_row, "OPPONENT")
    result_header = _header(header_row, "TIME")
    record_header = _header(header_row, "OPPW")
    slack = 0.5 * week_header.height
    # Column edges. The home/away word sits between the date and the opponent's logo,
    # and the logo is read as stray letters just left of the name.
    date_x = date_header.x0 - slack if date_header else week_header.x1 + slack
    result_x = result_header.x0 - slack if result_header else float("inf")
    record_x = record_header.x0 - slack if record_header else float("inf")

    weeks: list[dict] = []
    confidence: list[dict] = []
    for row in rows:
        if row[0].cy <= header_row[0].cy + slack:
            continue
        label_box = row[0] if row[0].x1 < date_x else None
        if label_box is None:
            continue
        label = " ".join(label_box.text.split())
        week = _week_number(label)
        entry: dict = {"label": label, "week": week}
        conf: dict = {}
        field = f"week {label}"
        if week is None:
            issues.append(Issue(f"{field}.week", f"week label {label!r} not recognized"))
        elif label_box.confidence < LOW_CONFIDENCE:
            issues.append(Issue(f"{field}.week", f"week: low recognition confidence ({label_box.confidence:.2f}) for {label!r}"))

        rest = [b for b in row if b is not label_box]
        if any(b.text.strip().upper() == "BYE" for b in rest):
            entry["bye"] = True
            weeks.append(entry)
            confidence.append(conf)
            continue
        entry["bye"] = False

        # Opponent: the last piece of text before the result column. A leading number is today's rank.
        middle = [b for b in rest if b.x0 < result_x]
        location_box = next((b for b in middle if b.text.strip().lower() in {"vs", "at", "vs.", "@"}), None)
        opponent_x = opponent_header.x0 - slack if opponent_header else date_x
        names = [b for b in middle if b.x0 >= opponent_x and b is not location_box]
        name_box = names[-1] if names else None
        entry["location"] = None
        entry["opponent"] = None
        conf["location"] = None
        conf["opponent"] = None
        if location_box is None:
            issues.append(Issue(f"{field}.location", "home or away (vs or at) not found", "missing"))
        else:
            entry["location"] = "away" if location_box.text.strip().lower() in {"at", "@"} else "home"
            # The word is matched against "vs" and "at", which never look alike. The engine scores "vs"
            # low because it reads it as "vS", so an exact match counts as sure.
            conf["location"] = 1.0
        if name_box is None:
            issues.append(Issue(f"{field}.opponent", "opponent not found", "missing"))
        else:
            name = " ".join(name_box.text.split())
            ranked = RANKED_NAME.match(name)
            entry["opponent"] = ranked.group(2) if ranked else name
            conf["opponent"] = round(name_box.confidence, 4)
            if name_box.confidence < LOW_CONFIDENCE:
                issues.append(Issue(f"{field}.opponent",
                                    f"opponent: low recognition confidence ({name_box.confidence:.2f}) for {name!r}"))

        # Result: "W 49-10" from this team's side, or a kickoff time for a game not yet played.
        result_box = next((b for b in rest if result_x <= b.x0 < record_x), None)
        entry["result"] = None
        entry["team_score"] = None
        entry["opponent_score"] = None
        conf["result"] = None
        if result_box is not None:
            text = " ".join(result_box.text.split()).upper()
            match = RESULT.match(text)
            if match:
                outcome, first, second = match.group(1), int(match.group(2)), int(match.group(3))
                high, low = max(first, second), min(first, second)
                entry["result"] = "win" if outcome == "W" else "loss"
                entry["team_score"], entry["opponent_score"] = (high, low) if outcome == "W" else (low, high)
                conf["result"] = round(result_box.confidence, 4)
                if first == second:
                    issues.append(Issue(f"{field}.result", f"result {result_box.text!r} is a tie, which can't happen"))
                elif result_box.confidence < LOW_CONFIDENCE:
                    issues.append(Issue(f"{field}.result",
                                        f"result: low recognition confidence ({result_box.confidence:.2f}) for {result_box.text!r}"))
            elif text[:1] in {"W", "L"} and any(c.isdigit() for c in text):
                issues.append(Issue(f"{field}.result", f"result {result_box.text!r} could not be read"))
        weeks.append(entry)
        confidence.append(conf)

    if not weeks:
        issues.append(Issue("weeks", "no weeks found", "missing"))
    team = _team(rows, header_row[0].cy)
    if team is None:
        issues.append(Issue("team", "team name not found", "missing"))
    return ParseResult(SCREEN, {"team": team, "weeks": weeks}, issues, {"weeks": confidence})


def merge_schedules(parts: list[ParseResult]) -> ParseResult:
    """Joins the scrolled schedule screenshots into one season, by week.

    A week shown on two screenshots keeps the first reading; if the two disagree,
    that is reported.
    """
    issues: list[Issue] = []
    teams = [p.data.get("team") for p in parts if p.data.get("team")]
    team = teams[0] if teams else None
    if len({t.upper() for t in teams}) > 1:
        issues.append(Issue("team", f"the screenshots show different teams: {', '.join(dict.fromkeys(teams))}"))

    by_week: dict[object, tuple[dict, dict]] = {}
    for part in parts:
        for entry, conf in zip(part.data.get("weeks", []), part.confidence.get("weeks", [])):
            key = entry["week"] if entry["week"] is not None else entry["label"]
            if key not in by_week:
                by_week[key] = (entry, conf)
                continue
            kept = by_week[key][0]
            for name in ("bye", "location", "opponent", "team_score", "opponent_score"):
                if kept.get(name) != entry.get(name):
                    issues.append(Issue(f"week {entry['label']}.{name}",
                                        f"the screenshots disagree: {kept.get(name)!r} and {entry.get(name)!r}"))
    for part in parts:
        issues += [i for i in part.issues if i.field != "team"]
    if team is None:
        issues.append(Issue("team", "team name not found", "missing"))

    ordered = sorted(by_week.values(), key=lambda pair: (pair[0]["week"] is None, pair[0]["week"] or 0))
    # Keep one copy of an issue repeated across overlapping screenshots.
    unique = list({(i.field, i.message): i for i in issues}.values())
    return ParseResult(SCREEN, {"team": team, "weeks": [e for e, _ in ordered]}, unique,
                       {"weeks": [c for _, c in ordered]})
