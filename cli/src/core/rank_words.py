"""
The ranked word list behind ``crossword rank-words``: which words fit one entry, best first.

Milestone 3 core plan (``docs/superpowers/plans/2026-12-17-milestone-3-core.md``). The words are those
``check_fill`` leaves for the entry, ordered by ``rank_words`` (``src.domain.ranking``); words of any
score count, as in ``check-fill``. With ``drop_blocking`` each word shown has been placed on trial, and
the ones the proof refutes are left out.

The list is read in pages, by position in the ranked order: ``next`` is where the following page starts,
whether or not words were left out of this one.
"""

from typing import Any, Dict

from ..domain.fillability import check_fill
from ..domain.letter_bitset import LetterBitsetIndex
from ..domain.ranking import drop_blocking as drop_blocking_words
from ..domain.ranking import rank_words
from ..domain.slot_model import SlotModel, fixed_from_grid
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
    answer["words"] = [{"word": word.text, "score": word.score, "room": word.room} for word in page]
    answer["next"] = end if end < len(words) else None
    return answer
