"""DynastyIQ recognition engine.

Reads post-game screenshots and prints the recognized statistics as JSON.
The desktop app will run this as a sidecar program; it can also be used
directly:

    python main.py recognize box-1.png box-2.png passing.png --pretty
    python main.py selftest      # checks that the engine and its models load

The same commands work on the bundled engine (`dynastyiq-engine recognize ...`),
which is this file frozen by PyInstaller (see packaging/README.md).
"""

from __future__ import annotations

import argparse
import json
import logging
import sys
from pathlib import Path

from classifiers.screen import ScreenType, classify
from parsers.box_score import merge_box_scores, parse_box_score
from parsers.common import ParseResult
from parsers.player_stats import parse_player_table
from preprocessing.images import ImageError, load_image
from recognition.boxes import TextBox
from validation.checks import check_box_score, check_players_against_box

SCHEMA_VERSION = 1
ENGINE_VERSION = "0.1.0"  # keep in step with pyproject.toml
# Text the self-test draws and reads back. Digits and capitals, like the stat screens.
SELFTEST_TEXT = "DYNASTY 2026"
log = logging.getLogger("dynastyiq.recognition")


def parse_boxes(boxes: list[TextBox]) -> ParseResult:
    screen = classify(boxes)
    if screen is ScreenType.BOX_SCORE:
        return parse_box_score(boxes)
    if screen is ScreenType.UNKNOWN:
        return ParseResult(screen.value, {}, [])
    return parse_player_table(boxes, screen.value)


def recognize(paths: list[Path], read=None) -> dict:
    """Recognizes each screenshot, merges box score parts, and runs consistency checks.

    `read` turns an image path into text boxes; it defaults to the OCR engine.
    """
    if read is None:
        from recognition.engine import OcrEngine

        engine = OcrEngine()
        read = lambda path: engine.read(load_image(path))  # noqa: E731

    screens = []
    results: list[ParseResult] = []
    for path in paths:
        entry: dict = {"file": str(path)}
        try:
            result = parse_boxes(read(path))
        except (ImageError, OSError) as error:
            entry["error"] = str(error)
            screens.append(entry)
            continue
        if result.screen_type == ScreenType.UNKNOWN.value:
            entry["error"] = "not a recognized post-game statistics screen"
        entry.update(result.to_json())
        screens.append(entry)
        results.append(result)

    box_parts = [r for r in results if r.screen_type == ScreenType.BOX_SCORE.value]
    box = merge_box_scores(box_parts) if box_parts else None
    checks = []
    if box:
        checks += check_box_score(box.data)
        for r in results:
            if r.screen_type in ("passing", "rushing", "receiving"):
                checks += check_players_against_box(box.data, r.screen_type, r.data)

    return {
        "schema_version": SCHEMA_VERSION,
        "screens": screens,
        "box_score": box.to_json() if box else None,
        "checks": [c.to_json() for c in checks],
    }


def selftest(read=None) -> dict:
    """Draws a known line of text and reads it back with the OCR engine.

    This proves the frozen engine found its models and native libraries. The app
    runs it to report whether screenshot recognition is available.
    """
    import cv2
    import numpy as np

    image = np.full((120, 640, 3), 255, dtype=np.uint8)
    cv2.putText(image, SELFTEST_TEXT, (20, 80), cv2.FONT_HERSHEY_SIMPLEX, 1.6, (0, 0, 0), 3, cv2.LINE_AA)
    if read is None:
        from recognition.engine import OcrEngine

        read = OcrEngine().read
    text = " ".join(b.text for b in read(image))
    ok = "".join(text.split()).upper() == "".join(SELFTEST_TEXT.split())
    return {
        "schema_version": SCHEMA_VERSION,
        "engine_version": ENGINE_VERSION,
        "frozen": bool(getattr(sys, "frozen", False)),
        "ok": ok,
        "expected": SELFTEST_TEXT,
        "read": text,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="dynastyiq-recognition", description=__doc__.splitlines()[0])
    sub = parser.add_subparsers(dest="command", required=True)
    rec = sub.add_parser("recognize", help="recognize statistics in screenshots")
    rec.add_argument("images", nargs="+", type=Path)
    rec.add_argument("--pretty", action="store_true", help="indent the JSON output")
    rec.add_argument("--verbose", action="store_true", help="log progress to stderr")
    sub.add_parser("selftest", help="check that the OCR engine and its models load")
    parser.add_argument("--version", action="version", version=f"%(prog)s {ENGINE_VERSION}")
    args = parser.parse_args(argv)

    verbose = getattr(args, "verbose", False)
    logging.basicConfig(level=logging.INFO if verbose else logging.WARNING, stream=sys.stderr,
                        format="%(levelname)s %(name)s: %(message)s")
    if args.command == "selftest":
        output = selftest()
        json.dump(output, sys.stdout)
        sys.stdout.write("\n")
        return 0 if output["ok"] else 1
    output = recognize(args.images)
    json.dump(output, sys.stdout, indent=2 if args.pretty else None)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
