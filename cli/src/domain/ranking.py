"""
Ranking: the words still possible for one entry, in the order a constructor wants to read them.

Milestone 3 core plan (docs/superpowers/plans/2026-12-17-milestone-3-core.md). Two steps, because they
cost differently:

rank_words orders every word check_fill leaves for the entry. The order is the list's own score in steps
of ten, then room, then the score itself, then the alphabet. Room is the fewest words any crossing entry
would still have with the word in place: the smallest of crossing_counts' figures. The propagator family
ships the counts and no ranking rule (decision 6 of
docs/superpowers/specs/2026-09-07-domain-capabilities-design.md); this rule is the plan's.

drop_blocking then places the top words one at a time and runs the whole proof on each. A word the proof
refutes would leave a grid that cannot be filled, and is dropped. A word that stays is one no dead end
was found for, never one that is sure to work.

Room is counted once per crossing and letter and read off for every word. crossing_counts answers for one
word at a time, and calling it for each word of an open entry takes seconds.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Callable, Sequence

import numpy as np

from .letter_bitset import LetterBitsetIndex
from .propagator import propagate
from .slot_model import SlotModel

SCORE_STEP = 10


@dataclass(frozen=True)
class RankedWord:
    text: str
    score: int
    room: int | None  # None: every crossing entry is finished, so there is no figure


@dataclass(frozen=True)
class Checked:
    words: tuple[RankedWord, ...]  # in the order given; untried ones last, when timed_out
    left_out: int  # words the proof refuted
    tried: int  # how many of the words given are dealt with: the next page starts here
    timed_out: bool  # True: the clock stopped the trials, so the last words are not checked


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
    budget_seconds: float = 4.0,
    clock: Callable[[], float] = time.monotonic,
) -> Checked:
    """
    The first `keep` of words that the proof does not refute once placed in slot_id.

    The trials stop at `keep` words kept, at the end of words, or when `budget_seconds` have passed on
    `clock`, which is read before each trial. Out of time, the next untried words fill the list up to
    `keep`, unchecked, and timed_out says so: an unchecked word is still a word that fits.
    """
    cells = model.slots[slot_id].cells
    kept: list[RankedWord] = []
    tried = 0
    start = clock()
    for word in words:
        if len(kept) == keep:
            break
        if clock() - start >= budget_seconds:
            untried = list(words[tried : tried + keep - len(kept)])
            return Checked(
                words=tuple(kept + untried),
                left_out=tried - len(kept),
                tried=tried + len(untried),
                timed_out=True,
            )
        with_word = list(fixed)
        for cell, letter in zip(cells, word.text):
            with_word[cell] = letter
        if not propagate(model, index, tuple(with_word), min_score=0).wiped:
            kept.append(word)
        tried += 1
    return Checked(words=tuple(kept), left_out=tried - len(kept), tried=tried, timed_out=False)
