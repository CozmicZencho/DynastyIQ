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


def test_bowl_weeks_and_the_national_championship_are_numbered_like_the_app(recorded):
    # The end of a season, hand-checked against sample-03_schedule-end.png. The game shows the first bowl
    # week by its number ("16"), then "Bowl 2", "Bowl 3" and "Nat'l Champ"; the app numbers them 17 to 20.
    result = parse_schedule(recorded("sample-03_schedule-end"))
    weeks = [(w["label"], w["week"], w["bye"], w.get("opponent"), w.get("team_score"), w.get("opponent_score"))
             for w in result.data["weeks"]]
    assert weeks == [
        ("11", 11, False, "Illinois", 63, 10),
        ("12", 12, False, "Michigan", 42, 21),
        ("13", 13, False, "Washington", 48, 14),
        ("Conf Champ", 16, False, "USC", 35, 0),
        ("16", 17, True, None, None, None),
        ("Bowl 2", 18, False, "UAB", 59, 10),
        ("Bowl 3", 19, False, "East Carolina", 45, 16),
        ("Nat'I Champ", 20, False, "Colorado", 45, 7),
    ]
    assert not [i for i in result.issues if i.field.endswith(".week")]


def test_week_labels():
    from parsers.schedule import _week_number

    assert [_week_number(t) for t in ["0", "15", "Conf Champ", "16", "17", "Bowl 2", "Bowl 4", "Nat'l Champ",
                                      "NAT'L CHAMP", "Nat'I Champ", "Bowl?"]] == [
        0, 15, 16, 17, 17, 18, 20, 20, 20, 20, None]


def test_logo_text_read_into_the_name_is_left_out(recorded):
    # UCLA's script logo is read with the name, as "Uela 16 UCLA" (sample-03_schedule-start.png, hand-checked).
    result = parse_schedule(recorded("sample-03_schedule-start"))
    opponents = {w["week"]: w.get("opponent") for w in result.data["weeks"]}
    assert opponents == {0: None, 1: "Oklahoma", 2: "Virginia", 3: "NC State", 4: "Rutgers", 5: None,
                         6: "Indiana", 7: "Michigan State", 8: "UCLA"}
    assert result.issues == []


def test_unranked_logo_text_is_dropped_by_position_and_flagged():
    from parsers.schedule import _without_logo
    from recognition.boxes import TextBox

    # Names start at x=466; "Uela UCLA" starts at the logo, 53 pixels to the left.
    name, dropped = _without_logo(TextBox(413, 0, 503, 20, "Uela UCLA", 0.99), 466.0, 10.0)
    assert (name, dropped) == ("UCLA", True)
    # A long name that starts where names start keeps every word.
    assert _without_logo(TextBox(466, 0, 600, 20, "Michigan State", 0.99), 466.0, 10.0) == ("Michigan State", False)
