"""DynastyIQ recognition engine.

Reads post-game screenshots and prints the recognized statistics as JSON.
The desktop app will run this as a sidecar program; it can also be used
directly:

    python main.py recognize box-1.png box-2.png passing.png --pretty
    python main.py recognize --stdin < images   # how the app sends screenshots
    python main.py selftest      # checks that the engine and its models load

The same commands work on the bundled engine (`dynastyiq-engine recognize ...`),
which is this file frozen by PyInstaller (see packaging/README.md).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import logging
import sys
from pathlib import Path

from classifiers.screen import NOT_RECORDED_PER_GAME, SEASON_PLAYER_TABLES, TEAM_TABLES, ScreenType, classify
from parsers.all_americans import parse_all_americans
from parsers.box_score import merge_box_scores, parse_box_score
from parsers.common import ParseResult
from parsers.player_stats import parse_player_table
from parsers.rankings import merge_polls, parse_bracket, parse_poll_table, parse_top_25_grid
from parsers.roster import parse_roster
from parsers.schedule import merge_schedules, parse_schedule
from parsers.season_players import parse_season_players
from parsers.team_stats import parse_team_table
from preprocessing.images import ImageError, decode_image, load_image
from recognition.boxes import TextBox
from recognition.icons import measure_icon
from validation.checks import check_box_score, check_players_against_box

SCHEMA_VERSION = 11
ENGINE_VERSION = "0.1.0"  # keep in step with pyproject.toml
# Text the self-test draws and reads back. Digits and capitals, like the stat screens.
SELFTEST_TEXT = "DYNASTY 2026"
log = logging.getLogger("dynastyiq.recognition")


def parse_boxes(boxes: list[TextBox], measure=None) -> ParseResult:
    """`measure` measures an icon in a rectangle of the image (see `recognition.icons`); the roster needs it."""
    screen = classify(boxes)
    if screen is ScreenType.ROSTER:
        return parse_roster(boxes, measure)
    if screen is ScreenType.ALL_AMERICANS:
        return parse_all_americans(boxes)
    if screen is ScreenType.BOX_SCORE:
        return parse_box_score(boxes)
    if screen is ScreenType.POLL:
        upper = {b.text.strip().upper() for b in boxes}
        return parse_poll_table(boxes) if "LW" in upper else parse_top_25_grid(boxes)
    if screen is ScreenType.CFP_BRACKET:
        return parse_bracket(boxes)
    if screen is ScreenType.SCHEDULE:
        return parse_schedule(boxes)
    if screen in TEAM_TABLES:
        return parse_team_table(boxes, screen.value)
    if screen in SEASON_PLAYER_TABLES:
        return parse_season_players(boxes, screen.value)
    if screen is ScreenType.UNKNOWN or screen in NOT_RECORDED_PER_GAME:
        return ParseResult(screen.value, {}, [])
    return parse_player_table(boxes, screen.value)


def recognize(paths: list[Path], read=None) -> dict:
    """Recognizes each screenshot file, merges box score parts, and runs consistency checks.

    `read` turns an image path into text boxes, or into (text boxes, icon measure); it
    defaults to the OCR engine.
    """
    if read is None:
        from recognition.engine import OcrEngine

        engine = OcrEngine()
        read = lambda path: _read_image(engine, load_image(path))  # noqa: E731
    return _recognize([(str(path), path, _file_sha256(path)) for path in paths], read)


def recognize_images(images: list[tuple[str, bytes]], read=None) -> dict:
    """Like `recognize`, for screenshots held in memory as (name, file bytes).

    `read` turns an image's bytes into text boxes, or into (text boxes, icon measure); it
    defaults to the OCR engine. The app sends screenshots this way, so they are never
    written to disk.
    """
    if read is None:
        from recognition.engine import OcrEngine

        engine = OcrEngine()
        read = lambda item: _read_image(engine, decode_image(item[1], item[0]))  # noqa: E731
    return _recognize([(name, (name, data), hashlib.sha256(data).hexdigest()) for name, data in images], read)


def read_image_stream(stream) -> list[tuple[str, bytes]]:
    """Reads screenshots sent on standard input.

    The stream is one line of JSON, `{"images": [{"name": "box-1.png", "size": 123456}, ...]}`,
    then each image's bytes, back to back, in that order.
    """
    try:
        header = json.loads(stream.readline())
        entries = [(str(e["name"]), int(e["size"])) for e in header["images"]]
    except (ValueError, KeyError, TypeError) as error:
        raise ValueError(f"the image list could not be read: {error}") from error
    images = []
    for name, size in entries:
        data = stream.read(size) if size > 0 else b""
        if len(data) != size:
            raise ValueError(f"the data for {name} ended early")
        images.append((name, data))
    return images


def _read_image(engine, image):
    """The image's text boxes, and a way to measure its icons (the roster's dev traits)."""
    return engine.read(image), lambda rect: measure_icon(image, rect)


def _file_sha256(path: Path) -> str | None:
    try:
        return hashlib.sha256(Path(path).read_bytes()).hexdigest()
    except OSError:
        return None


def _recognize(items: list[tuple[str, object, str | None]], read) -> dict:
    """`items` are (name shown in the output, what `read` takes, SHA-256 of the file)."""
    screens = []
    results: list[ParseResult] = []
    for name, source, sha256 in items:
        entry: dict = {"file": name, "sha256": sha256}
        try:
            got = read(source)
        except (ImageError, OSError) as error:
            entry["error"] = str(error)
            screens.append(entry)
            continue
        boxes, measure = got if isinstance(got, tuple) else (got, None)
        try:
            result = parse_boxes(boxes, measure)
        except Exception:  # noqa: BLE001 - one screen's bug must not lose the others
            # A parser bug: report this screenshot and keep reading the rest.
            log.exception("reading %s failed", name)
            entry["error"] = "this screenshot could not be read (a bug in the reader; please report it)"
            screens.append(entry)
            continue
        if result.screen_type == ScreenType.UNKNOWN.value:
            entry["error"] = "not a recognized statistics screen"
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

    schedule_parts = [r for r in results if r.screen_type == ScreenType.SCHEDULE.value]
    schedule = merge_schedules(schedule_parts) if schedule_parts else None

    poll_parts = [r for r in results if r.screen_type == ScreenType.POLL.value]
    bracket = next((r for r in results if r.screen_type == ScreenType.CFP_BRACKET.value), None)

    return {
        "schema_version": SCHEMA_VERSION,
        "screens": screens,
        "box_score": box.to_json() if box else None,
        "schedule": schedule.to_json() if schedule else None,
        "polls": merge_polls(poll_parts),
        "bracket": bracket.to_json() if bracket else None,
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
    rec.add_argument("images", nargs="*", type=Path)
    rec.add_argument("--stdin", action="store_true", help="read the images from standard input (see read_image_stream)")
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
    if args.stdin == bool(args.images):
        parser.error("give image files, or --stdin, but not both")
    if args.stdin:
        try:
            images = read_image_stream(sys.stdin.buffer)
        except ValueError as error:
            print(f"error: {error}", file=sys.stderr)
            return 2
        output = recognize_images(images)
    else:
        output = recognize(args.images)
    json.dump(output, sys.stdout, indent=2 if args.pretty else None)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
