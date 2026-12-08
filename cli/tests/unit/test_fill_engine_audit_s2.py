"""
Fill-engine regressions from audit slice 2 (docs/dev/audit/ledger.md, S2-*).

Each test pins one verified finding and fails against the code before its fix.
"""

import gzip
import json

import pytest

from cli.src.core.grid import Grid
from cli.src.fill import hybrid_autofill
from cli.src.fill.autofill import Autofill, FillResult, PausedException
from cli.src.fill.beam_search.orchestrator import BeamSearchOrchestrator
from cli.src.fill.beam_search.state import BeamState
from cli.src.fill.hybrid_autofill import HybridAutofill
from cli.src.fill.iterative_repair import IterativeRepair
from cli.src.fill.pause_controller import PauseController
from cli.src.fill.state_manager import StateManager
from cli.src.fill.trie_pattern_matcher import TriePatternMatcher
from cli.src.fill.word_list import WordList

# CAT/ARE/TEN read the same across and down: a word square for the small cases.
SQUARE = ["CAT", "ARE", "TEN"]
# Rows CAT/ORE/DEN, columns COD/ARE/TEN: six distinct words that fill a 3x3 in
# exactly one way (a word may be used once, so SQUARE cannot fill a whole grid).
DOUBLE = ["CAT", "ORE", "DEN", "COD", "ARE", "TEN"]


def _grid(rows):
    return Grid.from_dict({"size": len(rows), "grid": [list(r) for r in rows]}, strict_size=False)


def _all_words(grid):
    return [grid.get_pattern_for_slot(s) for s in grid.get_word_slots()]


class _Pausing:
    """A pause controller whose flag is always set."""

    def should_pause(self):
        return True

    def clear_pause(self):
        pass


# --- S2-2: beam records a slot its crossings completed ----------------------


def _manager_and_state(rows, words):
    wl = WordList(words)
    grid = _grid(rows)
    orch = BeamSearchOrchestrator(grid, wl, TriePatternMatcher(wl), beam_width=2, min_score=0)
    state = BeamState(grid=grid.clone(), slots_filled=0, total_slots=6, score=50.0)
    return orch.beam_manager, state


def test_expand_beam_records_a_slot_completed_by_its_crossings():
    manager, state = _manager_and_state(["CAT", "...", "..."], SQUARE)
    slot = {"row": 0, "col": 0, "direction": "across", "length": 3}
    expanded = manager.expand_beam([state], slot, 5)
    assert len(expanded) == 1
    assert expanded[0].slot_assignments[(0, 0, "across")] == "CAT"
    assert expanded[0].slots_filled == 1
    assert "CAT" in expanded[0].used_words
    assert state.slots_filled == 0  # the input state is not mutated
    # Scored as a placement of CAT would be, not left at the parent's score.
    cat_score = manager.pattern_matcher.find("CAT", min_score=0)[0][1]
    assert expanded[0].score == manager.compute_score(expanded[0], cat_score)
    assert expanded[0].score != state.score


def test_expand_beam_drops_a_state_whose_completed_slot_is_not_a_word():
    manager, state = _manager_and_state(["TNA", "...", "..."], SQUARE)
    slot = {"row": 0, "col": 0, "direction": "across", "length": 3}
    assert manager.expand_beam([state], slot, 5) == []


def test_beam_reports_success_on_a_grid_it_fills():
    # Only the word square fits, so the last three slots are always completed by
    # their crossings: that is the path that used to report success=False.
    grid = _grid(["...", "...", "..."])
    wl = WordList(DOUBLE)
    result = BeamSearchOrchestrator(grid, wl, TriePatternMatcher(wl), beam_width=4, min_score=0).fill(timeout=20)
    assert result.success, result.grid.to_dict()
    assert sorted(_all_words(result.grid)) == sorted(DOUBLE)


# --- S2-1: theme entries do not end the beam loop early ----------------------


def test_beam_with_a_theme_entry_fills_every_other_slot():
    wl = WordList(DOUBLE)
    grid = _grid(["CAT", "...", "..."])
    grid.locked_cells.update({(0, 0), (0, 1), (0, 2)})
    orch = BeamSearchOrchestrator(
        grid,
        wl,
        TriePatternMatcher(wl),
        beam_width=4,
        min_score=0,
        theme_entries={(0, 0, "across"): "CAT"},
    )
    result = orch.fill(timeout=20)
    # Success must mean every slot is filled: with the theme entry counted as
    # filled on one side only, the loop ended one slot early and could report
    # success over an empty slot.
    assert result.success, result.grid.to_dict()
    assert sorted(_all_words(result.grid)) == sorted(DOUBLE), result.grid.to_dict()


