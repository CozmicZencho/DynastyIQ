import json
from dataclasses import replace

import pytest

from parsers.season_players import check_player, parse_season_players
from tests.conftest import FIXTURES

CATEGORIES = ["passing", "rushing", "receiving", "defense"]


@pytest.mark.parametrize("category", CATEGORIES)
def test_every_row_matches_hand_checked_values(recorded, season_expected, category):
    result = parse_season_players(recorded(f"sample-02_season-{category}"), f"season_{category}")
    assert result.data["team"] == "MARYLAND"
    assert result.data["players"] == season_expected["season_players"][f"season_{category}"]
    assert len(result.confidence["players"]) == len(result.data["players"])


@pytest.mark.parametrize("category", CATEGORIES)
def test_the_games_calculated_values_agree_with_the_totals(recorded, category):
    result = parse_season_players(recorded(f"sample-02_season-{category}"), f"season_{category}")
    # Only unclear values are flagged; every average and percentage on the screen adds up.
    assert all("low recognition confidence" in i.message for i in result.issues)


def test_sort_column_in_the_header_bar_is_not_taken_for_the_column_headers(recorded):
    # The passing screen shows "Name" (the sort column) above the NAME column header.
    result = parse_season_players(recorded("sample-02_season-passing"), "season_passing")
    assert [p["name"] for p in result.data["players"]] == ["A.Lopez", "A.McNabb", "V.Clausen"]


def test_sacks_keep_their_halves(recorded):
    result = parse_season_players(recorded("sample-02_season-defense"), "season_defense")
    sacks = {p["name"]: p["sacks"] for p in result.data["players"]}
    assert sacks["D.Key"] == 0.5 and sacks["D.Landers"] == 1.5


def test_unclear_values_are_flagged(recorded):
    result = parse_season_players(recorded("sample-02_season-defense"), "season_defense")
    flagged = {i.field for i in result.issues}
    assert "D.Beaver.sacks" in flagged
    assert result.confidence["players"][7]["sacks"] < 0.9


def test_rows_that_dont_add_up_get_a_note():
    row = {"games": 11, "completions": 150, "attempts": 140, "completion_pct": 75.0, "tds": 36, "td_pct": 18.7,
           "interceptions": 4, "int_pct": 2.1, "td_int_ratio": 9.0}
    messages = [i.message for i in check_player("season_passing", "A.Lopez", row)]
    assert any("completions can't be more than attempts" in m for m in messages)
    assert any(m.startswith("completion percentage") for m in messages)

    tackles = check_player("season_defense", "D.Key", {"solo": 44, "assists": 39, "tackles": 80})
    assert [i.field for i in tackles] == ["D.Key.solo"]


def test_zero_denominators_are_not_checked():
    row = {"games": 0, "completions": 0, "attempts": 0, "completion_pct": 0.0, "tds": 0, "td_pct": 0.0,
           "interceptions": 0, "int_pct": 0.0, "td_int_ratio": 0.0}
    assert check_player("season_passing", "V.Clausen", row) == []


def test_a_table_without_headers_says_so():
    result = parse_season_players([], "season_rushing")
    assert result.data == {"team": None, "sort": None, "players": []}
    assert result.issues[0].message == "column headers not found"


@pytest.fixture(scope="module")
def national_expected() -> dict:
    """Hand-checked values for sample 11: the national leader tables (a Virginia Tech dynasty)."""
    return json.loads((FIXTURES / "expected" / "sample-11.json").read_text())


@pytest.mark.parametrize("category", CATEGORIES)
def test_national_tables_read_every_row_and_their_sort_column(recorded, national_expected, category):
    screen_type = f"season_{category}"
    expected = national_expected["tables"][screen_type]
    result = parse_season_players(recorded(f"sample-11_national-{category}"), screen_type)
    players = result.data["players"]
    assert result.data["team"] == "NATIONAL"
    assert result.data["sort"] == expected["sort"]
    assert [p["name"] for p in players] == expected["names"]
    assert [p["position"] for p in players] == expected["positions"]
    assert [p[expected["sort"]] for p in players] == expected["sorted_values"]
    assert {k: players[0][k] for k in expected["first_row"]} == expected["first_row"]
    assert all("low recognition confidence" in i.message for i in result.issues)


def test_an_open_player_card_and_the_button_hints_are_not_rows_or_values(recorded):
    # A full-window screenshot: the player card on the right, "Back" and "Sort" below the table.
    result = parse_season_players(recorded("sample-11_national-rushing"), "season_rushing")
    assert [p["long"] for p in result.data["players"]][:3] == [89, 80, 62]
    assert not any("two values" in i.message for i in result.issues)


def test_a_short_crop_finds_the_sort_column_from_the_arrows_room(recorded):
    # With two rows, several columns never go up; the arrow in front of YARDS decides.
    boxes = [b for b in recorded("sample-11_national-passing") if b.cy < 250]
    result = parse_season_players(boxes, "season_passing")
    assert [p["name"] for p in result.data["players"]] == ["C.Connors", "M.Lamm"]
    assert result.data["sort"] == "yards"


def test_a_sort_column_that_cant_be_told_is_flagged(recorded):
    # Without the arrow's room in front of YARDS, two rows leave several candidates.
    boxes = [replace(b, x0=760) if b.text == "YARDS" else b
             for b in recorded("sample-11_national-passing") if b.cy < 250]
    result = parse_season_players(boxes, "season_passing")
    assert result.data["sort"] is None
    assert "sort" in {i.field for i in result.issues}


def test_team_tables_have_no_sort_column(recorded):
    result = parse_season_players(recorded("sample-02_season-rushing"), "season_rushing")
    assert result.data["sort"] is None
