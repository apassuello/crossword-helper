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
from cli.src.core import area_search
from cli.src.core import theme_fit as theme_fit_module
from cli.src.core.conventions import ConventionHelper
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

    def test_a_word_two_entries_of_the_grid_read_is_on_the_grid_once_at_the_first_in_slot_order(self, files):
        # Row 2 and column 2 both read XYZ. The across entry is first in slot order, the down one starts higher.
        letters = {(2, 0): "X", (2, 1): "Y", (2, 2): "Z", (0, 2): "X", (1, 2): "Y"}
        found = answer(run(*files(letters=letters, entries=["XYZ"])))
        assert found["on_grid"] == [
            {"index": 0, "text": "XYZ", "normalized": "XYZ", "length": 3, "row": 2, "col": 0, "direction": "across"}
        ]
        assert found["counts"] == {"words": 1, "of": 1, "squares": 3}
        assert found["entries"] == []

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


# What --word adds: docs/superpowers/plans/2026-12-25-places-for-a-word.md, "What must be true", items 1 to 5.

NEW_KEYS = {"pattern_in", "corners", "corners_timed_out"}
TODAY_KEYS = {"success", "refuted", "refuted_any", "dead_entry", "on_grid", "counts", "entries", "timed_out"}


def corners(*states):
    """The four corners of a 7x7 as ``check-fill --corners`` gives them."""
    places = [("top left", 0, 0), ("top right", 0, 4), ("bottom left", 4, 0), ("bottom right", 4, 4)]
    return [
        {"corner": name, "row": row, "col": col, "size": 3, "state": state} for (name, row, col), state in zip(places, states)
    ]


def at(place):
    return (place["row"], place["col"], place["direction"])


def written(rows, place, word):
    """The letters of ``word`` at ``place``, as ``{(row, col): letter}``."""
    row, col, direction = place
    down = direction == "down"
    return {(row + i * down, col + i * (not down)): letter for i, letter in enumerate(word)}


def check_corners(files, rows, words, letters=None, options=()):
    """``check-fill --corners`` on the grid of ``rows`` with ``letters``: the answer the new keys are held to."""
    grid, listed = files(rows=rows, words=words, letters=letters)
    result = CliRunner().invoke(cli, ["check-fill", grid, "-w", listed, "--corners", *options])
    return answer(result)


def pattern_in_of(files, rows, words, letters=None):
    grid, listed = files(rows=rows, words=words, letters=letters)
    return answer(CliRunner().invoke(cli, ["grid-report", grid, "-w", listed, "--state"]))["pattern_in"]


def ask(files, word, *options, rows=OPEN, words=LISTED, **kwargs):
    return answer(run(*files(rows=rows, words=words, **kwargs), "--word", word, *options))


PARITY = "AKA BKB ANA BNB AMA BMB ALB BLA".split()
# Top left is the ring of test_area_search.py: a 3x3 with a black centre, K, M, N and L in the middle of its sides.
# It has a fill only with ALA in its bottom entry. Written anywhere else, ALA is used up and the corner has none,
# which the check does not see. Written at BLOCKED, ALA leaves the entry down column 5 as Q?L, which no word fits.
TAKEN_ROWS = [".K.#...", "M#N#.##", ".L.#.##", "#######", "...##Q#", "#####.#", "####..."]
TAKEN_WORDS = PARITY + ["ALA", "QGB", "XBX"]
TOP_ACROSS, TOP_DOWN, IN_RING = (0, 4, "across"), (0, 4, "down"), (2, 0, "across")
LEFT, BLOCKED = (4, 0, "across"), (6, 4, "across")
TAKEN_STATES = {
    TOP_ACROSS: ("no_fill", "fill", "fill", "fill"),
    TOP_DOWN: ("no_fill", "fill", "fill", "fill"),
    IN_RING: ("fill", "fill", "fill", "fill"),
    LEFT: ("no_fill", "fill", "full", "fill"),
}

# Three places that hold, their room rising in reading order, and one dead end.
CLOCK_ROWS = ["...#...", "####.##", "####Z##", "#######", "...#...", "##.#.##", "##Z#Y##"]
CLOCK_WORDS = "QAZ SAZ SBZ SCZ MAY MOP AAS".split()
NO_ROOM, ROOM_1, ROOM_3, DEAD = (0, 0, "across"), (0, 4, "across"), (4, 0, "across"), (4, 4, "across")
TODAY = [ROOM_3, ROOM_1, NO_ROOM, DEAD]