def _themed_rows(rows, words):
    wl = WordList(words)
    themes = {(r, 0, "across"): w for r, w in enumerate(rows)}
    orch = BeamSearchOrchestrator(
        _grid(["...", "...", "..."]), wl, TriePatternMatcher(wl), beam_width=2, min_score=0, theme_entries=themes
    )
    return orch.fill(timeout=20)


def test_beam_succeeds_when_the_theme_entries_complete_every_other_slot():
    # Greptile P1 on PR 141: the columns COW/ARE/TED are complete as soon as the
    # theme rows are placed. Their words are on the starting grid, so they are in
    # used_words, and selecting a column read its own word as a repeat.
    result = _themed_rows(["CAT", "ORE", "WED"], ["CAT", "ORE", "WED", "COW", "ARE", "TED"])
    assert result.success, result.grid.to_dict()
    assert result.slots_filled == result.total_slots == 3


@pytest.mark.parametrize(
    "rows, words",
    [
        (["CAT", "ORE", "WED"], ["CAT", "ORE", "WED", "COW", "ARE"]),  # TED is not a word
        (["CAT", "ARE", "TEN"], ["CAT", "ARE", "TEN"]),  # the columns repeat the rows
    ],
    ids=["non-word", "repeat"],
)
def test_beam_does_not_count_a_bad_theme_completed_slot_as_filled(rows, words):
    result = _themed_rows(rows, words)
    assert not result.success, result.grid.to_dict()


# --- S2-4: the CSP path checks pause on every call ---------------------------


def test_csp_backtrack_sees_a_pause_on_a_non_multiple_of_20(monkeypatch):
    wl = WordList(SQUARE)
    af = Autofill(_grid(["...", "...", "..."]), wl, timeout=20, min_score=0)
    af.pause_controller = _Pausing()
    af.start_time = __import__("time").time()
    af.iterations = 0  # becomes 1 on entry: never a multiple of 20
    saved = []
    monkeypatch.setattr(af, "_handle_pause", lambda *a: saved.append(a))
    with pytest.raises(PausedException):
        af._backtrack_with_mac(af.grid.get_word_slots(), 0, "t")
    assert saved


# --- S2-5: iterative repair checks pause inside CSP backtracking -------------


class _PauseAfter:
    """should_pause() is False for the first `n` calls, then True."""

    def __init__(self, n):
        self.calls = 0
        self.n = n

    def should_pause(self):
        self.calls += 1
        return self.calls > self.n

    def clear_pause(self):
        pass


def test_repair_sees_a_pause_sent_during_csp_backtracking():
    # The first check is restart-loop hook #1; the pause is set after it, so
    # only a check inside CSP backtracking can see it before the attempt ends.
    wl = WordList(DOUBLE)
    repair = IterativeRepair(_grid(["...", "...", "..."]), wl, TriePatternMatcher(wl), min_score=0)
    repair.pause_controller = _PauseAfter(1)
    result = repair.fill(timeout=20)
    assert result is not None and result.paused, result
    assert repair.pause_controller.calls == 2  # seen on the first backtracking call


def test_repair_paused_mid_backtrack_stops_and_keeps_the_placed_word():
    # Hook #1, then the first backtracking call (which places a word), then the
    # pause: the waiting caller returns at once and keeps its word on the grid.
    wl = WordList(DOUBLE)
    repair = IterativeRepair(_grid(["...", "...", "..."]), wl, TriePatternMatcher(wl), min_score=0)
    repair.pause_controller = _PauseAfter(2)
    result = repair.fill(timeout=20)
    assert result.paused, result
    words = [w for w in _all_words(result.grid) if "?" not in w]
    assert len(words) == 1 and words[0] in DOUBLE, result.grid.to_dict()


# --- S2-6: hybrid compares like with like ------------------------------------


def _result(grid, filled, total):
    return FillResult(
        success=False,
        grid=grid,
        time_elapsed=0.0,
        slots_filled=filled,
        total_slots=total,
        problematic_slots=[],
        iterations=0,
    )


def test_hybrid_keeps_the_beam_result_when_repair_ends_with_more_empty_slots(monkeypatch):
    # Beam: one slot left empty, counted over the 3 slots it was given.
    beam_grid = _grid(["CAT", "ARE", "T.."])
    # Repair: counts over all 6 slots and "filled" more of them by its own count,
    # but its grid has three slots with an empty cell.
    repair_grid = _grid(["CAT", "...", "..."])

    class Beam:
        def __init__(self, *a, **k):
            pass

        def fill(self, timeout):
            return _result(beam_grid, 2, 3)

    class Repair:
        def __init__(self, *a, **k):
            pass

        def fill(self, timeout):
            return _result(repair_grid, 3, 6)

    monkeypatch.setattr(hybrid_autofill, "BeamSearchAutofill", Beam)
    monkeypatch.setattr(hybrid_autofill, "IterativeRepair", Repair)
    wl = WordList(SQUARE)
    best = HybridAutofill(_grid(["...", "...", "..."]), wl, TriePatternMatcher(wl)).fill(timeout=30)
    assert best.grid is beam_grid


