"""
Tests for ``crossword theme fit``: the entries of the theme set that are not on the grid, each with the
places it could go.

The command runs through ``CliRunner`` on files written in ``tmp_path``, as in
``test_rank_words_command.py``. The grid and the words are ``test_placement.py``'s open 3x3, where ``XYZ``
has two places that hold and four the proof refutes; what a place's figures are is that file's subject,
here it is which entries are listed, which places, in what order, and what the clock does.
"""

import json

import pytest
from click.testing import CliRunner

from cli.src.cli import cli
from cli.src.core.fill_check import grid_of
from cli.src.core.theme_fit import fit
from cli.src.domain.letter_bitset import LetterBitsetIndex
from cli.src.fill.word_list import WordList

OPEN = ["...", "...", "..."]
LISTED = "ABC DEF GHI ADG BEH CFI ADX BEY CFZ XST YUV ZWA SBB BUB BBW TBB BVB BBA".split()
# Three more words at 20 give row 2 a second fill (GHI, DEF, XYZ): two words a crossing at any score, one at 50.
WEAK = ["GDX;20", "HEY;20", "IFZ;20"]


def crossings(direction, count, count_any, finished=False):
    figures = {"count": count, "count_any": count_any, "finished": finished}
    if direction == "across":
        return [{"row": 0, "col": col, "direction": "down", **figures} for col in range(3)]
    return [{"row": row, "col": 0, "direction": "across", **figures} for row in range(3)]


def live(row, col, direction, count=1, count_any=1):
    # In the open 3x3 each of the three crossing entries runs from edge to edge until it is finished.
    return {
        "row": row,
        "col": col,
        "direction": direction,
        "dead_end": False,
        "dead_end_any": False,
        "room": count,
        "crossings": crossings(direction, count, count_any),
        "edge_to_edge": 3,
    }


def dead(row, col, direction):
    return {
        "row": row,
        "col": col,
        "direction": direction,
        "dead_end": True,
        "dead_end_any": True,
        "room": None,
        "crossings": [],
        "edge_to_edge": 3,
    }


# Every place of XYZ in the open grid: the two that hold first, then the four dead ends, in reading order.
XYZ_PLACES = [
    live(0, 2, "down"),
    live(2, 0, "across"),
    dead(0, 0, "across"),
    dead(0, 0, "down"),
    dead(0, 1, "down"),
    dead(1, 0, "across"),
]


def document(rows=OPEN, letters=None, entries=None):
    cells = [list(row) for row in rows]
    for (row, col), letter in (letters or {}).items():
        cells[row][col] = letter
    found = {"size": len(cells), "grid": cells}
    if entries is not None:
        found["theme"] = {"entries": [entry if isinstance(entry, dict) else {"text": entry} for entry in entries]}
    return found


@pytest.fixture
def files(tmp_path):
    def write(words=LISTED, **kwargs):
        grid = tmp_path / "grid.json"
        grid.write_text(json.dumps(document(**kwargs)))
        listed = tmp_path / "words.txt"
        listed.write_text("".join(f"{word}\n" if ";" in word else f"{word};50\n" for word in words))
        return str(grid), str(listed)

    return write


def run(grid, words=None, *args):
    lists = [] if words is None else ["-w", words]
    return CliRunner().invoke(cli, ["theme", "fit", grid, *lists, *args])


def answer(result, exit_code=0):
    assert result.exit_code == exit_code, result.output
    return json.loads(result.stdout)


def refusal(result, code):
    found = answer(result, exit_code=1)
    assert set(found) == {"success", "code", "error"}
    assert (found["success"], found["code"]) == (False, code)
    assert found["error"]


