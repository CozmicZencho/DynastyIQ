"""Parser for the team schedule screen.

Layout: the team banner (name, record), a header bar with the team name, column
headers (WEEK, DATE, OPPONENT, TIME(ET)/RESULT, OPP W-L, TV, FORCE WIN), and one
row per week. A week without a game says BYE. A played game shows its result
from the team's side ("W 49-10"); a game not yet played shows its kickoff time.
The screen scrolls, so a season takes two screenshots; `merge_schedules` joins them.

Week labels: the regular season shows plain numbers, then "Conf Champ". After that
the game shows the first bowl week by its number ("16") and the rest as "Bowl 2",
"Bowl 3" and "Nat'l Champ"; the app numbers them 17 to 20. How many regular-season
weeks a year has varies. A bye late in the season can be drawn faded with no week
label; the engine doesn't see it, and the app leaves that week as it is.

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

# Week labels other than plain numbers, as the app numbers them (src-tauri/src/models/calendar.rs),
# without apostrophes and periods ("Nat'l Champ" is "NATL CHAMP").
CONFERENCE_CHAMPIONSHIP_WEEK = 16
FIRST_BOWL_WEEK = 17
LAST_REGULAR_SEASON_WEEK = 15
NAMED_WEEKS = {
    "CONF CHAMP": CONFERENCE_CHAMPIONSHIP_WEEK, "CONFERENCE CHAMPIONSHIP": CONFERENCE_CHAMPIONSHIP_WEEK,
    "BOWL 1": 17, "BOWL 2": 18, "BOWL 3": 19, "BOWL 4": 20,
    # The engine can read the l of "Nat'l" as a capital I.
    "NATL CHAMP": 20, "NATI CHAMP": 20, "NATIONAL CHAMPIONSHIP": 20,
}
RESULT = re.compile(r"^([WL])\s*(\d{1,3})\s*[-–]\s*(\d{1,3})$")
RANKED_NAME = re.compile(r"^(\d{1,2})\s+(\S.*)$")
# The logo's text read together with a ranked name: "Uela 16 UCLA" (UCLA's script logo, then the rank).
LOGO_THEN_RANKED_NAME = re.compile(r"^\S.*?\s+(\d{1,2})\s+(\D.*)$")


def _header(row: list[TextBox], word: str) -> TextBox | None:
    return next((b for b in row if b.text.upper().replace(" ", "").startswith(word)), None)


def _week_number(text: str) -> int | None:
    label = " ".join(text.upper().replace("'", "").replace("’", "").replace(".", "").split())
    if label.isdigit():
        # A number past the regular season is the first bowl week, which the game shows by its number.
        number = int(label)
        return number if number <= LAST_REGULAR_SEASON_WEEK else FIRST_BOWL_WEEK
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


def _without_logo(box: TextBox, name_x: float | None, slack: float) -> tuple[str, bool]:
    """The opponent's name from its box, without the rank and any logo text read into it.

    A logo is drawn just left of the name and is sometimes read as part of it ("Uela 16 UCLA"). With a rank
    in between, the name is what follows the rank. Without one, a box that starts well left of where the
    names start (`name_x`) loses its leading words up to that point; that is reported as a guess to check.
    Returns the name and whether words were dropped by position.
    """
    name = " ".join(box.text.split())
    logo_ranked = LOGO_THEN_RANKED_NAME.match(name)
    if logo_ranked:
        return logo_ranked.group(2), False
    ranked = RANKED_NAME.match(name)
    if ranked:
        return ranked.group(2), False
    words = name.split(" ")
    if name_x is None or box.x0 >= name_x - 2 * slack or len(words) < 2:
        return name, False
    per_char = (box.x1 - box.x0) / max(len(name), 1)
    start = box.x0
    while len(words) > 1 and start + 0.5 * per_char * len(words[0]) < name_x - slack:
        start += per_char * (len(words[0]) + 1)
        words = words[1:]
    return " ".join(words), " ".join(words) != name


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

    # Where opponents' names start: the most common left edge of the text right of the logos.
    starts = sorted(round(b.x0) for row in rows if row[0].cy > header_row[0].cy + slack
                    for b in row if opponent_header and opponent_header.x0 - slack <= b.x0 < result_x
                    and b.text.strip().lower() not in {"vs", "at", "vs.", "@"} and len(b.text.strip()) > 2)
    name_x = float(starts[len(starts) // 2]) if starts else None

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
            entry["opponent"], dropped = _without_logo(name_box, name_x, slack)
            conf["opponent"] = round(name_box.confidence, 4)
            if dropped:
                issues.append(Issue(f"{field}.opponent",
                                    f"opponent read as {name!r}; the start was taken for the logo and left out"))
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
