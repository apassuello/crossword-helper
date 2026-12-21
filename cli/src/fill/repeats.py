"""Check the crossing words a placement completes.

Placing a word can complete the slots that cross it without any engine choosing
their words. Checking only the placed word lets such a crossing repeat an answer
already on the grid (Greptile P1 on PR 141: an isolated ABC plus three downs whose
last letters spell ABC), and the CSP engine skipped a completed slot without
checking it was a word at all. Each engine calls ``open_crossings`` before a
placement and ``completed_words`` after it, then rejects the placement when
``bad_completion`` says so and otherwise adds the completed words to its used set.

``repeated_words`` finds the words a grid already holds twice. It is the one detector of
repeats on a grid: the repair solver clears what it finds, and ``crossword review`` lists it.
"""

from typing import Callable, Dict, Iterable, List, Tuple

from ..core.cell_types import WILDCARD
from ..core.grid import Grid


def repeated_words(grid: Grid, slots: Iterable[Dict]) -> Dict[str, List[Dict]]:
    """``{word: its slots}`` for each complete word in more than one of ``slots``, in the order given."""
    slots_by_word: Dict[str, List[Dict]] = {}
    for slot in slots:
        pattern = grid.get_pattern_for_slot(slot)
        if WILDCARD not in pattern:
            slots_by_word.setdefault(pattern, []).append(slot)
    return {word: copies for word, copies in slots_by_word.items() if len(copies) > 1}


def open_crossings(grid: Grid, slot: Dict) -> List[Dict]:
    """The slots crossing ``slot`` that still have an empty cell."""
    return [s for s in grid.get_crossing_slots(slot) if WILDCARD in grid.get_pattern_for_slot(s)]


def completed_words(grid: Grid, was_open: Iterable[Dict]) -> List[Tuple[Dict, str]]:
    """``(slot, word)`` for each slot in ``was_open`` that the grid now completes."""
    done = []
    for s in was_open:
        pattern = grid.get_pattern_for_slot(s)
        if WILDCARD not in pattern:
            done.append((s, pattern))
    return done


def bad_completion(word: str, completed: List[Tuple[Dict, str]], used, is_word: Callable[[str], bool]) -> bool:
    """True if placing ``word`` completes a crossing that is not a word or repeats one.

    A repeat is a completed crossing equal to the placed word, to another completed
    crossing, or to a word already in ``used``.
    """
    seen = {word}
    for _slot, w in completed:
        if w in seen or w in used or not is_word(w):
            return True
        seen.add(w)
    return False


def in_word_list(pattern_matcher) -> Callable[[str], bool]:
    """``is_word`` for ``bad_completion``: the word is in the matcher's list, any score.

    A full pattern has no wildcard, so it matches one word or none, and the
    regex matcher's default result cap (100) cannot hide it.
    """

    def is_word(w: str) -> bool:
        return any(found == w for found, _score in pattern_matcher.find(w, min_score=0))

    return is_word