class TestTheList:
    def test_the_answer_whole(self, files):
        assert answer(run(*files(entries=["Xyz"]))) == {
            "success": True,
            "refuted": False,
            "refuted_any": False,
            "dead_entry": None,
            "on_grid": [],
            "counts": {"words": 0, "of": 1, "squares": 0},
            "entries": [{"index": 0, "text": "Xyz", "normalized": "XYZ", "length": 3, "places": XYZ_PLACES}],
            "timed_out": False,
        }

    def test_a_word_of_the_lists_gets_the_same_places(self, files):
        found = answer(run(*files(words=LISTED + ["XYZ"], entries=["Xyz"])))
        assert found["entries"][0]["places"] == XYZ_PLACES

    def test_an_entry_a_whole_entry_of_the_grid_reads_is_on_the_grid_and_not_listed(self, files):
        letters = {(2, 0): "X", (2, 1): "Y", (2, 2): "Z"}
        found = answer(run(*files(letters=letters, entries=["Abc", "x-y z"])))
        assert found["on_grid"] == [
            {"index": 1, "text": "x-y z", "normalized": "XYZ", "length": 3, "row": 2, "col": 0, "direction": "across"}
        ]
        assert found["counts"] == {"words": 1, "of": 2, "squares": 3}
        assert [entry["normalized"] for entry in found["entries"]] == ["ABC"]

    def test_squares_counts_a_square_two_theme_entries_share_once(self, files):
        letters = {(2, 0): "X", (2, 1): "Y", (2, 2): "Z", (0, 2): "C", (1, 2): "F"}
        found = answer(run(*files(letters=letters, entries=["XYZ", "CFZ"])))
        assert found["counts"] == {"words": 2, "of": 2, "squares": 5}

    def test_entries_set_aside_repeated_too_short_or_too_long_are_not_listed(self, files):
        entries = [{"text": "ABC", "aside": True}, "DEF", "D E F", "AB", "ABCD", {"text": "GHI", "centre": True}]
        found = answer(run(*files(entries=entries)))
        assert [(entry["index"], entry["normalized"]) for entry in found["entries"]] == [(1, "DEF"), (5, "GHI")]
        assert found["counts"] == {"words": 0, "of": 2, "squares": 0}

    def test_a_place_is_an_open_entry_of_the_word_s_length_whose_letters_agree(self, files):
        # Q in the corner rules out row 2 and column 0; the full row 0 is no place whatever it reads.
        letters = {(2, 0): "Q", (0, 0): "X", (0, 1): "S", (0, 2): "T"}
        found = answer(run(*files(letters=letters, entries=["XYZ", "XST"])))
        places = [(place["row"], place["col"], place["direction"]) for place in found["entries"][0]["places"]]
        assert places == [(1, 0, "across")]
        assert [entry["normalized"] for entry in found["entries"]] == ["XYZ"]

    def test_a_crossing_entry_the_word_finishes_says_so_and_counts_0_when_it_is_no_word(self, files):
        # Rows 0 and 1 are in. XYQ ends the columns ADX, BEY and CFQ: no dead end, and CFQ is in no list.
        letters = dict(zip([(row, col) for row in range(2) for col in range(3)], "ABCDEF"))
        found = answer(run(*files(letters=letters, entries=["XYQ"])))
        expected = crossings("across", 1, 1, finished=True)
        expected[2].update(count=0, count_any=0)
        assert found["entries"][0]["places"] == [
            {
                "row": 2,
                "col": 0,
                "direction": "across",
                "dead_end": False,
                "dead_end_any": False,
                "room": 0,
                "crossings": expected,
                "edge_to_edge": 0,
            }
        ]

    def test_a_word_longer_or_shorter_than_every_entry_has_no_place(self, files):
        found = answer(run(*files(rows=["....", "....", "....", "...."], words=["ABCD"], entries=["XYZ"])))
        assert found["entries"] == [{"index": 0, "text": "XYZ", "normalized": "XYZ", "length": 3, "places": []}]

    def test_a_file_without_a_theme_set_lists_nothing(self, files):
        assert answer(run(*files())) == {
            "success": True,
            "refuted": False,
            "refuted_any": False,
            "dead_entry": None,
            "on_grid": [],
            "counts": {"words": 0, "of": 0, "squares": 0},
            "entries": [],
            "timed_out": False,
        }

    def test_the_grid_file_is_not_changed(self, files):
        grid, words = files(entries=["XYZ"])
        before = open(grid).read()
        answer(run(grid, words))
        assert open(grid).read() == before


