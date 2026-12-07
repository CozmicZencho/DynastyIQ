import copy

from validation.checks import check_box_score, check_players_against_box


def test_sample_box_score_is_consistent(expected):
    assert check_box_score(expected["box_score"]) == []


def test_inconsistent_total_yards_is_flagged(expected):
    box = copy.deepcopy(expected["box_score"])
    box["stats"]["total_yards"][1] = 678  # misread 687
    issues = check_box_score(box)
    assert [i.field for i in issues] == ["total_yards[right]"]
    assert "MARYLAND" in issues[0].message


def test_scoreboard_and_box_score_must_agree(expected):
    box = copy.deepcopy(expected["box_score"])
    box["stats"]["score"][0] = 26
    assert any(i.field == "score[left]" for i in check_box_score(box))


def test_player_totals_flag_the_games_own_discrepancies(expected):
    """The sample game's screens disagree with each other; checks flag, never fix."""
    box = expected["box_score"]
    fields = sorted(
        i.field
        for category in ("passing", "rushing", "receiving")
        for i in check_players_against_box(box, category, expected[category])
    )
    assert fields == ["passing.completions[right]", "receiving.receptions[right]", "rushing.carries[right]"]


def test_player_table_for_unknown_team(expected):
    table = dict(expected["passing"], team="OREGON")
    issues = check_players_against_box(expected["box_score"], "passing", table)
    assert "not one of the box score teams" in issues[0].message
