"""Consistency checks across recognized statistics.

Checks compare values that the game shows separately but that must agree,
such as total yards and its parts. A failed check means "please review":
it may be a misread value, or the game's own screens may disagree (they
sometimes do), so checks never block an import.
"""

from __future__ import annotations

from parsers.common import Issue

SIDES = ("left", "right")


def _close(a: float, b: float, tolerance: float) -> bool:
    return abs(a - b) <= tolerance


def check_box_score(box: dict) -> list[Issue]:
    stats, teams = box["stats"], box["teams"]
    issues: list[Issue] = []

    def get(name: str, i: int):
        pair = stats.get(name)
        return pair[i] if pair else None

    for i, side in enumerate(SIDES):
        team = teams[i].get("name") or side

        def check(fields: list[str], ok, message: str):
            values = [get(f, i) for f in fields]
            if None in values:
                return
            if not ok(*values):
                issues.append(Issue(f"{fields[0]}[{side}]", f"{team}: {message.format(*values)}"))

        check(["score"], lambda s: teams[i].get("final") in (None, s),
              "box score shows {0} points but the scoreboard shows " + str(teams[i].get("final")))
        check(["total_offense", "rush_yards", "passing_yards"], lambda t, r, p: t == r + p,
              "total offense {0} is not rushing {1} + passing {2}")
        check(["total_yards", "total_offense", "punt_return_yards", "kick_return_yards"],
              lambda t, o, pr, kr: t == o + pr + kr,
              "total yards {0} is not offense {1} + punt returns {2} + kick returns {3}")
        check(["total_plays", "rush_attempts", "pass_attempts"], lambda t, r, p: t == r + p,
              "total plays {0} is not rushes {1} + pass attempts {2}")
        check(["yards_per_play", "total_offense", "total_plays"],
              lambda y, o, p: p == 0 or _close(y, o / p, 0.051),
              "yards per play {0} does not match {1} yards on {2} plays")
        check(["yards_per_rush", "rush_yards", "rush_attempts"],
              lambda y, r, a: a == 0 or _close(y, r / a, 0.051),
              "yards per rush {0} does not match {1} yards on {2} rushes")
        check(["yards_per_pass", "passing_yards", "pass_attempts"],
              lambda y, p, a: a == 0 or _close(y, p / a, 0.051),
              "yards per pass {0} does not match {1} yards on {2} attempts")
        check(["turnovers", "fumbles_lost", "interceptions_thrown"], lambda t, f, n: t == f + n,
              "turnovers {0} is not fumbles lost {1} + interceptions {2}")
        check(["completions", "pass_attempts"], lambda c, a: c <= a,
              "{0} completions is more than {1} attempts")
    return issues


def _team_index(box: dict, team_name: str | None) -> int | None:
    if not team_name:
        return None
    wanted = team_name.strip().upper()
    for i, team in enumerate(box["teams"]):
        if wanted in {str(team.get("name") or "").upper(), str(team.get("short_name") or "").upper()}:
            return i
    return None


def check_players_against_box(box: dict, category: str, table: dict) -> list[Issue]:
    """Compares a team's player totals with its box score line."""
    i = _team_index(box, table.get("team"))
    if i is None:
        return [Issue(category, f"team {table.get('team')!r} is not one of the box score teams")]
    side = SIDES[i]
    stats = box["stats"]
    players = table["players"]
    issues: list[Issue] = []

    def total(field: str) -> int | None:
        values = [p.get(field) for p in players]
        return None if None in values else sum(values)

    comparisons = {
        "passing": [("yards", "passing_yards", "passing yards"), ("tds", "pass_tds", "passing touchdowns"),
                    ("completions", "completions", "completions"), ("attempts", "pass_attempts", "pass attempts"),
                    ("interceptions", "interceptions_thrown", "interceptions")],
        "rushing": [("yards", "rush_yards", "rushing yards"), ("tds", "rush_tds", "rushing touchdowns"),
                    ("carries", "rush_attempts", "rushes")],
        "receiving": [("yards", "passing_yards", "receiving yards (vs. passing yards)"),
                      ("receptions", "completions", "receptions (vs. completions)"),
                      ("tds", "pass_tds", "receiving touchdowns (vs. passing touchdowns)")],
    }[category]

    for player_field, box_field, label in comparisons:
        player_total = total(player_field)
        box_value = (stats.get(box_field) or [None, None])[i]
        if player_total is None or box_value is None or player_total == box_value:
            continue
        hint = " The screenshot may not show every player." if player_total < box_value else ""
        issues.append(Issue(f"{category}.{player_field}[{side}]",
                            f"players' {label} add up to {player_total}, the box score shows {box_value}.{hint}"))
    return issues