class CornerStates:
    """
    In place of ``corner_states``: notes the places searched, moves the clock ``step`` seconds for each and
    ``standing`` seconds for the grid as it stands, whose search is no part of the ten seconds.
    """

    def __init__(self, now, step, states, standing):
        self.now, self.step, self.states, self.standing = now, step, states, standing
        self.searched, self.options = [], []

    def __call__(self, grid, index, **options):
        seen = ["".join(grid.get_cell(row, col) for col in range(7)) for row in range(7)]
        if seen == CLOCK_ROWS:
            self.now[0] += self.standing
            return corners("fill", "fill", "fill", "fill")
        for place in TODAY:
            cells = [list(row) for row in CLOCK_ROWS]
            for (row, col), letter in written(CLOCK_ROWS, place, "QRS").items():
                cells[row][col] = letter
            if seen == ["".join(row) for row in cells]:
                self.searched.append(place)
                self.options.append(options)
                self.now[0] += self.step
                return corners(*self.states.get(place, ("fill",) * 4))
        raise AssertionError(f"corner_states was given a grid with no place written: {seen}")


class TestTheWord:
    """``--word WORD`` lists that word alone, whatever the theme set holds."""

    ENTRY = {"index": 0, "text": "x-y z", "normalized": "XYZ", "length": 3}

    def test_that_word_alone_is_listed_with_the_keys_of_today(self, files):
        found = ask(files, "x-y z", entries=["Abc", "DEF", "Xyz"])
        assert set(found) == TODAY_KEYS | NEW_KEYS
        assert found["entries"] == [{**self.ENTRY, "places": [{**place, "corners": None} for place in XYZ_PLACES]}]
        assert found["on_grid"] == []
        assert found["counts"] == {"words": 0, "of": 1, "squares": 0}

    def test_the_grid_form_is_that_of_an_entry_of_a_theme_set(self, files):
        rows = ["." * 7, *["#" * 7] * 6]
        found = ask(files, "Tina Fey", rows=rows, words=["ABCDEFG"])
        assert [(e["text"], e["normalized"], e["length"]) for e in found["entries"]] == [("Tina Fey", "TINAFEY", 7)]

    def test_an_entry_set_aside_in_the_file_is_no_bar_to_its_word(self, files):
        found = ask(files, "XYZ", entries=[{"text": "XYZ", "aside": True}])
        assert [entry["normalized"] for entry in found["entries"]] == ["XYZ"]

    def test_the_entries_of_the_set_that_are_on_the_grid_are_not_counted(self, files):
        letters = {(0, 0): "A", (0, 1): "B", (0, 2): "C"}
        found = ask(files, "XYZ", entries=["ABC"], letters=letters)
        assert (found["on_grid"], found["counts"]) == ([], {"words": 0, "of": 1, "squares": 0})

    def test_a_word_a_whole_entry_of_the_grid_reads_is_on_the_grid(self, files):
        letters = {(2, 0): "X", (2, 1): "Y", (2, 2): "Z"}
        found = ask(files, "x-y z", entries=["Abc"], letters=letters)
        assert found["on_grid"] == [{**self.ENTRY, "row": 2, "col": 0, "direction": "across"}]
        assert found["entries"] == []
        assert found["counts"] == {"words": 1, "of": 1, "squares": 3}

    def test_a_word_no_entry_has_the_length_of_is_listed_with_no_place(self, files):
        rows = ["...#...", *["#######"] * 5, "...#..."]
        found = ask(files, "ABCDEFG", rows=rows)
        assert [(entry["normalized"], entry["places"]) for entry in found["entries"]] == [("ABCDEFG", [])]

    @pytest.mark.parametrize(
        "theme",
        [{"entries": [{"text": "ABC", "aside": "yes"}]}, "no theme at all"],
        ids=["a bad entry", "not an object"],
    )
    def test_the_theme_set_of_the_file_is_not_read(self, tmp_path, theme):
        grid, listed = tmp_path / "grid.json", tmp_path / "words.txt"
        grid.write_text(json.dumps({**document(), "theme": theme}))
        listed.write_text("".join(f"{word};50\n" for word in LISTED))
        refusal(run(str(grid), str(listed)), "INVALID_THEME")
        found = answer(run(str(grid), str(listed), "--word", "XYZ"))
        assert [entry["normalized"] for entry in found["entries"]] == ["XYZ"]

    @pytest.mark.parametrize(
        "word, message",
        [
            ("AB", "The word needs three letters or more"),
            ("a-b !", "The word needs three letters or more"),
            ("1984", "The word needs three letters or more"),
            ("", "The word needs three letters or more"),
            ("ABCD", "The word is longer than the grid is wide"),
        ],
        ids=["two letters", "two once normalized", "no letter", "empty", "one over the width"],
    )
    def test_a_word_that_cannot_be_an_entry_is_refused(self, files, word, message):
        result = run(*files(), "--word", word)
        assert answer(result, exit_code=1) == {"success": False, "code": "INVALID_WORD", "error": message}

    NOT_A_TO_Z = {"success": False, "code": "INVALID_WORD", "error": "The word can only have the letters A to Z"}
    # A 7x7 whose only entries are of three letters, two in row 0 and two in row 6.
    WALLED = ["...#...", *["#######"] * 5, "...#..."]

    # A grid form keeps no digit and no punctuation; these are the sorts of other character it does keep.
    @pytest.mark.parametrize(
        "word, form",
        [
            ("Søn", "SØN"),
            ("ωωω", "ΩΩΩ"),
            ("abĸ", "ABĸ"),
            ("東京都", "東京都"),
            ("ʼab", "ʼAB"),
        ],
        ids=[
            "a Latin capital that does not fold",
            "another alphabet",
            "a small letter with no capital",
            "a script with no case",
            "a modifier letter",
        ],
    )
    def test_a_word_with_a_character_outside_a_to_z_is_refused(self, files, word, form):
        assert ConventionHelper().normalize(word)[0] == form
        assert answer(run(*files(rows=self.WALLED), "--word", word), exit_code=1) == self.NOT_A_TO_Z

    def test_it_is_refused_where_no_entry_has_its_length_too(self, files):
        assert answer(run(*files(rows=self.WALLED), "--word", "SØREN"), exit_code=1) == self.NOT_A_TO_Z

    @pytest.mark.parametrize(
        "word, message",
        [("ØΩ", "The word needs three letters or more"), ("SØREN", "The word is longer than the grid is wide")],
        ids=["too short", "too long"],
    )
    def test_the_length_is_judged_before_the_characters(self, files, word, message):
        result = run(*files(), "--word", word)
        assert answer(result, exit_code=1) == {"success": False, "code": "INVALID_WORD", "error": message}

    def test_a_letter_that_folds_to_a_to_z_is_no_reason_to_refuse(self, files):
        """A control: what is judged is the grid form, not the word as typed."""
        assert [entry["normalized"] for entry in ask(files, "éàb")["entries"]] == ["EAB"]

    def test_without_a_word_a_theme_set_with_such_an_entry_is_answered_as_before(self, files):
        """A control."""
        found = answer(run(*files(rows=self.WALLED, entries=["Søn"])))
        assert set(found) == TODAY_KEYS
        (entry,) = found["entries"]
        assert entry["normalized"] == "SØN"
        assert [(at(p), p["dead_end"]) for p in entry["places"]] == [
            ((0, 0, "across"), False),
            ((0, 4, "across"), False),
            ((6, 0, "across"), False),
            ((6, 4, "across"), False),
        ]
        assert not any("corners" in place for place in entry["places"])


