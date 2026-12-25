"""
Tests for ``crossword check-fill`` (milestone 2 core plan, ``docs/superpowers/plans/2026-12-17-milestone-2-core.md``).

Every test drives the command through ``CliRunner`` on a grid file and list files it writes in
``tmp_path``, and compares the parsed JSON. An answer is compared whole, so a stray or a missing key
fails. A refusal is compared on its keys (exactly ``success``, ``code`` and ``error``), its code and a
non-empty ``error``: the wording of ``error`` is not specified.

The grid is FIX-A of ``test_fillability.py`` (5x5, black squares at cells 3, 8, 15 and 21) and the list is
its fourteen words, so each expected entry is the one that file's ``TestCheckFill`` derives by hand.
"""

import itertools
import json

import pytest
from click.testing import CliRunner

from cli.src.cli import cli
from cli.src.core.area_search import search_area
from cli.src.core.fill_check import squares_to_try, tightest_of
from cli.src.core.grid import Grid
from cli.src.domain.letter_bitset import LetterBitsetIndex
from cli.src.fill.word_list import WordList

FIX_A = [
    "...#.",
    "...#.",
    ".....",
    "#....",
    ".#...",
]

WORDS = [
    ("ARISE", 90),
    ("EVERY", 80),
    ("TRIES", 70),
    ("EARN", 60),
    ("NEAR", 50),
    ("EAR", 40),
    ("PEA", 40),
    ("SEA", 35),
    ("SPA", 30),
    ("PAR", 30),
    ("PET", 25),
    ("SET", 25),
    ("SAP", 20),
    ("SPY", 20),
]

ROW_2_ACROSS = {
    "row": 2,
    "col": 0,
    "direction": "across",
    "length": 5,
    "pattern": "?????",
    "cells": [[2, 0], [2, 1], [2, 2], [2, 3], [2, 4]],
}


# A 7x7 with three entries of seven: rows 0 and 6 across, and column 3 down, which joins them.
JOINED_ROWS = [".......", *["###.###"] * 5, "......."]
ROW_0 = [(0, col) for col in range(7)]


def counted(*rows):
    """``counts`` entries from ``(row, col, direction, count)`` rows."""
    return [{"row": row, "col": col, "direction": direction, "count": count} for row, col, direction, count in rows]


# The empty FIX-A against WORDS, at the fixed point (``TestCheckFill`` in test_fillability.py derives the
# words left). The pattern alone would give 9 for each three-letter entry and 2 or 3 for the longer ones.
FIX_A_COUNTS = counted(
    (0, 0, "across", 2),
    (1, 0, "across", 2),
    (2, 0, "across", 1),
    (3, 1, "across", 1),
    (4, 2, "across", 1),
    (0, 0, "down", 3),
    (0, 1, "down", 1),
    (0, 2, "down", 1),
    (2, 3, "down", 1),
    (0, 4, "down", 1),
)
EARN_DOWN = {"row": 0, "col": 1, "direction": "down", "count": 1}
NO_COUNTS = {"counts": [], "tightest": None}


def write_grid(tmp_path, letters=None, rows=FIX_A, name="grid.json"):
    """A grid file of ``rows`` with ``letters`` (``{(row, col): letter}``) typed in."""
    cells = [list(row) for row in rows]
    for (row, col), letter in (letters or {}).items():
        cells[row][col] = letter
    path = tmp_path / name
    path.write_text(json.dumps({"size": len(cells), "grid": cells}))
    return str(path)


def write_list(tmp_path, name, words):
    """A list file of ``(word, score)`` lines in the ``WORD;SCORE`` form."""
    path = tmp_path / name
    path.write_text("".join(f"{word};{score}\n" for word, score in words))
    return str(path)


def run(*args):
    return CliRunner().invoke(cli, ["check-fill", *args])


def answer(result, exit_code=0):
    assert result.exit_code == exit_code, result.output
    return json.loads(result.stdout)


def refusal(result, code):
    found = answer(result, exit_code=1)
    assert set(found) == {"success", "code", "error"}
    assert (found["success"], found["code"]) == (False, code)
    assert isinstance(found["error"], str) and found["error"]
    return found


