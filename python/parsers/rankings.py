"""Parsers for the Top 25 screens: the poll tables, the Top 25 grid, and the playoff bracket.

Poll table (EA Sports Network > Top 25): a header bar with the poll's name
("MEDIA", "COACHES"), column headers RANK, LW, NAME/VOTES, W-L, PTS, LAST WEEK,
THIS WEEK, and one row per team. The rank has a small up or down arrow beside
it, which often hides the number from OCR, so ranks are worked out from the
row's position: the rows are evenly spaced and consecutive, and the ranks that
were read anchor them. A name may carry the first-place votes ("Maryland (65)").
The logo left of the name can be read as stray text ("ATM"). A side panel with
the selected team's card can sit to the right; only the table's columns are
read. The highlighted row is drawn dark on white and reads like the others.

Top 25 grid (End of Season Recap > Final Top 25): three columns of cards, each
"rank, logo, NAME, W-L". It has no poll name; its order is the Media poll's. A
full-window screenshot shows "END OF SEASON RECAP, 2031" above it, which makes it
the final poll of that season.

Playoff bracket (End of Season Recap > CFP Bracket): four columns of team boxes
under FIRST ROUND, QUARTERFINAL, SEMIFINAL and NATIONAL CHAMPIONSHIP. Each box
has the seed (a big number) to its left, the CFP rank in small type in front of
the name ("14UCLA*", where * marks an automatic qualifier), the record below,
and the score to its right. Games are placed in the app's bracket slots by
seed, not by where they are drawn, so any order on screen works.
"""

from __future__ import annotations

import re
import statistics

from parsers.common import LOW_CONFIDENCE, Issue, ParseResult
from recognition.boxes import TextBox, group_rows

POLL_SCREEN = "poll"
BRACKET_SCREEN = "cfp_bracket"

# Poll names in the header bar -> the app's poll.
POLL_NAMES = {"MEDIA": "ap", "AP": "ap", "COACHES": "coaches", "CFP": "cfp", "COLLEGE FOOTBALL PLAYOFF": "cfp"}
RECORD = re.compile(r"^\(?(\d{1,2})\s*[-–]\s*(\d{1,2})\)?$")
WHOLE = re.compile(r"^\d{1,2}$")
POINTS = re.compile(r"^\d{1,3}(?:,\d{3})*$")
VOTES = re.compile(r"^(.*?)\s*\((\d{1,3})\)$")
RECAP = re.compile(r"RECAP,?\s*(\d{4})")
BRACKET_TITLE = re.compile(r"(\d{4})\s*-\s*\d{2}\s+COLLEGE FOOTBALL PLAYOFF")
# A bracket team box: the CFP rank in small type, the name, "*" for an automatic qualifier.
BRACKET_NAME = re.compile(r"^(\d{1,2})?\s*([A-Z][A-Z&.'()\- ]*[A-Z.)])\s*(\*?)$")
ROUND_HEADERS = [("FIRST ROUND", "first_round"), ("QUARTERFINAL", "quarterfinal"), ("SEMIFINAL", "semifinal"),
                 ("NATIONAL CHAMPIONSHIP", "championship")]
ROUNDS = [r for _, r in ROUND_HEADERS]
NOT_TEAMS = {"FIRST ROUND", "QUARTERFINAL", "SEMIFINAL", "NATIONAL CHAMPIONSHIP", "NATIONAL CHAMPIONS", "CFP",
             "AUTOMATIC QUALIFIER"}
# How sure a rank worked out from the row's position is: as sure as the ranks that anchor it,
# but never more than "fairly sure" with a single anchor.
ONE_ANCHOR = 0.95


def _upper(text: str) -> str:
    return " ".join(text.upper().split())


def _digits(text: str) -> int | None:
    """A rank with its arrow read as "-" or "▲" around it: "11-", "3-"."""
    stripped = re.sub(r"[^0-9]", "", text)
    return int(stripped) if stripped and len(stripped) <= 2 else None


def is_poll_table(upper: set[str]) -> bool:
    joined = {t.replace("▲", "").replace("▼", "").strip() for t in upper}
    return "LW" in joined and "W-L" in joined and ("NAME/VOTES" in joined or "PTS" in joined)


