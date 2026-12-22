"""
The review behind ``crossword review``: the finished entries of a grid, worst first, and the words it repeats.

Specified in ``docs/specs/CLI_SPEC.md``, ``review``. It is the last look over a grid: which entries
are weakest and which words come twice. It works on a grid that is not full, listing what is finished and
counting what is open. A score is the one the lists give (``merge_lists``), whatever minimum score the fill used.
"""

from typing import Any, Dict, List, Optional, Set

import numpy as np

from ..domain.letter_bitset import LetterBitsetIndex
from ..fill.repeats import repeated_words
from .cell_types import WILDCARD
from .grid import Grid
from .numbering import GridNumbering

# Scores are stored as int32 in the index.
LOWEST_SCORE = int(np.iinfo(np.int32).min)


def _reading_order(slot: Dict[str, Any]):
    """Row, then column, of the first square, Across before Down (as ``tightest_of`` in ``fill_check``)."""
    return (slot["row"], slot["col"], slot["direction"] != "across")


def _score(index: LetterBitsetIndex, word: str) -> Optional[int]:
    """The score the lists give ``word``, or ``None`` when none holds it.

    Decision 1 (milestone-3 design): the score of the first list given that carries one of its own for
    the word, else the letter formula's figure.

    A list line can carry a negative score, so the floor is the lowest score the index can store, not 0.
    """
    for found, score in index.find(word, min_score=LOWEST_SCORE):
        if found == word:
            return score
    return None


def review(grid: Grid, index: LetterBitsetIndex, theme: Set[str]) -> Dict[str, Any]:
    """
    The review of ``grid``, as the object the command prints. Rows and columns are counted from 0.

    ``entries`` has each finished entry of three letters or more: entries in no list first, then by score,
    lowest first, then in reading order; an entry of ``theme`` (``theme_forms``) comes after all the others,
    in the same order among themselves, since a theme word is often in no list on purpose. ``open`` counts
    the entries not finished. ``repeats`` has each word in more than one entry, with those entries in reading
    order, the words in the reading order of their first entry; it is ``repeated_words``, the detector the
    repair solver clears repeats with. An entry's ``scored_by`` is "list" when its score is a list's own,
    "letters" when it is the letter formula's figure and ``None`` when no list holds the word; ``index``
    is one built with ``own_scored``.
    """
    slots = sorted(grid.get_word_slots(), key=_reading_order)
    numbers = GridNumbering.auto_number(grid)

    def place(slot: Dict[str, Any]) -> Dict[str, Any]:
        return {
            "number": numbers[(slot["row"], slot["col"])],
            "direction": slot["direction"],
            "row": slot["row"],
            "col": slot["col"],
        }

    entries: List[Dict[str, Any]] = []
    open_count = 0
    for slot in slots:
        word = grid.get_pattern_for_slot(slot)
        if WILDCARD in word:
            open_count += 1
            continue
        score = _score(index, word)
        scored_by = None
        if score is not None:
            scored_by = "list" if index.has_own_score(word) else "letters"
        entries.append(
            {
                **place(slot),
                "word": word,
                "score": score,
                "scored_by": scored_by,
                "in_lists": score is not None,
                "theme": word in theme,
            }
        )

    entries.sort(key=lambda e: (e["theme"], e["in_lists"], e["score"] or 0, _reading_order(e)))
    return {
        "success": True,
        "open": open_count,
        "entries": entries,
        "repeats": [
            {"word": word, "entries": [place(slot) for slot in copies]} for word, copies in repeated_words(grid, slots).items()
        ],
    }
