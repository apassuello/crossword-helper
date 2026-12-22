"""
The ranked word list behind ``crossword rank-words``: which words fit one entry, best first.

Milestone 3 core plan (``docs/superpowers/plans/2026-12-17-milestone-3-core.md``). The words are those
``check_fill`` leaves for the entry, ordered by ``rank_words`` (``src.domain.ranking``); ``min_score``
counts only the words of that score or more, as in ``check-fill``, 0 being every word. With ``drop_blocking``
each word shown has been placed on trial, and the ones the proof refutes are left out.

The list is read in pages, by position in the ranked order: ``next`` is where the following page starts,
whether or not words were left out of this one. With ``drop_blocking`` the ranked order is the order of
trying: a page whose time runs out stops at the last word tried, and ``not_tried`` counts the words from
there on (Decision 7 (milestone-3 design)).

``theme_words`` puts the theme set's words first (plan page of 2026-12-20, Build 3): each one that fits the
entry is written in and the proof is run (``placement``), and those it finds no dead end for lead the order,
marked ``theme``, most room first. Their room is that proof's, which is right for a word no list holds, as
the room of the grid as it stands is not. A dead end is not put first, nor a word that would finish a
crossing entry into letters no list holds (room 0): the theme list shows both and says why, and here they
stay where the lists rank them, or out of the list when no list holds them. With ``min_score`` the proof and
the room count the words of that score or more, so a crossing finished as a word under it is room 0 too; a
set word itself is put first whatever its own score, as a word already in the grid counts whatever its score.

The set's trials have a time budget, as ``theme fit``'s have. A set word not tried in time stays where the lists
rank it, and the answer says ``theme_timed_out``. The trials run on every request, so a budget spent at a
different word on two requests gives them two orders, and a page boundary between them can repeat or skip a
word. The budget is far above what a set needs for one entry, so that is the price of a grid that is far slower
than the 15x15 it was sized on, not of a large set.
"""

import time
from typing import Any, Callable, Dict, List, Optional, Sequence, Tuple

from ..domain.fillability import check_fill
from ..domain.letter_bitset import LetterBitsetIndex
from ..domain.propagator import MinScore
from ..domain.ranking import RankedWord
from ..domain.ranking import drop_blocking as drop_blocking_words
from ..domain.ranking import placement, rank_words
from ..domain.slot_model import SlotModel, fixed_from_grid, pattern
from .fill_check import FillCheckError, entry_json
from .grid import Grid

PAGE = 40

