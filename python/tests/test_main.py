import json
from pathlib import Path

import pytest

from main import SCHEMA_VERSION, recognize
from preprocessing.images import ImageError
from recognition.boxes import TextBox

from .conftest import FIXTURES, load_recorded

SCREENSHOTS = ["sample-01_box-score-1.webp", "sample-01_box-score-2.webp", "sample-01_passing.png",
               "sample-01_rushing.png", "sample-01_receiving.webp"]


def read_recorded(path: Path) -> list[TextBox]:
    return load_recorded(path.stem)


def test_recognize_whole_game(expected):
    output = recognize([FIXTURES / "screenshots" / n for n in SCREENSHOTS], read=read_recorded)

    assert output["schema_version"] == SCHEMA_VERSION
    assert [s["screen_type"] for s in output["screens"]] == [
        "box_score", "box_score", "passing", "rushing", "receiving"]
    assert output["box_score"]["data"]["stats"] == expected["box_score"]["stats"]
    assert len(output["checks"]) == 3
    json.dumps(output)  # the sidecar prints this as JSON


def test_unknown_screen_and_unreadable_file_are_reported_per_file():
    def read(path: Path):
        if path.name == "broken.png":
            raise ImageError("could not read image: broken.png")
        return [TextBox(0, 0, 10, 10, "Loading…", 0.9)]

    output = recognize([Path("menu.png"), Path("broken.png")], read=read)

    assert output["screens"][0]["error"] == "not a recognized statistics screen"
    assert output["screens"][1]["error"] == "could not read image: broken.png"
    assert output["box_score"] is None


def test_selftest_reports_ok_when_the_text_reads_back():
    from main import ENGINE_VERSION, SELFTEST_TEXT, selftest

    output = selftest(read=lambda image: [TextBox(0, 0, 10, 10, "DYNASTY", 0.99), TextBox(12, 0, 20, 10, "2026", 0.98)])

    assert output["ok"] is True
    assert output["expected"] == SELFTEST_TEXT
    assert output["engine_version"] == ENGINE_VERSION
    assert output["frozen"] is False


def test_selftest_fails_when_the_text_is_misread():
    from main import selftest

    assert selftest(read=lambda image: [TextBox(0, 0, 10, 10, "DYNASTY 2O26", 0.6)])["ok"] is False
    assert selftest(read=lambda image: [])["ok"] is False


def test_engine_version_matches_pyproject():
    import tomllib

    from main import ENGINE_VERSION

    pyproject = tomllib.loads((Path(__file__).parents[1] / "pyproject.toml").read_text())
    assert ENGINE_VERSION == pyproject["project"]["version"]


@pytest.mark.ocr
def test_selftest_with_the_real_engine():
    pytest.importorskip("rapidocr")
    from main import selftest

    assert selftest()["ok"] is True


def test_images_sent_on_stdin_are_read_with_their_fingerprints():
    import hashlib
    import io

    from main import read_image_stream, recognize_images

    stream = io.BytesIO(b'{"images": [{"name": "a.png", "size": 3}, {"name": "b.png", "size": 2}]}\nabcde')
    images = read_image_stream(stream)
    assert images == [("a.png", b"abc"), ("b.png", b"de")]

    output = recognize_images(images, read=lambda item: [TextBox(0, 0, 10, 10, "Loading…", 0.9)])
    assert output["schema_version"] == SCHEMA_VERSION
    assert [s["file"] for s in output["screens"]] == ["a.png", "b.png"]
    assert output["screens"][0]["sha256"] == hashlib.sha256(b"abc").hexdigest()


def test_a_short_or_garbled_stream_is_an_error():
    import io

    from main import read_image_stream

    with pytest.raises(ValueError, match="ended early"):
        read_image_stream(io.BytesIO(b'{"images": [{"name": "a.png", "size": 10}]}\nabc'))
    with pytest.raises(ValueError, match="image list"):
        read_image_stream(io.BytesIO(b"not json\n"))


