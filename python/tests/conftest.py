import json
from pathlib import Path

import pytest

from recognition.boxes import TextBox

FIXTURES = Path(__file__).parent / "fixtures"


def load_recorded(name: str) -> list[TextBox]:
    """OCR output recorded from a test screenshot (see tools/capture_ocr.py)."""
    data = json.loads((FIXTURES / "ocr" / f"{name}.json").read_text())
    return [TextBox.from_json(b) for b in data["boxes"]]


@pytest.fixture
def recorded():
    return load_recorded


@pytest.fixture(scope="session")
def expected() -> dict:
    return json.loads((FIXTURES / "expected" / "sample-01.json").read_text())


@pytest.fixture(scope="session")
def season_expected() -> dict:
    """Hand-checked values for the season screens (sample game 2's dynasty)."""
    return json.loads((FIXTURES / "expected" / "sample-02.json").read_text())


@pytest.fixture(scope="session")
def expected_07() -> dict:
    """Hand-checked values for sample 7: one game's screens, each cropped differently."""
    return json.loads((FIXTURES / "expected" / "sample-07.json").read_text())


@pytest.fixture(scope="session")
def expected_08() -> dict:
    """Hand-checked values for sample 8: the stats screens shown right after a game."""
    return json.loads((FIXTURES / "expected" / "sample-08.json").read_text())