class TestTheCheck:
    def test_an_open_grid_has_no_dead_end(self, tmp_path):
        words = write_list(tmp_path, "words.txt", WORDS)
        assert answer(run(write_grid(tmp_path), "-w", words)) == {
            "success": True,
            "refuted": False,
            "entry": None,
            "counts": FIX_A_COUNTS,
            "tightest": EARN_DOWN,
        }

    def test_the_entry_the_proof_empties_first_is_reported_whole(self, tmp_path):
        # A at row 0, column 4 leaves ARISE down the last column, so row 2 must end in I: no word does.
        words = write_list(tmp_path, "words.txt", WORDS)
        found = answer(run(write_grid(tmp_path, {(0, 4): "A"}), "-w", words))
        assert found == {"success": True, "refuted": True, "entry": ROW_2_ACROSS, **NO_COUNTS}

    def test_the_pattern_shows_the_letters_typed_in_the_entry(self, tmp_path):
        # No three-letter word starts with A: 1 Across is dead on its own pattern.
        words = write_list(tmp_path, "words.txt", WORDS)
        found = answer(run(write_grid(tmp_path, {(0, 0): "a"}), "-w", words))
        assert found["entry"] == {
            "row": 0,
            "col": 0,
            "direction": "across",
            "length": 3,
            "pattern": "A??",
            "cells": [[0, 0], [0, 1], [0, 2]],
        }

    def test_json_output_is_accepted_and_changes_nothing(self, tmp_path):
        words = write_list(tmp_path, "words.txt", WORDS)
        grid = write_grid(tmp_path, {(0, 4): "A"})
        assert answer(run(grid, "-w", words, "--json-output")) == answer(run(grid, "-w", words))

    def test_words_of_any_score_count(self, tmp_path):
        # A floor of 30, the pattern matcher's default, would leave this list empty.
        words = write_list(tmp_path, "words.txt", [(word, 1) for word, _ in WORDS])
        assert answer(run(write_grid(tmp_path), "-w", words))["refuted"] is False

    def test_the_lists_given_are_read_together(self, tmp_path):
        short = write_list(tmp_path, "short.txt", [pair for pair in WORDS if len(pair[0]) < 5])
        long = write_list(tmp_path, "long.txt", [pair for pair in WORDS if len(pair[0]) == 5])
        grid = write_grid(tmp_path)
        alone = answer(run(grid, "-w", short))
        assert (alone["refuted"], alone["entry"]) == (True, ROW_2_ACROSS)
        assert answer(run(grid, "-w", short, "-w", long))["refuted"] is False

    def test_a_finished_entry_that_is_not_in_the_lists_is_accepted(self, tmp_path):
        # SPY and SAP cross nothing here: three rows, one entry each.
        rows = ["...", "###", "..."]
        words = write_list(tmp_path, "words.txt", [("SPY", 20), ("SAP", 20)])
        grid = write_grid(tmp_path, {(0, 0): "Q", (0, 1): "Z", (0, 2): "X"}, rows=rows)
        row_2 = {"row": 2, "col": 0, "direction": "across", "count": 2}
        assert answer(run(grid, "-w", words)) == {
            "success": True,
            "refuted": False,
            "entry": None,
            "counts": [row_2],
            "tightest": row_2,
        }

    def test_only_size_and_grid_are_read_from_the_file(self, tmp_path):
        # The web route sends those two keys alone. A saved grid file can hold more: its locks say
        # nothing about what can still be filled, and a lock the fill reader would refuse (here, on a
        # cell with no letter) must not stop the check.
        words = write_list(tmp_path, "words.txt", WORDS)
        path = tmp_path / "saved.json"
        cells = [list(row) for row in FIX_A]
        cells[0][4] = "A"
        path.write_text(json.dumps({"size": 5, "grid": cells, "locked": [[0, 0]], "clues": {"x": 1}}))
        assert answer(run(str(path), "-w", words)) == {
            "success": True,
            "refuted": True,
            "entry": ROW_2_ACROSS,
            **NO_COUNTS,
        }

    def test_a_half_typed_entry_that_fits_no_word_is_the_dead_end(self, tmp_path):
        rows = ["...", "###", "..."]
        words = write_list(tmp_path, "words.txt", [("SPY", 20), ("SAP", 20)])
        grid = write_grid(tmp_path, {(2, 0): "Q", (2, 1): "Z"}, rows=rows)
        assert answer(run(grid, "-w", words))["entry"]["pattern"] == "QZ?"


class TestTheCounts:
    """``counts``: for each open entry, the words still possible once every crossing is taken into
    account, the figure the ranked list starts from (plan of 2026-12-18, item A). ``tightest`` is the
    entry with the fewest."""

    def test_each_open_entry_carries_the_words_left_after_its_crossings(self, tmp_path):
        # Nine three-letter words fit "???"; the crossings leave 1 Across two of them.
        words = write_list(tmp_path, "words.txt", WORDS)
        assert answer(run(write_grid(tmp_path), "-w", words))["counts"] == FIX_A_COUNTS

    def test_a_full_entry_carries_no_count(self, tmp_path):
        words = write_list(tmp_path, "words.txt", WORDS)
        found = answer(run(write_grid(tmp_path, placed((1, 0, "across", "EAR"))), "-w", words))
        assert found["counts"] == counted(
            (0, 0, "across", 2),
            (2, 0, "across", 1),
            (3, 1, "across", 1),
            (4, 2, "across", 1),
            (0, 0, "down", 2),
            (0, 1, "down", 1),
            (0, 2, "down", 1),
            (2, 3, "down", 1),
            (0, 4, "down", 1),
        )

    def test_a_word_already_in_the_grid_is_not_counted(self, tmp_path):
        # The two rows cross nothing, and both words fit either. With SPY in the first, the second has SAP alone.
        rows = ["...", "###", "..."]
        words = write_list(tmp_path, "words.txt", [("SPY", 20), ("SAP", 20)])
        empty = answer(run(write_grid(tmp_path, rows=rows), "-w", words))
        assert empty["counts"] == counted((0, 0, "across", 2), (2, 0, "across", 2))
        with_spy = answer(run(write_grid(tmp_path, placed((0, 0, "across", "SPY")), rows=rows), "-w", words))
        assert with_spy["counts"] == counted((2, 0, "across", 1))

    def test_a_grid_with_a_dead_end_carries_no_counts(self, tmp_path):
        # What the proof leaves in the other entries says nothing about a fill (``check_fill``).
        words = write_list(tmp_path, "words.txt", WORDS)
        found = answer(run(write_grid(tmp_path, {(0, 4): "A"}), "-w", words))
        assert (found["refuted"], found["counts"], found["tightest"]) == (True, [], None)

    def test_the_tightest_entry_is_the_first_in_reading_order_of_those_with_the_fewest_words(self, tmp_path):
        # Seven entries have one word left. In the answer's own order the first is row 2 Across; in
        # reading order it is the entry starting at row 0, column 1.
        words = write_list(tmp_path, "words.txt", WORDS)
        assert answer(run(write_grid(tmp_path), "-w", words))["tightest"] == EARN_DOWN

    def test_the_tie_rules_hold_whatever_order_the_counts_come_in(self):
        # The command lists every Across before any Down, so through it the first of two equals is
        # always the Across one. Here the order is turned round, and the rule has to do the work.
        down, across = counted((0, 0, "down", 3), (0, 0, "across", 3))
        assert tightest_of([down, across]) == across
        later, earlier = counted((2, 0, "across", 1), (0, 1, "down", 1))
        assert tightest_of([later, earlier]) == earlier
        same_row = counted((1, 4, "across", 2), (1, 2, "down", 2))
        assert tightest_of(same_row) == same_row[1]
        assert tightest_of([]) is None

    def test_two_entries_starting_in_one_cell_each_carry_a_count_and_the_across_one_is_named(self, tmp_path):
        # 1 Across and 1 Down start together and have three words each; nothing else has fewer. The
        # command lists Across first, so this would hold without the tie rule: the test above is
        # the one that pins the rule. This one pins the answer the command gives.
        rows = ["...", ".##", ".##"]
        words = write_list(tmp_path, "words.txt", [("SPA", 30), ("SAP", 20), ("SPY", 20)])
        found = answer(run(write_grid(tmp_path, rows=rows), "-w", words))
        assert found["counts"] == counted((0, 0, "across", 3), (0, 0, "down", 3))
        assert found["tightest"] == {"row": 0, "col": 0, "direction": "across", "count": 3}