class TestTheCornersOfTheGridAsItStands:
    def test_the_fixture_has_places_whose_corner_has_no_fill_and_no_dead_end(self, files):
        """A control: what the tests of ``TAKEN_ROWS`` rest on, read from the commands there were before."""
        places = answer(run(*files(rows=TAKEN_ROWS, words=TAKEN_WORDS, entries=["ALA"])))["entries"][0]["places"]
        assert [(at(p), p["dead_end"], p["room"]) for p in places] == [
            (TOP_ACROSS, False, 4),
            (TOP_DOWN, False, 4),
            (IN_RING, False, 1),
            (LEFT, False, None),
            (BLOCKED, True, None),
        ]
        for place, states in TAKEN_STATES.items():
            letters = written(TAKEN_ROWS, place, "ALA")
            found = check_corners(files, TAKEN_ROWS, TAKEN_WORDS, letters)
            assert (place, found["refuted"], found["corners"]) == (place, False, corners(*states))

    def test_they_are_what_check_fill_answers(self, files):
        found = ask(files, "ALA", rows=TAKEN_ROWS, words=TAKEN_WORDS)
        expected = check_corners(files, TAKEN_ROWS, TAKEN_WORDS)["corners"]
        assert expected is not None
        assert found["corners"] == expected
        assert found["pattern_in"] is True is pattern_in_of(files, TAKEN_ROWS, TAKEN_WORDS)
        assert found["corners_timed_out"] is False

    def test_a_refuted_grid_has_none_and_a_place_that_holds_on_it_is_still_searched(self, files):
        # Row 4 reads XY?: no word fits it until XYZ finishes it.
        letters = {(4, 0): "X", (4, 1): "Y"}
        found = ask(files, "XYZ", rows=TAKEN_ROWS, words=TAKEN_WORDS, letters=letters)
        with_word = check_corners(files, TAKEN_ROWS, TAKEN_WORDS, written(TAKEN_ROWS, LEFT, "XYZ"))
        assert (found["refuted"], found["corners"], found["pattern_in"]) == (True, None, True)
        places = {at(place): place for place in found["entries"][0]["places"]}
        assert places[LEFT]["dead_end"] is False
        assert with_word["corners"] is not None
        assert places[LEFT]["corners"] == with_word["corners"]

    # One entry from edge to edge, row 3, which the word itself finishes.
    SPANNED = ["...####", "#######", "#######", ".......", "#######", "#######", "#######"]

    def test_while_the_black_squares_are_not_in_no_corner_is_searched(self, files, monkeypatch):
        words = ["ABC", "ABCDEFG"]
        once_written = check_corners(files, self.SPANNED, words, written(self.SPANNED, (3, 0, "across"), "ABCDEFG"))
        assert once_written["corners"] is not None
        assert pattern_in_of(files, self.SPANNED, words) is False

        def never(*args, **kwargs):
            raise AssertionError("corner_states was called")

        monkeypatch.setattr(theme_fit_module, "corner_states", never, raising=False)
        found = ask(files, "ABCDEFG", rows=self.SPANNED, words=words)

        assert (found["pattern_in"], found["corners"], found["corners_timed_out"]) == (False, None, False)
        assert [(at(p), p["dead_end"], p["corners"]) for p in found["entries"][0]["places"]] == [
            ((3, 0, "across"), False, None)
        ]

    @staticmethod
    def with_black_squares(black):
        """An open row 0 of an 11x11, a black row 1, then black squares up to ``black`` in all and entries of A."""
        cells = ["#"] * (black - 11) + ["A"] * (11 * 10 - black)
        return ["." * 11, "#" * 11, *["".join(cells[start : start + 11]) for start in range(0, len(cells), 11)]]

    @pytest.mark.parametrize("black, is_in", [(19, False), (20, True)], ids=["under the maximum", "at the maximum"])
    def test_with_an_entry_still_open_the_black_squares_are_in_at_the_usual_maximum(self, files, black, is_in):
        rows, words, word = self.with_black_squares(black), ["B" * 11, "C" * 11], "D" * 11
        assert sum(row.count("#") for row in rows) == black
        place = (0, 0, "across")
        as_it_stands = check_corners(files, rows, words)["corners"]
        with_word = check_corners(files, rows, words, written(rows, place, word))["corners"]
        assert pattern_in_of(files, rows, words) is is_in
        assert (as_it_stands is not None, with_word is not None) == (is_in, True)

        found = ask(files, word, rows=rows, words=words)

        assert (found["pattern_in"], found["corners"]) == (is_in, as_it_stands)
        assert [(at(p), p["corners"]) for p in found["entries"][0]["places"]] == [(place, with_word if is_in else None)]