def is_top_25_grid(boxes: list[TextBox]) -> bool:
    return any("TOP 25 RANKINGS" in _upper(b.text) for b in boxes) and len(_grid_cards(boxes)) >= 3


def is_bracket(boxes: list[TextBox]) -> bool:
    texts = {_upper(b.text) for b in boxes}
    rounds = sum(1 for header, _ in ROUND_HEADERS if any(t.startswith(header[:8]) for t in texts))
    return rounds >= 2 or any(BRACKET_TITLE.search(t) for t in texts)


# ---------------------------------------------------------------------------------------------
# Poll tables


def _poll_name(boxes: list[TextBox], above: float) -> str | None:
    for b in boxes:
        if b.cy < above and _upper(b.text) in POLL_NAMES:
            return POLL_NAMES[_upper(b.text)]
    return None


def _season(boxes: list[TextBox]) -> tuple[int | None, bool]:
    """The year in "END OF SEASON RECAP, 2031", and whether it was seen."""
    for b in boxes:
        m = RECAP.search(_upper(b.text))
        if m:
            return int(m.group(1)), True
    return None, False


def parse_poll_table(boxes: list[TextBox]) -> ParseResult:
    rows = group_rows(boxes)
    header_i = next((i for i, row in enumerate(rows)
                     if {"LW", "W-L"} <= {_upper(b.text) for b in row}), None)
    if header_i is None:
        return ParseResult(POLL_SCREEN, {"layout": "table", "poll": None, "entries": []},
                           [Issue("entries", "the poll's column headers were not found", "missing")])
    header = rows[header_i]

    def col(*names: str) -> TextBox | None:
        return next((b for b in header if _upper(b.text).replace("▲", "").replace("▼", "").strip() in names), None)

    lw, name_h, wl, pts, last = col("LW"), col("NAME/VOTES", "NAME"), col("W-L"), col("PTS"), col("LAST WEEK")
    # Only the table's columns are read: a side panel to the right, or the results columns, are not.
    right_edge = last.x0 - 10 if last else (pts.x1 + 60 if pts else wl.x1 + 60)
    rank_right = (lw.x0 - 5) if lw else header[0].x1 + 20
    name_left = (lw.x1 + 5) if lw else rank_right

    issues: list[Issue] = []
    read: list[dict] = []
    for row in rows[header_i + 1:]:
        row = [b for b in row if b.x0 < right_edge]
        record = next((b for b in row if b.x0 >= wl.x0 - 20 and RECORD.match(b.text.strip())), None)
        if record is None:
            continue
        rank_box = next((b for b in row if b.x1 <= rank_right + 5 and _digits(b.text) is not None), None)
        lw_box = next((b for b in row if lw and lw.x0 - 15 <= b.cx <= lw.x1 + 15 and b is not rank_box
                       and (_digits(b.text) is not None or _upper(b.text) == "NR")), None)
        names = [b for b in row if name_left <= b.x0 and b.x1 <= wl.x0 + 5 and b is not lw_box]
        pts_box = next((b for b in row if pts and b.x0 >= pts.x0 - 20 and POINTS.match(b.text.strip())), None)
        read.append({"cy": record.cy, "rank_box": rank_box, "lw_box": lw_box, "names": names,
                     "record": record, "points": pts_box})

    _place_names(read)
    entries, confidence = [], []
    ranks = _ranks_by_position(read, issues)
    for item, (rank, rank_conf) in zip(read, ranks):
        name_text = " ".join(b.text for b in item["names"]).strip()
        votes = None
        m = VOTES.match(name_text)
        if m:
            name_text, votes = m.group(1).strip(), int(m.group(2))
        entry = {"rank": rank, "name": name_text or None, "first_place_votes": votes,
                 "points": int(item["points"].text.replace(",", "")) if item["points"] else None,
                 "last_week": None, "record": "-".join(RECORD.match(item["record"].text.strip()).groups())}
        conf = {"rank": rank_conf,
                "name": min((b.confidence for b in item["names"]), default=None),
                "points": item["points"].confidence if item["points"] else None}
        if item["lw_box"] is not None and _upper(item["lw_box"].text) != "NR":
            entry["last_week"] = _digits(item["lw_box"].text)
        label = f"rank {rank}" if rank else f"row {len(entries) + 1}"
        key = f"rank.{rank}" if rank else f"row.{len(entries) + 1}"
        if not entry["name"]:
            issues.append(Issue(f"{key}.name", f"{label}: the team's name was not read", "missing"))
        elif conf["name"] is not None and conf["name"] < LOW_CONFIDENCE:
            issues.append(Issue(f"{key}.name", f"{label}: check the team's name"))
        if entry["points"] is None:
            issues.append(Issue(f"{key}.points", f"{label}: the points were not read", "missing"))
        elif conf["points"] < LOW_CONFIDENCE:
            issues.append(Issue(f"{key}.points", f"{label}: check the points"))
        entries.append(entry)
        confidence.append(conf)
    _check_points(entries, issues)

    poll = _poll_name(boxes, header[0].cy)
    year, recap = _season(boxes)
    data = {"layout": "table", "poll": poll, "final": True if recap else None, "season": year, "entries": entries}
    return ParseResult(POLL_SCREEN, data, issues, {"entries": confidence})


