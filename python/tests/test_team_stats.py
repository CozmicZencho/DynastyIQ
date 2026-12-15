import dataclasses

import pytest

from parsers.team_stats import check_row, parse_team_table

SCREENS = [("sample-02_national-offense-1", "team_offense", 0), ("sample-02_national-offense-2", "team_offense", 1),
           ("sample-02_national-defense", "team_defense", None), ("sample-02_national-turnovers", "team_turnovers", None)]


def _row(result, name="Maryland"):
    return next(t for t in result.data["teams"] if t["name"] == name)


@pytest.mark.parametrize(("name", "screen", "part"), SCREENS)
def test_your_row_matches_hand_checked_values(recorded, season_expected, name, screen, part):
    want = season_expected["team_rows"][screen]
    if part is not None:
        want = want[part]
    assert _row(parse_team_table(recorded(name), screen)) == want


def test_every_team_row_is_read_with_its_rank(recorded):
    result = parse_team_table(recorded("sample-02_national-defense"), "team_defense")
    assert result.data["scope"] == "NATIONAL"
    assert len(result.data["teams"]) == 12
    assert (result.data["teams"][1]["name"], result.data["teams"][1]["rank"]) == ("SMU", 5)
    # The logo is read as stray letters left of the name; the name is what's right of it.
    assert result.data["teams"][3]["name"] == "UMass"


def test_thousands_separators_are_read(recorded):
    row = _row(parse_team_table(recorded("sample-02_national-offense-1"), "team_offense"))
    assert (row["total_yards"], row["pass_yards"], row["rush_yards"]) == (6234, 2967, 3267)


def test_a_total_that_does_not_add_up_is_noted(recorded):
    """The game's own Maryland row: 17 takeaways from 10 interceptions and 6 fumbles recovered."""
    result = parse_team_table(recorded("sample-02_national-turnovers"), "team_turnovers")
    notes = [i for i in result.issues if i.field == "Maryland.takeaways"]
    assert len(notes) == 1
    assert "17 shown, 16 added up" in notes[0].message
    # Noted, not changed.
    assert _row(result)["takeaways"] == 17


def test_per_game_values_allow_rounding_either_way():
    assert check_row("X", {"games": 9, "points": 356, "points_per_game": 39.5}) == []
    assert check_row("X", {"games": 11, "points": 739, "points_per_game": 67.2}) == []
    issues = check_row("X", {"games": 11, "points": 739, "points_per_game": 76.2})
    assert [i.field for i in issues] == ["X.points"]


def test_unreadable_value_is_flagged_not_guessed(recorded):
    boxes = [dataclasses.replace(b, text="1,65B") if b.text == "1,658" else b
             for b in recorded("sample-02_national-defense")]
    result = parse_team_table(boxes, "team_defense")
    assert _row(result)["pass_yards_allowed"] is None
    assert any(i.field == "Maryland.pass_yards_allowed" for i in result.issues)


def test_low_confidence_is_flagged(recorded):
    result = parse_team_table(recorded("sample-02_national-turnovers"), "team_turnovers")
    assert any(i.field == "Maryland.fumbles_lost" and "confidence" in i.message for i in result.issues)
    confidence = result.confidence["teams"][[t["name"] for t in result.data["teams"]].index("Maryland")]
    assert confidence["fumbles_lost"] < 0.9