class TestTheCornersOfAPlace:
    def test_they_are_what_check_fill_answers_with_the_word_written_there(self, files):
        found = ask(files, "ALA", rows=TAKEN_ROWS, words=TAKEN_WORDS)
        places = {at(place): place for place in found["entries"][0]["places"]}
        assert set(places) == set(TAKEN_STATES) | {BLOCKED}
        for place in TAKEN_STATES:
            expected = check_corners(files, TAKEN_ROWS, TAKEN_WORDS, written(TAKEN_ROWS, place, "ALA"))["corners"]
            assert (place, places[place]["corners"]) == (place, expected)
        assert (places[BLOCKED]["dead_end"], places[BLOCKED]["corners"]) == (True, None)

    # test_check_fill_command.py's ring, with an entry top right for the word. ALA, at 10, would fill the ring.
    RING_ROWS = [".K.#...", "M#N####", ".L.####", "#######", "#######", "#######", "#######"]

    @pytest.mark.parametrize(
        "options, state",
        [
            ((), "fill"),
            (("--min-score", "20"), "no_fill"),
            (("--min-score", "20", "--any-score-up-to", "3"), "fill"),
        ],
        ids=["every word", "a minimum", "a cut-off"],
    )
    def test_they_are_searched_at_the_same_minimum(self, files, options, state):
        words = PARITY + ["ALA;10"]
        place = (0, 4, "across")
        found = ask(files, "XYZ", *options, rows=self.RING_ROWS, words=words)
        as_it_stands = check_corners(files, self.RING_ROWS, words, options=options)["corners"]
        letters = written(self.RING_ROWS, place, "XYZ")
        with_word = check_corners(files, self.RING_ROWS, words, letters, options)["corners"]
        assert (as_it_stands[0]["state"], with_word[0]["state"]) == (state, state)
        assert found["corners"] == as_it_stands
        assert [(at(p), p["corners"]) for p in found["entries"][0]["places"]] == [(place, with_word)]


