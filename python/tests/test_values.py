import pytest

from parsers import values as v

from parsers.values import (
    ValueFormatError, parse_clock, parse_conversions, parse_float, parse_int, parse_pair,
    parse_percent, parse_punts, parse_red_zone, parse_triple,
)


@pytest.mark.parametrize(("text", "expected"), [("233", 233), ("0", 0), ("-4", -4), ("2O", 20)])
def test_parse_int(text, expected):
    assert parse_int(text) == expected


@pytest.mark.parametrize("text", ["", "abc", "4.9", "1-2"])
def test_parse_int_rejects(text):
    with pytest.raises(ValueFormatError):
        parse_int(text)


def test_parse_float_and_percent():
    assert parse_float("282.0") == 282.0
    assert parse_float("14.5") == 14.5
    assert parse_percent("85%") == 85.0


@pytest.mark.parametrize(
    ("text", "expected"),
    [("27-101-1", (27, 101, 1)), ("16-202-2", (16, 202, 2)), ("4--3-0", (4, -3, 0)), ("24 - 27 - 6", (24, 27, 6))],
)
def test_parse_triple(text, expected):
    assert parse_triple(text) == expected


@pytest.mark.parametrize(
    ("text", "expected"),
    [("4-12 (33%)", (4, 12)), ("0-1 (0%)", (0, 1)), ("1-1 (100%)", (1, 1)), ("0-0 (0%)", (0, 0)), ("3-5", (3, 5))],
)
def test_parse_conversions(text, expected):
    assert parse_conversions(text) == expected


@pytest.mark.parametrize("text", ["5-3 (100%)", "4-12 (80%)"])
def test_parse_conversions_rejects_inconsistent_values(text):
    with pytest.raises(ValueFormatError):
        parse_conversions(text)


def test_parse_red_zone():
    assert parse_red_zone("1-1-100 %") == (1, 1, 100)
    assert parse_red_zone("5-0-71 %") == (5, 0, 71)


def test_parse_pair_and_punts():
    assert parse_pair("1-5") == (1, 5)
    assert parse_pair("0-0") == (0, 0)
    assert parse_punts("3 - 45.7") == (3, 45.7)
    assert parse_punts("0-0.0") == (0, 0.0)


@pytest.mark.parametrize(("text", "seconds"), [("11:42", 702), ("8:18", 498), ("1142", 702), ("8.18", 498)])
def test_parse_clock(text, seconds):
    assert parse_clock(text) == seconds


@pytest.mark.parametrize("text", ["11:72", "abc", "1:2"])
def test_parse_clock_rejects(text):
    with pytest.raises(ValueFormatError):
        parse_clock(text)


def test_values_right_after_a_game_use_bars():
    assert v.parse_triple("24 | 106 | 1") == (24, 106, 1)
    assert v.parse_conversions("3 | 10 (30%)") == (3, 10)
    assert v.parse_red_zone("0 | 1 | 100 %") == (0, 1, 100)
    assert v.parse_pair("1 | 10") == (1, 10)
    assert v.parse_percent("61") == 61.0
    assert v.parse_turnovers("2 (-1)") == 2
    assert v.parse_turnovers("1(+1)") == 1
    assert v.parse_turnovers("3") == 3
