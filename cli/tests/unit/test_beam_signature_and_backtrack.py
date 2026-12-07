"""Beam search: stable beam signatures (#70) and placement-order backtracking (#71)."""

import os
import subprocess
import sys
from pathlib import Path

import pytest
from src.core.grid import Grid
from src.fill.beam_search.orchestrator import BeamSearchOrchestrator
from src.fill.beam_search.state import BeamState
from src.fill.trie_pattern_matcher import TriePatternMatcher
from src.fill.word_list import WordList

CLI_ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture
def orchestrator():
    wl = WordList(["CAT", "COT", "ACE", "ART", "BAT"])
    return BeamSearchOrchestrator(Grid(11), wl, TriePatternMatcher(wl), beam_width=2)


def _state_placed_out_of_reading_order(grid):
    """A state whose last-placed slot is NOT the last one in reading order.

    MRV picks slots out of reading order all the time; this pins the case where
    (4, 0, across) was placed first and (0, 0, across) second.
    """
    g = grid.clone()
    g.place_word("BAT", 4, 0, "across")
    g.place_word("CAT", 0, 0, "across")
    return BeamState(
        grid=g,
        slots_filled=2,
        total_slots=10,
        score=0.0,
        used_words={"BAT", "CAT"},
        slot_assignments={(4, 0, "across"): "BAT", (0, 0, "across"): "CAT"},
    )


class TestBacktrackUndoesMostRecentPlacement:
    """#71: depth-1 backtracking must undo the latest decision, not the
    lexicographically greatest slot id."""

    def test_depth_one_removes_last_placed_slot(self, orchestrator):
        state = _state_placed_out_of_reading_order(orchestrator.grid)

        (after,) = orchestrator._backtrack_beam_states([state], depth=1)

        assert list(after.slot_assignments) == [(4, 0, "across")]
        assert after.used_words == {"BAT"}
        assert after.grid.get_pattern_for_slot({"row": 0, "col": 0, "length": 3, "direction": "across"}) == "???"
        assert after.grid.get_pattern_for_slot({"row": 4, "col": 0, "length": 3, "direction": "across"}) == "BAT"

    def test_clone_preserves_placement_order(self, orchestrator):
        state = _state_placed_out_of_reading_order(orchestrator.grid)
        assert list(state.clone().slot_assignments) == list(state.slot_assignments)


_SIGNATURE_SNIPPET = """
from src.core.grid import Grid
from src.fill.beam_search.orchestrator import BeamSearchOrchestrator
from src.fill.beam_search.state import BeamState
from src.fill.trie_pattern_matcher import TriePatternMatcher
from src.fill.word_list import WordList
wl = WordList(["CAT", "BAT"])
o = BeamSearchOrchestrator(Grid(11), wl, TriePatternMatcher(wl), beam_width=1)
s = BeamState(grid=Grid(11), slots_filled=2, total_slots=10, score=0.0,
              used_words={"BAT", "CAT"},
              slot_assignments={(4, 0, "across"): "BAT", (0, 0, "across"): "CAT"})
print(o._get_beam_signature([s]))
"""


class TestBeamSignatureIsStableAcrossProcesses:
    """#70: the signature keys slot_attempt_history, which a pause state
    persists, so it must not depend on PYTHONHASHSEED."""

    def _signature_under_seed(self, seed: str) -> str:
        env = {**os.environ, "PYTHONHASHSEED": seed}
        out = subprocess.run(
            [sys.executable, "-c", _SIGNATURE_SNIPPET],
            cwd=CLI_ROOT,
            env=env,
            capture_output=True,
            text=True,
            check=True,
        )
        return out.stdout.strip()

    def test_same_assignments_same_signature_under_different_hash_seeds(self):
        signatures = {self._signature_under_seed(seed) for seed in ("1", "2", "12345")}
        assert len(signatures) == 1, signatures

    def test_signature_independent_of_insertion_order(self, orchestrator):
        a = _state_placed_out_of_reading_order(orchestrator.grid)
        b = a.clone()
        b.slot_assignments = dict(reversed(list(a.slot_assignments.items())))
        assert orchestrator._get_beam_signature([a]) == orchestrator._get_beam_signature([b])

    def test_different_assignments_different_signature(self, orchestrator):
        a = _state_placed_out_of_reading_order(orchestrator.grid)
        b = a.clone()
        b.slot_assignments[(0, 0, "across")] = "COT"
        assert orchestrator._get_beam_signature([a]) != orchestrator._get_beam_signature([b])

    def test_signature_survives_attempt_history_json_round_trip(self, orchestrator):
        """The persisted key is json.dumps([sig, slot_id]); a resumed run rebuilds
        the tuple key with json.loads, and it must equal a freshly computed one."""
        import json

        state = _state_placed_out_of_reading_order(orchestrator.grid)
        key = (orchestrator._get_beam_signature([state]), (2, 0, "across"))
        restored = json.loads(json.dumps([key[0], list(key[1])]))
        assert (restored[0], tuple(restored[1])) == key