def test_undecodable_bytes_are_reported_per_image():
    from main import recognize_images
    from preprocessing.images import decode_image

    output = recognize_images([("junk.png", b"not an image")], read=lambda item: decode_image(item[1], item[0]))
    assert output["screens"][0]["error"] == "could not read image: junk.png"


def test_each_screen_reports_its_confidence_summary():
    from parsers.common import confidence_summary

    output = recognize([FIXTURES / "screenshots" / n for n in SCREENSHOTS], read=read_recorded)
    summary = output["box_score"]["summary"]
    assert summary["values"] > 50
    assert summary["unclear"] >= 1 and summary["fairly_sure"] >= 1
    assert summary["lowest"] < 0.9
    assert all("summary" in s and "confidence" in s for s in output["screens"])
    assert confidence_summary({"stats": {"a": [0.99, None]}, "scoreboard": [[0.95], [0.5]]}) == {
        "values": 3, "fairly_sure": 1, "unclear": 1, "lowest": 0.5}


def test_schedule_screenshots_are_merged_into_one_season(season_expected):
    names = ["sample-02_schedule-1.png", "sample-02_schedule-2.png"]
    output = recognize([FIXTURES / "screenshots" / n for n in names], read=read_recorded)

    assert [s["screen_type"] for s in output["screens"]] == ["schedule", "schedule"]
    assert output["schedule"]["data"] == season_expected["schedule"]
    assert output["schedule"]["summary"]["unclear"] == 0
    assert output["box_score"] is None


def test_season_player_tables_are_read(season_expected):
    output = recognize([FIXTURES / "screenshots" / "sample-02_season-passing.png"], read=read_recorded)

    screen = output["screens"][0]
    assert screen["screen_type"] == "season_passing"
    assert "error" not in screen
    assert screen["data"]["players"] == season_expected["season_players"]["season_passing"]


def test_team_tables_are_read_per_screenshot(season_expected):
    names = ["sample-02_national-offense-1.png", "sample-02_national-turnovers.png"]
    output = recognize([FIXTURES / "screenshots" / n for n in names], read=read_recorded)

    assert [s["screen_type"] for s in output["screens"]] == ["team_offense", "team_turnovers"]
    assert all("error" not in s for s in output["screens"])
    turnovers = output["screens"][1]["data"]["teams"]
    assert next(t for t in turnovers if t["name"] == "Maryland") == season_expected["team_rows"]["team_turnovers"]


def test_one_games_screens_cropped_differently_are_read():
    """Sample 7: every post-game screen of one game, each cropped differently."""
    expected = json.loads((FIXTURES / "expected" / "sample-07.json").read_text())
    shots = expected["screenshots"]
    names = [*shots["box_score"], *(shots[c] for c in ("passing", "rushing", "receiving", "defense",
                                                         "kick_return", "punt_return"))]
    output = recognize([FIXTURES / "screenshots" / n for n in names], read=read_recorded)

    assert [s["screen_type"] for s in output["screens"]] == [
        "box_score", "box_score", "passing", "rushing", "receiving", "defense", "kick_return", "punt_return"]
    assert output["box_score"]["data"] == expected["box_score"]
    # Defense and return screens are recognized but not read: the app doesn't record them per game yet.
    assert all(s["data"] == {} and "error" not in s for s in output["screens"][5:])
    assert output["checks"] == []


def test_screens_right_after_a_game_are_read():
    """Sample 8: three box score screenshots and player tables with TEAM and PLAYER columns."""
    expected = json.loads((FIXTURES / "expected" / "sample-08.json").read_text())
    shots = expected["screenshots"]
    names = [*shots["box_score"], shots["passing"], shots["rushing"], shots["receiving"]]
    output = recognize([FIXTURES / "screenshots" / n for n in names], read=read_recorded)

    assert [s["screen_type"] for s in output["screens"]] == [
        "box_score", "box_score", "box_score", "passing", "rushing", "receiving"]
    assert output["box_score"]["data"] == expected["box_score"]
    assert [s["data"]["team"] for s in output["screens"][3:]] == ["AUBURN"] * 3
