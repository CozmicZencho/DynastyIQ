"""Scores recognition against hand-checked values.

For every game in tests/fixtures/expected/, recognizes its screenshots and
compares each statistic with the expected value.

    python -m tools.accuracy                 # screenshots as they are
    python -m tools.accuracy --degrade 0.5   # simulate small, compressed screenshots
    python -m tools.accuracy --recorded      # use recorded OCR output (no engine needed)
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path

import cv2

from main import parse_boxes
from parsers.box_score import merge_box_scores
from preprocessing.images import load_image
from recognition.boxes import TextBox

FIXTURES = Path(__file__).resolve().parent.parent / "tests" / "fixtures"


@dataclass
class Score:
    checked: int = 0
    correct: int = 0
    errors: list[str] = field(default_factory=list)

    def compare(self, where: str, expected, actual) -> None:
        self.checked += 1
        if expected == actual:
            self.correct += 1
        else:
            self.errors.append(f"{where}: expected {expected!r}, got {actual!r}")

    @property
    def percent(self) -> float:
        return 100.0 * self.correct / self.checked if self.checked else 0.0


def recorded_reader(path: Path) -> list[TextBox]:
    data = json.loads((FIXTURES / "ocr" / f"{path.stem}.json").read_text())
    return [TextBox.from_json(b) for b in data["boxes"]]


def engine_reader(degrade: float | None):
    from recognition.engine import OcrEngine

    engine = OcrEngine()

    def read(path: Path) -> list[TextBox]:
        image = load_image(path)
        if degrade:
            small = cv2.resize(image, None, fx=degrade, fy=degrade, interpolation=cv2.INTER_AREA)
            _, jpeg = cv2.imencode(".jpg", small, [cv2.IMWRITE_JPEG_QUALITY, 60])
            image = cv2.imdecode(jpeg, cv2.IMREAD_COLOR)
            return [b.scaled(1 / degrade) for b in engine.read(image)]
        return engine.read(image)

    return read


def score_game(expected: dict, read) -> tuple[Score, Score, float]:
    """Returns (statistic values, team identity, seconds per screenshot)."""
    stats, identity = Score(), Score()
    shots = expected["screenshots"]
    started, count = time.perf_counter(), 0

    parts = []
    for name in shots["box_score"]:
        parts.append(parse_boxes(read(FIXTURES / "screenshots" / name)))
        count += 1
    box = merge_box_scores(parts).data
    for index, team in enumerate(expected["box_score"]["teams"]):
        got = box["teams"][index]
        for key in ("quarters", "final"):
            for j, value in enumerate(team[key] if key == "quarters" else [team[key]]):
                actual = (got[key][j] if j < len(got[key]) else None) if key == "quarters" else got[key]
                stats.compare(f"box_score.team[{index}].{key}[{j}]", value, actual)
        for key in ("name", "short_name", "rank"):
            identity.compare(f"box_score.team[{index}].{key}", team[key], got[key])
    for name, pair in expected["box_score"]["stats"].items():
        got_pair = box["stats"].get(name, [None, None])
        for side in (0, 1):
            stats.compare(f"box_score.{name}[{side}]", pair[side], got_pair[side])

    for category in ("passing", "rushing", "receiving"):
        result = parse_boxes(read(FIXTURES / "screenshots" / shots[category]))
        count += 1
        identity.compare(f"{category}.screen_type", category, result.screen_type)
        identity.compare(f"{category}.team", expected[category]["team"], result.data.get("team"))
        got_players = {p["name"]: p for p in result.data.get("players", [])}
        for player in expected[category]["players"]:
            got = got_players.get(player["name"], {})
            identity.compare(f"{category}.{player['name']}", True, bool(got))
            for key, value in player.items():
                if key != "name":
                    stats.compare(f"{category}.{player['name']}.{key}", value, got.get(key))

    return stats, identity, (time.perf_counter() - started) / max(count, 1)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Score recognition against hand-checked values.")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--recorded", action="store_true", help="use recorded OCR output instead of the engine")
    mode.add_argument("--degrade", type=float, metavar="SCALE", help="shrink and JPEG-compress screenshots first")
    args = parser.parse_args(argv)

    read = recorded_reader if args.recorded else engine_reader(args.degrade)
    all_ok = True
    for path in sorted((FIXTURES / "expected").glob("*.json")):
        expected = json.loads(path.read_text())
        missing = [n for n in _screenshot_names(expected) if not (FIXTURES / "screenshots" / n).exists()]
        if missing and not args.recorded:
            print(f"{path.stem}: skipped, screenshots not found: {', '.join(missing)}")
            continue
        stats, identity, seconds = score_game(expected, read)
        print(f"{path.stem}: statistics {stats.correct}/{stats.checked} ({stats.percent:.1f}%), "
              f"teams and players {identity.correct}/{identity.checked}, {seconds:.1f} s per screenshot")
        for error in stats.errors + identity.errors:
            print(f"  - {error}")
        all_ok &= not stats.errors and not identity.errors
    return 0 if all_ok else 1


def _screenshot_names(expected: dict) -> list[str]:
    shots = expected["screenshots"]
    return list(shots["box_score"]) + [shots[c] for c in ("passing", "rushing", "receiving")]


if __name__ == "__main__":
    sys.exit(main())