ARISE_DOWN = {
    "row": 0,
    "col": 4,
    "direction": "down",
    "length": 5,
    "pattern": "ARISE",
    "cells": [[0, 4], [1, 4], [2, 4], [3, 4], [4, 4]],
}


def placed(*words):
    """Letters for ``write_grid`` from ``(row, col, direction, word)`` placements."""
    letters = {}
    for row, col, direction, word in words:
        for i, letter in enumerate(word):
            letters[(row + i, col) if direction == "down" else (row, col + i)] = letter
    return letters


class TestTakeBack:
    """``--take-back``: the placed words whose removal alone frees the dead entry (``take_back`` in
    ``cli.src.domain.fillability``; its own tests are in test_fillability.py). Without the flag the
    answer has no key for them, which the whole-answer comparisons of ``TestTheCheck`` pin."""

    def test_the_word_to_take_back_is_reported_whole_beside_the_dead_entry(self, tmp_path):
        # ARISE down the last column puts I at the end of row 2, where no word ends in I.
        words = write_list(tmp_path, "words.txt", WORDS)
        found = answer(run(write_grid(tmp_path, placed((0, 4, "down", "ARISE"))), "-w", words, "--take-back"))
        assert found == {
            "success": True,
            "refuted": True,
            "entry": {**ROW_2_ACROSS, "pattern": "????I"},
            **NO_COUNTS,
            "take_back": [ARISE_DOWN],
            "take_back_timed_out": False,
        }

    def test_two_words_that_are_each_enough_are_both_named_in_the_domains_order(self, tmp_path):
        # PET over PAR starts the first column with PP, which no word does. Either may go.
        words = write_list(tmp_path, "words.txt", WORDS)
        grid = write_grid(tmp_path, placed((0, 0, "across", "PET"), (1, 0, "across", "PAR")))
        found = answer(run(grid, "-w", words, "--take-back"))
        assert found["entry"]["pattern"] == "PP?"
        assert [(word["row"], word["direction"], word["pattern"]) for word in found["take_back"]] == [
            (0, "across", "PET"),
            (1, "across", "PAR"),
        ]
        assert found["take_back_timed_out"] is False

    def test_on_a_grid_with_no_dead_end_no_word_is_named(self, tmp_path):
        # EAR is placed and nothing is refuted. take_back's contract starts at a refuted grid: asked
        # here it would name EAR, since the grid without it is not refuted either.
        words = write_list(tmp_path, "words.txt", WORDS)
        found = answer(run(write_grid(tmp_path, placed((1, 0, "across", "EAR"))), "-w", words, "--take-back"))
        assert found == {
            "success": True,
            "refuted": False,
            "entry": None,
            "counts": found["counts"],
            "tightest": EARN_DOWN,
            "take_back": [],
            "take_back_timed_out": False,
        }
        assert len(found["counts"]) == 9

    def test_a_search_the_clock_stopped_says_so(self, tmp_path, monkeypatch):
        from cli.src.domain.fillability import TakeBack

        monkeypatch.setattr("cli.src.core.fill_check.take_back", lambda *a, **k: TakeBack(slots=(9,), timed_out=True))
        words = write_list(tmp_path, "words.txt", WORDS)
        found = answer(run(write_grid(tmp_path, placed((0, 4, "down", "ARISE"))), "-w", words, "--take-back"))
        assert (found["take_back"], found["take_back_timed_out"]) == ([ARISE_DOWN], True)

    def test_a_refusal_is_the_same_with_the_flag(self, tmp_path):
        refusal(run(write_grid(tmp_path), "--take-back"), "NO_WORDLIST")