class TestTheOrderOfTheWord:
    def test_a_place_whose_corner_has_no_fill_comes_after_one_that_holds_with_less_room(self, files):
        found = ask(files, "ALA", rows=TAKEN_ROWS, words=TAKEN_WORDS)
        order = [at(place) for place in found["entries"][0]["places"]]
        assert order[0] == IN_RING
        assert set(order[1:4]) == {TOP_ACROSS, TOP_DOWN, LEFT}
        assert order[4:] == [BLOCKED]


class TestTheTenSeconds:
    """A fake clock, and a stand-in for ``corner_states`` that moves it."""

    def found(self, monkeypatch, *, step=0.0, states=None, standing=100.0, now=None, **options):
        now = [0.0] if now is None else now
        stand_in = CornerStates(now, step, states or {}, standing)
        monkeypatch.setattr(theme_fit_module, "corner_states", stand_in, raising=False)
        index = LetterBitsetIndex.from_word_list(WordList([(word, 50) for word in CLOCK_WORDS]))
        data = document(rows=CLOCK_ROWS)
        options.setdefault("budget_seconds", 1e9)
        found = fit(data, grid_of(data), index, word="QRS", clock=lambda: now[0], **options)
        return found, stand_in

    @staticmethod
    def places(found):
        return found["entries"][0]["places"]

    def searched(self, found):
        return {at(place) for place in self.places(found) if place["corners"] is not None}

    def test_the_module_holds_the_search_of_check_fill(self):
        assert theme_fit_module.corner_states is area_search.corner_states

    def test_the_places_are_searched_in_the_order_of_today_s_list(self, files, monkeypatch):
        today = answer(run(*files(rows=CLOCK_ROWS, words=CLOCK_WORDS, entries=["QRS"])))["entries"][0]["places"]
        assert [at(place) for place in today] == TODAY
        assert [place["room"] for place in today] == [3, 1, None, None]

        found, stand_in = self.found(monkeypatch)

        assert stand_in.searched == [ROOM_3, ROOM_1, NO_ROOM]
        assert [at(place) for place in self.places(found)] == TODAY
        assert [place["corners"] for place in self.places(found)] == [corners(*["fill"] * 4)] * 3 + [None]
        assert found["corners_timed_out"] is False

    def test_a_place_that_has_begun_has_the_time_check_fill_gives_a_corner(self, monkeypatch):
        # The last place begins with far less of the ten seconds left than a corner's own time.
        _, stand_in = self.found(monkeypatch, step=4.9)
        assert len(stand_in.options) == 3
        for options in stand_in.options:
            assert options.get("seconds", area_search.CORNER_SECONDS) == area_search.CORNER_SECONDS

    @pytest.mark.parametrize(
        "step, begun",
        [(4.0, 3), (4.9, 3), (5.0, 2), (6.0, 2), (12.0, 1)],
        ids=["all in time", "just inside", "ten seconds exactly", "past ten", "one alone"],
    )
    def test_places_begin_until_ten_seconds_have_passed_since_the_first_began(self, monkeypatch, step, begun):
        found, stand_in = self.found(monkeypatch, step=step)
        assert stand_in.searched == TODAY[:begun]
        assert self.searched(found) == set(TODAY[:begun])
        assert found["corners_timed_out"] is (begun < 3)

    def test_the_seconds_can_be_given(self, monkeypatch):
        found, stand_in = self.found(monkeypatch, step=4.0, corners_budget_seconds=3.0)
        assert stand_in.searched == [ROOM_3]
        assert found["corners_timed_out"] is True

    def test_the_time_the_trials_take_does_not_count(self, monkeypatch):
        now, trials = [0.0], []
        real = theme_fit_module.placement

        def slow(*args, **kwargs):
            trials.append(1)
            now[0] += 100.0
            return real(*args, **kwargs)

        monkeypatch.setattr(theme_fit_module, "placement", slow)
        found, stand_in = self.found(monkeypatch, step=4.0, now=now)
        assert trials
        assert stand_in.searched == [ROOM_3, ROOM_1, NO_ROOM]
        assert found["corners_timed_out"] is False

    def test_a_place_not_tried_is_not_searched(self, monkeypatch):
        found, stand_in = self.found(monkeypatch, budget_seconds=0.0)
        assert [place["dead_end"] for place in self.places(found)] == [None] * 4
        assert stand_in.searched == []
        assert self.searched(found) == set()

    def test_places_not_tried_were_not_left_out_for_the_ten_seconds(self, monkeypatch):
        found, _ = self.found(monkeypatch, budget_seconds=0.0)
        assert found["corners_timed_out"] is False

    @pytest.mark.parametrize(
        "states, order",
        [
            ({ROOM_3: ("no_fill", "fill", "fill", "fill")}, [ROOM_1, NO_ROOM, ROOM_3, DEAD]),
            ({ROOM_1: ("fill", "fill", "fill", "no_fill")}, [ROOM_3, NO_ROOM, ROOM_1, DEAD]),
            ({ROOM_3: ("fill", "no_fill", "full", "full")}, [ROOM_1, NO_ROOM, ROOM_3, DEAD]),
            ({ROOM_3: ("not_settled", "full", "full", "full")}, TODAY),
        ],
        ids=["the first corner", "the last corner", "another corner", "not settled is no bar"],
    )
    def test_a_no_fill_in_any_corner_sends_a_place_down(self, monkeypatch, states, order):
        found, _ = self.found(monkeypatch, states=states)
        assert [at(place) for place in self.places(found)] == order

    def test_a_place_left_out_for_the_time_stays_with_those_that_hold(self, monkeypatch):
        states = {ROOM_3: ("no_fill", "fill", "fill", "fill")}
        found, _ = self.found(monkeypatch, step=12.0, states=states)
        assert [at(place) for place in self.places(found)] == [ROOM_1, NO_ROOM, ROOM_3, DEAD]

    def test_those_not_tried_come_before_those_with_a_no_fill(self, monkeypatch):
        now = [0.0]
        real = theme_fit_module.placement

        def timed(*args, **kwargs):
            now[0] += 1.0
            return real(*args, **kwargs)

        monkeypatch.setattr(theme_fit_module, "placement", timed)
        # Three of the four places are tried: one is not, and of ROOM_1 and NO_ROOM one or both are.
        states = {place: ("no_fill", "fill", "fill", "fill") for place in (ROOM_1, NO_ROOM)}
        found, _ = self.found(monkeypatch, states=states, standing=0.0, now=now, budget_seconds=2.5)

        def tier(place):
            if place["dead_end"]:
                return 3
            if place["dead_end"] is None:
                return 1
            return 2 if "no_fill" in [corner["state"] for corner in place["corners"]] else 0

        tiers = [tier(place) for place in self.places(found)]
        assert tiers == sorted(tiers)
        assert {1, 2} <= set(tiers)


class TestWithoutAWord:
    """Without ``--word`` the answer is what it was, and no corner is searched: the grid here has some to search."""

    @pytest.fixture
    def never(self, monkeypatch):
        def refuse(*args, **kwargs):
            raise AssertionError("corner_states was called")

        monkeypatch.setattr(theme_fit_module, "corner_states", refuse, raising=False)

    @staticmethod
    def check(found):
        assert set(found) == TODAY_KEYS
        places = found["entries"][0]["places"]
        assert [at(place) for place in places] == [TOP_ACROSS, TOP_DOWN, IN_RING, LEFT, BLOCKED]
        assert not any("corners" in place for place in places)

    def test_the_command(self, files, never):
        self.check(answer(run(*files(rows=TAKEN_ROWS, words=TAKEN_WORDS, entries=["ALA"]))))

    @pytest.mark.parametrize("given", [{}, {"word": None}], ids=["left out", "None"])
    def test_fit(self, never, given):
        index = LetterBitsetIndex.from_word_list(WordList([(word, 50) for word in TAKEN_WORDS]))
        data = document(rows=TAKEN_ROWS, entries=["ALA"])
        self.check(fit(data, grid_of(data), index, **given))
