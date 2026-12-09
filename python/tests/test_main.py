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

    assert output["screens"][0]["error"] == "not a recognized post-game statistics screen"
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