# --- S2-7: a locked word is not counted as removed ---------------------------


def _locked_word_over_a_dead_slot():
    # Row 0 is a locked word; the list has no other Z-word, so the down slots
    # crossing it are dead, and the only filled word crossing them is locked.
    wl = WordList(["ZAP", "ARE", "TEN"])
    grid = _grid(["ZAP", "...", "..."])
    grid.locked_cells.update({(0, 0), (0, 1), (0, 2)})
    af = Autofill(grid, wl, timeout=20, min_score=0)
    af.used_words = {"ZAP"}
    return af, grid


ROW0 = {"row": 0, "col": 0, "direction": "across", "length": 3}


def test_strip_does_not_count_or_forget_a_locked_word():
    af, grid = _locked_word_over_a_dead_slot()
    assert af._strip_words_around_constrained_slots(max_targets=3) == 0
    assert af.used_words == {"ZAP"}
    assert grid.get_pattern_for_slot(ROW0) == "ZAP"


def test_unwind_reports_no_removal_when_only_a_locked_word_crosses_a_dead_slot():
    af, grid = _locked_word_over_a_dead_slot()
    assert af._unwind_dead_ends() == 0
    assert af.used_words == {"ZAP"}
    assert grid.get_pattern_for_slot(ROW0) == "ZAP"


# --- S2-8: task ids cannot leave the state or flag directory -----------------


@pytest.mark.parametrize("bad", ["/tmp/elsewhere", "../escape", "a/b", "..", ""])
def test_state_manager_rejects_a_task_id_that_is_not_one_file_name(tmp_path, bad):
    sm = StateManager(storage_dir=tmp_path / "states")
    with pytest.raises(ValueError, match="task id"):
        sm.delete_state(bad)


@pytest.mark.parametrize("bad", ["/tmp/elsewhere", "../escape"])
def test_pause_controller_rejects_a_task_id_that_is_not_one_file_name(tmp_path, bad):
    with pytest.raises(ValueError, match="task id"):
        PauseController(task_id=bad, pause_dir=tmp_path)


# --- S2-10: list_states strips only the suffix and lists a task once ---------


def _plant_raw(path, task_id, compress=True):
    from cli.src.fill.state_manager import CSPState

    grid = _grid(["...", "...", "..."])
    state = CSPState(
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
        timestamp="2026-12-08T00:00:00",
    )
    sm = StateManager(storage_dir=path)
    sm.save_csp_state(task_id=task_id, csp_state=state, metadata={}, compress=compress)
    return sm


def test_list_states_keeps_json_inside_a_task_id(tmp_path):
    sm = _plant_raw(tmp_path, "a.json.v2")
    assert [s["task_id"] for s in sm.list_states()] == ["a.json.v2"]


def test_list_states_lists_a_task_saved_in_both_formats_once(tmp_path):
    sm = _plant_raw(tmp_path, "dup")
    with gzip.open(tmp_path / "dup.json.gz", "rt", encoding="utf-8") as f:
        (tmp_path / "dup.json").write_text(json.dumps(json.load(f)), encoding="utf-8")
    assert [s["task_id"] for s in sm.list_states()] == ["dup"]


def test_list_states_lists_an_uncompressed_state_and_skips_other_json_files(tmp_path):
    sm = _plant_raw(tmp_path, "plain", compress=False)
    assert (tmp_path / "plain.json").exists()
    (tmp_path / "notes.json.bak").write_text("{}", encoding="utf-8")  # matches *.json*, is no state
    assert [s["task_id"] for s in sm.list_states()] == ["plain"]


def test_uncompressed_beam_save_stays_in_the_state_directory(tmp_path):
    from datetime import datetime

    from cli.src.fill.state_manager import BeamSearchState

    beam = BeamState(grid=_grid(["CAT", "ORE", "DEN"]), slots_filled=0, total_slots=0, score=50.0)
    state = BeamSearchState(
        beam=[StateManager.serialize_beam_state(beam)],
        filled_slots=[],
        slot_idx=0,
        iterations=1,
        slot_attempt_history={},
        recently_failed=[],
        beam_width=1,
        candidates_per_slot=10,
        min_score=0,
        diversity_bonus=0.1,
        theme_entries={},
        all_slots=[],
        total_slots=0,
        timestamp=datetime.now().isoformat(),
    )
    sm = StateManager(storage_dir=tmp_path)
    path = sm.save_beam_search_state(task_id="b1", beam_state=state, metadata={}, compress=False)
    assert path == tmp_path / "b1.json" and path.exists()
    with pytest.raises(ValueError, match="task id"):
        sm.save_beam_search_state(task_id="../b2", beam_state=state, metadata={}, compress=False)