class TestWentDeadAt:
    """``--written`` (docs/superpowers/specs/2026-12-22-red-square-and-letters-design.md, section 4): the square
    whose letter turned the grid dead. The walk's own tests are in test_fillability.py; here, the option, its
    two keys and the refusals."""

    # ARISE down the last column: its I ends row 2, where no word ends in I. Finished, it is not judged itself.
    TYPED = json.dumps([[row, 4, ""] for row in range(5)])

    @staticmethod
    def ask(tmp_path, letters, *options):
        return run(write_grid(tmp_path, letters), "-w", write_list(tmp_path, "words.txt", WORDS), *options)

    def test_the_square_is_reported_beside_the_dead_entry(self, tmp_path):
        found = answer(self.ask(tmp_path, placed((0, 4, "down", "ARISE")), "--written", self.TYPED))
        assert found == {
            "success": True,
            "refuted": True,
            "entry": {**ROW_2_ACROSS, "pattern": "????I"},
            **NO_COUNTS,
            "went_dead_at": {"row": 2, "col": 4},
            "went_dead_timed_out": False,
        }

    def test_it_stands_beside_the_words_to_take_back(self, tmp_path):
        found = answer(self.ask(tmp_path, placed((0, 4, "down", "ARISE")), "--take-back", "--written", self.TYPED))
        assert (found["went_dead_at"], found["take_back"]) == ({"row": 2, "col": 4}, [ARISE_DOWN])

    def test_the_letter_a_square_held_is_put_back(self, tmp_path):
        # No word of the list starts with Q or with Z: with the Z back, the dead end is still there.
        assert answer(self.ask(tmp_path, {(2, 0): "Q"}, "--written", '[[2, 0, "Z"]]'))["went_dead_at"] is None
        assert answer(self.ask(tmp_path, {(2, 0): "Q"}, "--written", '[[2, 0, ""]]'))["went_dead_at"] == {"row": 2, "col": 0}

    @pytest.mark.parametrize("written", ["[]", '[[0, 0, ""]]'])
    def test_on_a_grid_with_no_dead_end_no_square_is_named(self, tmp_path, written):
        # Asked here, the walk would name the S: the grid without it is not refuted either.
        found = answer(self.ask(tmp_path, {(0, 0): "S"}, "--written", written))
        assert (found["refuted"], found["went_dead_at"], found["went_dead_timed_out"]) == (False, None, False)

    def test_a_walk_the_clock_stopped_says_so(self, tmp_path, monkeypatch):
        from cli.src.domain.fillability import WentDead

        monkeypatch.setattr("cli.src.core.fill_check.went_dead_at", lambda *a, **k: WentDead(cell=None, timed_out=True))
        found = answer(self.ask(tmp_path, placed((0, 4, "down", "ARISE")), "--written", self.TYPED))
        assert (found["went_dead_at"], found["went_dead_timed_out"]) == (None, True)

    def test_the_walk_counts_the_words_of_the_minimum_score(self, tmp_path):
        # Three rows that nothing crosses. At 50 no word starts with S; a walk at any score would let SPA in and
        # stop at the T, typed last.
        words = write_list(tmp_path, "words.txt", [("TON", 50), ("TEN", 50), ("NET", 50), ("SPA", 10)])
        rows = ["...##", "#####", "...##", "#####", "...##"]
        grid = write_grid(tmp_path, {(0, 0): "S", (2, 0): "T"}, rows=rows)
        found = answer(run(grid, "-w", words, "--min-score", "50", "--written", '[[0, 0, ""], [2, 0, ""]]'))
        assert found["went_dead_at"] == {"row": 0, "col": 0}

    @pytest.mark.parametrize(
        "written",
        ['[[5, 0, ""]]', '[[0, -1, ""]]', '[[0, 3, ""]]'],
        ids=["below the grid", "left of it", "a black square"],
    )
    def test_a_square_that_can_hold_no_letter_is_refused(self, tmp_path, written):
        refusal(self.ask(tmp_path, {}, "--written", written), "INVALID_SQUARE")

    @pytest.mark.parametrize(
        "written",
        [
            "nonsense",
            "{}",
            "[[0, 0]]",
            '[[0, 0, "AB"]]',
            '[[0, 0, "1"]]',
            "[[0, 0, null]]",
            '[[true, 0, ""]]',
            '[["0", 0, ""]]',
        ],
    )
    def test_a_value_of_another_form_is_refused(self, tmp_path, written):
        refusal(self.ask(tmp_path, {}, "--written", written), "INVALID_SQUARE")


class TestSquaresToTry:
    """The squares ``--free-squares`` tries (docs/superpowers/specs/2026-12-22-red-square-and-letters-design.md,
    section 5), as cell numbers, each with its mirror. No word list is read here: a square the pattern cannot take
    must never reach the proof, which does not see an entry of one or two squares."""

    @staticmethod
    def tried(rows, entry):
        grid = Grid.from_dict({"size": len(rows), "grid": [list(row) for row in rows]}, strict_size=False)
        return squares_to_try(grid, entry)

    def test_the_squares_nearest_the_middle_of_the_entry_come_first(self):
        # 11x11: rows 0 and 10 across, joined by columns 0, 5 and 10. The middle square, black with its mirror,
        # leaves the grid in one piece here, so only squares 1, 2, 8 and 9 are out: they leave one or two squares.
        rows = ["." * 11, *[".####.####."] * 4, "." * 11, *[".####.####."] * 4, "." * 11]
        found = self.tried(rows, [(0, col) for col in range(11)])
        assert found == [(5, 115), (4, 116), (6, 114), (3, 117), (7, 113), (0, 120), (10, 110)]

    def test_a_square_and_its_mirror_in_the_same_entry_are_tried_once(self):
        # The same grid's row 5, which is its own mirror: squares 3 and 7 are one change, as are 0 and 10.
        rows = ["." * 11, *[".####.####."] * 4, "." * 11, *[".####.####."] * 4, "." * 11]
        assert self.tried(rows, [(5, col) for col in range(11)]) == [(60, 60), (58, 62), (55, 65)]

    def test_a_square_that_leaves_a_short_entry_or_cuts_the_grid_in_two_is_not_tried(self):
        # In row 0, squares 1, 2, 4 and 5 leave an entry of one or two, and the middle one cuts row 0 off.
        assert self.tried(JOINED_ROWS, ROW_0) == [(0, 48), (6, 42)]

    def test_a_square_whose_mirror_leaves_a_short_entry_is_not_tried(self):
        # Column 6 is three long, rows 4 to 6, and row 4 joins it to column 3. (6, 6), the mirror of (0, 0), would
        # leave it two; the grid stays in one piece.
        rows = [*JOINED_ROWS[:4], "###....", "###.##.", "......."]
        assert self.tried(rows, ROW_0) == [(6, 42)]

    def test_a_short_entry_that_was_there_before_keeps_no_square_out(self):
        # The same grid with (6, 6) black already: column 6 is two long, whatever is done in row 0.
        rows = [*JOINED_ROWS[:4], "###....", "###.##.", "......#"]
        assert self.tried(rows, ROW_0) == [(0, 48), (6, 42)]

    @pytest.mark.parametrize("letter", [(0, 0), (6, 6)])
    def test_a_square_that_holds_a_letter_or_whose_mirror_does_is_not_tried(self, letter):
        rows = [list(row) for row in JOINED_ROWS]
        rows[letter[0]][letter[1]] = "R"
        assert self.tried(rows, ROW_0) == [(6, 42)]

    def test_the_grid_given_is_not_changed(self):
        grid = Grid.from_dict({"size": 7, "grid": [list(row) for row in JOINED_ROWS]}, strict_size=False)
        squares_to_try(grid, ROW_0)
        assert ["".join(row) for row in grid.to_dict()["grid"]] == JOINED_ROWS