def _place_names(read: list[dict]) -> None:
    """Drops the logo's stray text: the name column starts where most rows' last name box starts."""
    lefts = [item["names"][-1].x0 for item in read if item["names"]]
    if not lefts:
        return
    column = statistics.median(lefts)
    for item in read:
        item["names"] = [b for b in item["names"] if b.x0 >= column - 15]


def _ranks_by_position(read: list[dict], issues: list[Issue]) -> list[tuple[int | None, float | None]]:
    """Each row's rank: its position in the evenly spaced rows, anchored by the ranks that were read."""
    if not read:
        return []
    gaps = [b["cy"] - a["cy"] for a, b in zip(read, read[1:])]
    pitch = statistics.median(gaps) if gaps else 1.0
    positions = [round((item["cy"] - read[0]["cy"]) / pitch) if pitch else i for i, item in enumerate(read)]
    anchors = []
    for pos, item in zip(positions, read):
        box = item["rank_box"]
        if box is not None:
            value = _digits(box.text)
            if value is not None and 1 <= value <= 25:
                anchors.append((value - pos, box.confidence))
    if not anchors:
        issues.append(Issue("entries", "the ranks were not read; check each team's rank", "missing"))
        return [(None, None)] * len(read)
    offsets = [o for o, _ in anchors]
    offset = max(set(offsets), key=offsets.count)
    agreeing = [c for o, c in anchors if o == offset]
    if len(agreeing) < len(anchors):
        issues.append(Issue("entries", "some ranks read don't follow the rows' order; check the ranks"))
        sure = min(agreeing)
    else:
        # Several ranks that agree settle every row's rank, however unclear each one was.
        sure = max(agreeing) if len(agreeing) > 1 else min(ONE_ANCHOR, agreeing[0])
    out = []
    for pos in positions:
        rank = pos + offset
        out.append((rank, sure) if 1 <= rank <= 25 else (None, None))
    return out


def _check_points(entries: list[dict], issues: list[Issue]) -> None:
    """Points never go up down the table; first-place votes appear only near the top."""
    last = None
    for i, entry in enumerate(entries):
        if entry["points"] is None:
            continue
        if last is not None and entry["points"] > last:
            issues.append(Issue(f"rank.{entry['rank']}.points",
                                f"rank {entry['rank']}: has more points than the team above; check the points"))
        last = entry["points"]


# ---------------------------------------------------------------------------------------------
# The Top 25 grid


def _grid_cards(boxes: list[TextBox]) -> list[list[TextBox]]:
    """Each card's boxes: a rank number, then text, then a W-L record, on one row."""
    cards = []
    for row in group_rows(boxes):
        current: list[TextBox] | None = None
        for b in row:
            text = b.text.strip()
            if WHOLE.match(text) and 1 <= int(text) <= 25 and (current is None or _card_done(current)):
                current = [b]
                cards.append(current)
            elif current is not None:
                current.append(b)
    return [c for c in cards if _card_done(c) and len(c) >= 3]


