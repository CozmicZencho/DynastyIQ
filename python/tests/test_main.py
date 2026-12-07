import json
from pathlib import Path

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