class TestFreeSquares:
    """``--free-squares``: up to three squares of the dead entry that, black with their mirror, leave no dead end
    (``free_squares`` in ``cli.src.domain.fillability``; its own tests are in test_fillability.py)."""

    # A Z in the fifth square of row 0 fits no word of seven. Black at (0, 0) and (6, 6) leaves CRAZED, ANGLING
    # and BADGER.
    WORDS = [("ANGLING", 50), ("CRAZED", 10), ("BADGER", 50)]
    DEAD_ROW_0 = {
        "row": 0,
        "col": 0,
        "direction": "across",
        "length": 7,
        "pattern": "????Z??",
        "cells": [[0, col] for col in range(7)],
    }

    def ask(self, tmp_path, *options, letters=None):
        grid = write_grid(tmp_path, {(0, 4): "Z"} if letters is None else letters, rows=JOINED_ROWS)
        return answer(run(grid, "-w", write_list(tmp_path, "words.txt", self.WORDS), *options))

    def test_the_square_is_reported_beside_the_dead_entry(self, tmp_path):
        assert self.ask(tmp_path, "--free-squares") == {
            "success": True,
            "refuted": True,
            "entry": self.DEAD_ROW_0,
            **NO_COUNTS,
            "free_squares": [{"row": 0, "col": 0}],
            "free_squares_timed_out": False,
        }

    def test_it_stands_beside_the_words_to_take_back_and_the_square_that_made_the_dead_end(self, tmp_path):
        found = self.ask(tmp_path, "--free-squares", "--take-back", "--written", '[[0, 4, ""]]')
        # Nothing of seven letters fits the rows even without the Z, so the dead end was there before it.
        assert (found["free_squares"], found["take_back"], found["went_dead_at"]) == ([{"row": 0, "col": 0}], [], None)

    def test_none_is_named_when_no_square_of_the_entry_frees(self, tmp_path):
        found = self.ask(tmp_path, "--free-squares", "--min-score", "20")  # CRAZED is out
        assert (found["free_squares"], found["free_squares_timed_out"]) == ([], False)

    def test_on_a_grid_with_no_dead_end_no_square_is_named(self, tmp_path):
        words = write_list(tmp_path, "words.txt", WORDS)
        found = answer(run(write_grid(tmp_path), "-w", words, "--free-squares"))
        assert (found["refuted"], found["free_squares"], found["free_squares_timed_out"]) == (False, [], False)

    def test_the_squares_come_in_the_entrys_order(self, tmp_path, monkeypatch):
        from cli.src.domain.fillability import FreeSquares

        out_of_order = FreeSquares(cells=(6, 0), timed_out=False)
        monkeypatch.setattr("cli.src.core.fill_check.free_squares", lambda *a, **k: out_of_order)
        assert self.ask(tmp_path, "--free-squares")["free_squares"] == [{"row": 0, "col": 0}, {"row": 0, "col": 6}]

    def test_a_search_the_clock_stopped_says_so(self, tmp_path, monkeypatch):
        from cli.src.domain.fillability import FreeSquares

        monkeypatch.setattr("cli.src.core.fill_check.free_squares", lambda *a, **k: FreeSquares(cells=(0,), timed_out=True))
        found = self.ask(tmp_path, "--free-squares")
        assert (found["free_squares"], found["free_squares_timed_out"]) == ([{"row": 0, "col": 0}], True)