def _card_done(card: list[TextBox]) -> bool:
    return bool(card) and RECORD.match(card[-1].text.strip()) is not None


def parse_top_25_grid(boxes: list[TextBox]) -> ParseResult:
    cards = sorted(_grid_cards(boxes), key=lambda c: int(c[0].text))
    issues: list[Issue] = []
    # The name column of each column of cards: where most cards' last text box starts.
    columns: list[list[list[TextBox]]] = []
    for card in sorted(cards, key=lambda c: c[0].x0):
        if columns and abs(columns[-1][0][0].x0 - card[0].x0) < 60:
            columns[-1].append(card)
        else:
            columns.append([card])
    entries, confidence = [], []
    by_rank: dict[int, tuple[dict, dict]] = {}
    for column in columns:
        name_x = statistics.median(c[-2].x0 for c in column)
        for card in column:
            rank_box, record = card[0], card[-1]
            names = [b for b in card[1:-1] if b.x0 >= name_x - 15]
            name = " ".join(b.text for b in names).strip() or None
            rank = int(rank_box.text)
            entry = {"rank": rank, "name": name, "first_place_votes": None, "points": None, "last_week": None,
                     "record": "-".join(RECORD.match(record.text.strip()).groups())}
            conf = {"rank": rank_box.confidence, "name": min((b.confidence for b in names), default=None)}
            if rank in by_rank:
                issues.append(Issue("entries", f"rank {rank} was read twice; check the ranks"))
                continue
            by_rank[rank] = (entry, conf)
    for rank in sorted(by_rank):
        entry, conf = by_rank[rank]
        i = len(entries)
        if entry["name"] is None:
            issues.append(Issue(f"rank.{rank}.name", f"rank {rank}: the team's name was not read", "missing"))
        elif conf["name"] < LOW_CONFIDENCE:
            issues.append(Issue(f"rank.{rank}.name", f"rank {rank}: check the team's name"))
        if conf["rank"] < LOW_CONFIDENCE:
            issues.append(Issue(f"rank.{rank}.rank", f"rank {rank}: check the rank"))
        entries.append(entry)
        confidence.append(conf)
    year, recap = _season(boxes)
    data = {"layout": "grid", "poll": None, "final": True if recap else None, "season": year, "entries": entries}
    return ParseResult(POLL_SCREEN, data, issues, {"entries": confidence})


# ---------------------------------------------------------------------------------------------
# Merging screenshots of the same poll


def merge_polls(parts: list[ParseResult]) -> list[dict]:
    """Joins scrolled screenshots of one poll by rank. Polls are told apart by name and layout."""
    groups: dict[tuple, list[ParseResult]] = {}
    for part in parts:
        key = (part.data.get("poll"), part.data.get("layout"))
        groups.setdefault(key, []).append(part)
    merged = []
    for (poll, layout), group in groups.items():
        issues = [i for p in group for i in p.issues]
        entries: dict[int, tuple[dict, dict]] = {}
        unranked: list[tuple[dict, dict]] = []
        for part in group:
            for entry, conf in zip(part.data["entries"], part.confidence.get("entries", [])):
                rank = entry["rank"]
                if rank is None:
                    unranked.append((entry, conf))
                elif rank in entries:
                    if entries[rank][0]["name"] != entry["name"] and entry["name"]:
                        issues.append(Issue("entries", f"rank {rank} shows {entries[rank][0]['name']} in one "
                                                       f"screenshot and {entry['name']} in another"))
                    # Keep the surer reading of a row seen twice.
                    if (conf.get("name") or 0) > (entries[rank][1].get("name") or 0):
                        entries[rank] = (entry, conf)
                else:
                    entries[rank] = (entry, conf)
        ordered = [entries[r] for r in sorted(entries)] + unranked
        finals = {p.data.get("final") for p in group} - {None}
        seasons = {p.data.get("season") for p in group} - {None}
        merged.append({
            "poll": poll, "layout": layout, "final": True if finals else None,
            "season": seasons.pop() if len(seasons) == 1 else None,
            "entries": [e for e, _ in ordered], "confidence": {"entries": [c for _, c in ordered]},
            "issues": [i.to_json() for i in _unique(issues)],
        })
    return merged


