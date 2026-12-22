"""
Tests for src.domain.fillability: FillabilityReport and assess() (C4), built
on the merged C3 propagator (src.domain.propagator).

Fixture is FIX-A, the same 5x5 grid and 14-word FIXTURE_WORDS as
test_propagator.py (blacks at cell indices 3, 8, 15, 21; one unslotted
cell, 20). There is no conftest.py under cli/tests and this file does not
add one: every constant and fixture below is transcribed from
test_propagator.py rather than imported from it.

No docstring in this suite declares that as a convention -- it is what the
neighbouring modules already do. fixture_word_list and bitset_index are
each defined independently in test_propagator.py and test_letter_bitset.py,
and model in test_propagator.py; none is shared. Note the practice is not
uniform, and test_propagator.py is explicit about the other direction where
it applies: its Task 3 "reuses Task 2's _brute_force_fills/_states_equal/
_natural_queue harnesses rather than duplicating them". Harnesses are
shared within a module; fixture constants are transcribed across modules,
because there is no module to share them from.

FIX-C (three isolated length-4 across slots, no crossings) and the FIX-G
geometry (three isolated length-3 across slots, no crossings) are copied
the same way, for the off_list_fixed tests decision 19 is about: a fixed
slot's word can be on-list or off-list independent of any open slot's own
domain, which is what an uncrossed geometry isolates cleanly and FIX-A's
crossing-heavy one does not.
"""

from __future__ import annotations

import dataclasses
import inspect

import numpy as np
import pytest
from src.domain.fillability import (
    FillabilityReport,
    FillCheck,
    FreeSquares,
    SquareLetters,
    TakeBack,
    WentDead,
    assess,
    check_fill,
    free_squares,
    square_letters,
    take_back,
    went_dead_at,
)
from src.domain.letter_bitset import LetterBitsetIndex
from src.domain.propagator import initial_state, propagate
from src.domain.slot_model import SlotModel, pattern
from src.fill.word_list import WordList

FIXTURE_SIZE = 5
FIXTURE_BLACKS = (3, 8, 15, 21)

