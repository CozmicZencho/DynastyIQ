"""The Top 25 screens: poll tables, the End of Season Recap's Top 25 grid, and the playoff bracket (sample 10)."""

import json

import pytest

from classifiers.screen import ScreenType, classify
from main import recognize
from parsers.rankings import merge_polls, parse_bracket, parse_poll_table, parse_top_25_grid
from recognition.boxes import TextBox

from .conftest import FIXTURES

EXPECTED = json.loads((FIXTURES / "expected" / "sample-10.json").read_text())
COLUMNS = EXPECTED["columns"]


def _rows(entries):
    return [[e[k] for k in COLUMNS] for e in entries]


@pytest.mark.parametrize(("name", "screen"), [
    ("sample-10_media-poll", ScreenType.POLL), ("sample-10_coaches-poll-1", ScreenType.POLL),
    ("sample-10_coaches-poll-2", ScreenType.POLL), ("sample-10_top-25-recap", ScreenType.POLL),
    ("sample-10_top-25-cropped", ScreenType.POLL), ("sample-10_cfp-bracket", ScreenType.CFP_BRACKET),
])
def test_top_25_screens_are_recognized(recorded, name, screen):
    assert classify(recorded(name)) is screen


def test_the_media_poll_is_read_with_votes_points_and_last_week(recorded):
    result = parse_poll_table(recorded("sample-10_media-poll"))
    assert result.data["poll"] == "ap"
    assert _rows(result.data["entries"]) == EXPECTED["media"]
    # Clemson's 987 was read at 0.86, so it is flagged; nothing else is.
    assert [i.field for i in result.issues] == ["rank.8.points"]


def test_ranks_hidden_by_their_arrows_come_from_the_rows_order(recorded):
    """OCR missed the rank beside the arrow on half the rows (and on the highlighted row)."""
    result = parse_poll_table(recorded("sample-10_media-poll"))
    assert [e["rank"] for e in result.data["entries"]] == list(range(1, 13))
    assert all(c["rank"] >= 0.97 for c in result.confidence["entries"])


def test_the_side_panel_and_the_logos_are_left_out(recorded):
    """Coaches poll, full window: the selected team's card on the right says MARYLAND, TERRAPINS, 99."""
    result = parse_poll_table(recorded("sample-10_coaches-poll-1"))
    assert result.data["poll"] == "coaches"
    names = [e["name"] for e in result.data["entries"]]
    assert "MARYLAND" not in names and "TERRAPINS" not in names
    assert names[6] == "LSU"  # the logo read "LSU" too


def test_scrolled_screenshots_of_one_poll_are_joined(recorded):
    parts = [parse_poll_table(recorded(n)) for n in ("sample-10_coaches-poll-1", "sample-10_coaches-poll-2")]
    [coaches] = merge_polls(parts)
    assert coaches["poll"] == "coaches"
    assert _rows(coaches["entries"]) == EXPECTED["coaches"]
    assert coaches["issues"] == []


def test_a_row_that_disagrees_between_screenshots_is_noted(recorded):
    first = parse_poll_table(recorded("sample-10_coaches-poll-1"))
    second = parse_poll_table(recorded("sample-10_coaches-poll-2"))
    second.data["entries"][0]["name"] = "Oregon"
    [coaches] = merge_polls([first, second])
    assert any("rank 11 shows" in i["message"] for i in coaches["issues"])


@pytest.mark.parametrize("name", ["sample-10_top-25-recap", "sample-10_top-25-cropped"])
def test_the_top_25_grid_is_read_whatever_the_crop(recorded, name):
    result = parse_top_25_grid(recorded(name))
    rows = [[e["rank"], e["name"], e["record"]] for e in result.data["entries"]]
    assert rows == EXPECTED["final_top_25"]
    assert result.issues == []


def test_the_recap_title_makes_the_grid_the_final_poll(recorded):
    full = parse_top_25_grid(recorded("sample-10_top-25-recap")).data
    cropped = parse_top_25_grid(recorded("sample-10_top-25-cropped")).data
    assert (full["final"], full["season"], full["poll"]) == (True, 2031, None)
    assert (cropped["final"], cropped["season"]) == (None, None)


def test_the_bracket_gives_seeds_ranks_scores_and_the_champion(recorded):
    result = parse_bracket(recorded("sample-10_cfp-bracket"))
    want = EXPECTED["bracket"]
    data = result.data
    assert (data["season"], data["champion"]) == (want["season"], want["champion"])
    assert [[s["seed"], s["name"], s["rank"], s["automatic"]] for s in data["seeds"]] == want["seeds"]
    games = [[g["round"], g["slot"], [t["seed"] for t in g["teams"]], [t["score"] for t in g["teams"]],
              g["winner_seed"]] for g in data["games"]]
    assert games == want["games"]
    # Two seeds were read unclearly (0.51 and 0.67); right, but flagged.
    assert [i.message for i in result.issues] == ["OKLAHOMA: check the seed (4)", "LSU: check the seed (7)"]


def test_a_seed_missed_by_ocr_is_worked_out_only_when_one_is_left(recorded):
    """Nebraska's thin "1" isn't read; it is the only team without a seed, and seed 1 the only one left."""
    result = parse_bracket(recorded("sample-10_cfp-bracket"))
    nebraska = result.data["seeds"][0]
    assert (nebraska["seed"], nebraska["name"]) == (1, "NEBRASKA")
    assert result.confidence["seeds"][0]["seed"] < 0.97  # shown as "fairly sure"

    boxes = [b for b in recorded("sample-10_cfp-bracket") if b.text != "2"]  # lose SMU's seed too
    result = parse_bracket(boxes)
    assert {s["name"] for s in result.data["seeds"]} == {s[1] for s in EXPECTED["bracket"]["seeds"]} - {
        "NEBRASKA", "SMU"}
    assert any(i.message == "seed 1 was not found" for i in result.issues)


def test_a_score_that_disagrees_with_who_moved_on_is_flagged(recorded):
    boxes = [TextBox(b.x0, b.y0, b.x1, b.y1, "20" if (b.text == "38" and b.x0 > 800) else b.text, b.confidence)
             for b in recorded("sample-10_cfp-bracket")]
    result = parse_bracket(boxes)
    assert any(i.field == "games.quarterfinal.2" and "moved on" in i.message for i in result.issues)


def test_the_engine_output_carries_polls_and_the_bracket(recorded):
    names = ["sample-10_media-poll", "sample-10_coaches-poll-1", "sample-10_coaches-poll-2",
             "sample-10_top-25-recap", "sample-10_cfp-bracket"]
    output = recognize(names, read=recorded)
    polls = {(p["poll"], p["layout"]): p for p in output["polls"]}
    assert set(polls) == {("ap", "table"), ("coaches", "table"), (None, "grid")}
    assert len(polls[("coaches", "table")]["entries"]) == 22
    assert polls[(None, "grid")]["final"] is True
    assert output["bracket"]["data"]["champion"] == "MARYLAND"
