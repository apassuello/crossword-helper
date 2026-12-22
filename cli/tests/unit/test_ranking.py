"""
Tests for src.domain.ranking (milestone 3 core plan,
docs/superpowers/plans/2026-12-17-milestone-3-core.md): the words still possible for one entry, in the
order the list shows them, and the second step that drops the words that would block the grid.

FIX-A and its fourteen words are transcribed from test_fillability.py, as that file's docstring says the
neighbouring modules do. The expected room of a word is crossing_counts' smallest figure, computed here
by calling it: the module under test counts per crossing letter instead, and must agree.
"""

from __future__ import annotations

import pytest
from src.domain.fillability import check_fill
from src.domain.letter_bitset import LetterBitsetIndex
from src.domain.propagator import crossing_counts, propagate
from src.domain.ranking import RankedWord, drop_blocking, rank_words
from src.domain.slot_model import SlotModel
from src.fill.word_list import WordList

SIZE = 5
BLACKS = (3, 8, 15, 21)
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
EMPTY = ("",) * (SIZE * SIZE)


def index_of(words) -> LetterBitsetIndex:
    return LetterBitsetIndex.from_word_list(WordList(list(words)))


def fixed_with(size, letters) -> tuple:
    fixed = [""] * (size * size)
    for cell, letter in letters.items():
        fixed[cell] = letter
    return tuple(fixed)


@pytest.fixture(scope="module")
def index():
    return index_of(WORDS)


@pytest.fixture(scope="module")
def model():
    return SlotModel.from_blacks(SIZE, BLACKS)


def ranked(model, index, fixed, slot_id):
    return rank_words(model, index, check_fill(model, index, fixed).word_masks, slot_id)


# A 3x3 grid with no black square: rows are slots 0-2, columns slots 3-5.
OPEN_3 = SlotModel.from_blacks(3, ())


class TestRankWords:
    def test_every_word_left_by_the_check_is_listed_once(self, model, index):
        masks = check_fill(model, index, EMPTY).word_masks
        for slot in model.slots:
            listed = rank_words(model, index, masks, slot.id)
            assert sorted((w.text, w.score) for w in listed) == sorted(index.words(slot.length, masks[slot.id]))

    def test_room_is_the_smallest_crossing_count(self, model, index):
        state = propagate(model, index, EMPTY).state
        seen = 0
        for slot in model.slots:
            for word in ranked(model, index, EMPTY, slot.id):
                assert word.room == min(crossing_counts(state, index, slot.id, word.text))
                seen += 1
        assert seen > len(model.slots)

    def test_a_step_of_ten_outranks_room_and_room_decides_inside_a_step(self):
        # Column 0 takes the crossing words by first letter: B 1, C 3, D 2.
        words = [("BOX", 95), ("COX", 91), ("DOX", 89)]
        crossing = [("BAA", 1), ("CAA", 1), ("CBB", 1), ("CDD", 1), ("DAA", 1), ("DBB", 1)]
        index = index_of(words + crossing)
        # Row 0 and column 0 only: every other cell is black.
        model = SlotModel.from_blacks(3, (4, 5, 7, 8))
        listed = ranked(model, index, EMPTY[:9], 0)
        top = [(w.text, w.score) for w in listed[:3]]
        assert top == [("COX", 91), ("BOX", 95), ("DOX", 89)]
        assert listed[0].room > listed[1].room

    def test_equal_step_and_room_goes_by_score_then_alphabet(self):
        index = index_of([("CAT", 92), ("BAT", 92), ("DOG", 95), ("ANT", 100)])
        alone = SlotModel.from_blacks(3, (3, 4, 5, 6, 7, 8))
        assert [w.text for w in ranked(alone, index, EMPTY[:9], 0)] == ["ANT", "DOG", "BAT", "CAT"]

    def test_an_entry_with_no_open_crossing_has_no_room_figure(self):
        index = index_of([("CAT", 50)])
        alone = SlotModel.from_blacks(3, (3, 4, 5, 6, 7, 8))
        assert ranked(alone, index, EMPTY[:9], 0) == [RankedWord("CAT", 50, None)]

    def test_crossings_into_finished_entries_do_not_count(self):
        # Columns 0 and 1 are finished; the third crosses row 0 and is open.
        index = index_of([("CAT", 50), ("CAB", 50), ("TOP", 1), ("TIP", 1), ("BOP", 1), ("COB", 1), ("APE", 1), ("BEE", 1)])
        model = SlotModel.from_blacks(3, (4, 5, 7))
        fixed = fixed_with(3, {0: "C", 3: "O", 6: "B"})
        listed = {w.text: w.room for w in ranked(model, index, fixed, 0)}
        assert listed == {"CAT": None, "CAB": None}

    def test_a_word_already_in_the_grid_is_not_offered(self):
        index = index_of([("CAT", 50), ("DOG", 40)])
        rows = SlotModel.from_blacks(3, (3, 4, 5))
        placed = fixed_with(3, {0: "C", 1: "A", 2: "T"})
        assert [w.text for w in ranked(rows, index, placed, 1)] == ["DOG"]

    def test_the_letters_typed_in_the_entry_are_kept(self):
        index = index_of([("CAT", 50), ("COT", 40), ("DOG", 40)])
        alone = SlotModel.from_blacks(3, (3, 4, 5, 6, 7, 8))
        assert [w.text for w in ranked(alone, index, fixed_with(3, {1: "O"}), 0)] == ["COT", "DOG"]

    def test_a_finished_entry_has_no_words(self):
        index = index_of([("CAT", 50)])
        alone = SlotModel.from_blacks(3, (3, 4, 5, 6, 7, 8))
        assert ranked(alone, index, fixed_with(3, {0: "C", 1: "A", 2: "T"}), 0) == []

    def test_scores_and_rooms_are_plain_ints(self, model, index):
        for word in ranked(model, index, EMPTY, 0):
            assert type(word.score) is int and type(word.room) is int