# (text, score) -- literal, transcribed from test_propagator.py's FIXTURE_WORDS
# (itself transcribed from global-constraints.md).
FIXTURE_WORDS = [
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

EMPTY_FIXED = tuple("" for _ in range(FIXTURE_SIZE * FIXTURE_SIZE))


def _fixed_with(overrides: dict) -> tuple:
    """EMPTY_FIXED with a handful of cells overridden -- the rest stay unfixed."""
    fixed = list(EMPTY_FIXED)
    for cell, letter in overrides.items():
        fixed[cell] = letter
    return tuple(fixed)


# FIX-C (test_propagator.py): three isolated length-4 across slots (cells
# 0-3, 10-13, 20-23), no crossings.
FIX_C_BLACKS = (4, 5, 6, 7, 8, 9, 14, 15, 16, 17, 18, 19, 24)

# FIX-G geometry (test_propagator.py): three isolated length-3 across slots
# (cells 0-2, 10-12, 20-22), no crossings.
FIX_G_BLACKS = (3, 4, 5, 6, 7, 8, 9, 13, 14, 15, 16, 17, 18, 19, 23, 24)


@pytest.fixture(scope="module")
def fixture_word_list() -> WordList:
    return WordList(list(FIXTURE_WORDS))


@pytest.fixture(scope="module")
def bitset_index(fixture_word_list) -> LetterBitsetIndex:
    return LetterBitsetIndex.from_word_list(fixture_word_list)


@pytest.fixture(scope="module")
def model() -> SlotModel:
    return SlotModel.from_blacks(FIXTURE_SIZE, FIXTURE_BLACKS, min_length=3)


@pytest.fixture(scope="module")
def fix_c_model() -> SlotModel:
    return SlotModel.from_blacks(FIXTURE_SIZE, FIX_C_BLACKS, min_length=3)


@pytest.fixture(scope="module")
def fix_g_model() -> SlotModel:
    return SlotModel.from_blacks(FIXTURE_SIZE, FIX_G_BLACKS, min_length=3)


class TestContractShapes:
    """FillabilityReport's dataclass shape is the contract itself (spec
    section 8's literal class body), so pin it directly -- mirrors
    TestContractShapes in test_propagator.py. The exact five-name field
    list is also decision 18's negative test: unslotted_cells is not a
    field."""

    def test_fields_are_exactly_the_five_in_the_spec(self):
        assert [f.name for f in dataclasses.fields(FillabilityReport)] == [
            "refuted",
            "wiped_slots",
            "domain_sizes",
            "cell_letters",
            "off_list_fixed",
        ]

    def test_frozen_but_eq_false(self):
        assert FillabilityReport.__dataclass_params__.frozen is True
        assert FillabilityReport.__dataclass_params__.eq is False

    def test_eq_is_defined_in_the_class_body(self):
        """Decision 16: bare eq=False with no __eq__ leaves object identity
        __hash__ in place -- explicitly rejected. __eq__ must be an explicit
        member of this class, not inherited from object."""
        assert "__eq__" in FillabilityReport.__dict__

    def test_hash_is_none(self):
        assert FillabilityReport.__hash__ is None

    def test_assess_signature(self):
        params = inspect.signature(assess).parameters
        assert list(params) == ["model", "index", "fixed", "min_score"]
        assert params["min_score"].default == 0


class TestEquality:
    """Mirrors Result.__eq__'s own tests: equal iff every plain field
    compares == and cell_letters compares np.array_equal."""

    def test_equal_reports_compare_equal(self, model, bitset_index):
        a = assess(model, bitset_index, EMPTY_FIXED, min_score=0)
        b = assess(model, bitset_index, EMPTY_FIXED, min_score=0)
        assert a == b

    def test_differing_refuted_are_unequal(self, model, bitset_index):
        """Isolated via dataclasses.replace -- every other field held fixed
        -- rather than two independently-assessed reports that would also
        differ in wiped_slots, domain_sizes and cell_letters at once and so
        pin nothing about __eq__'s own refuted branch specifically."""
        a = assess(model, bitset_index, EMPTY_FIXED, min_score=0)
        b = dataclasses.replace(a, refuted=not a.refuted)
        assert a != b

    def test_differing_wiped_slots_are_unequal(self, model, bitset_index):
        a = assess(model, bitset_index, EMPTY_FIXED, min_score=0)
        b = dataclasses.replace(a, wiped_slots=a.wiped_slots + (0,))
        assert a != b

    def test_differing_domain_sizes_are_unequal(self, model, bitset_index):
        a = assess(model, bitset_index, EMPTY_FIXED, min_score=0)
        b = dataclasses.replace(a, domain_sizes=tuple(0 for _ in a.domain_sizes))
        assert a != b

    def test_differing_cell_letters_are_unequal(self, model, bitset_index):
        """cell_letters is the field the dataclass-generated __eq__ could
        not even reach (decision 16) -- two reports differing only there
        must still compare unequal through the explicit __eq__."""
        a = assess(model, bitset_index, EMPTY_FIXED, min_score=0)
        b = dataclasses.replace(a, cell_letters=np.zeros_like(a.cell_letters))
        assert a != b

    def test_differing_off_list_fixed_are_unequal(self, model, bitset_index):
        a = assess(model, bitset_index, EMPTY_FIXED, min_score=0)
        b = dataclasses.replace(a, off_list_fixed=(0,))
        assert a != b

    def test_not_equal_to_a_non_report(self, model, bitset_index):
        a = assess(model, bitset_index, EMPTY_FIXED, min_score=0)
        assert a != object()

    def test_unhashable_because_hash_is_none(self, model, bitset_index):
        a = assess(model, bitset_index, EMPTY_FIXED, min_score=0)
        with pytest.raises(TypeError):
            {a}


class TestRefutedAndWipedSlots:
    """refuted = bool(result.wiped); wiped_slots = result.wiped verbatim
    (spec section 8: 'assess is propagate plus a report')."""

    def test_not_refuted_on_the_empty_grid(self, model, bitset_index):
        report = assess(model, bitset_index, EMPTY_FIXED, min_score=0)
        assert report.refuted is False
        assert report.wiped_slots == ()

    def test_refuted_and_wiped_slots_match_propagate_on_a_cascading_wipeout(self, model, bitset_index):
        fixed = _fixed_with({0: "E", 1: "A", 2: "R"})
        report = assess(model, bitset_index, fixed, min_score=0)
        result = propagate(model, bitset_index, fixed, min_score=0)
        assert report.refuted is True
        assert report.wiped_slots == result.wiped
        assert report.wiped_slots != ()

    def test_wiped_slots_matches_propagate_on_the_empty_grid(self, model, bitset_index):
        report = assess(model, bitset_index, EMPTY_FIXED, min_score=0)
        result = propagate(model, bitset_index, EMPTY_FIXED, min_score=0)
        assert report.wiped_slots == result.wiped


class TestDomainSizes:
    """Parallel to slots: -1 for a fixed slot, index.count(mask) at the
    fixed point for an open one."""

    def test_fixed_slot_is_minus_one(self, fix_c_model, bitset_index):
        fixed = _fixed_with({10: "N", 11: "E", 12: "A", 13: "R"})
        report = assess(fix_c_model, bitset_index, fixed, min_score=0)
        assert pattern(fix_c_model, 1, fixed) == "NEAR"
        assert report.domain_sizes[1] == -1

    def test_open_slot_matches_the_fixed_point_count(self, model, bitset_index):
        """FIX-A's empty grid does not wipe anything (TestRefutedAndWipedSlots),
        so every open slot's domain is nonzero at the fixed point."""
        report = assess(model, bitset_index, EMPTY_FIXED, min_score=0)
        result = propagate(model, bitset_index, EMPTY_FIXED, min_score=0)
        assert report.domain_sizes[0] == bitset_index.count(result.state.word_masks[0])
        assert report.domain_sizes[0] > 0

    def test_domain_sizes_parallel_to_all_slots(self, model, bitset_index):
        report = assess(model, bitset_index, EMPTY_FIXED, min_score=0)
        assert len(report.domain_sizes) == len(model.slots)


class TestCellLetters:
    """cell_letters is carried through from propagate's own Result
    unchanged (module docstring)."""

    def test_matches_propagate_state_cell_letters_on_the_empty_grid(self, model, bitset_index):
        report = assess(model, bitset_index, EMPTY_FIXED, min_score=0)
        result = propagate(model, bitset_index, EMPTY_FIXED, min_score=0)
        assert np.array_equal(report.cell_letters, result.state.cell_letters)

    def test_matches_on_a_cascading_wipeout_too(self, model, bitset_index):
        fixed = _fixed_with({0: "E", 1: "A", 2: "R"})
        report = assess(model, bitset_index, fixed, min_score=0)
        result = propagate(model, bitset_index, fixed, min_score=0)
        assert np.array_equal(report.cell_letters, result.state.cell_letters)


class TestOffListFixed:
    """Decision 19: membership alone, independent of min_score (trap 1); an
    out-of-alphabet fixed letter is off-list, never an exception (trap 3)."""

    def test_open_slot_is_never_in_off_list_fixed(self, model, bitset_index):
        report = assess(model, bitset_index, EMPTY_FIXED, min_score=0)
        for slot in model.slots:
            if report.domain_sizes[slot.id] != -1:  # open
                assert slot.id not in report.off_list_fixed

    def test_fixed_off_list_word_with_out_of_alphabet_letters(self, fix_g_model, bitset_index):
        """XYZ: X and Z are outside FIXTURE_WORDS' alphabet (AEINPRSTVY).
        index.mask must not raise (trap 3) -- count 0, reported here."""
        fixed = _fixed_with({0: "X", 1: "Y", 2: "Z", 10: "S"})
        report = assess(fix_g_model, bitset_index, fixed, min_score=0)
        assert pattern(fix_g_model, 0, fixed) == "XYZ"
        assert 0 in report.off_list_fixed

    def test_fixed_on_list_word_is_absent_from_off_list_fixed(self, fix_g_model, bitset_index):
        fixed = _fixed_with({0: "S", 1: "P", 2: "Y", 10: "S"})
        report = assess(fix_g_model, bitset_index, fixed, min_score=0)
        assert pattern(fix_g_model, 0, fixed) == "SPY"
        assert 0 not in report.off_list_fixed

    def test_fixed_on_list_word_scoring_below_a_nonzero_floor_stays_on_list(self, fix_c_model, bitset_index):
        """Trap 1, and this file's mutation-gate target: membership is
        decided at score floor 0, independent of min_score. NEAR scores 50;
        min_score=99 is above every score in FIXTURE_WORDS (nothing would
        pass a 99 floor), yet the fixed slot's own on-list word must not be
        reported as off-list."""
        fixed = _fixed_with({10: "N", 11: "E", 12: "A", 13: "R"})
        report = assess(fix_c_model, bitset_index, fixed, min_score=99)
        assert pattern(fix_c_model, 1, fixed) == "NEAR"
        assert 1 not in report.off_list_fixed

    def test_fix_c_slot_1_off_list_and_never_wiped(self, fix_c_model, bitset_index):
        """FIX-C (test_propagator.py's TestFixCWipeoutWithOpenRegionRemaining):
        slot 1 fixed to ARIS, off-list, never in wiped_slots regardless."""
        fixed = _fixed_with({10: "A", 11: "R", 12: "I", 13: "S", 20: "V"})
        report = assess(fix_c_model, bitset_index, fixed, min_score=0)
        assert pattern(fix_c_model, 1, fixed) == "ARIS"
        assert 1 in report.off_list_fixed
        assert 1 not in report.wiped_slots


class TestPartialEntryFlip:
    """spec section 7's [NOTE] (FIX-A, test_propagator.py's
    TestPartialEntryFlipWithNotEqualsDefault): a partially typed off-list
    entry wipes while partial and clears -- becomes fixed -- the instant its
    last letter lands. Correct behaviour, not a defect; asserted in both
    directions."""

    def test_partial_x_is_open_wiped_and_not_off_list(self, model, bitset_index):
        fixed = _fixed_with({0: "X"})
        report = assess(model, bitset_index, fixed, min_score=0)
        assert pattern(model, 0, fixed) == "X??"
        assert report.domain_sizes[0] != -1  # still open
        assert 0 in report.wiped_slots
        assert 0 not in report.off_list_fixed

    def test_complete_xyz_is_fixed_not_wiped_and_off_list(self, model, bitset_index):
        fixed = _fixed_with({0: "X", 1: "Y", 2: "Z"})
        report = assess(model, bitset_index, fixed, min_score=0)
        assert pattern(model, 0, fixed) == "XYZ"
        assert report.domain_sizes[0] == -1  # fixed now
        assert 0 not in report.wiped_slots
        assert 0 in report.off_list_fixed


class TestOffListFixedAgreesWithC3StepTwo:
    """Oracle test (trap 2): off_list_fixed must not be derived by calling
    propagator._fixed_word_removals or reusing its loop -- that function only
    runs when not_equals=True. Pin agreement behaviourally instead, against
    propagate's own observable not-equals revisions on the FIX-G/FIX-H
    geometry (test_propagator.py's TestFixGAndFixHProduceIdenticalRemovals-
    ByDifferentRules / TestOffListContrastOnFixHGeometry): an on-list fixed
    word removes itself from same-length open slots (a Revision with
    source_crossing == -1 sourced from the fixed slot); an off-list one
    removes nothing. Agreement between what off_list_fixed reports and
    whether C3 actually produced that removal is the oracle -- the same
    pattern the spec already uses for AC-3 and the analyzer."""

    def test_on_list_fixed_word_is_on_list_and_c3_removes_it(self, fix_g_model, bitset_index):
        fixed = _fixed_with({0: "S", 1: "P", 2: "Y", 10: "S"})
        report = assess(fix_g_model, bitset_index, fixed, min_score=0)
        result = propagate(fix_g_model, bitset_index, fixed, min_score=0, not_equals=True)
        assert 0 not in report.off_list_fixed
        assert any(r.source_crossing == -1 and r.source_slot == 0 for r in result.revisions)

    def test_off_list_fixed_word_is_off_list_and_c3_removes_nothing(self, fix_g_model, bitset_index):
        fixed = _fixed_with({0: "X", 1: "Y", 2: "Z", 10: "S"})
        report = assess(fix_g_model, bitset_index, fixed, min_score=0)
        result = propagate(fix_g_model, bitset_index, fixed, min_score=0, not_equals=True)
        assert 0 in report.off_list_fixed
        assert not any(r.source_crossing == -1 and r.source_slot == 0 for r in result.revisions)


class TestCheckFill:
    """check_fill (milestone 2 core plan, build step 1): the first entry the proof
    empties, and the words still possible for each entry at the fixed point.

    FIX-A's slots, by id: across 0 (cells 0-2), 1 (5-7), 2 (10-14), 3 (16-19),
    4 (22-24); down 5 (0, 5, 10), 6 (1, 6, 11, 16), 7 (2, 7, 12, 17, 22),
    8 (13, 18, 23), 9 (4, 9, 14, 19, 24). FIX-A is fully coupled: once the proof
    fires, wiped_slots is all ten slots, which is why the entry to show cannot be
    read off it.
    """

    def test_an_open_grid_is_not_refuted_and_names_no_entry(self, model, bitset_index):
        check = check_fill(model, bitset_index, EMPTY_FIXED)
        assert (check.refuted, check.first_emptied) == (False, None)

    def test_two_entries_dead_on_their_own_pattern_give_the_lower_id(self, model, bitset_index):
        # No three-letter word starts with A, and cell 0 starts slots 0 and 5.
        fixed = _fixed_with({0: "A"})
        dead_at_the_start = [
            slot.id
            for slot in model.slots
            if "?" in pattern(model, slot.id, fixed) and bitset_index.count_matches(pattern(model, slot.id, fixed), 0) == 0
        ]
        assert dead_at_the_start == [0, 5]
        assert check_fill(model, bitset_index, fixed).first_emptied == 0

    def test_an_entry_dead_on_its_own_pattern_is_named_before_a_lower_id_the_proof_wipes(self, model, bitset_index):
        # Cell 1 is second in slot 0 (EAR, PEA, SEA, PAR, SAP fit "?A?") and first in slot 6,
        # where neither EARN nor NEAR starts with A. Slot 0 is wiped too, later, by the proof.
        fixed = _fixed_with({1: "A"})
        assert 0 in assess(model, bitset_index, fixed).wiped_slots
        assert check_fill(model, bitset_index, fixed).first_emptied == 6

    def test_the_entry_named_is_the_first_one_the_proof_empties(self, model, bitset_index):
        # Cell 4 lies in slot 9 alone. "A????" leaves ARISE there, which puts I at cell 14, the
        # last cell of slot 2; ARISE, EVERY and TRIES all end otherwise, so slot 9 empties slot 2.
        # No entry is dead on its own pattern: only the proof sees it.
        fixed = _fixed_with({4: "A"})
        own = [bitset_index.count_matches(pattern(model, slot.id, fixed), 0) for slot in model.slots]
        assert 0 not in own
        report = assess(model, bitset_index, fixed)
        assert report.wiped_slots == tuple(range(10))
        assert check_fill(model, bitset_index, fixed).first_emptied == 2

    def test_refuted_agrees_with_assess_and_the_entry_named_is_one_it_wiped(self, model, bitset_index):
        white = [cell for cell in range(FIXTURE_SIZE * FIXTURE_SIZE) if cell not in FIXTURE_BLACKS and cell != 20]
        refuted = 0
        for cell in white:
            for letter in bitset_index.alphabet:
                fixed = _fixed_with({cell: letter})
                report = assess(model, bitset_index, fixed)
                check = check_fill(model, bitset_index, fixed)
                assert check.refuted == report.refuted
                if report.refuted:
                    refuted += 1
                    assert check.first_emptied in report.wiped_slots
                else:
                    assert check.first_emptied is None
        assert refuted > 0  # the loop pinned something

    def test_min_score_is_the_proofs_floor(self, model, bitset_index):
        # No fixture word scores above 90, so at 91 every entry is empty before any crossing is read.
        check = check_fill(model, bitset_index, EMPTY_FIXED, min_score=91)
        assert (check.refuted, check.first_emptied) == (True, 0)
        # At 25 the list loses SAP and SPY and only the proof empties the grid. The replay must
        # start from masks under the same floor, or the two dropped words keep every entry alive.
        check = check_fill(model, bitset_index, EMPTY_FIXED, min_score=25)
        own = [bitset_index.count_matches(pattern(model, slot.id, EMPTY_FIXED), 25) for slot in model.slots]
        assert 0 not in own
        assert check.refuted
        assert check.first_emptied in assess(model, bitset_index, EMPTY_FIXED, min_score=25).wiped_slots

    def test_word_masks_are_the_fixed_points(self, model, bitset_index):
        fixed = _fixed_with({0: "S"})
        expected = propagate(model, bitset_index, fixed).state.word_masks
        check = check_fill(model, bitset_index, fixed)
        assert not check.refuted
        assert isinstance(check.word_masks, tuple) and len(check.word_masks) == len(model.slots)
        for mine, theirs in zip(check.word_masks, expected):
            assert np.array_equal(mine, theirs)
        # Narrower than the unpropagated masks somewhere: the fixed point, not the start.
        start = initial_state(model, bitset_index, fixed).word_masks
        assert any(bitset_index.count(a) < bitset_index.count(b) for a, b in zip(check.word_masks, start))

    def test_a_finished_entry_that_is_not_in_the_lists_is_accepted_as_it_is(self, fix_g_model, bitset_index):
        # FIX-G: three uncrossed three-letter entries. QZX is no word; a typed, finished entry
        # (a name, a private joke) is not what the check judges.
        fixed = list(EMPTY_FIXED)
        fixed[0:3] = ["Q", "Z", "X"]
        check = check_fill(fix_g_model, bitset_index, tuple(fixed))
        assert (check.refuted, check.first_emptied) == (False, None)
        assert check.word_masks[0] is None

    def test_a_half_typed_entry_that_fits_no_word_is_named(self, fix_g_model, bitset_index):
        fixed = list(EMPTY_FIXED)
        fixed[10:12] = ["Q", "Z"]
        assert check_fill(fix_g_model, bitset_index, tuple(fixed)).first_emptied == 1

    def test_the_same_grid_gives_an_equal_answer_and_the_struct_follows_decision_16(self, model, bitset_index):
        fixed = _fixed_with({4: "A"})
        first, second = check_fill(model, bitset_index, fixed), check_fill(model, bitset_index, fixed)
        assert first == second
        assert first != check_fill(model, bitset_index, EMPTY_FIXED)
        assert FillCheck.__hash__ is None
        assert dataclasses.fields(FillCheck)[0].name == "refuted"


def _placed(model, placements: dict) -> tuple:
    """A fixed tuple for ``model`` with each ``{slot id: word}`` written into its cells."""
    fixed = [""] * (model.size * model.size)
    for slot_id, word in placements.items():
        for cell, letter in zip(model.slots[slot_id].cells, word):
            assert fixed[cell] in ("", letter), "placements disagree on a shared cell"
            fixed[cell] = letter
    return tuple(fixed)


# Five uncrossed three-letter entries, one in every other row of a 9x9 (cells 0-2 of rows 0, 2, 4,
# 6 and 8; slot ids 0 to 4, top to bottom). Only the not-equals rule links them.
STACK_SIZE = 9
STACK_BLACKS = tuple(cell for cell in range(81) if not (cell // 9 % 2 == 0 and cell % 9 < 3))
STACK_WORDS = [("SAA", 50), ("SBB", 50), ("SCC", 50), ("SDD", 50), ("TEE", 50), ("TFF", 50)]


@pytest.fixture(scope="module")
def stack_model() -> SlotModel:
    return SlotModel.from_blacks(STACK_SIZE, STACK_BLACKS, min_length=3)


@pytest.fixture(scope="module")
def stack_index() -> LetterBitsetIndex:
    return LetterBitsetIndex.from_word_list(WordList(list(STACK_WORDS)))


def _stack_dead_end(stack_model) -> tuple:
    """The four S words placed in rows 0 to 6 and S typed in row 8: every word that could finish
    row 8 is used, so slot 4 is dead, and taking back any one of the four frees it."""
    fixed = list(_placed(stack_model, {0: "SAA", 1: "SBB", 2: "SCC", 3: "SDD"}))
    fixed[stack_model.slots[4].cells[0]] = "S"
    return tuple(fixed)


class TestTakeBack:
    """take_back (milestone 2 core plan, "Words to take back"): the placed words whose removal
    alone lifts the proof. A placed word is a fixed slot; taking it back clears the cells no other
    fixed slot holds."""

    def test_the_one_word_that_made_the_dead_end(self, model, bitset_index):
        # ARISE down the last column puts I at the end of row 2 (slot 2), where no word ends in I.
        fixed = _placed(model, {9: "ARISE"})
        check = check_fill(model, bitset_index, fixed)
        assert check.first_emptied == 2
        assert take_back(model, bitset_index, fixed, check.first_emptied) == TakeBack(slots=(9,), timed_out=False)

    def test_of_two_placed_words_only_the_one_whose_removal_lifts_the_proof(self, model, bitset_index):
        fixed = _placed(model, {0: "SEA", 1: "EAR"})
        check = check_fill(model, bitset_index, fixed)
        assert check.refuted
        # The oracle, by the definition: neither word shares a cell with the other.
        without_sea, without_ear = _placed(model, {1: "EAR"}), _placed(model, {0: "SEA"})
        assert not check_fill(model, bitset_index, without_sea).refuted
        assert check_fill(model, bitset_index, without_ear).refuted
        assert take_back(model, bitset_index, fixed, check.first_emptied).slots == (0,)

    def test_two_words_that_are_each_enough_are_both_named(self, model, bitset_index):
        # PET over PAR starts the first column with PP, which no word does. Either may go.
        fixed = _placed(model, {0: "PET", 1: "PAR"})
        check = check_fill(model, bitset_index, fixed)
        assert check.first_emptied == 5
        assert not check_fill(model, bitset_index, _placed(model, {0: "PET"})).refuted
        assert not check_fill(model, bitset_index, _placed(model, {1: "PAR"})).refuted
        assert take_back(model, bitset_index, fixed, 5).slots == (0, 1)

    def test_a_cell_shared_with_another_placed_word_keeps_its_letter(self):
        # S Q Z     SQZ across (slot 0) is no word, and finished: accepted as it is.
        # P # #     SPY down (slot 2) shares its S and puts Y at the start of row 2 (slot 1),
        # Y . .     where no word starts with Y.
        # Taking SPY back clears P and Y only. Were S cleared too, "?QZ" would be half typed and
        # dead, and SPY would wrongly not be named.
        model = SlotModel.from_blacks(3, (4, 5), min_length=3)
        index = LetterBitsetIndex.from_word_list(WordList([("SPY", 50), ("SAP", 50), ("PEA", 50)]))
        assert [(slot.direction, slot.cells) for slot in model.slots] == [
            ("across", (0, 1, 2)),
            ("across", (6, 7, 8)),
            ("down", (0, 3, 6)),
        ]
        fixed = _placed(model, {0: "SQZ", 2: "SPY"})
        check = check_fill(model, index, fixed)
        assert check.first_emptied == 1
        assert take_back(model, index, fixed, 1).slots == (2,)

    def test_a_word_every_cell_of_which_another_placed_word_holds_is_not_tried(self):
        # A full 3x3 with no black square: each cell of a row is held by a column and each cell of
        # a column by a row, so taking any word back would clear nothing. A trial that cleared
        # nothing would find the grid not refuted (it has no open entry) and name the word.
        model = SlotModel.from_blacks(3, (), min_length=3)
        index = LetterBitsetIndex.from_word_list(WordList([("AAA", 50)]))
        fixed = tuple("QQQQQQQQQ")
        assert take_back(model, index, fixed, 0) == TakeBack(slots=(), timed_out=False)

    def test_the_nearest_to_the_dead_entry_come_first_and_three_at_most(self, stack_model, stack_index):
        fixed = _stack_dead_end(stack_model)
        check = check_fill(stack_model, stack_index, fixed)
        assert check.first_emptied == 4
        # Row 6 is nearest to row 8, then rows 4 and 2; row 0 would be the fourth.
        assert take_back(stack_model, stack_index, fixed, 4) == TakeBack(slots=(3, 2, 1), timed_out=False)
        assert take_back(stack_model, stack_index, fixed, 4, limit=4).slots == (3, 2, 1, 0)
        assert take_back(stack_model, stack_index, fixed, 4, limit=1).slots == (3,)

    def test_when_the_time_is_up_it_names_those_found_and_says_it_stopped(self, stack_model, stack_index):
        fixed = _stack_dead_end(stack_model)
        ticks = iter([0.0, 0.5, 1.9, 2.0, 99.0])  # the start, then one reading before each trial

        found = take_back(stack_model, stack_index, fixed, 4, limit=4, budget_seconds=2.0, clock=lambda: next(ticks))
        assert found == TakeBack(slots=(3, 2), timed_out=True)

    def test_running_out_of_words_is_not_running_out_of_time(self, stack_model, stack_index):
        fixed = _stack_dead_end(stack_model)
        ticks = iter([0.0, 0.1, 0.2, 0.3, 0.4])  # four trials, none late; a fifth reading would raise
        found = take_back(stack_model, stack_index, fixed, 4, limit=5, budget_seconds=2.0, clock=lambda: next(ticks))
        assert found == TakeBack(slots=(3, 2, 1, 0), timed_out=False)

    def test_min_score_is_the_floor_of_every_trial(self, stack_model):
        # Three S words for the three S rows, the third scoring 10: the floor decides. TEE and TFF
        # are there for the two rows left open.
        words = [("SAA", 50), ("SBB", 50), ("SDD", 10), ("TEE", 50), ("TFF", 50)]
        index = LetterBitsetIndex.from_word_list(WordList(words))
        fixed = list(_placed(stack_model, {0: "SAA", 1: "SBB"}))
        fixed[stack_model.slots[4].cells[0]] = "S"
        fixed = tuple(fixed)
        # At floor 0 row 8 can still be SDD: nothing is refuted, so nothing is to be taken back.
        assert not check_fill(stack_model, index, fixed).refuted
        # At floor 20 SDD is out and row 8 is dead; either placed word frees it.
        assert check_fill(stack_model, index, fixed, min_score=20).first_emptied == 4
        assert take_back(stack_model, index, fixed, 4, min_score=20).slots == (1, 0)

        # U typed in row 4, and the one U word scores 10: at floor 20 that row is dead whatever is
        # taken back, so no word lifts the proof. A trial run without the floor would let UGG in
        # and name both S words.
        index = LetterBitsetIndex.from_word_list(WordList(words + [("UGG", 10)]))
        fixed = list(fixed)
        fixed[stack_model.slots[2].cells[0]] = "U"
        fixed = tuple(fixed)
        assert check_fill(stack_model, index, fixed, min_score=20).first_emptied == 2
        assert take_back(stack_model, index, fixed, 2, min_score=20).slots == ()


def _lettered(size: int, rows: dict) -> tuple:
    """A size x size grid's letters: ``rows`` maps a row to its text, '.' for no letter."""
    return tuple(rows.get(row, "." * size)[col].replace(".", "") for row in range(size) for col in range(size))


def _index(*words: str) -> LetterBitsetIndex:
    return LetterBitsetIndex.from_word_list(WordList([(word, 50) for word in words]))


def _hook(down_col: int) -> SlotModel:
    """A 4x4 with two entries: row 0 across (cells 0-3) and column ``down_col`` down, three long."""
    white = {0, 1, 2, 3, down_col, 4 + down_col, 8 + down_col}
    model = SlotModel.from_blacks(4, [cell for cell in range(16) if cell not in white])
    assert [(slot.direction, slot.length) for slot in model.slots] == [("across", 4), ("down", 3)]
    return model


ROW_0 = [(0, ""), (1, ""), (2, ""), (3, "")]  # row 0 typed from its first square, empty before


class TestWentDeadAt:
    """went_dead_at (the red square, docs/superpowers/specs/2026-12-22-red-square-and-letters-design.md,
    section 4): the last letters written are taken off one at a time, and the square whose removal
    first leaves no dead end is the one named. An entry finished in the grid as it stands is never
    judged on the way."""

    # BLOR is in no list. B starts a word and BL starts none, so BLOR half typed is a dead end of its own.
    # Only SQA has a Q in its middle.
    BLOR = ("BEST", "SQA", "OAT")

    def test_a_letter_typed_alone_is_the_one_named(self):
        model, index = _hook(2), _index(*self.BLOR)
        fixed = _lettered(4, {0: "BL.."})
        assert check_fill(model, index, fixed).refuted
        assert went_dead_at(model, index, fixed, [(1, "")]) == WentDead(cell=1, timed_out=False)

    def test_a_killing_letter_under_a_finished_word_in_no_list_is_named(self):
        model, index = _hook(2), _index(*self.BLOR)
        assert not check_fill(model, index, _lettered(4, {0: "BLOR"})).refuted
        fixed = _lettered(4, {0: "BLOR", 1: "..Q."})
        assert check_fill(model, index, fixed).refuted
        assert went_dead_at(model, index, fixed, [*ROW_0, (6, "")]).cell == 6

    def test_a_word_in_no_list_over_a_letter_names_the_square_that_meets_it(self):
        model, index = _hook(2), _index(*self.BLOR)
        assert not check_fill(model, index, _lettered(4, {1: "..Q."})).refuted
        fixed = _lettered(4, {0: "BLOR", 1: "..Q."})
        # The fixture shows the difference: with the finished word judged once a letter is off it, the
        # first grid with no dead end is "B...", and the square named would be the L.
        judged = [check_fill(model, index, _lettered(4, {0: row, 1: "..Q."})).refuted for row in ("BLO.", "BL..", "B...")]
        assert judged == [True, True, False]
        assert went_dead_at(model, index, fixed, ROW_0).cell == 2

    def test_a_word_of_the_lists_over_a_letter_that_kills_its_last_crossing_names_its_last_square(self):
        model, index = _hook(3), _index("BEST", "TOPS", "SQA", "TAR")
        assert not check_fill(model, index, _lettered(4, {1: "...Q"})).refuted
        fixed = _lettered(4, {0: "BEST", 1: "...Q"})
        assert check_fill(model, index, fixed).refuted
        assert went_dead_at(model, index, fixed, ROW_0).cell == 3

    def test_a_finished_word_still_whole_keeps_its_word_from_the_other_entries(self, fix_g_model):
        # SPA is placed. The S below it leaves SPA alone, which is used: the dead end. The T came later.
        index = _index("SPA", "TON", "TEN")
        fixed = _lettered(5, {0: "SPA..", 2: "S....", 4: "T...."})
        assert not check_fill(fix_g_model, index, _lettered(5, {0: "SPA..", 4: "T...."})).refuted
        assert check_fill(fix_g_model, index, fixed).refuted
        assert went_dead_at(fix_g_model, index, fixed, [(10, ""), (20, "")]).cell == 10

    def test_a_dead_end_that_was_there_before_the_letters_names_none(self, fix_g_model):
        index = _index("TON", "TEN", "SPA")
        fixed = _lettered(5, {0: "Z....", 2: "T...."})
        assert check_fill(fix_g_model, index, fixed).refuted
        assert went_dead_at(fix_g_model, index, fixed, [(10, "")]) == WentDead(cell=None, timed_out=False)
        assert went_dead_at(fix_g_model, index, fixed, []) == WentDead(cell=None, timed_out=False)

    def test_a_square_goes_back_to_the_letter_it_held_not_to_none(self, fix_g_model):
        index = _index("TON", "TEN", "SPA")
        # TX. was dead already, and Q went in over the X.
        assert went_dead_at(fix_g_model, index, _lettered(5, {0: "TQ..."}), [(1, "X")]).cell is None
        assert went_dead_at(fix_g_model, index, _lettered(5, {0: "TQ..."}), [(1, "E")]).cell == 1

    def test_a_letter_erased_from_a_finished_word_in_no_list_is_the_square_named(self, fix_g_model):
        index = _index("TON", "TEN", "SPA")
        assert not check_fill(fix_g_model, index, _lettered(5, {0: "TXN.."})).refuted
        fixed = _lettered(5, {0: "TX..."})
        assert check_fill(fix_g_model, index, fixed).refuted
        assert went_dead_at(fix_g_model, index, fixed, [(2, "N")]).cell == 2

    def test_when_the_time_is_up_it_names_none_and_says_it_stopped(self):
        model, index = _hook(2), _index(*self.BLOR)
        fixed = _lettered(4, {0: "BLOR", 1: "..Q."})
        in_time = iter([0.0, 0.5, 1.9])  # the start, then one reading before each trial: R, then O
        assert went_dead_at(model, index, fixed, ROW_0, clock=lambda: next(in_time)) == WentDead(cell=2, timed_out=False)
        late = iter([0.0, 0.5, 2.0])
        assert went_dead_at(model, index, fixed, ROW_0, clock=lambda: next(late)) == WentDead(cell=None, timed_out=True)

    def test_min_score_is_the_floor_of_every_trial(self, fix_g_model):
        index = LetterBitsetIndex.from_word_list(WordList([("TON", 50), ("TEN", 50), ("NET", 50), ("SPA", 10)]))
        fixed = _lettered(5, {0: "S....", 2: "T...."})
        # At 50 no word starts with S. A trial at 0 would let SPA in and stop at the T, written last.
        assert check_fill(fix_g_model, index, fixed, min_score=50).refuted
        assert went_dead_at(fix_g_model, index, fixed, [(0, ""), (10, "")], min_score=50).cell == 0


def _joined_rows() -> SlotModel:
    """A 7x7 with three entries of seven: rows 0 and 6 across, and column 3 down, which joins them."""
    model = SlotModel.from_blacks(7, [cell for cell in range(49) if cell // 7 not in (0, 6) and cell % 7 != 3])
    assert [(slot.direction, slot.length) for slot in model.slots] == [("across", 7), ("across", 7), ("down", 7)]
    return model


def _row_of_nine() -> SlotModel:
    """A 9x9 whose one entry is row 0. The mirror of each of its squares is black already."""
    model = SlotModel.from_blacks(9, range(9, 81))
    assert [(slot.direction, slot.length) for slot in model.slots] == [("across", 9)]
    return model


def _trials(*cells: int) -> list:
    """Each square of a 9x9 with its mirror."""
    return [(cell, 80 - cell) for cell in cells]


class TestFreeSquares:
    """free_squares (docs/superpowers/specs/2026-12-22-red-square-and-letters-design.md, section 5): of the black
    squares tried, each with its mirror, those that leave no dead end. Which squares are tried, and in which
    order, is the caller's (``squares_to_try`` in src.core.fill_check)."""

    # A Z under the fifth square of row 0. Black at its first square (and the last of row 6) leaves CRAZED and
    # BADGER, on either end of ANGLING. Black at its last square leaves six letters with a Z in the fifth: none.
    JOINED = [("ANGLING", 50), ("CRAZED", 10), ("BADGER", 50)]
    # Row 0 of nine, a Z in the second square: no word of nine, and a word on each side of every square tried.
    NINE = ("AZA", "AZAA", "AZAAA", "AAA", "AAAA", "AAAAA", "ZAAAAAAA", "AZAAAAAA")

    def test_the_square_that_frees_is_named_and_not_the_one_that_does_not(self):
        model = _joined_rows()
        index = LetterBitsetIndex.from_word_list(WordList(self.JOINED))
        fixed = _lettered(7, {0: "....Z.."})
        assert check_fill(model, index, fixed).first_emptied == 0
        assert free_squares(model, index, fixed, [(6, 42), (0, 48)]) == FreeSquares(cells=(0,), timed_out=False)

    def test_min_score_is_the_floor_of_every_trial(self):
        model = _joined_rows()
        index = LetterBitsetIndex.from_word_list(WordList(self.JOINED))
        fixed = _lettered(7, {0: "....Z.."})
        # CRAZED is under 20, so the entry the black square leaves has no word either.
        assert free_squares(model, index, fixed, [(0, 48)], min_score=20).cells == ()

    def test_the_search_stops_at_three_in_the_order_given(self):
        model, index, fixed = _row_of_nine(), _index(*self.NINE), _lettered(9, {0: ".Z......."})
        assert check_fill(model, index, fixed).refuted
        assert free_squares(model, index, fixed, _trials(4, 3, 5, 0, 8)) == FreeSquares(cells=(4, 3, 5), timed_out=False)
        assert free_squares(model, index, fixed, _trials(8, 0)).cells == (8, 0)

    def test_when_the_time_is_up_it_names_those_found_and_says_it_stopped(self):
        model, index, fixed = _row_of_nine(), _index(*self.NINE), _lettered(9, {0: ".Z......."})
        late = iter([0.0, 0.5, 1.9, 2.0])  # the start, then one reading before each trial
        found = free_squares(model, index, fixed, _trials(4, 3, 5), clock=lambda: next(late))
        assert found == FreeSquares(cells=(4, 3), timed_out=True)

    def test_letters_the_black_square_closes_off_are_a_finished_entry_and_not_judged(self):
        # XQJ is in no list, like a theme word typed at the start of a longer entry: the check accepts it.
        model, index = _row_of_nine(), _index("AAA", "AAAAA", "AABAA")
        fixed = _lettered(9, {0: "XQJ......"})
        assert check_fill(model, index, fixed).refuted
        assert free_squares(model, index, fixed, _trials(3)).cells == (3,)


RING = SlotModel.from_blacks(3, [4])  # rows 0 and 2 across, columns 0 and 2 down, round one black square
RING_WORDS = ("OAT", "RAT", "TAO", "TAU")


class TestSquareLetters:
    """square_letters (docs/superpowers/specs/2026-12-22-red-square-and-letters-design.md, section 6): the letters
    an empty square can hold, each of them tried, so that none makes a dead end once typed."""

    @staticmethod
    def ask(model, index, fixed, cell, min_score=0, **clock):
        found = check_fill(model, index, fixed, min_score=min_score)
        assert not found.refuted
        return square_letters(model, index, fixed, found.word_masks, cell, min_score=min_score, **clock)

    def test_a_letter_the_crossings_allow_and_the_proof_refutes_is_left_out(self):
        index, empty = _index(*RING_WORDS), _lettered(3, {})
        # The top right square ends row 0 and starts column 2: O (TAO, OAT) or T. With the O, row 2 ends in T and
        # is RAT, OAT being used, and column 0 would run from T to R.
        masks = check_fill(RING, index, empty).word_masks
        ends, starts = index.letters_at(3, 2, masks[0]), index.letters_at(3, 0, masks[3])
        assert [ch for bit, ch in enumerate(index.alphabet) if ends & starts & (1 << bit)] == ["O", "T"]
        assert self.ask(RING, index, empty, 2) == SquareLetters(letters="T", timed_out=False)

    def test_no_letter_at_all_is_an_empty_answer_and_not_a_missing_one(self):
        # The top left square starts row 0 and column 0, and each letter leaves one word for the two of them.
        assert self.ask(RING, _index(*RING_WORDS), _lettered(3, {}), 0) == SquareLetters(letters="", timed_out=False)

    def test_the_last_square_of_an_entry_holds_the_letters_that_finish_a_word_of_the_lists(self, fix_g_model):
        index, fixed = _index("TON", "TOP", "SPA"), _lettered(5, {0: "TO..."})
        # Any letter finishes the entry, which the check then does not judge: TOX is no dead end, and no word.
        assert not check_fill(fix_g_model, index, _lettered(5, {0: "TOX.."})).refuted
        assert self.ask(fix_g_model, index, fixed, 2).letters == "NP"

    def test_a_letter_must_make_a_word_in_both_entries_of_the_square(self):
        # N starts NAT down, and would leave TAN across: finished, in no list and not judged.
        index, fixed = _index("TAO", "TAR", "OAT", "RAT", "NAT"), _lettered(3, {0: "TA."})
        assert not check_fill(RING, index, _lettered(3, {0: "TAN"})).refuted
        assert self.ask(RING, index, fixed, 2).letters == "OR"

    def test_min_score_is_the_floor_of_every_trial(self):
        # TAR gives column 0 its word for the O, and row 0 an R (TAR, RAT, OAT, TAO). It is under 20.
        words = [(word, 50) for word in RING_WORDS] + [("TAR", 10)]
        index, empty = LetterBitsetIndex.from_word_list(WordList(words)), _lettered(3, {})
        assert self.ask(RING, index, empty, 2).letters == "ORT"
        assert self.ask(RING, index, empty, 2, min_score=20).letters == "T"

    def test_a_square_of_a_down_entry_alone_has_its_letters(self):
        # Column 2 starts with the S of BEST, so it is SQA; its second square is in no Across entry.
        assert self.ask(_hook(2), _index("BEST", "SQA", "OAT"), _lettered(4, {}), 6).letters == "Q"

    def test_a_square_of_no_entry_has_no_answer(self, model, bitset_index):
        assert model.unslotted == (20,)
        assert self.ask(model, bitset_index, EMPTY_FIXED, 20) == SquareLetters(letters=None, timed_out=False)

    def test_when_the_time_is_up_it_gives_those_found_and_says_it_stopped(self, fix_g_model):
        index, fixed = _index("TON", "TOP", "SPA"), _lettered(5, {0: "TO..."})
        late = iter([0.0, 3.9, 4.0])  # the start, then one reading before each trial
        assert self.ask(fix_g_model, index, fixed, 2, clock=lambda: next(late)) == SquareLetters(letters="N", timed_out=True)
