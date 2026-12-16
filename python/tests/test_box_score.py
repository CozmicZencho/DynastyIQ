import dataclasses

import pytest

from parsers.box_score import match_label, merge_box_scores, parse_box_score


def test_merged_box_score_matches_hand_checked_values(recorded, expected):
    parts = [parse_box_score(recorded("sample-01_box-score-1")), parse_box_score(recorded("sample-01_box-score-2"))]
    merged = merge_box_scores(parts)

    assert merged.data["teams"] == expected["box_score"]["teams"]
    assert merged.data["stats"] == expected["box_score"]["stats"]


def test_each_part_reads_the_scoreboard(recorded, expected):
    for name in ("sample-01_box-score-1", "sample-01_box-score-2"):
        teams = parse_box_score(recorded(name)).data["teams"]
        for got, want in zip(teams, expected["box_score"]["teams"]):
            assert got["quarters"] == want["quarters"]
            assert got["final"] == want["final"]
            assert got["rank"] == want["rank"]
            assert got["name"] == want["name"]


def test_overlapping_row_is_counted_once(recorded):
    """The 4th Down Conv. row appears on both screenshots."""
    merged = merge_box_scores(
        [parse_box_score(recorded("sample-01_box-score-1")), parse_box_score(recorded("sample-01_box-score-2"))]
    )
    assert merged.data["stats"]["fourth_down_attempts"] == [3, 1]
    assert not [i for i in merged.issues if "disagree" in i.message]


def test_missing_period_header_does_not_shift_scores(recorded):
    """Small screenshots can lose the "1" column header; columns come from the scores."""
    boxes = [b for b in recorded("sample-01_box-score-1") if not (b.text == "1" and 60 < b.cy < 75)]
    teams = parse_box_score(boxes).data["teams"]
    assert teams[0]["quarters"] == [7, 3, 10, 0]
    assert teams[1]["quarters"] == [7, 7, 14, 28]


def test_missing_value_is_reported_and_filled_from_other_part(recorded):
    first = [b for b in recorded("sample-01_box-score-1") if b.text != "0-3 (0%)"]
    part1 = parse_box_score(first)
    assert part1.data["stats"]["fourth_down_conversions"][0] is None
    assert any(i.kind == "missing" and i.field == "fourth_down_conversions[left]" for i in part1.issues)

    merged = merge_box_scores([part1, parse_box_score(recorded("sample-01_box-score-2"))])
    assert merged.data["stats"]["fourth_down_conversions"] == [0, 1]
    assert not any(i.field == "fourth_down_conversions[left]" and i.kind == "missing" for i in merged.issues)


def test_low_confidence_values_are_flagged(recorded):
    issues = parse_box_score(recorded("sample-01_box-score-1")).issues
    assert any("low recognition confidence" in i.message and i.field == "scoreboard[left]" for i in issues)


def test_disagreeing_parts_are_flagged(recorded):
    part1 = parse_box_score(recorded("sample-01_box-score-1"))
    part2 = parse_box_score(recorded("sample-01_box-score-2"))
    part2.data["stats"]["fourth_down_attempts"] = [4, 1]
    merged = merge_box_scores([part1, part2])
    assert any(i.field == "fourth_down_attempts" and "disagree" in i.message for i in merged.issues)


def test_label_matching_tolerates_misreads():
    assert match_label("T.0.P") == "T.O.P"
    assert match_label("Rushes - Yards - TDs") == "Rushes - Yards - TDs"
    assert match_label("Comp-Att-TDs") == "Comp - Att - TDs"
    assert match_label("MARYLAND") is None


def test_every_value_read_has_a_confidence(recorded):
    parts = [parse_box_score(recorded("sample-01_box-score-1")), parse_box_score(recorded("sample-01_box-score-2"))]
    merged = merge_box_scores(parts)

    confidence = merged.confidence
    assert set(confidence["stats"]) == set(merged.data["stats"])
    for name, pair in merged.data["stats"].items():
        for value, c in zip(pair, confidence["stats"][name]):
            assert (c is None) == (value is None), name
            assert c is None or 0 <= c <= 1
    # "27-101-1" was read at 0.9687, so all three of its values carry that.
    assert confidence["stats"]["rush_attempts"][0] == confidence["stats"]["rush_tds"][0] == 0.9687
    # Each team: four quarters, then the final score. The left team's "7" in Q1 was read at 0.5672.
    assert [len(team) for team in confidence["scoreboard"]] == [5, 5]
    assert min(c for team in confidence["scoreboard"] for c in team) < 0.9


def test_a_value_filled_from_the_second_screenshot_keeps_its_confidence():
    from parsers.common import ParseResult

    def part(value, c):
        return ParseResult("box_score", {"teams": [{}, {}], "stats": {"first_downs": [value, 5]}}, [],
                           {"stats": {"first_downs": [c, 0.99]}, "scoreboard": [[], []]})

    merged = merge_box_scores([part(None, None), part(8, 0.93)])
    assert merged.data["stats"]["first_downs"] == [8, 5]
    assert merged.confidence["stats"]["first_downs"] == [0.93, 0.99]


