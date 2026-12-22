"""
Ranking: the words still possible for one entry, in the order a constructor wants to read them.

Milestone 3 core plan (docs/superpowers/plans/2026-12-17-milestone-3-core.md). Two steps, because they
cost differently:

rank_words orders every word check_fill leaves for the entry. The order is the word's score in steps
of ten, then room, then the score itself, then the alphabet. Room is the fewest words any crossing entry
would still have with the word in place: the smallest of crossing_counts' figures. The propagator family
ships the counts and no ranking rule (decision 6 of
docs/superpowers/specs/2026-09-07-domain-capabilities-design.md); this rule is the plan's.

drop_blocking then places the top words one at a time and runs the whole proof on each. A word the proof
refutes would leave a grid that cannot be filled, and is dropped. A word that stays is one no dead end
was found for, never one that is sure to work.

Room is counted once per crossing and letter and read off for every word. crossing_counts answers for one
word at a time, and calling it for each word of an open entry takes seconds.

placement is for one word in one entry, a word of any kind: it writes the word in and runs the proof on
that grid. rank_words' room reads the grid as it stands, whose fixed point has already dropped every
crossing word that only a word outside the lists would support, so for such a word (a theme entry often is
one) that figure can be 0 at a place where the word goes in and every crossing entry keeps words.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Callable, Sequence

import numpy as np

from .letter_bitset import LetterBitsetIndex
from .propagator import MinScore, propagate
from .slot_model import SlotModel, pattern

SCORE_STEP = 10


@dataclass(frozen=True)
class RankedWord:
    text: str
    score: int | None  # None: a theme entry no list holds (core.rank_words puts the set first)
    room: int | None  # None: every crossing entry is finished, so there is no figure


@dataclass(frozen=True)
class Checked:
    words: tuple[RankedWord, ...]  # tried and kept, in the order given
    left_out: int  # words the proof refuted
    tried: int  # how many of the words given were tried: the next page starts here
    timed_out: bool  # True: the clock stopped the trials
    # When timed_out, the words after the last one tried that the page had room for; not in words
    untried: tuple[RankedWord, ...] = ()


def rank_words(
    model: SlotModel,
    index: LetterBitsetIndex,
    word_masks: Sequence[np.ndarray | None],
    slot_id: int,
) -> list[RankedWord]:
    """
    Every word word_masks leaves for slot_id, best first. word_masks is FillCheck.word_masks of a grid
    the check did not refute; on a refuted one the masks say nothing about a fill.

    Words already placed in the grid are not in those masks (the propagator's not-equals rule), so they
    are not offered. A finished entry has no mask, and no words.
    """
    mask = word_masks[slot_id]
    if mask is None:
        return []
    counts = _counts_by_letter(model, index, word_masks, slot_id)

    def room(text: str) -> int | None:
        return min((by_letter[text[position]] for position, by_letter in counts), default=None)

    words = [RankedWord(text, score, room(text)) for text, score in index.words(model.slots[slot_id].length, mask)]
    words.sort(key=lambda word: (-(word.score // SCORE_STEP), -(word.room or 0), -word.score, word.text))
    return words


def _counts_by_letter(
    model: SlotModel,
    index: LetterBitsetIndex,
    word_masks: Sequence[np.ndarray | None],
    slot_id: int,
) -> list[tuple[int, dict[str, int]]]:
    """For each crossing of slot_id into an open entry: the position in slot_id, and for each letter
    there the number of words the other entry would still have."""
    counts = []
    for crossing in model.crossings:
        if crossing.across_id == slot_id:
            position, other, other_position = crossing.across_pos, crossing.down_id, crossing.down_pos
        elif crossing.down_id == slot_id:
            position, other, other_position = crossing.down_pos, crossing.across_id, crossing.across_pos
        else:
            continue
        mask = word_masks[other]
        if mask is None:
            continue
        length = model.slots[other].length
        by_letter = {
            letter: index.count(index.restrict(length, other_position, 1 << bit, mask))
            for letter, bit in index.letter_index.items()
        }
        counts.append((position, by_letter))
    return counts


def drop_blocking(
    model: SlotModel,
    index: LetterBitsetIndex,
    fixed: tuple[str, ...],
    slot_id: int,
    words: Sequence[RankedWord],
    *,
    keep: int,
    min_score: MinScore = 0,
    budget_seconds: float = 4.0,
    clock: Callable[[], float] = time.monotonic,
) -> Checked:
    """
    The first `keep` of words that the proof does not refute once placed in slot_id.

    The trials stop at `keep` words kept, at the end of words, or when `budget_seconds` have passed on
    `clock`, which is read before each trial. Out of time, timed_out says so and the words kept so far are
    all that is listed: no word that was not tried is among them (Decision 7 (milestone-3 design)). The words
    that would have filled the page up to `keep` are handed back apart, as `untried`, for the caller that
    tries each word its own way (core.fill_area). The proof counts the words of min_score or more.
    """
    cells = model.slots[slot_id].cells
    kept: list[RankedWord] = []
    tried = 0
    start = clock()
    for word in words:
        if len(kept) == keep:
            break
        if clock() - start >= budget_seconds:
            return Checked(
                words=tuple(kept),
                left_out=tried - len(kept),
                tried=tried,
                timed_out=True,
                untried=tuple(words[tried : tried + keep - len(kept)]),
            )
        with_word = list(fixed)
        for cell, letter in zip(cells, word.text):
            with_word[cell] = letter
        if not propagate(model, index, tuple(with_word), min_score=min_score).wiped:
            kept.append(word)
        tried += 1
    return Checked(words=tuple(kept), left_out=tried - len(kept), tried=tried, timed_out=False)


@dataclass(frozen=True)
class Placement:
    dead_end: bool  # True: the proof refutes the grid with the word written in
    # (slot id, words left) for each crossing entry that was open before the word; () at a dead end
    crossings: tuple[tuple[int, int], ...]


def placement(
    model: SlotModel,
    index: LetterBitsetIndex,
    fixed: tuple[str, ...],
    slot_id: int,
    text: str,
    min_score: MinScore = 0,
) -> Placement:
    """
    What writing text into slot_id leaves: one proof, on the grid with the word in.

    dead_end is check_fill's answer on that grid, for a word in the lists or in none: the proof never
    judges a finished entry. It is one-sided like that answer, so False is "no dead end found".

    crossings has every crossing entry that was open before the word, in model.crossings order, with the
    words it still has at the new fixed point: fewer, for a word of the lists, than the figure behind
    rank_words' room can say, since that one stops at the crossing itself. An entry the word finishes has no
    words left to choose: its figure is 1 when its letters are a word of the lists and 0 when they are not,
    which the proof does not flag. At a dead end the masks say nothing about a fill, and crossings is ().

    Only words of min_score or more count, for the proof and for every figure, so an entry the word finishes
    as a word of the lists under min_score has the figure 0 too; 0, as in check-fill, is every word. A function
    of the entry's length (propagate's policy) is read at the length of each crossing entry. The word
    written in is never judged by its own score.

    Raises:
        ValueError: text is not of the entry's length, or disagrees with a letter already there.
    """
    slot = model.slots[slot_id]
    if len(text) != slot.length:
        raise ValueError(f"word {text!r} has length {len(text)}; slot {slot_id} has length {slot.length}")
    written = list(fixed)
    for cell, letter in zip(slot.cells, text):
        if written[cell] not in ("", letter):
            raise ValueError(f"word {text!r} disagrees with the letter {written[cell]!r} already in slot {slot_id}")
        written[cell] = letter
    after = tuple(written)

    result = propagate(model, index, after, min_score=min_score)
    if result.wiped:
        return Placement(dead_end=True, crossings=())

    return Placement(
        dead_end=False,
        crossings=tuple(
            (other, words_left(model, index, after, result.state.word_masks, other, min_score))
            for other in crossing_ids(model, slot_id)
            if "?" in pattern(model, other, fixed)  # one finished before the word: nothing about it changes
        ),
    )


def crossing_ids(model: SlotModel, slot_id: int) -> list[int]:
    """The ids of the entries that cross slot_id, in model.crossings order."""
    pairs = ((crossing.across_id, crossing.down_id) for crossing in model.crossings)
    return [down if across == slot_id else across for across, down in pairs if slot_id in (across, down)]


def words_left(
    model: SlotModel,
    index: LetterBitsetIndex,
    fixed: tuple[str, ...],
    word_masks: Sequence[np.ndarray | None],
    slot_id: int,
    min_score: MinScore = 0,
) -> int:
    """
    The words slot_id still has at the fixed point word_masks is, on the grid fixed is, under min_score.

    A finished entry has no mask, and no words left to choose: 1 when its letters are a word of the lists of
    min_score or more, 0 when they are not.
    """
    mask = word_masks[slot_id]
    if mask is None:
        floor = min_score(model.slots[slot_id].length) if callable(min_score) else min_score
        mask = index.mask(pattern(model, slot_id, fixed), floor)
    return int(index.count(mask))