class TestAGridThatIsADeadEndAsItStands:
    """Every place is then flagged for the same reason, so the answer says it once and names the entry to free."""

    ROW_0 = {"row": 0, "col": 0, "direction": "across", "length": 3, "pattern": "Q??", "cells": [[0, 0], [0, 1], [0, 2]]}
    COL_0 = {"row": 0, "col": 0, "direction": "down", "length": 3, "pattern": "GD?", "cells": [[0, 0], [1, 0], [2, 0]]}

    def test_the_answer_says_so_and_names_the_entry_the_check_names(self, files):
        found = answer(run(*files(letters={(0, 0): "Q"}, entries=["XYZ"])))
        assert (found["refuted"], found["refuted_any"], found["dead_entry"]) == (True, True, self.ROW_0)
        assert [place["dead_end"] for place in found["entries"][0]["places"]] == [True] * 4

    def test_at_a_minimum_score_it_is_said_for_that_score_and_for_any(self, files):
        # Column 0 reads GD?: GDX, at 20, is its only word, and the fill under it is GHI, DEF, XYZ.
        letters = {(0, 0): "G", (1, 0): "D"}
        words = LISTED + WEAK + ["XYZ"]
        found = answer(run(*files(words=words, letters=letters, entries=["XYZ"]), "--min-score", "50"))
        assert (found["refuted"], found["refuted_any"], found["dead_entry"]) == (True, False, self.COL_0)

    def test_a_word_in_no_list_can_still_be_what_frees_it(self, files):
        # Row 2 reads XY?: no word of the lists fits it, so the grid is a dead end until XYZ finishes the entry.
        found = answer(run(*files(letters={(2, 0): "X", (2, 1): "Y"}, entries=["XYZ"])))
        places = found["entries"][0]["places"]
        assert found["refuted"] is True
        assert places[0] == live(2, 0, "across")
        assert [place["dead_end"] for place in places[1:]] == [True] * 3


class TestTheMinimumScore:
    """``--min-score`` counts and flags with the words of that score or more, and adds the any-score figures."""

    def test_without_it_the_two_figures_are_the_same(self, files):
        found = answer(run(*files(words=LISTED + WEAK, entries=["XYZ"])))
        assert found["entries"][0]["places"][0] == live(0, 2, "down", count=2, count_any=2)

    def test_with_it_a_crossing_counts_the_words_of_that_score_and_then_those_of_any(self, files):
        found = answer(run(*files(words=LISTED + WEAK, entries=["XYZ"]), "--min-score", "50"))
        assert found["entries"][0]["places"][:2] == [
            live(0, 2, "down", count=1, count_any=2),
            live(2, 0, "across", count=1, count_any=2),
        ]

    def test_a_dead_end_at_that_score_is_flagged_and_keeps_what_any_score_leaves(self, files):
        # ADX at 20: at 50 no word ends column 0 under XYZ, at any score ADX and GDX do.
        words = [word for word in LISTED if word != "ADX"] + ["ADX;20"] + WEAK
        found = answer(run(*files(words=words, entries=["XYZ"]), "--min-score", "50"))
        place = next(place for place in found["entries"][0]["places"] if (place["row"], place["direction"]) == (2, "across"))
        assert place == {
            "row": 2,
            "col": 0,
            "direction": "across",
            "dead_end": True,
            "dead_end_any": False,
            "room": None,
            "crossings": crossings("across", None, 2),
            "edge_to_edge": 3,
        }

    def test_the_order_is_by_the_figures_at_that_score_not_by_those_at_any(self, files):
        # At 50 all six places are dead ends, so they stay in reading order; at any score two of them hold.
        words = [word for word in LISTED if word != "ADX"] + ["ADX;20"] + WEAK
        places = answer(run(*files(words=words, entries=["XYZ"]), "--min-score", "50"))["entries"][0]["places"]
        assert [(place["row"], place["col"], place["direction"]) for place in places] == [
            (0, 0, "across"),
            (0, 0, "down"),
            (0, 1, "down"),
            (0, 2, "down"),
            (1, 0, "across"),
            (2, 0, "across"),
        ]
        assert [place["dead_end_any"] for place in places] == [True, True, True, False, True, False]

    def test_a_finished_crossing_that_reads_a_word_under_it_counts_0_and_1_at_any_score(self, files):
        # Rows 0 and 1 are in. XYQ ends column 2 as CFQ, a word of the lists at 20: no word at 50, one at any.
        letters = dict(zip([(row, col) for row in range(2) for col in range(3)], "ABCDEF"))
        found = answer(run(*files(words=LISTED + ["CFQ;20"], letters=letters, entries=["XYQ"]), "--min-score", "50"))
        expected = crossings("across", 1, 1, finished=True)
        expected[2].update(count=0, count_any=1)
        assert found["entries"][0]["places"] == [
            {
                "row": 2,
                "col": 0,
                "direction": "across",
                "dead_end": False,
                "dead_end_any": False,
                "room": 0,
                "crossings": expected,
                "edge_to_edge": 0,
            }
        ]

    def test_a_minimum_below_zero_is_refused(self, files):
        result = run(*files(entries=["XYZ"]), "--min-score", "-1")
        assert result.exit_code == 2


