"""
``--min-score`` on ``check-fill``, ``rank-words`` and ``grid-report``: the checks count the words of that score or
more, and 0, the default, is every word.

Plan page of 2026-12-21, part 1 (`.handoff/artifacts/plan-min-score-in-the-checks-2026-12-21.md`). The grid is an
open 3x3; ``LISTED`` scores 50 and ``WEAK`` 20, so at 50 a count narrows without emptying, which FIX-A cannot show
(project ``CLAUDE.md``). One row runs on a real list.
"""

import json
from pathlib import Path

import pytest
from click.testing import CliRunner

from cli.src.cli import cli

OPEN = ["...", "...", "..."]
LISTED = "ABC DEF GHI ADG BEH CFI ADX BEY CFZ XST YUV ZWA SBB BUB BBW TBB BVB BBA XYZ".split()
WEAK = ["GDX;20", "HEY;20", "IFZ;20"]
# ADX at 20: CFZ in row 2 then holds at any score (column 0 can end ADX) and blocks at 50.
ADX_WEAK = [word for word in LISTED if word != "ADX"] + ["ADX;20"] + WEAK
REAL_LIST = Path(__file__).resolve().parents[3] / "data" / "wordlists" / "comprehensive.txt"


@pytest.fixture
def files(tmp_path):
    def write(rows=OPEN, words=LISTED + WEAK, theme=None):
        grid = tmp_path / "grid.json"
        document = {"size": len(rows), "grid": [list(row) for row in rows]}
        if theme is not None:
            document["theme"] = {"entries": [{"text": text} for text in theme]}
        grid.write_text(json.dumps(document))
        listed = tmp_path / "words.txt"
        listed.write_text("".join(f"{word}\n" if ";" in word else f"{word};50\n" for word in words))
        return str(grid), str(listed), str(tmp_path / "index")

    return write


def run(command, grid, words, index_dir, *args):
    result = CliRunner().invoke(cli, [command, grid, "-w", words, "--index-dir", index_dir, *args])
    assert result.exit_code == 0, result.output
    return json.loads(result.stdout)


def counts(found):
    return [(count["row"], count["col"], count["direction"], count["count"]) for count in found["counts"]]


def entry_at(found, row, col, direction):
    return next(
        entry for entry in found["entries"] if (entry["row"], entry["col"], entry["direction"]) == (row, col, direction)
    )


class TestCheckFill:
    def test_without_it_every_word_counts(self, files):
        assert counts(run("check-fill", *files())) == [
            (0, 0, "across", 10),
            (1, 0, "across", 9),
            (2, 0, "across", 11),
            (0, 0, "down", 10),
            (0, 1, "down", 9),
            (0, 2, "down", 11),
        ]

    def test_the_counts_are_of_the_words_of_that_score_or_more(self, files):
        found = run("check-fill", *files(), "--min-score", "50")
        assert counts(found) == [
            (0, 0, "across", 8),
            (1, 0, "across", 8),
            (2, 0, "across", 10),
            (0, 0, "down", 8),
            (0, 1, "down", 8),
            (0, 2, "down", 10),
        ]
        assert found["tightest"] == {"row": 0, "col": 0, "direction": "across", "count": 8}

    def test_an_entry_left_only_words_under_it_is_the_dead_entry(self, files):
        # Column 0 reads GD?: GDX, at 20, is its only word.
        grid = files(rows=["G..", "D..", "..."])
        assert run("check-fill", *grid)["refuted"] is False
        found = run("check-fill", *grid, "--min-score", "50")
        assert (found["refuted"], found["entry"]["pattern"], found["entry"]["direction"]) == (True, "GD?", "down")
        assert found["counts"] == []

    def test_the_word_to_take_back_is_found_at_that_score(self, files):
        # GDX typed in row 0 leaves its columns G??, D?? and X??; at 50 nothing fills rows 1 and 2 under them.
        grid = files(rows=["GDX", "...", "..."])
        assert run("check-fill", *grid, "--take-back")["take_back"] == []
        found = run("check-fill", *grid, "--take-back", "--min-score", "50")
        assert [(word["row"], word["col"], word["direction"], word["pattern"]) for word in found["take_back"]] == [
            (0, 0, "across", "GDX")
        ]

    def test_a_typed_word_under_it_is_not_judged_by_its_score(self, files):
        # Column 0 is GDX, at 20; every other word the grid needs scores 50.
        grid = files(rows=["G..", "D..", "X.."], words=["GHI", "DEF", "XYZ", "HEY", "IFZ", "GDX;20"])
        assert run("check-fill", *grid, "--min-score", "50")["refuted"] is False

    def test_on_a_real_list_every_open_entry_keeps_fewer_words_and_none_runs_out(self, tmp_path):
        grid = tmp_path / "grid.json"
        grid.write_text(json.dumps({"size": 5, "grid": [["."] * 5 for _ in range(5)]}))
        index_dir = str(tmp_path / "index")
        any_score = run("check-fill", str(grid), str(REAL_LIST), index_dir)
        at_50 = run("check-fill", str(grid), str(REAL_LIST), index_dir, "--min-score", "50")
        assert (any_score["refuted"], at_50["refuted"]) == (False, False)
        pairs = list(zip(counts(any_score), counts(at_50)))
        assert pairs and all(0 < weak[3] < every[3] for every, weak in pairs)


