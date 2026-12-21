"""
The ranked word list behind ``crossword rank-words``: which words fit one entry, best first.

Milestone 3 core plan (``docs/superpowers/plans/2026-12-17-milestone-3-core.md``). The words are those
``check_fill`` leaves for the entry, ordered by ``rank_words`` (``src.domain.ranking``); words of any
score count, as in ``check-fill``. With ``drop_blocking`` each word shown has been placed on trial, and
the ones the proof refutes are left out.

The list is read in pages, by position in the ranked order: ``next`` is where the following page starts,
whether or not words were left out of this one.

``theme_words`` puts the theme set's words first (plan page of 2026-12-20, Build 3): each one that fits the
entry is written in and the proof is run (``placement``), and those it finds no dead end for lead the order,
marked ``theme``, most room first. Their room is that proof's, which is right for a word no list holds, as
the room of the grid as it stands is not. A dead end is not put first, nor a word that would finish a
crossing entry into letters no list holds (room 0): the theme list shows both and says why, and here they
stay where the lists rank them, or out of the list when no list holds them.
"""

from typing import Any, Dict, List, Sequence

from ..domain.fillability import check_fill
from ..domain.letter_bitset import LetterBitsetIndex
from ..domain.ranking import RankedWord
from ..domain.ranking import drop_blocking as drop_blocking_words
from ..domain.ranking import placement, rank_words
from ..domain.slot_model import SlotModel, fixed_from_grid, pattern
from .fill_check import FillCheckError, entry_json
from .grid import Grid

PAGE = 40


def ranked(
    grid: Grid,
    index: LetterBitsetIndex,
    row: int,
    col: int,
    direction: str,
    *,
    limit: int = PAGE,
    offset: int = 0,
    drop_blocking: bool = False,
    theme_words: Sequence[str] = (),
) -> Dict[str, Any]:
    """
    The page of words for the entry running ``direction`` through cell (``row``, ``col``), counted from 0,
    as the object the command prints.

    ``entry`` is the entry, ``total`` the number of words that fit it, ``words`` the page (``word``,
    ``score``, ``room``) and ``next`` the position the next page starts at, ``None`` at the end. On a
    grid the proof refutes there is nothing to rank: ``refuted`` is true, ``dead_entry`` names the entry
    to free first and ``words`` is empty. A finished entry has no words; its ``pattern`` says why.

    ``drop_blocking`` adds ``left_out``, the words of this page's stretch the proof refuted, and
    ``timed_out``, true when the last words of the page were not tried for want of time.

    ``theme_words`` are the set's entries in their normalized form. Those put first carry ``"theme": true``,
    and ``score`` is ``None`` for one no list holds. With none the answer is as it was.

    Raises ``FillCheckError("INVALID_ENTRY")`` when no entry runs that way through the cell.
    """
    model = SlotModel.from_grid(grid)
    slot_id = -1
    if 0 <= row < model.size and 0 <= col < model.size:
        slot_id = (model.cell_across if direction == "across" else model.cell_down)[row * model.size + col]
    if slot_id == -1:
        raise FillCheckError("INVALID_ENTRY", f"No entry of three letters or more runs {direction} through ({row}, {col})")

    fixed = fixed_from_grid(grid)
    check = check_fill(model, index, fixed, min_score=0)
    words = [] if check.refuted else rank_words(model, index, check.word_masks, slot_id)
    themed = [] if check.refuted else _set_first(model, index, fixed, slot_id, words, theme_words)
    if themed:
        texts = {word.text for word in themed}
        words = themed + [word for word in words if word.text not in texts]
    answer: Dict[str, Any] = {
        "success": True,
        "entry": entry_json(model, slot_id, fixed),
        "refuted": check.refuted,
        "dead_entry": None if check.first_emptied is None else entry_json(model, check.first_emptied, fixed),
        "total": len(words),
    }
    if drop_blocking:
        checked = drop_blocking_words(model, index, fixed, slot_id, words[offset:], keep=limit)
        page, end = list(checked.words), offset + checked.tried
        answer["left_out"] = checked.left_out
        answer["timed_out"] = checked.timed_out
    else:
        page, end = words[offset : offset + limit], offset + limit
    answer["words"] = [_word_json(word, word in themed) for word in page]
    answer["next"] = end if end < len(words) else None
    return answer


def _word_json(word: RankedWord, theme: bool) -> Dict[str, Any]:
    found = {"word": word.text, "score": word.score, "room": word.room}
    return {**found, "theme": True} if theme else found


def _set_first(
    model: SlotModel,
    index: LetterBitsetIndex,
    fixed: tuple,
    slot_id: int,
    words: List[RankedWord],
    theme_words: Sequence[str],
) -> List[RankedWord]:
    """The set's words that fit slot_id and that the proof finds no dead end for, most room first."""
    slot = model.slots[slot_id]
    letters = pattern(model, slot_id, fixed)
    if "?" not in letters:
        return []
    # A word a whole entry already reads is on the grid, as the theme list counts it.
    on_grid = {pattern(model, other.id, fixed) for other in model.slots}
    scores = {word.text: word.score for word in words}
    themed = []
    for form in dict.fromkeys(theme_words):
        if len(form) != slot.length or form in on_grid:
            continue
        if not all(have in ("?", want) for have, want in zip(letters, form)):
            continue
        found = placement(model, index, fixed, slot_id, form)
        room = None if found.dead_end else min((count for _, count in found.crossings), default=None)
        # 0 after a proof that holds is a crossing entry the word finishes into letters no list holds.
        if found.dead_end or room == 0:
            continue
        themed.append(RankedWord(form, scores.get(form), room))
    themed.sort(key=lambda word: (-(word.room or 0), word.text))
    return themed
