import json

import pytest

from classifiers.screen import ScreenType, classify
from main import recognize
from parsers.all_americans import _team_label, parse_all_americans
from parsers.common import LOW_CONFIDENCE, REVIEW_CONFIDENCE
from recognition.boxes import TextBox

from .conftest import FIXTURES, load_recorded

EXPECTED = json.loads((FIXTURES / "expected" / "sample-09.json").read_text())


def rows(result) -> list[list]:
    return [[p["position"], p["name"], p["school"], p["rank"], p["year"], p["redshirted"]]
            for p in result.data["players"]]


@pytest.mark.parametrize("name", sorted(EXPECTED["screens"]))
def test_each_all_americans_screenshot_is_classified_and_read(name):
    boxes = load_recorded(name)
    assert classify(boxes) is ScreenType.ALL_AMERICANS
    result = parse_all_americans(boxes)
    expected = EXPECTED["screens"][name]
    assert (result.data["scope"], result.data["team"]) == (expected["scope"], expected["team"])
    assert rows(result) == expected["players"]


def test_the_player_card_and_controller_hints_are_not_rows():
    # A full-window screenshot with a player card open (it shows "95 OVR" and "FR (RS)").
    result = parse_all_americans(load_recorded("sample-09_all-americans-full"))
    assert len(result.data["players"]) == 12
    assert result.data["faded_rows"] == 0
    assert not [i for i in result.issues if i.field in ("rows", "players", "scope", "team")]


def test_a_faded_row_is_reported_not_guessed():
    result = parse_all_americans(load_recorded("sample-09_all-americans-faded"))
    assert result.data["faded_rows"] == 1
    assert result.data["players"][0]["name"] == "JaMichael Savage"
    assert any(i.field == "rows" and "faded" in i.message for i in result.issues)


def test_a_logo_read_into_the_school_name_is_cut_off_and_marked():
    result = parse_all_americans(load_recorded("sample-09_all-americans-defense"))
    index = [p["name"] for p in result.data["players"]].index("Sean Akbar")
    # OCR read the Pitt logo and the name as one box: "Pt Pittsburgh".
    assert result.data["players"][index]["school"] == "Pittsburgh"
    assert result.confidence["players"][index]["school"] < REVIEW_CONFIDENCE


def test_so_read_as_sd_is_put_back_and_marked():
    result = parse_all_americans(load_recorded("sample-09_all-americans-full"))
    index = [p["name"] for p in result.data["players"]].index("Bob Ferrell")
    assert result.data["players"][index]["year"] == "SO"
    assert result.confidence["players"][index]["year"] < REVIEW_CONFIDENCE


def test_team_labels():
    assert _team_label("1ST TEAM") == "first"
    assert _team_label("IST TEAM") == "first"
    assert _team_label("2ND TEAM") == "second"
    assert _team_label("FRESHMAN") == "freshman"
    assert _team_label("PRESEASON 1ST TEAM") == "preseason_first"
    assert _team_label("PRESEASON2NDTEAM") == "preseason_second"
    assert _team_label("NATIONAL") is None


def test_an_unknown_position_is_kept_and_flagged():
    def box(x, y, text, w=40):
        return TextBox(x, y, x + w, y + 28, text, 0.99)

    boxes = [box(36, 180, "LCTRL"), box(88, 180, "SEC", 60), box(1174, 180, "1ST TEAM", 107),
             box(41, 245, "POS"), box(126, 245, "NAME"), box(378, 245, "TEAM", 59), box(677, 245, "YEAR"),
             box(41, 300, "ATH"), box(126, 300, "Ann Smith", 100), box(423, 300, "Georgia", 80),
             box(676, 300, "JR"),
             box(41, 356, "P"), box(126, 356, "Bo Jones", 90), box(375, 356, "M", 30), box(423, 356, "1"),
             box(436, 356, "Maryland", 90), box(676, 356, "FR (RS)", 75)]
    result = parse_all_americans(boxes)
    assert (result.data["scope"], result.data["team"]) == ("SEC", "first")
    smith, jones = result.data["players"]
    assert (smith["position"], smith["school"], smith["rank"], smith["year"]) == ("ATH", "Georgia", None, "JR")
    assert result.confidence["players"][0]["position"] < LOW_CONFIDENCE
    assert any(i.field == "Ann Smith.position" for i in result.issues)
    # The rank came in a box of its own.
    assert (jones["position"], jones["school"], jones["rank"], jones["redshirted"]) == ("P", "Maryland", 1, True)


def test_recognize_reads_all_americans_screens():
    names = sorted(EXPECTED["screens"])
    output = recognize([FIXTURES / "screenshots" / f"{n}.png" for n in names],
                       read=lambda path: load_recorded(path.stem))
    assert {s["screen_type"] for s in output["screens"]} == {"all_americans"}
    assert all(s["summary"]["values"] > 0 for s in output["screens"])