# Rows 0-2 and columns 3-5 of an open 3x3. BAD is possible for every entry on its own crossings
# (arc consistency keeps it), and the proof refutes the grid once it is placed in row 0.
def _blocking_case():
    squares = [("ABC", "DEF", "GHI"), ("JKL", "MNO", "PQR")]
    words = set()
    for rows in squares:
        words.update(rows)
        words.update("".join(row[i] for row in rows) for i in range(3))
    # XYZ's columns start X, Y and Z; their second letters cannot make a row together.
    words.update(["XYZ", "XST", "YUV", "ZWA", "SBB", "BUB", "BBW", "TBB", "BVB", "BBA"])
    return index_of([(w, 99 if w == "XYZ" else 50) for w in sorted(words)])


class TestDropBlocking:
    def test_the_words_the_proof_refutes_are_dropped_and_counted(self):
        index = _blocking_case()
        fixed = EMPTY[:9]
        listed = ranked(OPEN_3, index, fixed, 0)
        assert listed[0].text == "XYZ"  # still possible for the entry alone: only the trial drops it
        checked = drop_blocking(OPEN_3, index, fixed, 0, listed, keep=40)
        expected = [w for w in listed if not propagate(OPEN_3, index, tuple(w.text) + ("",) * 6).wiped]
        assert list(checked.words) == expected
        assert "XYZ" not in [w.text for w in checked.words]
        assert checked.left_out == len(listed) - len(expected) > 0
        assert (checked.tried, checked.timed_out) == (len(listed), False)

    def test_it_stops_at_the_number_kept(self, model, index):
        listed = ranked(model, index, EMPTY, 0)
        checked = drop_blocking(model, index, EMPTY, 0, listed, keep=1)
        assert len(checked.words) == 1
        assert checked.tried == checked.left_out + 1 < len(listed)
        assert checked.timed_out is False

    def test_out_of_time_no_untried_word_is_listed_and_it_says_so(self):
        """Plan 2, points 1 and 2: XYZ, a dead end, is the one word there is time to try."""
        index = _blocking_case()
        fixed = EMPTY[:9]
        listed = ranked(OPEN_3, index, fixed, 0)
        ticks = iter([0.0, 0.5, 2.0])  # the start, then one reading before each trial
        checked = drop_blocking(OPEN_3, index, fixed, 0, listed, keep=3, budget_seconds=1.0, clock=lambda: next(ticks))
        assert (checked.left_out, checked.timed_out) == (1, True)
        assert checked.words == ()
        assert checked.tried == 1  # the position the next page starts from

    def test_letters_already_in_the_grid_are_part_of_the_trial(self):
        # JKL opens the square JKL/MNO/PQR, whose last letter is R. With I there, only ABC/DEF/GHI is left.
        index = _blocking_case()
        words = [RankedWord("ABC", 50, 1), RankedWord("JKL", 50, 1)]
        assert len(drop_blocking(OPEN_3, index, EMPTY[:9], 0, words, keep=40).words) == 2
        checked = drop_blocking(OPEN_3, index, fixed_with(3, {8: "I"}), 0, words, keep=40)
        assert [w.text for w in checked.words] == ["ABC"]

    def test_no_words_no_trial(self, model, index):
        checked = drop_blocking(model, index, EMPTY, 0, [], keep=40)
        assert (checked.words, checked.left_out, checked.tried, checked.timed_out) == ((), 0, 0, False)