class TestTheLettersOfASquare:
    """``--letters-at`` (docs/superpowers/specs/2026-12-22-red-square-and-letters-design.md, section 6): the letters
    an empty square can hold (``square_letters`` in ``cli.src.domain.fillability``; its own tests are in
    test_fillability.py)."""

    # Rows 0 and 2 across and columns 0 and 2 down, round one black square. test_fillability.py derives the letters.
    RING = ["...", ".#.", "..."]
    WORDS = [("OAT", 50), ("RAT", 50), ("TAO", 50), ("TAU", 50), ("TAR", 10)]

    def ask(self, tmp_path, square, *options, rows=None, letters=None):
        grid = write_grid(tmp_path, letters, rows=rows or self.RING)
        return run(grid, "-w", write_list(tmp_path, "words.txt", self.WORDS), "--letters-at", square, *options)

    def test_the_letters_stand_beside_the_answer(self, tmp_path):
        found = answer(self.ask(tmp_path, "[0, 2]"))
        assert (found["refuted"], len(found["counts"])) == (False, 4)
        assert (found["letters"], found["letters_timed_out"]) == ("ORT", False)

    def test_they_count_the_words_of_the_minimum_score(self, tmp_path):
        assert answer(self.ask(tmp_path, "[0, 2]", "--min-score", "20"))["letters"] == "T"
        assert answer(self.ask(tmp_path, "[0, 0]", "--min-score", "20"))["letters"] == ""

    def test_a_grid_with_a_dead_end_has_none(self, tmp_path):
        found = answer(self.ask(tmp_path, "[0, 2]", letters={(0, 0): "X"}))
        assert (found["refuted"], found["letters"], found["letters_timed_out"]) == (True, None, False)

    def test_a_square_of_no_entry_has_none(self, tmp_path):
        assert answer(self.ask(tmp_path, "[2, 1]", rows=["...", "###", "#.#"]))["letters"] is None

    def test_a_search_the_clock_stopped_says_so(self, tmp_path, monkeypatch):
        from cli.src.domain.fillability import SquareLetters

        stopped = SquareLetters(letters="O", timed_out=True)
        monkeypatch.setattr("cli.src.core.fill_check.square_letters", lambda *a, **k: stopped)
        found = answer(self.ask(tmp_path, "[0, 2]"))
        assert (found["letters"], found["letters_timed_out"]) == ("O", True)

    @pytest.mark.parametrize("square", ["[3, 0]", "[0, -1]", "[1, 1]", "[0, 0]"], ids=["below", "left", "black", "full"])
    def test_a_square_that_is_not_an_empty_one_of_the_grid_is_refused(self, tmp_path, square):
        refusal(self.ask(tmp_path, square, letters={(0, 0): "T"}), "INVALID_SQUARE")

    @pytest.mark.parametrize("square", ["", "x", "3", "[]", "[1]", "[1, 2, 3]", "[true, 1]", '["0", 1]', "[[0, 1]]", "{}"])
    def test_a_value_of_another_form_is_refused(self, tmp_path, square):
        refusal(self.ask(tmp_path, square), "INVALID_SQUARE")


# Four corners of a 7x7, walled off by black squares. Top left is a 3x3 with a black centre, its four sides the
# entries; K, M, N and L in the middle of the sides give each side two words of its own. Top right is one open entry.
CORNERS = [".K.#...", "M#N####", ".L.####", "#######", "#######", "#######", "#######"]
# Rows 0 and 2 across, columns 0 and 2 down. No fill: row 0 makes its two ends the same letter (AKA or BKB), and so
# do column 0 (AMA, BMB) and column 2 (ANA, BNB), so both bottom squares are that letter, while row 2 (ALB, BLA)
# needs two different ones. Every word still has a partner in each crossing entry, which is all the check looks at.
PARITY = [(word, 50) for word in "AKA BKB ANA BNB AMA BMB ALB BLA".split()]


def corners(*states, size=7, side=3):
    """The ``corners`` of an answer: top left, top right, bottom left, bottom right."""
    far = size - side
    places = [("top left", 0, 0), ("top right", 0, far), ("bottom left", far, 0), ("bottom right", far, far)]
    return [
        {"corner": name, "row": row, "col": col, "size": side, "state": state}
        for (name, row, col), state in zip(places, states)
    ]


def fills_by_hand(words, patterns, repeats=False):
    """Every way to give the entries of ``patterns`` (``.`` for an empty square) crossing words of the ring."""
    fits = [[w for w, _ in words if all(p in (".", c) for p, c in zip(pattern, w))] for pattern in patterns]
    return [
        (top, left, right, bottom)
        for top, left, right, bottom in itertools.product(*fits)
        if (top[0], top[2], bottom[0], bottom[2]) == (left[0], right[0], left[2], right[2])
        and (repeats or len({top, left, right, bottom}) == 4)
    ]


def top_left_search(rows, words):
    """What ``search_area``, which was there before, finds in the top left corner of a 7x7."""
    grid = Grid.from_dict({"size": 7, "grid": [list(row) for row in rows]}, strict_size=False)
    cells = [(row, col) for row in range(3) for col in range(3)]
    return search_area(grid, LetterBitsetIndex.from_word_list(WordList(list(words))), cells, seconds=60)