# ``theme fit``'s figure of about 45 ms a trial on a 15x15 with real lists (``BUDGET_SECONDS``,
# ``theme_fit.py``) gives some 40 trials, against one per set word that fits the one entry. Each request for
# a page runs them, before ``drop_blocking``'s four seconds.
THEME_BUDGET_SECONDS = 2.0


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
    with_untried: bool = False,
    theme_words: Sequence[str] = (),
    theme_budget_seconds: float = THEME_BUDGET_SECONDS,
    clock: Callable[[], float] = time.monotonic,
    min_score: MinScore = 0,
) -> Dict[str, Any]:
    """
    The page of words for the entry running ``direction`` through cell (``row``, ``col``), counted from 0,
    as the object the command prints.

    ``entry`` is the entry, ``total`` the number of words that fit it, ``words`` the page (``word``,
    ``score``, ``room``) and ``next`` the position the next page starts at, ``None`` at the end. On a
    grid the proof refutes there is nothing to rank: ``refuted`` is true, ``dead_entry`` names the entry
    to free first and ``words`` is empty. A finished entry has no words; its ``pattern`` says why.

    ``drop_blocking`` adds ``left_out``, the words of this page's stretch the proof refuted,
    ``timed_out``, true when the time ran out before the page was full or every word tried, and
    ``not_tried``, the words from ``next`` on, 0 when ``next`` is ``None``. ``words`` then holds only words
    that were tried and kept (Decision 7 (milestone-3 design)). ``with_untried`` adds, after them, the words
    not tried that the page had room for, and moves ``next`` past them: that is for ``area_fills``, which
    tries each word with a fill of its own.

    ``theme_words`` are the set's entries in their normalized form. Those put first carry ``"theme": true``,
    and ``score`` is ``None`` for one no list holds. With none the answer is as it was.

    ``clock`` is read once before the set's trials and once before each; when ``theme_budget_seconds`` have
    passed the trials stop, the words not tried are not put first, and ``theme_timed_out`` is added, true.
    It times the trials of ``drop_blocking`` too, against that function's own budget.

    Raises ``FillCheckError("INVALID_ENTRY")`` when no entry runs that way through the cell.
    """
    model = SlotModel.from_grid(grid)
    slot_id = -1
    if 0 <= row < model.size and 0 <= col < model.size:
        slot_id = (model.cell_across if direction == "across" else model.cell_down)[row * model.size + col]
    if slot_id == -1:
        raise FillCheckError("INVALID_ENTRY", f"No entry of three letters or more runs {direction} through ({row}, {col})")

    fixed = fixed_from_grid(grid)
    check = check_fill(model, index, fixed, min_score=min_score)
    words = [] if check.refuted else rank_words(model, index, check.word_masks, slot_id)
    themed, theme_timed_out = (
        ([], False)
        if check.refuted
        else _set_first(model, index, fixed, slot_id, words, theme_words, theme_budget_seconds, clock, min_score)
    )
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
        checked = drop_blocking_words(
            model, index, fixed, slot_id, words[offset:], keep=limit, min_score=min_score, clock=clock
        )
        page, end = list(checked.words), offset + checked.tried
        if with_untried:
            page += checked.untried
            end += len(checked.untried)
        answer["left_out"] = checked.left_out
        answer["timed_out"] = checked.timed_out
        answer["not_tried"] = max(len(words) - end, 0)
    else:
        page, end = words[offset : offset + limit], offset + limit
    answer["words"] = [_word_json(word, word in themed) for word in page]
    answer["next"] = end if end < len(words) else None
    if theme_timed_out:
        answer["theme_timed_out"] = True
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
    budget_seconds: float,
    clock: Callable[[], float],
    min_score: MinScore,
) -> Tuple[List[RankedWord], bool]:
    """The set's words that fit slot_id and that the proof finds no dead end for, most room first, and whether
    the budget ran out before every one was tried."""
    slot = model.slots[slot_id]
    letters = pattern(model, slot_id, fixed)
    if "?" not in letters:
        return [], False
    # A word a whole entry already reads is on the grid, as the theme list counts it.
    on_grid = {pattern(model, other.id, fixed) for other in model.slots}
    scores = {word.text: word.score for word in words}
    themed = []
    start = clock()
    for form in dict.fromkeys(theme_words):
        if len(form) != slot.length or form in on_grid:
            continue
        if not all(have in ("?", want) for have, want in zip(letters, form)):
            continue
        if clock() - start >= budget_seconds:
            return _by_room(themed), True
        found = placement(model, index, fixed, slot_id, form, min_score)
        room = None if found.dead_end else min((count for _, count in found.crossings), default=None)
        # 0 after a proof that holds is a crossing entry the word finishes into letters no list holds, or as a
        # word under min_score.
        if found.dead_end or room == 0:
            continue
        score = scores[form] if form in scores else _list_score(index, form)
        themed.append(RankedWord(form, score, room))
    return _by_room(themed), False


def _list_score(index: LetterBitsetIndex, form: str) -> Optional[int]:
    """The score the lists give form, at any score, or ``None`` when no list holds it: a set word under
    ``min_score`` is not among the ranked words but still has its score."""
    found = index.words(len(form), index.mask(form, 0))
    return found[0][1] if found else None


def _by_room(themed: List[RankedWord]) -> List[RankedWord]:
    return sorted(themed, key=lambda word: (-(word.room or 0), word.text))
