import pytest

from classifiers.screen import ScreenType, classify
from recognition.boxes import TextBox


@pytest.mark.parametrize(
    ("name", "screen"),
    [
        ("sample-01_box-score-1", ScreenType.BOX_SCORE),
        ("sample-01_box-score-2", ScreenType.BOX_SCORE),
        ("sample-01_passing", ScreenType.PASSING),
        ("sample-01_rushing", ScreenType.RUSHING),
        ("sample-01_receiving", ScreenType.RECEIVING),
        ("sample-02_schedule-1", ScreenType.SCHEDULE),
        ("sample-02_schedule-2", ScreenType.SCHEDULE),
        # Season screens look like post-game ones and must not be read as a game's statistics.
        ("sample-02_season-passing", ScreenType.SEASON_PASSING),
        ("sample-02_season-rushing", ScreenType.SEASON_RUSHING),
        ("sample-02_season-receiving", ScreenType.SEASON_RECEIVING),
        ("sample-02_season-defense", ScreenType.SEASON_DEFENSE),
        ("sample-02_national-offense-1", ScreenType.TEAM_OFFENSE),
        ("sample-02_national-offense-2", ScreenType.TEAM_OFFENSE),
        ("sample-02_national-defense", ScreenType.TEAM_DEFENSE),
        ("sample-02_national-turnovers", ScreenType.TEAM_TURNOVERS),
        # All-Americans: POS, NAME, TEAM, YEAR. With a player card open the screen also shows OVR.
        ("sample-09_all-americans-full", ScreenType.ALL_AMERICANS),
        ("sample-09_all-americans-defense", ScreenType.ALL_AMERICANS),
    ],
)
def test_classifies_sample_screens(recorded, name, screen):
    assert classify(recorded(name)) is screen


def test_unrelated_text_is_unknown():
    boxes = [TextBox(0, 0, 50, 20, "Press A to continue", 0.99)]
    assert classify(boxes) is ScreenType.UNKNOWN
