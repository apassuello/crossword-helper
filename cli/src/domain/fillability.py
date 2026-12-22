"""
Fillability: propagate to a fixed point and report whether it proves no fill
exists, plus what the fixed point looks like.

assess (spec 2026-09-07-domain-capabilities-design.md, section 8) is
propagate (src.domain.propagator) plus a report: it runs the merged C3
engine to its arc-consistency fixed point and reads FillabilityReport's
fields off the resulting Result/DomainState. refuted is bool(result.wiped)
-- a one-sided guarantee (True proves no fill exists under min_score; False
certifies nothing), never a graduated signal: no threshold, no penalty, no
confidence. domain_sizes mirrors word_masks positionally: -1 for a fixed
slot (word_masks[s] is None), index.count(word_masks[s]) for an open one,
read at the fixed point so a slot the floor or arc consistency empties
shows 0 like any other wiped slot. cell_letters is carried through from
result.state.cell_letters unchanged -- Qxw's assist mode is exactly this
array, decoded.

off_list_fixed (decision 19) is the one field this module computes itself
rather than reading off Result: "this fixed slot's word is not in the
index," decided by index membership alone, independent of min_score -- a
fixed on-list word scoring below the floor is still on-list. It is *not*
computed by calling propagator._fixed_word_removals or reusing its loop:
that function only runs when not_equals=True (propagate's step 2, between
initial_state and refine), so it would silently omit every off-list fixed
slot whenever a caller's propagate ran with not_equals=False -- and
assess's own contract carries no not_equals parameter to guarantee which
way that goes. off_list_fixed must be correct regardless, so this module
walks model.slots itself, mirroring _fixed_word_removals' own per-slot
predicate (pattern(model, slot.id, fixed), then index.mask(text, 0), score
floor 0 always -- never the caller's min_score) but independently, over
`fixed` alone rather than over propagate's own narrowed word_masks.

A fixed slot's text containing a letter outside index.alphabet is off-list,
not an error: index.mask "degrades to an all-zero array... never an
exception" (letter_bitset.py), so its count is 0 and it lands in
off_list_fixed like any other off-list word -- no guard is added here, and
none should be.

Not built: any graduated signal on top of refuted (analyze_constraints'
"critical" threshold and StateEvaluator's penalty ladder go past what any
source licenses), and unslotted_cells (decision 18) -- a white cell in no
entry is a grid-defect label that belongs at the rendering layer, which
holds the model; model.unslotted is already that list, so nothing here
duplicates it.

check_fill (milestone 2 core plan, docs/superpowers/plans/2026-12-17-
milestone-2-core.md, build step 1) is the same propagation read for the
editor's live check: which one entry to show, and the words still possible
for each entry. It is a second function beside assess, not a change to it:
preflight (src.fill.locked_letters) reads FillabilityReport and keeps its
behaviour. wiped_slots cannot name the entry to show -- an empty mask
cascades through every crossing (propagator._refine: "that cascade is
exactly the point"), so once the proof fires it lists the whole connected
part of the grid. first_emptied is the entry whose mask reached zero first.

take_back (same plan, "Words to take back") names the placed words whose
removal alone lifts the proof. It is one more propagate per placed word, so
it stops at a number found or at a time on the clock, never at a count of
trials: how long a trial takes depends on the list.

went_dead_at (docs/superpowers/specs/2026-12-22-red-square-and-letters-design.md,
section 4) names the square whose letter turned the grid dead, and
free_squares (section 5) the squares that, black, leave no dead end, both on
the same clock rule. square_letters (section 6) is for a grid with no dead end:
the letters an empty square can hold.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Callable, Collection, Sequence

import numpy as np

from .letter_bitset import LetterBitsetIndex
from .propagator import MinScore, Result, initial_state, propagate
from .slot_model import Crossing, Slot, SlotModel, pattern


@dataclass(frozen=True, eq=False)  # decision 16's family rule; __eq__ below
class FillabilityReport:
    refuted: bool  # True: no fill exists under min_score. False: not refuted.
    wiped_slots: tuple[int, ...]
    domain_sizes: tuple[int, ...]  # parallel to slots; -1 for a fixed slot
    cell_letters: np.ndarray  # uint64 per cell -- what Qxw's assist mode shows
    off_list_fixed: tuple[int, ...]  # decision 19; fixed slots whose word is not in the index

    def __eq__(self, other: object) -> bool:
        """
        Decision 16 (spec section 7, applied to this struct by section 8):
        the dataclass-generated __eq__ would raise ValueError the moment it
        reached cell_letters, which always holds more than one element (one
        entry per cell). Equal iff refuted, wiped_slots, domain_sizes and
        off_list_fixed all compare == (a bool and three plain tuples, so
        ordinary equality is exact), and cell_letters compares
        np.array_equal. Mirrors Result.__eq__.

        Defining __eq__ in the class body is also what nulls __hash__ here:
        Python sets a class's __hash__ to None whenever __eq__ is defined
        without also defining __hash__, independent of dataclass machinery.
        """
        if not isinstance(other, FillabilityReport):
            return NotImplemented
        if self.refuted != other.refuted:
            return False
        if self.wiped_slots != other.wiped_slots:
            return False
        if self.domain_sizes != other.domain_sizes:
            return False
        if self.off_list_fixed != other.off_list_fixed:
            return False
        return np.array_equal(self.cell_letters, other.cell_letters)


def assess(
    model: SlotModel,
    index: LetterBitsetIndex,
    fixed: tuple[str, ...],
    min_score: MinScore = 0,
) -> FillabilityReport:
    """
    Propagate (model, index, fixed) to a fixed point and report on it.

    refuted/wiped_slots/domain_sizes/cell_letters all read off propagate's
    own Result -- refuted = bool(result.wiped), domain_sizes[s] is -1 for a
    fixed slot (word_masks[s] is None) or index.count(word_masks[s])
    otherwise, cell_letters carried through unchanged. propagate itself
    runs at its own default (not_equals=True): assess's contract carries no
    parameter to vary it. off_list_fixed is computed separately (see module
    docstring) and does not depend on that setting.
    """
    result = propagate(model, index, fixed, min_score=min_score)

    domain_sizes = tuple(-1 if mask is None else index.count(mask) for mask in result.state.word_masks)

    return FillabilityReport(
        refuted=bool(result.wiped),
        wiped_slots=result.wiped,
        domain_sizes=domain_sizes,
        cell_letters=result.state.cell_letters,
        off_list_fixed=_off_list_fixed(model, index, fixed),
    )


def _off_list_fixed(model: SlotModel, index: LetterBitsetIndex, fixed: tuple[str, ...]) -> tuple[int, ...]:
    """
    Every fixed slot whose word is not in the index (decision 19), decided
    at score floor 0 regardless of whatever min_score the caller passed to
    assess -- membership is a fact about the word list, not something a
    score floor should gate (mirrors _fixed_word_removals' own docstring
    rationale).

    A slot is fixed here by the same test initial_state uses: no '?' left
    in pattern(model, slot.id, fixed). This never reads propagate's own
    word_masks or Result -- see module docstring for why not_equals makes
    that the wrong source.

    index.mask never raises on a letter outside index.alphabet -- it
    degrades to an all-zero array, so a fixed slot whose text uses a letter
    no word in the list uses is reported here as off-list, not as an
    error.
    """
    off_list = []
    for slot in model.slots:
        text = pattern(model, slot.id, fixed)
        if "?" in text:
            continue  # open, not fixed
        if index.count(index.mask(text, 0)) == 0:
            off_list.append(slot.id)
    return tuple(off_list)


@dataclass(frozen=True, eq=False)  # decision 16's family rule; __eq__ below
class FillCheck:
    refuted: bool  # True: no fill exists under min_score. False: not refuted, which certifies nothing.
    first_emptied: int | None  # slot id of the first entry the proof empties; None iff not refuted
    word_masks: tuple[np.ndarray | None, ...]  # at the fixed point, parallel to slots; None for a fixed slot

    def __eq__(self, other: object) -> bool:
        """
        Decision 16 (spec section 7, the family rule): word_masks holds
        arrays, so the generated __eq__ would raise on a wide list. Equal
        iff refuted and first_emptied compare == and word_masks compares
        pairwise, both None or np.array_equal. Mirrors DomainState.__eq__;
        defining it here is also what nulls __hash__.
        """
        if not isinstance(other, FillCheck):
            return NotImplemented
        if self.refuted != other.refuted or self.first_emptied != other.first_emptied:
            return False
        if len(self.word_masks) != len(other.word_masks):
            return False
        for mine, theirs in zip(self.word_masks, other.word_masks):
            if (mine is None) != (theirs is None):
                return False
            if mine is not None and not np.array_equal(mine, theirs):
                return False
        return True


def check_fill(
    model: SlotModel,
    index: LetterBitsetIndex,
    fixed: tuple[str, ...],
    min_score: MinScore = 0,
) -> FillCheck:
    """
    Propagate (model, index, fixed) to a fixed point and say which entry the
    proof empties first.

    refuted is assess's: bool(result.wiped), one-sided. A fixed slot (no '?'
    left in its pattern) is never judged, on or off the lists -- propagate
    gives it no mask -- so a finished entry is accepted as it is, and a half
    typed one can be named until it is finished.

    word_masks is propagate's own state at the fixed point: the words still
    possible for each entry, readable with index.words(slot.length, mask).
    When refuted, every wiped entry's mask is empty; the rest are whatever
    the cascade left and say nothing about a fill.
    """
    result = propagate(model, index, fixed, min_score=min_score)
    first_emptied = _first_emptied(model, index, fixed, min_score, result) if result.wiped else None
    return FillCheck(refuted=bool(result.wiped), first_emptied=first_emptied, word_masks=tuple(result.state.word_masks))


def _first_emptied(
    model: SlotModel,
    index: LetterBitsetIndex,
    fixed: tuple[str, ...],
    min_score: MinScore,
    result: Result,
) -> int:
    """
    The entry whose mask reached zero first, for a result that wiped one.

    An entry already empty in initial_state (its own pattern fits no word
    at min_score) comes first; of several, the lowest slot id, so one grid
    always names one entry. Otherwise result.revisions is replayed over
    initial_state's masks, in the order propagate recorded them, up to the
    first one that empties its slot.

    The replay is exact because revisions hold every removal propagate made
    after initial_state: step 2's fixed-word removals, step 4's crossings
    and step 5's singletons. refine's min_score narrowing records none, and
    removes nothing here: initial_state applied the same floor.
    """
    masks = list(initial_state(model, index, fixed, min_score).word_masks)
    for slot in model.slots:
        mask = masks[slot.id]
        if mask is not None and not np.any(mask):
            return slot.id
    for revision in result.revisions:
        mask = masks[revision.slot] & ~revision.removed
        if not np.any(mask):
            return revision.slot
        masks[revision.slot] = mask
    raise RuntimeError("propagate wiped a slot that replaying its revisions does not empty")


@dataclass(frozen=True)  # tuples and a bool only: no array, so decision 16 does not apply
class TakeBack:
    slots: tuple[int, ...]  # placed words whose removal alone lifts the proof, nearest the dead entry first
    timed_out: bool  # True: the clock stopped the search before every placed word was tried


def own_cells(model: SlotModel, slot: Slot, placed: Collection[int]) -> list[int]:
    """The cells of a placed slot that no other slot of `placed` (slot ids) holds: those taking its word back clears."""
    other = model.cell_down if slot.direction == "across" else model.cell_across
    return [cell for cell in slot.cells if other[cell] not in placed]


def take_back(
    model: SlotModel,
    index: LetterBitsetIndex,
    fixed: tuple[str, ...],
    dead: int,
    min_score: MinScore = 0,
    *,
    limit: int = 3,
    budget_seconds: float = 2.0,
    clock: Callable[[], float] = time.monotonic,
) -> TakeBack:
    """
    The placed words whose removal alone lifts the proof, for a grid check_fill
    refuted with first_emptied == dead.

    A placed word is a fixed slot: every cell lettered. Taking it back clears
    the cells no other fixed slot holds and keeps the rest, so the words that
    cross it stay whole. That is what the user means by taking a word back,
    and it matters for the answer: a finished entry is never judged, but
    with one letter cleared it is half typed and can be dead on its own. A
    word with no cell of its own is not tried -- clearing nothing changes
    nothing.

    "Lifts the proof" is propagate wiping nothing on the grid without the
    word: the whole proof, not only the dead entry. Where two dead ends are
    independent no single word lifts it, and none is named until one of the
    two is gone.

    Words are tried nearest the dead entry first (the least distance between
    a cell of the word and a cell of the entry, counted in cells along rows
    and columns; then slot id), because the three named should be the ones in
    view. The search stops at `limit` found. It also stops, with
    timed_out=True, when `budget_seconds` have passed on `clock` and a word
    is still untried: the clock is read before each trial, so a slow list
    costs at most one trial beyond the budget.
    """
    size = model.size
    placed = [slot for slot in model.slots if "?" not in pattern(model, slot.id, fixed)]
    placed_ids = {slot.id for slot in placed}
    dead_cells = model.slots[dead].cells

    def distance(slot) -> int:
        return min(abs(a // size - b // size) + abs(a % size - b % size) for a in slot.cells for b in dead_cells)

    found: list[int] = []
    start = clock()
    for slot in sorted(placed, key=lambda slot: (distance(slot), slot.id)):
        cleared = own_cells(model, slot, placed_ids)
        if not cleared:
            continue
        if clock() - start >= budget_seconds:
            return TakeBack(slots=tuple(found), timed_out=True)
        without = list(fixed)
        for cell in cleared:
            without[cell] = ""
        if not propagate(model, index, tuple(without), min_score=min_score).wiped:
            found.append(slot.id)
            if len(found) == limit:
                break
    return TakeBack(slots=tuple(found), timed_out=False)


@dataclass(frozen=True)  # an int and a bool only: no array, so decision 16 does not apply
class WentDead:
    cell: int | None  # the square whose letter turned the grid dead; None: none of those written did
    timed_out: bool  # True: the clock stopped the walk before it had an answer


def went_dead_at(
    model: SlotModel,
    index: LetterBitsetIndex,
    fixed: tuple[str, ...],
    written: Sequence[tuple[int, str]],
    min_score: MinScore = 0,
    *,
    budget_seconds: float = 2.0,
    clock: Callable[[], float] = time.monotonic,
) -> WentDead:
    """
    The square whose letter turned the grid dead, for a grid check_fill refuted.

    ``written`` holds the squares written since the grid last had no dead end, in
    the order of their last write, each with the letter it held then ("" for none).
    They are put back one at a time from the last one, and the square that first
    leaves no dead end is the answer. With all of them put back and a dead end still
    there, it was there before them: None.

    An entry finished in ``fixed`` is not judged on the way, as it is not judged in
    ``fixed`` itself. Without that, putting one letter of a finished word back makes
    it half typed, a word in no list is then a dead end of its own, and the walk goes
    past the square that did it. Such an entry leaves the model once a letter is off
    it, and not before: while whole, it keeps its word from the other entries.

    The clock is read before each trial, as in take_back.
    """
    finished = [slot.id for slot in model.slots if "?" not in pattern(model, slot.id, fixed)]
    letters = list(fixed)
    start = clock()
    for cell, before in reversed(written):
        if clock() - start >= budget_seconds:
            return WentDead(cell=None, timed_out=True)
        letters[cell] = before
        now = tuple(letters)
        broken = {slot_id for slot_id in finished if "?" in pattern(model, slot_id, now)}
        if not propagate(_without_slots(model, broken), index, now, min_score=min_score).wiped:
            return WentDead(cell=cell, timed_out=False)
    return WentDead(cell=None, timed_out=False)


@dataclass(frozen=True)  # ints and a bool only: no array, so decision 16 does not apply
class FreeSquares:
    cells: tuple[int, ...]  # squares that, black with their mirror, leave no dead end, in the order tried
    timed_out: bool  # True: the clock stopped the search before every square was tried


def free_squares(
    model: SlotModel,
    index: LetterBitsetIndex,
    fixed: tuple[str, ...],
    trials: Sequence[tuple[int, int]],
    min_score: MinScore = 0,
    *,
    limit: int = 3,
    budget_seconds: float = 2.0,
    clock: Callable[[], float] = time.monotonic,
) -> FreeSquares:
    """
    The squares that, turned black, leave no dead end, for a grid check_fill refuted.

    ``trials`` holds the squares to try, each with its mirror, in the order to try them; both are empty in
    ``fixed``. The caller leaves out a square the pattern cannot take. This function cannot: ``SlotModel`` has no
    entry under three squares, so a black square that leaves one of two is not judged there, and would be named.

    A named square leaves "no dead end found", which is no promise of a fill. Letters it closes off are a
    finished entry, in the lists or not, and are not judged, as everywhere in the check.

    The search stops at ``limit`` found, and on the clock as in take_back.
    """
    found: list[int] = []
    start = clock()
    for cell, mirror in trials:
        if clock() - start >= budget_seconds:
            return FreeSquares(cells=tuple(found), timed_out=True)
        blacked = SlotModel.from_blacks(model.size, {*model.blacks, cell, mirror})
        if not propagate(blacked, index, fixed, min_score=min_score).wiped:
            found.append(cell)
            if len(found) == limit:
                break
    return FreeSquares(cells=tuple(found), timed_out=False)


@dataclass(frozen=True)  # a string and a bool only: no array, so decision 16 does not apply
class SquareLetters:
    letters: str | None  # in the alphabet's order; "": no letter fits; None: the square is in no entry
    timed_out: bool  # True: the clock stopped the search before every letter was tried


def square_letters(
    model: SlotModel,
    index: LetterBitsetIndex,
    fixed: tuple[str, ...],
    word_masks: Sequence[np.ndarray | None],
    cell: int,
    min_score: MinScore = 0,
    *,
    budget_seconds: float = 4.0,
    clock: Callable[[], float] = time.monotonic,
) -> SquareLetters:
    """
    The letters the empty square ``cell`` can hold, for a grid check_fill did not refute; ``word_masks`` are that
    answer's.

    The letters tried are those of the words still possible for its entries. That matters at the last empty square of
    an entry: any letter finishes the entry, a finished entry is not judged, and all 26 would pass.
    Each is then put in the square and the whole grid checked again, because one the crossings allow can still be a
    dead end. So no letter given makes one, and none is a promise of a fill.

    The clock is read before each trial, as in take_back; the budget is longer because an open 15x15 needs about two
    seconds for its 26 trials.
    """
    # Either entry will do: at the fixed point the two that cross in a square allow the same letters there.
    slot_id = max(model.cell_across[cell], model.cell_down[cell])
    if slot_id == -1:
        return SquareLetters(letters=None, timed_out=False)
    slot = model.slots[slot_id]
    allowed = index.letters_at(slot.length, slot.cells.index(cell), word_masks[slot_id])

    found = ""
    start = clock()
    for bit, letter in enumerate(index.alphabet):
        if not allowed & (1 << bit):
            continue
        if clock() - start >= budget_seconds:
            return SquareLetters(letters=found, timed_out=True)
        if not propagate(model, index, (*fixed[:cell], letter, *fixed[cell + 1 :]), min_score=min_score).wiped:
            found += letter
    return SquareLetters(letters=found, timed_out=False)


def _without_slots(model: SlotModel, dropped: Collection[int]) -> SlotModel:
    """``model`` with the entries of ``dropped`` left out and the others renumbered: a square of a dropped entry
    belongs to the entry that crosses it alone."""
    if not dropped:
        return model
    new_id = {slot.id: i for i, slot in enumerate(slot for slot in model.slots if slot.id not in dropped)}
    across = tuple(new_id.get(slot_id, -1) for slot_id in model.cell_across)
    down = tuple(new_id.get(slot_id, -1) for slot_id in model.cell_down)
    blacks = set(model.blacks)
    return SlotModel(
        size=model.size,
        blacks=model.blacks,
        slots=tuple(
            Slot(new_id[slot.id], slot.direction, slot.row, slot.col, slot.length, slot.cells)
            for slot in model.slots
            if slot.id in new_id
        ),
        crossings=tuple(
            Crossing(c.cell, new_id[c.across_id], c.across_pos, new_id[c.down_id], c.down_pos)
            for c in model.crossings
            if c.across_id in new_id and c.down_id in new_id
        ),
        cell_across=across,
        cell_down=down,
        unslotted=tuple(cell for cell in range(model.size**2) if cell not in blacks and across[cell] == down[cell] == -1),
    )
