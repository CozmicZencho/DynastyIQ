import json

import pytest

from classifiers.screen import ScreenType, classify
from main import recognize
from parsers.common import REVIEW_CONFIDENCE
from parsers.roster import dev_icon, parse_roster
from recognition.boxes import TextBox

from .conftest import FIXTURES, load_recorded

NAMES = [f"sample-03_roster-{n}" for n in range(1, 5)]


@pytest.fixture(scope="session")
def roster_expected() -> dict:
    return json.loads((FIXTURES / "expected" / "sample-03.json").read_text())


def recorded_measure(name: str):
    """The dev trait icon measurements recorded with the OCR output (tools/capture_ocr.py)."""
    data = json.loads((FIXTURES / "ocr" / f"{name}.json").read_text())
    icons = {tuple(item[:4]): item[4] for item in data["icons"]}
    return lambda rect: icons[tuple(rect)]


def rows(result) -> list[list]:
    return [[p["name"], p["year"], p["redshirted"], p["position"], p["overall"], p["nil"], p["dev_trait"]]
            for p in result.data["players"]]


@pytest.mark.parametrize("name", NAMES)
def test_each_roster_screenshot_is_classified_and_read(name, roster_expected):
    boxes = load_recorded(name)
    assert classify(boxes) is ScreenType.ROSTER
    result = parse_roster(boxes, recorded_measure(name))
    assert result.data["team"] == roster_expected["team"]
    assert rows(result) == roster_expected["screens"][name]
    # Nobody is redshirting this season, and the player card and controller hints aren't rows.
    assert not any(p["redshirting"] for p in result.data["players"])


def test_a_letter_read_as_a_digit_is_put_back_and_marked():
    result = parse_roster(load_recorded("sample-03_roster-4"), recorded_measure("sample-03_roster-4"))
    names = [p["name"] for p in result.data["players"]]
    assert "J.Oluwatimi" in names  # OCR read "J.0luwatimi"
    index = names.index("J.Oluwatimi")
    assert result.confidence["players"][index]["name"] < REVIEW_CONFIDENCE


def test_without_the_image_the_dev_trait_is_left_out():
    result = parse_roster(load_recorded("sample-03_roster-1"))
    assert all(p["dev_trait"] is None for p in result.data["players"])
    assert {i.field for i in result.issues if i.field.endswith("dev_trait")} == set()
    # Only the dev trait is missing; nothing else changes.
    assert [p["overall"] for p in result.data["players"]][:2] == [86, 85]


def test_dev_icons_by_shape_and_colour():
    assert dev_icon({"aspect": 0.75, "orange": 0.0, "gold": 0.0, "colour": 0.0}) == "plain"
    # Measured on the game's own dev trait legend: the crown and sparks make about 5% of Elite gold.
    assert dev_icon({"aspect": 1.172, "orange": 0.008, "gold": 0.054, "colour": 0.009}) == "gold"
    assert dev_icon({"aspect": 1.24, "orange": 0.0, "gold": 0.02, "colour": 0.0}) is None
    assert dev_icon({"aspect": 1.24, "orange": 0.0, "colour": 0.0}) == "flex"
    assert dev_icon({"aspect": 1.25, "orange": 0.08, "colour": 0.0}) == "streaks"
    # In between, or another colour (an icon not seen yet): not recognized.
    assert dev_icon({"aspect": 1.02, "orange": 0.0, "colour": 0.0}) is None
    assert dev_icon({"aspect": 1.25, "orange": 0.02, "colour": 0.0}) is None
    assert dev_icon({"aspect": 1.25, "orange": 0.0, "colour": 0.3}) is None
    assert dev_icon(None) is None


def test_an_unrecognized_icon_is_flagged():
    result = parse_roster(load_recorded("sample-03_roster-1"), lambda rect: None)
    assert all(p["dev_trait"] is None for p in result.data["players"])
    assert sum(i.field.endswith(".dev_trait") for i in result.issues) == 9


def test_a_mark_in_the_rs_column_means_redshirting():
    def box(x, y, text):
        return TextBox(x, y, x + 40, y + 28, text, 0.99)

    boxes = [box(27, 250, "RS"), box(104, 250, "NAME"), box(326, 250, "YEAR"), box(446, 250, "POS"),
             box(533, 250, "OVR"), box(633, 250, "NIL"), box(738, 250, "DEV"), box(838, 250, "SPD"),
             box(30, 306, "RS"), box(103, 306, "A.Smith"), box(327, 306, "FR"), box(447, 306, "QB"),
             box(548, 306, "70"), box(650, 306, "0"), box(838, 306, "80"),
             box(103, 362, "B.Jones"), box(327, 362, "SO(RS)"), box(447, 362, "CB"), box(548, 362, "68"),
             box(617, 362, "回"), box(650, 362, "1,200"), box(838, 362, "88")]
    result = parse_roster(boxes)
    smith, jones = result.data["players"]
    assert (smith["redshirting"], smith["year"], smith["redshirted"]) == (True, "FR", False)
    assert (jones["redshirting"], jones["year"], jones["redshirted"]) == (False, "SO", True)
    # The NIL diamond is skipped; ratings (SPD) aren't read.
    assert (jones["overall"], jones["nil"]) == (68, 1200)
    assert "speed" not in jones


def test_recognize_reads_a_roster_with_its_icons(roster_expected):
    def read(path):
        return load_recorded(path.stem), recorded_measure(path.stem)

    output = recognize([FIXTURES / "screenshots" / f"{n}.png" for n in NAMES], read=read)
    assert [s["screen_type"] for s in output["screens"]] == ["roster"] * 4
    assert output["screens"][0]["data"]["players"][0]["dev_trait"] == "impact"
    assert output["screens"][0]["summary"]["values"] > 0


def test_a_cropped_screenshot_with_dev_last_and_redshirting_players():
    expected = json.loads((FIXTURES / "expected" / "sample-05.json").read_text())
    name = "sample-05_roster-cropped"
    boxes = load_recorded(name)
    assert classify(boxes) is ScreenType.ROSTER
    result = parse_roster(boxes, recorded_measure(name))
    assert result.data["team"] == expected["team"]
    assert [[p["name"], p["redshirting"], p["year"], p["redshirted"], p["position"], p["overall"], p["nil"],
             p["dev_trait"]] for p in result.data["players"]] == expected["players"]


def test_a_reader_bug_on_one_screenshot_does_not_lose_the_others(monkeypatch):
    import main

    def broken(boxes, measure=None):
        raise AttributeError("bug")

    monkeypatch.setattr(main, "parse_roster", broken)
    output = recognize([FIXTURES / "screenshots" / f"{n}.png" for n in ("sample-03_roster-1", "sample-01_passing")],
                       read=lambda path: load_recorded(path.stem))
    assert "could not be read" in output["screens"][0]["error"]
    assert output["screens"][1]["screen_type"] == "passing"


@pytest.mark.parametrize("name", ["sample-06_roster-1", "sample-06_roster-2"])
def test_elite_icons_and_screenshots_that_end_at_dev(name):
    expected = json.loads((FIXTURES / "expected" / "sample-06.json").read_text())
    result = parse_roster(load_recorded(name), recorded_measure(name))
    assert result.data["team"] == expected["team"]
    assert [[p["name"], p["redshirting"], p["year"], p["redshirted"], p["position"], p["overall"], p["nil"],
             p["dev_trait"]] for p in result.data["players"]] == expected["screens"][name]