class TestRankWords:
    def test_the_words_are_those_of_that_score_or_more(self, files):
        grid = files()
        every = run("rank-words", *grid, "--row", "0", "--col", "0", "--direction", "down")
        found = run("rank-words", *grid, "--row", "0", "--col", "0", "--direction", "down", "--min-score", "50")
        assert "GDX" in [word["word"] for word in every["words"]]
        assert [word["word"] for word in found["words"]] == ["ABC", "ADG", "ADX", "BBA", "SBB", "TBB", "XST", "XYZ"]
        assert found["total"] == 8

    def test_drop_blocking_tries_each_word_at_that_score(self, files):
        grid = files(words=ADX_WEAK)
        where = ("--row", "2", "--col", "0", "--direction", "across", "--drop-blocking")
        assert "CFZ" in [word["word"] for word in run("rank-words", *grid, *where)["words"]]
        listed = run("rank-words", *grid, *where[:-1], "--min-score", "50")
        assert "CFZ" in [word["word"] for word in listed["words"]]
        found = run("rank-words", *grid, *where, "--min-score", "50")
        assert "CFZ" not in [word["word"] for word in found["words"]]

    def test_a_set_word_under_it_is_still_put_first_with_its_room_at_that_score(self, files):
        # XYZ at 10 finishes ADX, BEY and CFZ, each a word at 50: room 1.
        words = [word for word in LISTED if word != "XYZ"] + ["XYZ;10"]
        grid = files(rows=["ABC", "DEF", "..."], words=words, theme=["XYZ"])
        found = run("rank-words", *grid, "--row", "2", "--col", "0", "--direction", "across", "--min-score", "50")
        assert found["words"] == [
            {"word": "XYZ", "score": 10, "room": 1, "theme": True},
            {"word": "GHI", "score": 50, "room": 1},
        ]

    def test_a_set_word_that_finishes_a_crossing_as_a_word_under_it_is_not_put_first(self, files):
        # XYZ finishes column 2 as CFZ, at 20: no word of 50 or more there, so room 0.
        words = [word for word in LISTED if word != "CFZ"] + ["CFZ;20"]
        grid = files(rows=["ABC", "DEF", "..."], words=words, theme=["XYZ"])
        found = run("rank-words", *grid, "--row", "2", "--col", "0", "--direction", "across", "--min-score", "50")
        assert [word.get("theme") for word in found["words"]] == [None] * len(found["words"])


class TestGridReport:
    def test_an_open_entry_s_fits_and_left_are_of_that_score_or_more(self, files):
        grid = files()
        every = entry_at(run("grid-report", *grid), 0, 0, "across")
        found = entry_at(run("grid-report", *grid, "--min-score", "50"), 0, 0, "across")
        assert (every["fits"], every["left"]) == (22, 10)
        assert (found["fits"], found["left"]) == (19, 8)

    def test_a_finished_word_under_it_is_still_in_the_lists(self, files):
        found = run("grid-report", *files(rows=["GDX", "...", "..."]), "--min-score", "50")
        assert entry_at(found, 0, 0, "across")["in_lists"] is True

    def test_the_dead_end_is_at_that_score(self, files):
        found = run("grid-report", *files(rows=["G..", "D..", "..."]), "--min-score", "50")
        assert (found["refuted"], found["dead_entry"]["pattern"]) == (True, "GD?")


MIXED = ["ABC.", "EFGH", "IJKL", "MNO#"]
# Row 0 reads ABC? (four letters) and column 3 reads ?HL (three): they meet in the one open cell.
MIXED_WORDS = ["ABCD;50", "ABCX;20", "DHL;20", "XHL;50"]


