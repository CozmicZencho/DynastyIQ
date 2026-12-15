import dataclasses

from parsers.schedule import merge_schedules, parse_schedule


def _both(recorded):
    return [parse_schedule(recorded(f"sample-02_schedule-{i}")) for i in (1, 2)]


def test_matches_hand_checked_values(recorded, season_expected):
    merged = merge_schedules(_both(recorded))
    assert merged.data == season_expected["schedule"]
    assert merged.issues == []


def test_each_screenshot_reads_its_own_weeks(recorded):
    first, second = _both(recorded)
    assert [w["week"] for w in first.data["weeks"]] == list(range(9))
    assert [w["week"] for w in second.data["weeks"]] == [8, 9, 10, 11, 12, 13, 14, 15, 16]
    assert first.data["team"] == second.data["team"] == "MARYLAND"


def test_rank_before_an_opponent_is_left_out(recorded):
    week3 = parse_schedule(recorded("sample-02_schedule-1")).data["weeks"][3]
    assert week3["opponent"] == "Pittsburgh"


def test_a_game_not_yet_played_has_no_score(recorded):
    week14 = next(w for w in parse_schedule(recorded("sample-02_schedule-2")).data["weeks"] if w["week"] == 14)
    assert (week14["result"], week14["team_score"], week14["opponent_score"]) == (None, None, None)


def test_a_loss_puts_the_lower_score_on_the_team(recorded):
    boxes = [dataclasses.replace(b, text="L 10-49") if b.text == "W 49-10" else b
             for b in recorded("sample-02_schedule-1")]
    week1 = parse_schedule(boxes).data["weeks"][1]
    assert (week1["result"], week1["team_score"], week1["opponent_score"]) == ("loss", 10, 49)


def test_unreadable_result_is_flagged_not_guessed(recorded):
    boxes = [dataclasses.replace(b, text="W 4910") if b.text == "W 49-10" else b
             for b in recorded("sample-02_schedule-1")]
    result = parse_schedule(boxes)
    assert result.data["weeks"][1]["team_score"] is None
    assert any(i.field == "week 1.result" for i in result.issues)


def test_low_confidence_opponent_is_flagged(recorded):
    boxes = [dataclasses.replace(b, confidence=0.6) if b.text == "Duke" else b
             for b in recorded("sample-02_schedule-1")]
    result = parse_schedule(boxes)
    assert result.data["weeks"][5]["opponent"] == "Duke"
    assert result.confidence["weeks"][5]["opponent"] == 0.6
    assert any(i.field == "week 5.opponent" for i in result.issues)


def test_overlapping_screenshots_that_disagree_are_reported(recorded):
    first, second = _both(recorded)
    second.data["weeks"][0] = {**second.data["weeks"][0], "team_score": 36}
    merged = merge_schedules([first, second])
    assert merged.data["weeks"][8]["team_score"] == 63
    assert any(i.field == "week 8.team_score" for i in merged.issues)