def _unique(issues: list[Issue]) -> list[Issue]:
    """A row seen in two screenshots can bring the same note twice."""
    out, seen = [], set()
    for issue in issues:
        if (issue.field, issue.message) not in seen:
            seen.add((issue.field, issue.message))
            out.append(issue)
    return out


# ---------------------------------------------------------------------------------------------
# The playoff bracket

# Seeds 1-4 sit out the first round; each first-round game is seed s against 17 - s.
FIRST_ROUND_SLOT = {8: 1, 9: 1, 5: 2, 12: 2, 6: 3, 11: 3, 7: 4, 10: 4}
BYE_SLOT = {1: 1, 4: 2, 3: 3, 2: 4}


def _quarterfinal_slot(seed: int) -> int:
    return BYE_SLOT.get(seed) or FIRST_ROUND_SLOT[seed]


def _slot(round_name: str, seed: int) -> int | None:
    """The slot of the game a seed plays in that round (see `models/playoff.rs`)."""
    if not 1 <= seed <= 12:
        return None
    if round_name == "first_round":
        return FIRST_ROUND_SLOT.get(seed)
    quarter = _quarterfinal_slot(seed)
    return {"quarterfinal": quarter, "semifinal": (quarter + 1) // 2, "championship": 1}[round_name]


def parse_bracket(boxes: list[TextBox]) -> ParseResult:
    issues: list[Issue] = []
    texts = [(b, _upper(b.text)) for b in boxes]
    records = [b for b, t in texts if t.startswith("(") and RECORD.match(t)]
    ints = [b for b, t in texts if WHOLE.match(t) or re.fullmatch(r"\d{1,3}", t)]
    headers = {}
    for b, t in texts:
        for header, round_name in ROUND_HEADERS:
            # OCR can add accents ("QUARTERFÍÑAL"); the first letters are enough.
            if t.startswith(header[:8]) and (header != "NATIONAL CHAMPIONSHIP" or "CHAMPIONSHIP" in t):
                headers[round_name] = b
    title = next((BRACKET_TITLE.search(t) for _, t in texts if BRACKET_TITLE.search(t)), None)
    banner = _champion_banner(texts)

    # Team boxes: a name with its record just below it.
    teams = []
    for b, t in texts:
        m = BRACKET_NAME.match(t)
        if not m or m.group(2).strip() in NOT_TEAMS or t == banner_text(banner):
            continue
        below = next((r for r in records if 0 <= r.y0 - b.y0 <= 2.2 * b.height and b.x0 - 15 <= r.x0 <= b.x0 + 45),
                     None)
        if below is None:
            continue
        teams.append({"box": b, "record": below, "name": m.group(2).strip(),
                      "rank": int(m.group(1)) if m.group(1) else None, "automatic": bool(m.group(3))})

    columns = _bracket_columns(teams, headers, issues)
    for round_name, column in columns.items():
        right = max(t["box"].x1 for t in column) + 90
        for team in column:
            top, bottom = team["box"].y0 - 8, team["record"].y1 + 8
            seed = [b for b in ints if b.x1 <= team["box"].x0 and team["box"].x0 - b.x1 < 200
                    and top <= b.cy <= bottom and int(b.text) <= 12]
            team["seed_box"] = max(seed, key=lambda b: b.x1) if seed else None
            score = [b for b in ints if b.x0 >= team["box"].x1 and b.x0 <= right and top <= b.cy <= bottom]
            team["score_box"] = min(score, key=lambda b: b.x0) if score else None

    # The same school carries its seed, rank and mark into every round; fill each from the others.
    by_name: dict[str, dict] = {}
    for column in columns.values():
        for team in column:
            known = by_name.setdefault(team["name"], {"seed": None, "rank": None, "automatic": False,
                                                       "confidence": {}})
            if team["seed_box"] is not None:
                seed = int(team["seed_box"].text)
                if known["seed"] not in (None, seed):
                    issues.append(Issue(f"seeds.{team['name']}",
                                        f"{team['name']} shows seeds {known['seed']} and {seed}"))
                if known["seed"] is None or team["seed_box"].confidence > known["confidence"].get("seed", 0):
                    known["seed"] = seed
                    known["confidence"]["seed"] = team["seed_box"].confidence
            if team["rank"] is not None:
                known["rank"] = known["rank"] or team["rank"]
                known["confidence"]["rank"] = max(known["confidence"].get("rank", 0), team["box"].confidence)
            known["automatic"] = known["automatic"] or team["automatic"]
            known["confidence"]["name"] = max(known["confidence"].get("name", 0), team["box"].confidence)

    _seed_by_elimination(by_name, columns)
    seeds, seed_conf = [], []
    for name, known in sorted(by_name.items(), key=lambda kv: kv[1]["seed"] or 99):
        if known["seed"] is None:
            issues.append(Issue(f"seeds.{name}", f"{name}: the seed was not read", "missing"))
            continue
        if known["confidence"].get("seed", 1) < LOW_CONFIDENCE:
            issues.append(Issue(f"seeds.{name}", f"{name}: check the seed ({known['seed']})"))
        seeds.append({"seed": known["seed"], "name": name, "rank": known["rank"], "automatic": known["automatic"]})
        seed_conf.append(known["confidence"])
    seen_seeds = [s["seed"] for s in seeds]
    for seed in set(seen_seeds):
        if seen_seeds.count(seed) > 1:
            issues.append(Issue("seeds", f"seed {seed} was read for more than one team"))
    for seed in range(1, 13):
        if seed not in seen_seeds and columns:
            issues.append(Issue("seeds", f"seed {seed} was not found", "missing"))
    seed_of = {s["name"]: s["seed"] for s in seeds}

    games, game_conf = _bracket_games(columns, seed_of, issues)
    champion = banner
    final = next((g for g in games if g["round"] == "championship"), None)
    if final and final["winner_seed"] is not None and champion:
        winner = next((s["name"] for s in seeds if s["seed"] == final["winner_seed"]), None)
        if winner and winner != champion:
            issues.append(Issue("champion",
                                f"the banner names {champion} champion, but the final's score says {winner}"))
    data = {"season": int(title.group(1)) if title else None, "seeds": seeds, "games": games, "champion": champion}
    return ParseResult(BRACKET_SCREEN, data, issues, {"seeds": seed_conf, "games": game_conf})


def _seed_by_elimination(by_name: dict[str, dict], columns: dict[str, list[dict]]) -> None:
    """The big seed number is sometimes missed (a thin "1"). When every other seed was read, the one team
    without a seed has the one seed left, if it fits where the team is drawn (seeds 1-4 skip the first round)."""
    unseeded = [name for name, known in by_name.items() if known["seed"] is None]
    missing = sorted(set(range(1, 13)) - {k["seed"] for k in by_name.values()})
    if len(unseeded) != 1 or len(missing) != 1 or len(by_name) != 12:
        return
    name, seed = unseeded[0], missing[0]
    in_first_round = any(t["name"] == name for t in columns.get("first_round", []))
    if in_first_round != (seed > 4):
        return
    by_name[name]["seed"] = seed
    by_name[name]["confidence"]["seed"] = ONE_ANCHOR


def banner_text(banner: str | None) -> str | None:
    return f"{banner}*" if banner else None


def _champion_banner(texts: list[tuple[TextBox, str]]) -> str | None:
    """The school named above "NATIONAL CHAMPIONS" on the champion's banner."""
    label = next((b for b, t in texts if t == "NATIONAL CHAMPIONS"), None)
    if label is None:
        return None
    above = [(b, t) for b, t in texts if b.y1 <= label.y0 + 2 and label.y0 - b.y1 < 4 * label.height
             and abs(b.cx - label.cx) < 2 * (label.x1 - label.x0) and BRACKET_NAME.match(t)
             and not t.isdigit()]
    names = [BRACKET_NAME.match(t).group(2).strip() for b, t in above
             if BRACKET_NAME.match(t).group(2).strip() not in NOT_TEAMS and len(t) > 2]
    return names[-1] if names else None


def _bracket_columns(teams: list[dict], headers: dict, issues: list[Issue]) -> dict[str, list[dict]]:
    """Teams by round. The round headers place each column; without them, four columns are taken in order."""
    clusters: list[list[dict]] = []
    for team in sorted(teams, key=lambda t: t["box"].x0):
        if clusters and team["box"].x0 - clusters[-1][-1]["box"].x0 < 120:
            clusters[-1].append(team)
        else:
            clusters.append([team])
    columns: dict[str, list[dict]] = {}
    if headers:
        for cluster in clusters:
            x = min(t["box"].x0 for t in cluster)
            candidates = [(h.x0, r) for r, h in headers.items() if h.x0 <= x + 40]
            if not candidates:
                issues.append(Issue("games", "a column of the bracket has no round heading; it was skipped"))
                continue
            columns[max(candidates)[1]] = sorted(cluster, key=lambda t: t["box"].cy)
    elif len(clusters) == 4:
        for round_name, cluster in zip(ROUNDS, clusters):
            columns[round_name] = sorted(cluster, key=lambda t: t["box"].cy)
    elif clusters:
        issues.append(Issue("games", "the bracket's round headings were not found; include the whole bracket"))
    return columns


def _bracket_games(columns: dict[str, list[dict]], seed_of: dict[str, int], issues: list[Issue]):
    games, conf = [], []
    for round_name in ROUNDS:
        slots: dict[int, list[dict]] = {}
        for team in columns.get(round_name, []):
            seed = seed_of.get(team["name"])
            slot = _slot(round_name, seed) if seed else None
            if slot is None:
                continue
            slots.setdefault(slot, []).append(team)
        for slot in sorted(slots):
            sides = slots[slot]
            if len(sides) != 2:
                issues.append(Issue(f"games.{round_name}.{slot}",
                                    f"{_round_label(round_name)} game {slot}: only one team was read", "missing"))
                continue
            sides.sort(key=lambda t: seed_of[t["name"]])
            scores = [int(t["score_box"].text) if t["score_box"] else None for t in sides]
            winner = _winner(round_name, sides, scores, columns, seed_of)
            if None in scores:
                issues.append(Issue(f"games.{round_name}.{slot}",
                                    f"{_round_label(round_name)} game {slot}: a score was not read", "missing"))
            elif scores[0] == scores[1]:
                issues.append(Issue(f"games.{round_name}.{slot}",
                                    f"{_round_label(round_name)} game {slot}: the scores are tied; check them"))
            elif winner is not None and seed_of[sides[scores.index(max(scores))]["name"]] != winner:
                issues.append(Issue(f"games.{round_name}.{slot}",
                                    f"{_round_label(round_name)} game {slot}: the score's winner is not the team "
                                    "that moved on; check the scores"))
            games.append({"round": round_name, "slot": slot,
                          "teams": [{"seed": seed_of[t["name"]], "score": s} for t, s in zip(sides, scores)],
                          "winner_seed": winner})
            conf.append({"scores": [t["score_box"].confidence if t["score_box"] else None for t in sides]})
    return games, conf


def _winner(round_name, sides, scores, columns, seed_of) -> int | None:
    """The team that moved on to the next round, or else the higher score."""
    i = ROUNDS.index(round_name)
    if i + 1 < len(ROUNDS) and columns.get(ROUNDS[i + 1]):
        later = {seed_of.get(t["name"]) for t in columns[ROUNDS[i + 1]]}
        moved = [seed_of[t["name"]] for t in sides if seed_of[t["name"]] in later]
        if len(moved) == 1:
            return moved[0]
    if None not in scores and scores[0] != scores[1]:
        return seed_of[sides[scores.index(max(scores))]["name"]]
    return None


def _round_label(round_name: str) -> str:
    return {"first_round": "first round", "quarterfinal": "quarterfinal", "semifinal": "semifinal",
            "championship": "national championship"}[round_name]
