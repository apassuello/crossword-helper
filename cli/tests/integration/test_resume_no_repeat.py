"""`crossword resume` never repeats a word already on the saved grid.

Greptile P1 on PR 133: a beam-type state resumes as a fresh fill of its best
grid, and that fresh fill started with no used words, so a remaining slot could
take an answer the saved grid already holds. Real subprocess, per CLAUDE.md's
seam-test rule: the state file, the wordlist and the output all go through the
CLI as the backend would drive it.

Grid: ABC / ### / ???. The word list scores ABC above XYZ, so the duplicate is
the tempting choice for the one empty slot.
"""

import json
import subprocess
import sys
from datetime import datetime
from pathlib import Path

import pytest

from cli.src.core.grid import Grid
from cli.src.fill.state_manager import BeamSearchState, CSPState, StateManager

REPO_ROOT = Path(__file__).resolve().parents[3]


def _grid() -> Grid:
    grid = Grid(3, validate_size=False)
    for col in range(3):
        grid.set_black_square(1, col)
    grid.place_word("ABC", 0, 0, "across")
    return grid


def _beam_state(grid: Grid) -> BeamSearchState:
    """The shape the orchestrator's removed native writer produced (#36)."""
    return BeamSearchState(
        beam=[{"grid_dict": grid.to_dict(), "used_words": [], "slot_assignments": {}}],
        filled_slots=[],
        slot_idx=0,
        iterations=0,
        slot_attempt_history={},
        recently_failed=[],
        beam_width=5,
        candidates_per_slot=10,
        min_score=0,
        diversity_bonus=0.0,
        theme_entries={},
        all_slots=[],
        total_slots=2,
        timestamp=datetime.now().isoformat(),
    )


def _degenerate_state(grid: Grid) -> CSPState:
    """The envelope a paused repair/beam/hybrid fill saved before this fix."""
    return CSPState(
        grid_dict=grid.to_dict(),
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


@pytest.mark.parametrize(
    "state_kind, algorithm",
    [("beam", None), ("beam", "trie"), ("degenerate", "beam"), ("degenerate", "hybrid")],
)
def test_resume_does_not_repeat_a_word_on_the_saved_grid(tmp_path, state_kind, algorithm):
    wordlist = tmp_path / "w.txt"
    wordlist.write_text("ABC;90\nXYZ;40\n")
    metadata = {"algorithm": algorithm or "beam", "wordlists": [str(wordlist)], "min_score": 0}
    manager = StateManager(storage_dir=tmp_path / "in")
    if state_kind == "beam":
        state_file = manager.save_beam_search_state(task_id="nr", beam_state=_beam_state(_grid()), metadata=metadata)
    else:
        state_file = manager.save_csp_state(task_id="nr", csp_state=_degenerate_state(_grid()), metadata=metadata)

    argv = [sys.executable, "-m", "cli.src.cli", "resume", str(state_file), "--json-output", "--min-score", "0"]
    argv += ["-t", "30", "--state-dir", str(tmp_path / "state"), "-o", str(tmp_path / "out.json")]
    if algorithm and state_kind == "beam":
        argv += ["--algorithm", algorithm]
    proc = subprocess.run(argv, cwd=str(REPO_ROOT), capture_output=True, text=True, timeout=120)
    assert proc.returncode == 0, proc.stderr

    rows = json.loads((tmp_path / "out.json").read_text())["grid"]
    assert "".join(rows[0]) == "ABC"
    assert "".join(rows[2]) == "XYZ"
