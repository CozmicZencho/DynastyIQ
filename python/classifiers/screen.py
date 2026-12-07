"""Works out which game screen a screenshot shows."""

from __future__ import annotations

from enum import Enum

from recognition.boxes import TextBox


class ScreenType(str, Enum):
    BOX_SCORE = "box_score"
    PASSING = "passing"
    RUSHING = "rushing"
    RECEIVING = "receiving"
    UNKNOWN = "unknown"


PLAYER_SCREENS = {"PASSING": ScreenType.PASSING, "RUSHING": ScreenType.RUSHING,
                  "RECEIVING": ScreenType.RECEIVING}

# Labels from the post-game team stats screen; a few are enough to recognize it.
BOX_SCORE_MARKERS = {"first downs", "total offense", "total plays", "turnovers", "fumble lost",
                     "interceptions", "total yards", "punts - avg", "penalties - yards"}


def classify(boxes: list[TextBox]) -> ScreenType:
    texts = [b.text.strip() for b in boxes]
    upper = {t.upper() for t in texts}

    # Player stat screens: a "NAME" column header and the category in the header bar.
    if "NAME" in upper:
        for word, screen in PLAYER_SCREENS.items():
            if word in upper:
                return screen

    lower = {t.lower() for t in texts}
    has_final = "final" in lower
    if len(lower & BOX_SCORE_MARKERS) >= 2 or (has_final and len(lower & BOX_SCORE_MARKERS) >= 1):
        return ScreenType.BOX_SCORE
    return ScreenType.UNKNOWN