# Sample 7 (Kansas at #5 Cincinnati): the same box score cropped in different ways.

def _parse(recorded, name, keep=lambda b: True):
    return parse_box_score([b for b in recorded(name) if keep(b)])


def test_differently_cropped_parts_match_hand_checked_values(recorded, expected_07):
    """The first is cropped to the scoreboard and table; the second is the full window with its title bar."""
    merged = merge_box_scores([_parse(recorded, "sample-07_box-score-1"), _parse(recorded, "sample-07_box-score-2")])
    assert merged.data == expected_07["box_score"]
    assert merged.issues == []


@pytest.mark.parametrize("name", ["sample-07_box-score-1", "sample-07_box-score-2"])
def test_each_crop_reads_the_scoreboard_and_ranks(recorded, expected_07, name):
    teams = _parse(recorded, name).data["teams"]
    for got, want in zip(teams, expected_07["box_score"]["teams"]):
        assert got == want


def test_rank_circle_is_read_and_unranked_team_has_none(recorded):
    """Cincinnati's #5 is in its panel's corner; the coin count (25) and the panel's striped edge are not ranks."""
    result = _parse(recorded, "sample-07_box-score-2")
    assert [t["rank"] for t in result.data["teams"]] == [None, 5]
    assert not [i for i in result.issues if i.field.startswith("rank")]


def test_final_score_misread_across_both_rows_comes_from_the_score_row(recorded):
    """The grey final-score box was read as one tall "18"; the table's Score row has the same numbers."""
    result = _parse(recorded, "sample-07_box-score-1")
    assert any(b.text == "18" for b in recorded("sample-07_box-score-1"))
    assert [t["final"] for t in result.data["teams"]] == [14, 83]
    assert [len(c) for c in result.confidence["scoreboard"]] == [5, 5]
    assert not result.issues


def test_scoreboard_only_crop(recorded, expected_07):
    result = _parse(recorded, "sample-07_box-score-2", lambda b: 170 < b.cy < 432)
    assert result.data["teams"] == expected_07["box_score"]["teams"]
    assert result.data["stats"] == {}


def test_table_only_crops_merge_with_a_scoreboard(recorded, expected_07):
    """Table crops with no scoreboard: the first from the top half, the second from the bottom half."""
    top = _parse(recorded, "sample-07_box-score-1", lambda b: b.cy > 262)
    bottom = _parse(recorded, "sample-07_box-score-2", lambda b: b.cy > 432)
    assert any(i.field == "scoreboard" and i.kind == "missing" for i in bottom.issues)
    assert [t["final"] for t in top.data["teams"]] == [14, 83]  # from the Score row

    scoreboard = _parse(recorded, "sample-07_box-score-2", lambda b: 170 < b.cy < 432)
    merged = merge_box_scores([top, bottom, scoreboard])
    assert merged.data == expected_07["box_score"]
    assert merged.issues == []
    # The scoreboard's confidence comes from the screenshot with the period scores.
    assert [len(c) for c in merged.confidence["scoreboard"]] == [5, 5]


def test_rank_outside_the_top_25_is_flagged(recorded):
    boxes = [dataclasses.replace(b, text="31") if b.text == "5" and b.x0 > 1700 else b
             for b in recorded("sample-07_box-score-2")]
    result = parse_box_score(boxes)
    assert result.data["teams"][1]["rank"] is None
    assert any(i.field == "rank[right]" and "Top 25" in i.message for i in result.issues)


# Sample 8 (Georgia Tech at #25 Auburn): the stats screen shown right after a game.

def test_screen_right_after_a_game_matches_hand_checked_values(recorded, expected_08):
    """Three screenshots, "|" separators, "Possession Time", and a turnover margin beside Turnovers."""
    merged = merge_box_scores([_parse(recorded, f"sample-08_box-score-{i}") for i in (1, 2, 3)])
    assert merged.data == expected_08["box_score"]
    assert [t["rank"] for t in merged.data["teams"]] == [None, 25]


def test_punts_row_with_only_the_average_asks_for_the_count(recorded):
    """Right after a game the Punts row shows only the average: the count is reported missing, never guessed."""
    result = _parse(recorded, "sample-08_box-score-3")
    assert result.data["stats"]["punt_average"] == [38.0, 0.0]
    assert "punts" not in result.data["stats"]
    assert {i.field for i in result.issues if i.kind == "missing"} == {"punts[left]", "punts[right]"}


def test_result_column_header_is_not_a_team_name_and_a_big_logo_is_skipped(recorded):
    """"RESULT" heads the table's value columns; Georgia Tech's logo is read as a tall "GT" on its score line."""
    teams = _parse(recorded, "sample-08_box-score-3").data["teams"]
    assert [t["name"] for t in teams] == ["GEORGIA TECH", "AUBURN"]
    assert [t["short_name"] for t in teams] == ["GT", "AUB"]
