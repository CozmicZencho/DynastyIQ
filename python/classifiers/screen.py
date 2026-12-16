"""Works out which game screen a screenshot shows."""

from __future__ import annotations

from enum import Enum

from parsers import rankings
from recognition.boxes import TextBox


class ScreenType(str, Enum):
    BOX_SCORE = "box_score"
    PASSING = "passing"
    RUSHING = "rushing"
    RECEIVING = "receiving"
    # Post-game player screens the app doesn't record per game yet: recognized so it can say so.
    DEFENSE = "defense"
    KICK_RETURN = "kick_return"
    PUNT_RETURN = "punt_return"
    SCHEDULE = "schedule"
    # Season team tables: every team's row, for the app to pick its own.
    TEAM_OFFENSE = "team_offense"
    TEAM_DEFENSE = "team_defense"
    TEAM_TURNOVERS = "team_turnovers"
    # Season player tables: the coach's team's season totals per player.
    SEASON_PASSING = "season_passing"
    SEASON_RUSHING = "season_rushing"
    SEASON_RECEIVING = "season_receiving"
    SEASON_DEFENSE = "season_defense"
    # A team roster: the roster screen (class, position, overall, NIL and dev trait) or the Rosters
    # screen (any team; class, position and overall, then the ratings), which also shows the
    # team's overall, offense and defense ratings.
    ROSTER = "roster"
    # Top 25 polls: the Media and Coaches poll tables and the End of Season Recap's Top 25 grid.
    POLL = "poll"
    # The College Football Playoff bracket.
    CFP_BRACKET = "cfp_bracket"
    # An All-Americans list: National or a conference, one team (1st, 2nd, Freshman, Preseason...).
    ALL_AMERICANS = "all_americans"
    UNKNOWN = "unknown"


SEASON_PLAYER_TABLES = {ScreenType.SEASON_PASSING, ScreenType.SEASON_RUSHING, ScreenType.SEASON_RECEIVING,
                        ScreenType.SEASON_DEFENSE}
TEAM_TABLES = {ScreenType.TEAM_OFFENSE, ScreenType.TEAM_DEFENSE, ScreenType.TEAM_TURNOVERS}


PLAYER_SCREENS = {"PASSING": ScreenType.PASSING, "RUSHING": ScreenType.RUSHING,
                  "RECEIVING": ScreenType.RECEIVING, "DEFENSE": ScreenType.DEFENSE,
                  "KICK RETURN": ScreenType.KICK_RETURN, "PUNT RETURN": ScreenType.PUNT_RETURN}
NOT_RECORDED_PER_GAME = {ScreenType.DEFENSE, ScreenType.KICK_RETURN, ScreenType.PUNT_RETURN}
# Season player tables add GP (games played) and POS columns, and have a defense table.
SEASON_PLAYER_SCREENS = {"PASSING": ScreenType.SEASON_PASSING, "RUSHING": ScreenType.SEASON_RUSHING,
                         "RECEIVING": ScreenType.SEASON_RECEIVING, "DEFENSE": ScreenType.SEASON_DEFENSE}
# Season team tables: a TEAM column and the category in the header bar.
TEAM_SCREENS = {"OFFENSE": ScreenType.TEAM_OFFENSE, "DEFENSE": ScreenType.TEAM_DEFENSE,
                "TURNOVERS": ScreenType.TEAM_TURNOVERS}

# The first ratings columns of the Rosters screen (any team), right after OVR.
RATING_HEADERS = {"SPD", "ACC", "AGI", "COD", "STR", "AWR"}

# Labels from the post-game team stats screen; a few are enough to recognize it.
BOX_SCORE_MARKERS = {"first downs", "total offense", "total plays", "turnovers", "fumble lost",
                     "interceptions", "total yards", "punts - avg", "penalties - yards"}


def classify(boxes: list[TextBox]) -> ScreenType:
    texts = [b.text.strip() for b in boxes]
    upper = {t.upper() for t in texts}

    # Top 25 screens. The poll table has LW and W-L columns; the grid says "TOP 25 RANKINGS".
    if rankings.is_poll_table(upper):
        return ScreenType.POLL
    if rankings.is_bracket(boxes):
        return ScreenType.CFP_BRACKET
    if rankings.is_top_25_grid(boxes):
        return ScreenType.POLL

    # Schedule: WEEK and OPPONENT columns, and a result or opponent record column.
    if "WEEK" in upper and "OPPONENT" in upper and ({"TIME(ET)/RESULT", "OPP W-L"} & upper):
        return ScreenType.SCHEDULE

    # All-Americans: POS, NAME, TEAM and YEAR columns, and no statistics (an open player card shows OVR).
    if {"POS", "NAME", "TEAM", "YEAR"} <= upper and not ({"GP", "DEV"} & upper):
        return ScreenType.ALL_AMERICANS

    # Roster: YEAR, POS and OVR columns next to NAME, then DEV (the roster screen) or the
    # ratings columns (the Rosters screen, which shows any team).
    headers = {t.replace("▼", "").replace("▲", "").strip() for t in upper}
    if {"NAME", "YEAR", "OVR"} <= headers and ("DEV" in headers or len(RATING_HEADERS & headers) >= 2):
        return ScreenType.ROSTER

    # Season player tables: like the post-game ones, plus POS and GP columns.
    if "NAME" in upper and "POS" in upper and "GP" in upper:
        for word, screen in SEASON_PLAYER_SCREENS.items():
            if word in upper:
                return screen

    # (The screen shown right after a game has a TEAM column too, beside PLAYER.)
    if "TEAM" in upper and "PLAYER" not in upper:
        for word, screen in TEAM_SCREENS.items():
            if word in upper:
                return screen

    # Player stat screens: a "NAME" (or "PLAYER") column header and the category in the header bar.
    if "NAME" in upper or "PLAYER" in upper:
        for word, screen in PLAYER_SCREENS.items():
            if word in upper:
                return screen

    lower = {t.lower() for t in texts}
    has_final = "final" in lower
    if len(lower & BOX_SCORE_MARKERS) >= 2 or (has_final and len(lower & BOX_SCORE_MARKERS) >= 1):
        return ScreenType.BOX_SCORE
    # The scoreboard alone: "Final" beside the quarter numbers.
    if has_final and {"1", "2", "3", "4"} <= upper:
        return ScreenType.BOX_SCORE
    return ScreenType.UNKNOWN
