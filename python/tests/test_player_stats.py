import dataclasses

import pytest

from parsers.player_stats import parse_player_table


@pytest.mark.parametrize("category", ["passing", "rushing", "receiving"])
def test_matches_hand_checked_values(recorded, expected, category):
    result = parse_player_table(recorded(f"sample-01_{category}"), category)
    assert result.data == expected[category]


def test_missing_cell_does_not_shift_the_row(recorded, expected):
    """A dropped single digit is reported as missing; other values stay in their columns."""
    boxes = recorded("sample-01_passing")
    int_box = next(b for b in boxes if b.text == "1" and b.cy > 150)
    result = parse_player_table([b for b in boxes if b is not int_box], "passing")

    player = result.data["players"][0]
    assert player["interceptions"] is None
    assert any(i.kind == "missing" and i.field == "R.Phenix.interceptions" for i in result.issues)
    want = expected["passing"]["players"][0]
    assert {k: v for k, v in player.items() if k != "interceptions"} == {
        k: v for k, v in want.items() if k != "interceptions"
    }


def test_misread_headers_are_matched_by_position(recorded, expected):
    misreads = {"TD": "TO", "BTK": "B1H"}
    boxes = [dataclasses.replace(b, text=misreads.get(b.text, b.text)) for b in recorded("sample-01_rushing")]
    assert parse_player_table(boxes, "rushing").data == expected["rushing"]


def test_misread_key_hint_is_not_taken_as_team_name(recorded):
    boxes = [dataclasses.replace(b, text="LETE" if b.text == "LCTRL" else b.text) for b in recorded("sample-01_rushing")]
    assert parse_player_table(boxes, "rushing").data["team"] == "MARYLAND"


def test_unreadable_value_is_flagged_for_review(recorded):
    boxes = [dataclasses.replace(b, text="π1" if b.text == "71" else b.text) for b in recorded("sample-01_receiving")]
    result = parse_player_table(boxes, "receiving")
    atwell = next(p for p in result.data["players"] if p["name"] == "D.Atwell")
    assert atwell["long"] is None
    assert any(i.field == "D.Atwell.long" and i.kind == "review" for i in result.issues)


def test_screen_without_table_reports_missing_headers():
    result = parse_player_table([], "passing")
    assert result.data["players"] == []
    assert result.issues[0].kind == "missing"


def test_each_player_value_has_a_confidence(recorded):
    result = parse_player_table(recorded("sample-01_receiving"), "receiving")
    confidence = result.confidence["players"]
    assert len(confidence) == len(result.data["players"])
    for player, values in zip(result.data["players"], confidence):
        for field, c in values.items():
            assert (c is None) == (player[field] is None), field
    assert min(c for values in confidence for c in values.values() if c is not None) < 0.9


@pytest.mark.parametrize("category", ["passing", "rushing", "receiving"])
def test_differently_cropped_tables_match_hand_checked_values(recorded, expected_07, category):
    """Passing is a full window with a player card open, rushing is cut off on the right, receiving is the table alone."""
    result = parse_player_table(recorded(f"sample-07_{category}"), category)
    assert result.data == expected_07[category]
    assert not [i for i in result.issues if "two values" in i.message]


def test_screen_title_is_not_the_team_name(recorded):
    """A full-window screenshot shows "TEAM STATS" above the header bar's team name."""
    assert parse_player_table(recorded("sample-07_passing"), "passing").data["team"] == "CINCINNATI"


@pytest.mark.parametrize("category", ["passing", "rushing", "receiving"])
def test_tables_right_after_a_game_match_hand_checked_values(recorded, expected_08, category):
    """TEAM and PLAYER columns, YDS and ATT headers, no SACKS; the TEAM column ("AUB") is not part of the name."""
    result = parse_player_table(recorded(f"sample-08_{category}"), category)
    assert result.data == expected_08[category]
    assert not [i for i in result.issues if i.kind == "missing" or "two values" in i.message]
