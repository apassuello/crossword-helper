"""
Tests for ``placement`` (``src.domain.ranking``): what writing a word into an entry leaves, for a word of
any kind, in the lists or not.

The grid is an open 3x3. ``XYZ`` fits row 0 as far as each crossing letter can tell (``XST``, ``YUV`` and
``ZWA`` start with its letters) and no fill follows; in row 2 it ends ``ADX``, ``BEY`` and ``CFZ`` under
``ABC`` and ``DEF``. The same rows are read with ``XYZ`` in the list and in none: a theme word is often in
no list, and the figure ``rank-words`` shows (``crossing_counts`` on the grid as it stands) is then 0 at a
place where the word goes in and every crossing entry keeps a word.
"""

from __future__ import annotations

import pytest
from src.domain.fillability import check_fill
from src.domain.letter_bitset import LetterBitsetIndex
from src.domain.propagator import crossing_counts, propagate
from src.domain.ranking import Placement, placement
from src.domain.slot_model import SlotModel
from src.fill.word_list import WordList

SIZE = 3
LISTED = [(word, 50) for word in "ABC DEF GHI ADG BEH CFI ADX BEY CFZ XST YUV ZWA SBB BUB BBW TBB BVB BBA".split()]
EMPTY = ("",) * (SIZE * SIZE)
TOP = tuple("ABCDEF") + ("",) * SIZE  # rows 0 and 1 are in, row 2 is open


def index_of(words) -> LetterBitsetIndex:
    return LetterBitsetIndex.from_word_list(WordList(list(words)))


@pytest.fixture(scope="module")
def model():
    return SlotModel.from_blacks(SIZE, ())


@pytest.fixture(scope="module", params=["in the list", "in no list"])
def index(request):
    return index_of(LISTED + ([("XYZ", 99)] if request.param == "in the list" else []))


def across(model, row):
    return next(slot.id for slot in model.slots if slot.direction == "across" and slot.row == row)


def downs(model):
    return [slot.id for slot in model.slots if slot.direction == "down"]


class TestPlacement:
    def test_a_place_the_proof_refutes_is_a_dead_end_and_has_no_counts(self, model, index):
        assert placement(model, index, EMPTY, across(model, 0), "XYZ") == Placement(dead_end=True, crossings=())

    def test_the_dead_place_looked_open_to_each_crossing_letter(self, model):
        # What separates the flag from the counts: every crossing letter of XYZ in row 0 has words.
        index = index_of(LISTED + [("XYZ", 99)])
        state = propagate(model, index, EMPTY, min_score=0).state
        assert min(crossing_counts(state, index, across(model, 0), "XYZ")) > 0

    def test_a_place_that_holds_counts_the_words_each_crossing_entry_keeps(self, model, index):
        found = placement(model, index, EMPTY, across(model, 2), "XYZ")
        assert found == Placement(dead_end=False, crossings=tuple((slot_id, 1) for slot_id in downs(model)))

    def test_the_figure_of_the_grid_as_it_stands_is_wrong_for_a_word_in_no_list(self, model):
        # Why placement does not read crossing_counts: the fixed point has dropped ADX and BEY, which only
        # a row-2 word starting XY would support, and no list has one.
        index = index_of(LISTED)
        state = propagate(model, index, EMPTY, min_score=0).state
        assert crossing_counts(state, index, across(model, 2), "XYZ") == (0, 0, 1)
        assert [count for _, count in placement(model, index, EMPTY, across(model, 2), "XYZ").crossings] == [1, 1, 1]

    def test_the_flag_is_the_check_s_answer_on_the_grid_with_the_word_written(self, model, index):
        for slot in model.slots:
            written = list(EMPTY)
            for cell, letter in zip(slot.cells, "XYZ"):
                written[cell] = letter
            assert placement(model, index, EMPTY, slot.id, "XYZ").dead_end is check_fill(model, index, tuple(written)).refuted

    def test_a_crossing_entry_the_word_finishes_counts_1_when_it_is_a_word(self, model, index):
        found = placement(model, index, TOP, across(model, 2), "XYZ")
        assert found == Placement(dead_end=False, crossings=tuple((slot_id, 1) for slot_id in downs(model)))

    def test_and_0_when_it_is_not_one_which_the_proof_does_not_judge(self, model, index):
        # XYQ ends the third column CFQ. The check never judges a finished entry, so there is no dead end;
        # the 0 is what says the place is wrong.
        found = placement(model, index, TOP, across(model, 2), "XYQ")
        assert found.dead_end is False
        assert [count for _, count in found.crossings] == [1, 1, 0]

    def test_a_crossing_entry_that_was_finished_before_is_not_counted(self, model, index):
        fixed = ("A", "", "", "D", "", "", "", "", "")  # column 0 reads AD?; the word finishes it
        col_0_full = ("A", "", "", "D", "", "", "X", "", "")  # column 0 was full before the word
        assert len(placement(model, index, fixed, across(model, 2), "XYZ").crossings) == 3
        assert [slot_id for slot_id, _ in placement(model, index, col_0_full, across(model, 2), "XYZ").crossings] == downs(
            model
        )[1:]

    def test_a_word_of_another_length_is_refused(self, model, index):
        with pytest.raises(ValueError):
            placement(model, index, EMPTY, across(model, 0), "XYZZ")

    def test_a_word_against_a_letter_already_there_is_refused(self, model, index):
        with pytest.raises(ValueError):
            placement(model, index, TOP, across(model, 0), "XYZ")