# test_min_score_in_checks.py's grid: row 0 reads ABC? (four letters), column 3 ?HL (three), one open cell.
MIXED = ["ABC.", "EFGH", "IJKL", "MNO#"]
MIXED_WORDS = ["ABCD;50", "ABCX;20", "DHL;20", "XHL;50"]


class TestAnyScoreUpTo:
    """``--any-score-up-to N``: as ``check-fill``'s, entries of N letters or fewer count every word."""

    def test_with_every_entry_short_the_answer_is_that_of_no_minimum(self, files):
        grid = files(words=LISTED + WEAK, entries=["XYZ"])
        assert answer(run(*grid, "--min-score", "50", "--any-score-up-to", "3")) == answer(run(*grid))

    def test_zero_is_none_and_is_the_default(self, files):
        grid = files(words=LISTED + WEAK, entries=["XYZ"])
        assert answer(run(*grid, "--min-score", "50", "--any-score-up-to", "0")) == answer(run(*grid, "--min-score", "50"))

    def test_the_grid_as_it_stands_is_judged_at_the_cut_off(self, files):
        grid = files(rows=MIXED, words=MIXED_WORDS, entries=["XHL"])
        assert answer(run(*grid, "--min-score", "50"))["refuted"] is True
        assert answer(run(*grid, "--min-score", "50", "--any-score-up-to", "3"))["refuted"] is False

    def test_a_longer_crossing_entry_still_counts_only_words_of_the_minimum(self, files):
        # XHL down column 3 finishes row 0 as ABCX, a four-letter word at 20: no word at 50, one at any score.
        grid = files(rows=MIXED, words=MIXED_WORDS, entries=["XHL"])
        place = answer(run(*grid, "--min-score", "50", "--any-score-up-to", "3"))["entries"][0]["places"][0]
        assert (place["row"], place["col"], place["direction"]) == (0, 3, "down")
        assert [(c["row"], c["col"], c["count"], c["count_any"]) for c in place["crossings"]] == [(0, 0, 0, 1)]

    def test_a_cut_off_below_zero_is_refused(self, files):
        result = run(*files(entries=["XYZ"]), "--any-score-up-to", "-1")
        assert result.exit_code == 2


class TestTheClock:
    """``fit`` reads its clock once to start and once before each trial; out of time, the rest are not tried."""

    def found(self, reads, min_score=0):
        times = iter(reads)
        index = LetterBitsetIndex.from_word_list(WordList([(word, 50) for word in LISTED]))
        data = document(entries=["XYZ"])
        return fit(data, grid_of(data), index, min_score=min_score, budget_seconds=1.0, clock=lambda: next(times))

    def test_within_the_time_every_place_is_tried(self):
        found = self.found([0.0] * 7)
        assert found["timed_out"] is False
        assert found["entries"][0]["places"] == XYZ_PLACES

    def test_out_of_time_the_places_left_are_not_tried_and_the_answer_says_so(self):
        found = self.found([0.0, 0.0, 0.0, 0.0] + [1.0] * 3)  # three trials, then the budget is spent
        places = found["entries"][0]["places"]
        assert found["timed_out"] is True
        untried = [place for place in places if place["dead_end"] is None]
        assert len(untried) == 3
        assert all(place["room"] is None and place["crossings"] == [] for place in untried)
        assert all(place["dead_end_any"] is None for place in untried)
        assert all(place["edge_to_edge"] == 3 for place in untried)

    def test_the_trials_at_the_minimum_come_first_and_those_at_any_score_take_what_time_is_left(self):
        found = self.found([0.0] * 9 + [1.0] * 4, min_score=50)  # six at 50, two at any score, then no time
        places = found["entries"][0]["places"]
        assert found["timed_out"] is True
        assert all(place["dead_end"] is not None for place in places)
        assert [place["dead_end_any"] is None for place in places] == [False, False, True, True, True, True]

    def test_a_place_not_tried_sorts_after_those_that_hold_and_before_the_dead_ends(self):
        places = self.found([0.0, 0.0, 0.0, 0.0] + [1.0] * 3)["entries"][0]["places"]
        order = {False: 0, None: 1, True: 2}
        ranks = [order[place["dead_end"]] for place in places]
        assert ranks == sorted(ranks)
        assert set(ranks) == {0, 1, 2}