class TestCorners:
    """``--corners`` (docs/superpowers/plans/2026-12-25-corner-check.md, points 1 to 5)."""

    @staticmethod
    def ask(tmp_path, words, *options, rows=CORNERS, letters=None):
        grid = write_grid(tmp_path, letters, rows=rows)
        return answer(run(grid, "-w", write_list(tmp_path, "words.txt", words), *options))

    def test_a_corner_with_no_fill_is_named_where_the_check_finds_no_dead_end(self, tmp_path):
        """
        The top left corner has no fill: its bottom squares must hold one letter and two different ones at once
        (see ``PARITY``). The check sees each entry's words still crossing some word, so it finds no dead end.
        """
        assert fills_by_hand(PARITY, [".K.", ".M.", ".N.", ".L."], repeats=True) == []
        search = top_left_search(CORNERS, PARITY)
        assert (search["ended"], search["fills"], search["dropped"]) == ("exhausted", [], 0)

        plain = self.ask(tmp_path, PARITY)
        assert plain["refuted"] is False
        assert set(plain) == {"success", "refuted", "entry", "counts", "tightest"}

        found = self.ask(tmp_path, PARITY, "--corners")

        assert found == {**plain, "corners": corners("no_fill", "fill", "full", "full")}

    def test_a_corner_whose_every_fill_clashes_elsewhere_has_a_fill(self, tmp_path):
        # Three entries that cross nothing, and two words: whichever one a corner takes, the other two entries are
        # left to share one word. So search_area drops both fills of the top left corner.
        rows = ["...#...", "#######", "#######", "#######", "...####", "#######", "#######"]
        words = [("ABC", 50), ("DEF", 50)]
        search = top_left_search(rows, words)
        assert (search["ended"], search["fills"], search["dropped"]) == ("exhausted", [], 2)

        found = self.ask(tmp_path, words, "--corners", rows=rows)

        assert found["refuted"] is False
        assert found["corners"] == corners("fill", "fill", "fill", "full")

    def test_a_fill_has_no_word_twice(self, tmp_path):
        # A to B to C to A, and D to E to F to D: each letter leads to one, so row 0 and column 0 would be one word.
        words = [(word, 50) for word in "AKB BKC CKA DKE EKF FKD".split()]
        assert fills_by_hand(words, ["..."] * 4, repeats=True)
        assert fills_by_hand(words, ["..."] * 4) == []
        rows = ["...#...", ".#.####", "...####", "#######", "#######", "#######", "#######"]

        found = self.ask(tmp_path, words, "--corners", rows=rows)

        assert found["refuted"] is False
        assert found["corners"] == corners("no_fill", "fill", "full", "full")

    def test_a_word_already_in_the_grid_is_not_used_again(self, tmp_path):
        # ALA in the two bottom squares' entry would fill the ring. The bottom left corner is that word's row.
        words = PARITY + [("ALA", 50)]
        open_row = [*CORNERS[:4], "...####", *CORNERS[5:]]
        ala = {(4, 0): "A", (4, 1): "L", (4, 2): "A"}

        free = self.ask(tmp_path, words, "--corners", rows=open_row)
        placed_already = self.ask(tmp_path, words, "--corners", rows=open_row, letters=ala)

        assert (free["refuted"], free["corners"]) == (False, corners("fill", "fill", "fill", "full"))
        assert (placed_already["refuted"], placed_already["corners"]) == (False, corners("no_fill", "fill", "full", "full"))

    @pytest.mark.parametrize(
        "options, state",
        [
            ((), "fill"),
            (("--min-score", "20"), "no_fill"),
            (("--min-score", "20", "--any-score-up-to", "3"), "fill"),
        ],
        ids=["every word", "a minimum", "a cut-off"],
    )
    def test_the_words_of_a_corner_are_those_of_the_check(self, tmp_path, options, state):
        found = self.ask(tmp_path, PARITY + [("ALA", 10)], "--corners", *options)
        assert found["refuted"] is False
        assert found["corners"] == corners(state, "fill", "full", "full")

    def test_every_list_given_is_used(self, tmp_path):
        grid = write_grid(tmp_path, rows=CORNERS)
        parity = write_list(tmp_path, "parity.txt", PARITY)
        more = write_list(tmp_path, "more.txt", [("ALA", 50)])

        found = answer(run(grid, "-w", parity, "-w", more, "--corners"))

        assert found["corners"] == corners("fill", "fill", "full", "full")

    def test_the_corners_stand_beside_the_rest_of_the_answer(self, tmp_path):
        rows = ["...#...", *["#######"] * 5, "...#..."]
        words = write_list(tmp_path, "words.txt", [(word, 50) for word in "ABC DEF GHI JKL MNO".split()])
        assert answer(run(write_grid(tmp_path, rows=rows), "-w", words, "--corners", "--json-output")) == {
            "success": True,
            "refuted": False,
            "entry": None,
            "counts": counted((0, 0, "across", 5), (0, 4, "across", 5), (6, 0, "across", 5), (6, 4, "across", 5)),
            "tightest": {"row": 0, "col": 0, "direction": "across", "count": 5},
            "corners": corners("fill", "fill", "fill", "fill"),
        }

    def test_a_grid_with_a_dead_end_has_no_corners(self, tmp_path):
        # No word starts with Z. The black squares of this grid are in, so only the dead end holds the corners back.
        row_0 = {"row": 0, "col": 4, "direction": "across", "length": 3, "pattern": "Z??"}
        found = self.ask(tmp_path, PARITY, "--corners", letters={(0, 4): "Z"})
        assert found == {
            "success": True,
            "refuted": True,
            "entry": {**row_0, "cells": [[0, 4], [0, 5], [0, 6]]},
            **NO_COUNTS,
            "corners": None,
        }

    @pytest.mark.parametrize("size", [7, 15], ids=["no usual maximum", "a usual maximum"])
    def test_a_blank_grid_has_no_corners_yet(self, tmp_path, size):
        words = [("A" * size, 50), ("B" * size, 50)]
        found = self.ask(tmp_path, words, "--corners", rows=["." * size] * size)
        assert (found["refuted"], "corners" in found, found["corners"]) == (False, True, None)

    # A run of three in the top left corner, and a run of seven through the middle, where no corner is.
    ACROSS = ["...####", "#######", "#######", ".......", "#######", "#######", "#######"]
    DOWN = [".##.###", ".##.###", ".##.###", *["###.###"] * 4]

    @pytest.mark.parametrize(
        "rows, squares",
        [(ACROSS, [(3, col) for col in range(7)]), (DOWN, [(row, 3) for row in range(7)])],
        ids=["across", "down"],
    )
    def test_an_open_entry_from_edge_to_edge_holds_the_corners_back(self, tmp_path, rows, squares):
        words = [("ABC", 50), ("ABCDEFG", 50)]
        typed = dict(zip(squares, "ABCDEFG"))
        one_left = dict(zip(squares[:-1], "ABCDEF"))

        for letters in ({}, one_left):
            found = self.ask(tmp_path, words, "--corners", rows=rows, letters=letters)
            assert (found["refuted"], found["corners"]) == (False, None)
        found = self.ask(tmp_path, words, "--corners", rows=rows, letters=typed)

        assert (found["refuted"], found["corners"]) == (False, corners("fill", "full", "full", "full"))

    @staticmethod
    def with_black_squares(size, black):
        """An open row 0, a black row 1, then black squares up to ``black`` in all and finished entries of A."""
        cells = ["#"] * (black - size) + ["A"] * (size * (size - 1) - black)
        rest = ["".join(cells[start : start + size]) for start in range(0, len(cells), size)]
        return ["." * size, "#" * size, *rest]

    @pytest.mark.parametrize("size, side, maximum", [(11, 5, 20), (15, 7, 38), (21, 7, 74)])
    def test_at_the_usual_maximum_the_corners_are_searched_with_an_entry_still_open(self, tmp_path, size, side, maximum):
        words = [("B" * size, 50), ("C" * size, 50)]
        searched = corners("fill", "fill", "full", "full", size=size, side=side)

        for black, expected in [(maximum - 1, None), (maximum, searched), (maximum + 1, searched)]:
            rows = self.with_black_squares(size, black)
            assert sum(row.count("#") for row in rows) == black
            found = self.ask(tmp_path, words, "--corners", rows=rows)
            assert (black, found["refuted"], found["corners"]) == (black, False, expected)

    def test_a_size_with_no_usual_maximum_waits_however_many_squares_are_black(self, tmp_path):
        words = [("B" * 13, 50), ("C" * 13, 50)]
        rows = ["." * 13, *["#" * 13] * 12]

        found = self.ask(tmp_path, words, "--corners", rows=rows)
        finished = self.ask(tmp_path, words, "--corners", rows=["B" * 13, *rows[1:]])

        assert (found["refuted"], found["corners"]) == (False, None)
        assert finished["corners"] == corners("full", "full", "full", "full", size=13, side=6)


