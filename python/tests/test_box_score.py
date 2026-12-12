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
