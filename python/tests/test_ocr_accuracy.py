"""End-to-end accuracy on real screenshots with the real OCR engine.

Slow (the engine loads its models), so it is marked `ocr`; run only these
with `python -m pytest -m ocr`. Skipped when the screenshots or the engine
are not available.
"""

import importlib.util
import json

import pytest

from .conftest import FIXTURES

pytestmark = pytest.mark.ocr

EXPECTED = json.loads((FIXTURES / "expected" / "sample-01.json").read_text())
_shots = EXPECTED["screenshots"]
_names = list(_shots["box_score"]) + [_shots[c] for c in ("passing", "rushing", "receiving")]
_missing = [n for n in _names if not (FIXTURES / "screenshots" / n).exists()]


@pytest.mark.skipif(bool(_missing), reason=f"screenshots not available: {_missing}")
@pytest.mark.skipif(importlib.util.find_spec("rapidocr") is None, reason="OCR engine not installed")
def test_every_value_is_recognized_correctly():
    from tools.accuracy import engine_reader, score_game

    stats, identity, _ = score_game(EXPECTED, engine_reader(None))

    assert stats.errors == []
    assert identity.errors == []