class TestTheSavedIndex:
    """The command's side of ``cli.src.core.fill_index`` (its own tests are in test_fill_index.py)."""

    def test_a_run_saves_the_index_in_the_folder_given(self, tmp_path):
        words = write_list(tmp_path, "words.txt", WORDS)
        folder = tmp_path / "index"
        found = answer(run(write_grid(tmp_path, {(0, 4): "A"}), "-w", words, "--index-dir", str(folder)))
        assert found == {"success": True, "refuted": True, "entry": ROW_2_ACROSS, **NO_COUNTS}
        assert [path.suffix for path in folder.iterdir()] == [".npz"]

    def test_the_next_run_answers_from_the_saved_index_without_reading_the_list(self, tmp_path, monkeypatch):
        words = write_list(tmp_path, "words.txt", WORDS)
        folder = str(tmp_path / "index")
        grid = write_grid(tmp_path, {(0, 4): "A"})
        first = answer(run(grid, "-w", words, "--index-dir", folder))

        def not_again(files):
            raise AssertionError("the list was read again")

        monkeypatch.setattr("cli.src.cli._load_wordlist_words", not_again)
        assert answer(run(grid, "-w", words, "--index-dir", folder)) == first

    def test_a_list_that_changed_is_read_again(self, tmp_path):
        folder = str(tmp_path / "index")
        grid = write_grid(tmp_path)
        words = write_list(tmp_path, "words.txt", [pair for pair in WORDS if len(pair[0]) < 5])
        assert answer(run(grid, "-w", words, "--index-dir", folder))["refuted"] is True
        write_list(tmp_path, "words.txt", WORDS)
        assert answer(run(grid, "-w", words, "--index-dir", folder))["refuted"] is False

    def test_without_the_option_the_folder_is_the_environment_variables(self, tmp_path, monkeypatch):
        folder = tmp_path / "from-env"
        monkeypatch.setenv("CROSSWORD_INDEX_DIR", str(folder))
        words = write_list(tmp_path, "words.txt", WORDS)
        answer(run(write_grid(tmp_path), "-w", words))
        assert len(list(folder.iterdir())) == 1

    def test_a_list_that_cannot_be_read_is_still_refused_and_saves_nothing(self, tmp_path):
        folder = tmp_path / "index"
        path = tmp_path / "latin.txt"
        path.write_bytes(b"caf\xe9;50\n")
        refusal(run(write_grid(tmp_path), "-w", str(path), "--index-dir", str(folder)), "INVALID_WORDLIST")
        assert not folder.exists() or list(folder.iterdir()) == []


class TestRefusals:
    def test_no_list(self, tmp_path):
        refusal(run(write_grid(tmp_path)), "NO_WORDLIST")

    def test_a_list_that_cannot_be_read(self, tmp_path):
        found = refusal(run(write_grid(tmp_path), "-w", str(tmp_path / "absent.txt")), "INVALID_WORDLIST")
        assert "absent.txt" in found["error"]

    def test_a_list_that_is_not_utf8(self, tmp_path):
        path = tmp_path / "latin.txt"
        path.write_bytes(b"caf\xe9;50\n")
        refusal(run(write_grid(tmp_path), "-w", str(path)), "INVALID_WORDLIST")

    def test_a_grid_file_that_is_absent(self, tmp_path):
        words = write_list(tmp_path, "words.txt", WORDS)
        refusal(run(str(tmp_path / "absent.json"), "-w", words), "INVALID_GRID")

    @pytest.mark.parametrize(
        "text",
        ["{not json", "[]", '{"size": 2, "grid": [[".", "."]]}', '{"size": 1, "grid": [[7]]}'],
        ids=["not-json", "not-an-object", "rows-do-not-match-size", "a-cell-that-is-no-string"],
    )
    def test_a_grid_file_that_holds_no_grid(self, tmp_path, text):
        words = write_list(tmp_path, "words.txt", WORDS)
        path = tmp_path / "grid.json"
        path.write_text(text)
        refusal(run(str(path), "-w", words), "INVALID_GRID")
