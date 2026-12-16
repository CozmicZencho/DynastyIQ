"""Parsers for the value formats shown on College Football stat screens.

Every parser takes the text as recognized and returns typed values, or
raises `ValueFormatError` so the caller can flag the cell for review.
Recognition sometimes adds or drops spaces ("3 - 45.7", "0-0.0"), so
spaces are ignored throughout.
"""

from __future__ import annotations

import re
from typing import NamedTuple


class ValueFormatError(ValueError):
    pass


_INT = r"-?\d+"
_NUM = r"-?\d+(?:\.\d+)?"


def _clean(text: str) -> str:
    # Letters commonly confused with digits in this font. The screen shown right
    # after a game separates combined values with "|" ("24 | 106 | 1") instead of "-".
    return text.replace(" ", "").replace("O", "0").replace("o", "0").replace("|", "-")


def _match(pattern: str, text: str, what: str) -> re.Match[str]:
    match = re.fullmatch(pattern, _clean(text))
    if not match:
        raise ValueFormatError(f"expected {what}, got {text!r}")
    return match


def parse_int(text: str) -> int:
    """"233", "-4" -> int."""
    return int(_match(_INT, text, "a whole number").group(0))


def parse_float(text: str) -> float:
    """"4.9", "282.0" -> float."""
    return float(_match(_NUM, text, "a number").group(0))


def parse_percent(text: str) -> float:
    """"85%" -> 85.0. Right after a game the sign is left off ("61")."""
    return float(_match(rf"({_NUM})%?", text, "a percentage").group(1))


def parse_turnovers(text: str) -> int:
    """"2" or "2 (-1)": turnovers, with the turnover margin the game adds right after a game.

    The margin is calculated, so it is dropped.
    """
    return int(_match(r"(\d+)(?:\([+-]?\d+\))?", text, "a whole number like 2 (-1)").group(1))


def parse_triple(text: str) -> tuple[int, int, int]:
    """"27-101-1" (attempts-yards-TDs); yards may be negative: "4--3-0"."""
    m = _match(rf"(\d+)-({_INT})-(\d+)", text, "three numbers like 27-101-1")
    return int(m.group(1)), int(m.group(2)), int(m.group(3))


class Conversions(NamedTuple):
    made: int
    attempts: int


def parse_conversions(text: str) -> Conversions:
    """"4-12 (33%)" -> made 4 of 12. The percentage is checked, not stored."""
    m = _match(r"(\d+)-(\d+)(?:\((\d+)%\))?", text, "conversions like 4-12 (33%)")
    made, attempts = int(m.group(1)), int(m.group(2))
    if made > attempts:
        raise ValueFormatError(f"more conversions than attempts in {text!r}")
    if m.group(3) is not None:
        shown = int(m.group(3))
        expected = round(100 * made / attempts) if attempts else 0
        if abs(shown - expected) > 1:
            raise ValueFormatError(f"percentage does not match {made}-{attempts} in {text!r}")
    return Conversions(made, attempts)


class RedZone(NamedTuple):
    touchdowns: int
    field_goals: int
    percent: int


def parse_red_zone(text: str) -> RedZone:
    """"5-0-71 %" -> 5 TDs, 0 FGs, 71% of trips scored."""
    m = _match(r"(\d+)-(\d+)-(\d+)%", text, "red zone like 5-0-71 %")
    return RedZone(int(m.group(1)), int(m.group(2)), int(m.group(3)))


def parse_pair(text: str) -> tuple[int, int]:
    """"1-5" or "1 | 10" (penalties-yards)."""
    m = _match(rf"(\d+)-({_INT})", text, "two numbers like 1-5")
    return int(m.group(1)), int(m.group(2))


def parse_punts(text: str) -> tuple[int, float]:
    """"3 - 45.7" -> 3 punts averaging 45.7 yards."""
    m = _match(rf"(\d+)-({_NUM})", text, "punts like 3 - 45.7")
    return int(m.group(1)), float(m.group(2))


def parse_clock(text: str) -> int:
    """"11:42" -> 702 seconds. A lost colon ("1142") is restored."""
    cleaned = _clean(text).replace(".", ":")
    m = re.fullmatch(r"(\d{1,2}):?(\d{2})", cleaned)
    if not m or int(m.group(2)) >= 60:
        raise ValueFormatError(f"expected a time like 11:42, got {text!r}")
    return int(m.group(1)) * 60 + int(m.group(2))