class TestEdgeToEdge:
    """``edge_to_edge``: the crossing entries still open and as long as the grid's side, the word written."""

    # Column 0 is five squares long, columns 1 and 2 three.
    MIXED_LENGTHS = ["...##", "...##", "...##", ".####", ".####"]

    def edges(self, found, entry=0):
        return {(p["row"], p["col"], p["direction"]): p["edge_to_edge"] for p in found["entries"][entry]["places"]}

    def test_only_the_crossing_entries_of_the_full_side_count(self, files):
        found = answer(run(*files(rows=self.MIXED_LENGTHS, entries=["XYZ"])))
        assert self.edges(found) == {
            (0, 0, "across"): 1,
            (1, 0, "across"): 1,
            (2, 0, "across"): 1,
            (0, 1, "down"): 0,
            (0, 2, "down"): 0,
        }

    def test_an_entry_the_word_finishes_is_not_counted(self, files):
        # Row 0 reads AB?: a word down column 2 finishes it, and rows 1 and 2 stay open.
        found = answer(run(*files(letters={(0, 0): "A", (0, 1): "B"}, entries=["XYZ"])))
        assert self.edges(found)[(0, 2, "down")] == 2

    def test_the_word_s_own_length_does_not_count(self, files):
        rows = [".....", ".....", ".....", "#####", "#####"]
        found = answer(run(*files(rows=rows, words=["ABCDE"], entries=["ABCDE"])))
        assert self.edges(found) == {(0, 0, "across"): 0, (1, 0, "across"): 0, (2, 0, "across"): 0}

    def test_a_block_in_a_black_frame_has_none(self, files):
        rows = ["...##", "...##", "...##", "#####", "#####"]
        found = answer(run(*files(rows=rows, entries=["XYZ"])))
        assert set(self.edges(found).values()) == {0}
        assert len(self.edges(found)) == 6


class TestTheSize:
    def test_a_file_without_size_is_read_as_the_grid_reader_reads_it(self, tmp_path):
        # The grid reader takes the side from the rows; theme report alone would refuse a file without "size".
        with_size = tmp_path / "with.json"
        with_size.write_text(json.dumps(document(entries=["Xyz"])))
        without = tmp_path / "without.json"
        without.write_text(json.dumps({key: value for key, value in document(entries=["Xyz"]).items() if key != "size"}))
        listed = tmp_path / "words.txt"
        listed.write_text("".join(f"{word};50\n" for word in LISTED))
        assert answer(run(str(without), str(listed))) == answer(run(str(with_size), str(listed)))


class TestRefusals:
    def test_a_grid_file_that_cannot_be_read(self, files, tmp_path):
        _, words = files()
        refusal(run(str(tmp_path / "absent.json"), words), "INVALID_GRID")

    def test_a_theme_set_theme_report_refuses(self, files):
        refusal(run(*files(entries=[{"text": "ABC", "aside": "yes"}])), "INVALID_THEME")

    def test_no_word_list(self, files):
        grid, _ = files(entries=["XYZ"])
        refusal(run(grid), "NO_WORDLIST")

    def test_a_word_list_that_cannot_be_read(self, files, tmp_path):
        grid, _ = files(entries=["XYZ"])
        refusal(run(grid, str(tmp_path / "absent.txt")), "INVALID_WORDLIST")
