"""A fill never repeats a word that is already complete on its starting grid.

Greptile P1 on PR 133: resuming a beam-type state starts a fresh beam search on
the saved grid with an empty used-word set, so a remaining slot could take an
answer the grid already holds. The same held for a fresh CSP (trie/regex) fill
and for any fill over entries the user typed; only iterative repair seeded its
used words from the grid.

The fixture makes the duplicate the tempting choice: row 0 holds ABC, row 2 is
the one empty slot, and the word list scores ABC above XYZ.
"""

from datetime import datetime

import pytest

from cli.src.core.grid import Grid
from cli.src.fill.autofill import Autofill
from cli.src.fill.beam_search_autofill import BeamSearchAutofill
from cli.src.fill.hybrid_autofill import HybridAutofill
from cli.src.fill.iterative_repair import IterativeRepair
from cli.src.fill.state_manager import CSPState, StateManager
from cli.src.fill.trie_pattern_matcher import TriePatternMatcher
from cli.src.fill.word_list import WordList

ROW2 = {"row": 2, "col": 0, "length": 3, "direction": "across"}


def _grid() -> Grid:
    """ABC / ### / ??? -- two across slots, no down slots of length >= 3."""
    grid = Grid(3, validate_size=False)
    for col in range(3):
        grid.set_black_square(1, col)
    grid.place_word("ABC", 0, 0, "across")
    return grid


def _words(*entries):
    wl = WordList(list(entries))
    return wl, TriePatternMatcher(wl)


ENGINES = {
    "beam": lambda g, wl, pm: BeamSearchAutofill(g, wl, pm, min_score=0),
    "trie": lambda g, wl, pm: Autofill(g, wl, pm, 10, 0, "trie"),
    "regex": lambda g, wl, pm: Autofill(g, wl, pm, 10, 0, "regex"),
    "repair": lambda g, wl, pm: IterativeRepair(g, wl, pm, min_score=0),
    "hybrid": lambda g, wl, pm: HybridAutofill(g, wl, pm, min_score=0),
}


def _timeout(algorithm):
    return 30 if algorithm == "hybrid" else 10


def test_get_filled_words_lists_complete_slots_only():
    grid = Grid(3, validate_size=False)
    grid.place_word("ABC", 0, 0, "across")
    grid.place_word("AXY", 0, 0, "down")
    # Rows 1-2 and columns 1-2 are partial: none of them is a word yet.
    assert grid.get_filled_words() == {"ABC", "AXY"}
    assert Grid(3, validate_size=False).get_filled_words() == set()


@pytest.mark.parametrize("algorithm", sorted(ENGINES))
def test_fill_skips_a_word_already_on_the_grid(algorithm):
    wl, pm = _words(("ABC", 90), ("XYZ", 40))
    result = ENGINES[algorithm](_grid(), wl, pm).fill(timeout=_timeout(algorithm))

    assert result.grid.get_pattern_for_slot(ROW2) == "XYZ"
    assert result.success


@pytest.mark.parametrize("algorithm", ["beam", "trie"])
def test_fill_leaves_the_slot_open_when_only_the_duplicate_fits(algorithm):
    wl, pm = _words(("ABC", 90))
    result = ENGINES[algorithm](_grid(), wl, pm).fill(timeout=_timeout(algorithm))

    assert result.grid.get_pattern_for_slot(ROW2) != "ABC"
    assert not result.success


def _grid_11() -> Grid:
    """The same two slots on an 11x11 grid, which a saved CSP state needs:
    restore_to_autofill rebuilds the grid with a standard-size check."""
    grid = Grid(11)
    for row in range(11):
        for col in range(11):
            if not ((row == 0 and col < 3) or (row == 10 and col > 7)):
                grid.set_black_square(row, col, enforce_symmetry=False)
    grid.place_word("ABC", 0, 0, "across")
    return grid


def test_csp_resume_counts_grid_words_missing_from_an_old_state(tmp_path):
    """A state saved before this fix lists only the words the search placed."""
    wl, pm = _words(("ABC", 90), ("XYZ", 40))
    autofill = Autofill(_grid_11(), wl, pm, 10, 0, "trie", state_manager=StateManager(storage_dir=tmp_path))
    old_state = CSPState(
        grid_dict=_grid_11().to_dict(),
        domains={},
        constraints={},
        used_words=[],
        slot_id_map={},
        slot_list=[],
        slots_sorted=[],
        current_slot_index=0,
        iteration_count=0,
        locked_slots=[],
        timestamp=datetime.now().isoformat(),
    )
    autofill.fill(timeout=10, resume_state=old_state)

    assert "ABC" in autofill.used_words
    assert autofill.grid.get_pattern_for_slot({"row": 10, "col": 8, "length": 3, "direction": "across"}) != "ABC"
