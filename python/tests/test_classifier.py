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
    ],
)
def test_classifies_sample_screens(recorded, name, screen):
    assert classify(recorded(name)) is screen


def test_unrelated_text_is_unknown():
    boxes = [TextBox(0, 0, 50, 20, "Press A to continue", 0.99)]
    assert classify(boxes) is ScreenType.UNKNOWN