class TestAnyScoreUpTo:
    """``--any-score-up-to N``: entries of N letters or fewer count every word, whatever ``--min-score`` says."""

    def test_a_grid_the_minimum_refutes_is_not_when_its_short_entry_counts_every_word(self, files):
        grid = files(rows=["G..", "D..", "..."])
        found = run("check-fill", *grid, "--min-score", "50", "--any-score-up-to", "3")
        assert (found["refuted"], found["entry"]) == (False, None)

    def test_with_every_entry_short_the_counts_are_those_of_no_minimum(self, files):
        grid = files()
        assert counts(run("check-fill", *grid, "--min-score", "50", "--any-score-up-to", "3")) == counts(
            run("check-fill", *grid)
        )

    def test_a_cut_off_under_every_length_changes_nothing(self, files):
        grid = files()
        assert run("check-fill", *grid, "--min-score", "50", "--any-score-up-to", "2") == run(
            "check-fill", *grid, "--min-score", "50"
        )

    def test_zero_is_none_and_is_the_default(self, files):
        grid = files()
        assert run("check-fill", *grid, "--min-score", "50", "--any-score-up-to", "0") == run(
            "check-fill", *grid, "--min-score", "50"
        )

    def test_a_longer_entry_still_counts_only_words_of_the_minimum(self, files):
        grid = files(rows=MIXED, words=MIXED_WORDS)
        assert run("check-fill", *grid, "--min-score", "50")["refuted"] is True
        found = run("check-fill", *grid, "--min-score", "50", "--any-score-up-to", "3")
        assert found["refuted"] is False
        # ABCX, at 20, is a four-letter word: it does not count, so XHL has no partner and goes with it.
        assert counts(found) == [(0, 0, "across", 1), (0, 3, "down", 1)]

    def test_a_cut_off_of_four_counts_the_weak_four_letter_word_too(self, files):
        grid = files(rows=MIXED, words=MIXED_WORDS)
        found = run("check-fill", *grid, "--min-score", "50", "--any-score-up-to", "4")
        assert counts(found) == [(0, 0, "across", 2), (0, 3, "down", 2)]

    def test_the_word_to_take_back_is_found_at_the_cut_off_too(self, files):
        # GDX typed in row 0: with every short entry counted, nothing is refuted, so nothing is named.
        grid = files(rows=["GDX", "...", "..."])
        found = run("check-fill", *grid, "--take-back", "--min-score", "50", "--any-score-up-to", "3")
        assert (found["refuted"], found["take_back"]) == (False, [])

    def test_a_negative_cut_off_is_refused(self, files):
        grid = files()
        result = CliRunner().invoke(
            cli, ["check-fill", grid[0], "-w", grid[1], "--index-dir", grid[2], "--any-score-up-to", "-1"]
        )
        assert result.exit_code != 0

    def test_rank_words_lists_a_weak_short_word(self, files):
        grid = files()
        where = ("--row", "0", "--col", "0", "--direction", "down", "--min-score", "50")
        assert "GDX" not in [word["word"] for word in run("rank-words", *grid, *where)["words"]]
        found = run("rank-words", *grid, *where, "--any-score-up-to", "3")
        assert "GDX" in [word["word"] for word in found["words"]]
        assert found["total"] == len(run("rank-words", *grid, *where[:-2])["words"])

    def test_rank_words_leaves_a_weak_word_of_a_longer_entry_out(self, files):
        grid = files(rows=MIXED, words=MIXED_WORDS)
        where = ("--row", "0", "--col", "0", "--direction", "across", "--min-score", "50", "--any-score-up-to", "3")
        assert [word["word"] for word in run("rank-words", *grid, *where)["words"]] == ["ABCD"]

    def test_rank_words_drop_blocking_tries_each_word_at_the_cut_off(self, files):
        # CFZ blocks at 50 (see TestRankWords): a cut-off under every length leaves that, one at 3 lifts it.
        grid = files(words=ADX_WEAK)
        where = ("--row", "2", "--col", "0", "--direction", "across", "--drop-blocking", "--min-score", "50")
        assert "CFZ" not in [word["word"] for word in run("rank-words", *grid, *where, "--any-score-up-to", "2")["words"]]
        assert "CFZ" in [word["word"] for word in run("rank-words", *grid, *where, "--any-score-up-to", "3")["words"]]

    def test_a_set_word_finishing_a_short_crossing_as_a_weak_word_is_put_first_at_the_cut_off(self, files):
        # ABCD finishes column 3 as DHL, at 20: a word of a short entry, so room 1 at the cut-off; at 50 alone, 0.
        words = MIXED_WORDS + ["ABCY;50", "YHL;50"]
        grid = files(rows=MIXED, words=words, theme=["ABCD"])
        where = ("--row", "0", "--col", "0", "--direction", "across", "--min-score", "50")
        assert run("rank-words", *grid, *where)["words"] == [{"word": "ABCY", "score": 50, "room": 1}]
        found = run("rank-words", *grid, *where, "--any-score-up-to", "3")
        assert found["words"][0] == {"word": "ABCD", "score": 50, "room": 1, "theme": True}

    def test_grid_report_fits_is_counted_per_entry_length(self, files):
        grid = files(rows=MIXED, words=MIXED_WORDS)
        found = run("grid-report", *grid, "--min-score", "50", "--any-score-up-to", "3")
        assert entry_at(found, 0, 0, "across")["fits"] == 1
        assert entry_at(found, 0, 3, "down")["fits"] == 2
        found = run("grid-report", *grid, "--min-score", "50", "--any-score-up-to", "4")
        assert entry_at(found, 0, 0, "across")["fits"] == 2

    def test_grid_report_dead_end_is_at_the_cut_off(self, files):
        found = run("grid-report", *files(rows=["G..", "D..", "..."]), "--min-score", "50", "--any-score-up-to", "3")
        assert (found["refuted"], found["dead_entry"]) == (False, None)

    def test_grid_report_in_lists_stays_at_any_score(self, files):
        found = run("grid-report", *files(rows=["GDX", "...", "..."]), "--min-score", "50", "--any-score-up-to", "3")
        assert entry_at(found, 0, 0, "across")["in_lists"] is True
