import pytest

from parsers.season_players import check_player, parse_season_players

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
    assert result.data == {"team": None, "players": []}
    assert result.issues[0].message == "column headers not found"
