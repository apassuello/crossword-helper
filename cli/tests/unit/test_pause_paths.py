"""
In-process coverage of the pause paths that the real-subprocess tests prove
end to end (#26, #28, #124). Subprocess runs do not count toward coverage, so
each branch is driven here directly as well: the CLI's resume-side save via
CliRunner with a stubbed engine, and the beam interrupt at each layer.
"""

import gzip
import json
import time
from datetime import datetime
from pathlib import Path

import pytest
from click.testing import CliRunner

from cli.src.cli import _save_degenerate_pause_state, cli
from cli.src.core.grid import Grid
from cli.src.fill.autofill import FillResult
from cli.src.fill.beam_search.orchestrator import BeamSearchOrchestrator
from cli.src.fill.beam_search.state import BeamState
from cli.src.fill.pause_controller import PauseController
from cli.src.fill.state_manager import CSPState, StateManager
from cli.src.fill.trie_pattern_matcher import TriePatternMatcher
from cli.src.fill.word_list import WordList

CLUES = {"0,0,across": {"text": "Opening", "answer": "???"}}


def _degenerate(grid: Grid) -> CSPState:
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


def _read_envelope(path: Path) -> dict:
    with gzip.open(path, "rt", encoding="utf-8") as f:
        return json.load(f)


# --- _save_degenerate_pause_state -------------------------------------------


@pytest.mark.parametrize("carry", [{}, {"clues": CLUES}, {"clues": None}])
def test_degenerate_save_records_metadata_and_carries_clues_as_given(tmp_path, carry):
    flags = tmp_path / "flags"
    pc = PauseController(task_id="t", pause_dir=flags)
    pc.request_pause()
    grid = Grid.from_dict({"size": 5, "grid": [["."] * 5 for _ in range(5)]}, strict_size=False)

    path = _save_degenerate_pause_state(
        StateManager(storage_dir=tmp_path / "state"),
        "t",
        grid,
        algorithm="beam",
        slots_filled=2,
        total_slots=10,
        wordlists=["w.txt"],
        min_score=30,
        timeout=60,
        clues_carry=carry,
        pause_controller=pc,
    )

    env = _read_envelope(Path(path))
    assert env["algorithm"] == "csp" and env["state_data"]["domains"] == {}
    meta = env["metadata"]
    assert (meta["algorithm"], meta["slots_filled"], meta["total_slots"]) == ("beam", 2, 10)
    assert meta["wordlists"] == ["w.txt"] and meta["grid_size"] == [5, 5]
    assert ("clues" in meta) == ("clues" in carry)
    if "clues" in carry:
        assert meta["clues"] == carry["clues"]
    assert not pc.should_pause(), "the flag is consumed once the state is durable (#21.2)"


def test_degenerate_save_lists_the_words_already_on_the_grid(tmp_path):
    """An exact (trie/regex) resume of this envelope restores used_words from it,
    so the paused grid's complete words must be there (Greptile P1, PR 133)."""
    grid = Grid.from_dict({"size": 3, "grid": [["."] * 3 for _ in range(3)]}, strict_size=False)
    grid.place_word("CAT", 0, 0, "across")
    grid.place_word("ACE", 2, 0, "across")

    path = _save_degenerate_pause_state(
        StateManager(storage_dir=tmp_path),
        "t",
        grid,
        algorithm="beam",
        slots_filled=0,
        total_slots=10,
        wordlists=[],
        min_score=30,
        timeout=60,
        clues_carry={},
    )

    assert _read_envelope(Path(path))["state_data"]["used_words"] == ["ACE", "CAT"]


# --- resume command: re-pause saves state (#28, #124) -------------------------


@pytest.fixture
def planted(tmp_path):
    wordlist = tmp_path / "w.txt"
    wordlist.write_text("CAT\nBAT\nACE\n")
    grid = Grid.from_dict({"size": 5, "grid": [["."] * 5 for _ in range(5)]}, strict_size=False)
    state_file = StateManager(storage_dir=tmp_path / "in").save_csp_state(
        task_id="tp",
        csp_state=_degenerate(grid),
        metadata={"algorithm": "repair", "wordlists": [str(wordlist)], "clues": CLUES},
    )
    return tmp_path, state_file, grid


def _resume(tmp_path, state_file, algorithm):
    return CliRunner().invoke(
        cli,
        [
            "resume",
            str(state_file),
            "-a",
            algorithm,
            "-t",
            "30",
            "--json-output",
            "--state-dir",
            str(tmp_path / "state"),
            "--pause-flag-dir",
            str(tmp_path / "flags"),
            "-o",
            str(tmp_path / "out.json"),
        ],
    )


def test_resumed_repair_paused_before_first_restart_saves_state(planted, monkeypatch):
    """IterativeRepair.fill() returns None when the pause lands before restart 0."""
    tmp_path, state_file, grid = planted
    seen = {}

    def fake_fill(self, timeout=300):
        seen["pause_controller"] = self.pause_controller
        return None

    monkeypatch.setattr("cli.src.fill.iterative_repair.IterativeRepair.fill", fake_fill)

    result = _resume(tmp_path, state_file, "repair")

    assert result.exit_code == 0, result.output
    assert seen["pause_controller"] is not None, "#28: resume must give repair a pause controller"
    out = json.loads(result.output.strip().splitlines()[-1])
    assert out["paused"] is True
    assert out["slots_filled"] == 0 and out["total_slots"] == len(grid.get_word_slots())
    saved = tmp_path / "state" / "tp.json.gz"
    assert out["state_path"] == str(saved)
    meta = _read_envelope(saved)["metadata"]
    assert meta["algorithm"] == "repair" and meta["clues"] == CLUES


def test_resumed_beam_paused_saves_state(planted, monkeypatch):
    tmp_path, state_file, grid = planted

    def fake_fill(self, timeout=300):
        return FillResult(
            success=False,
            grid=self.grid,
            time_elapsed=0.1,
            slots_filled=1,
            total_slots=10,
            problematic_slots=[],
            iterations=1,
            paused=True,
        )

    monkeypatch.setattr("cli.src.fill.beam_search.orchestrator.BeamSearchOrchestrator.fill", fake_fill)

    result = _resume(tmp_path, state_file, "beam")

    assert result.exit_code == 0, result.output
    out = json.loads(result.output.strip().splitlines()[-1])
    assert out["paused"] is True and out["slots_filled"] == 1
    assert _read_envelope(tmp_path / "state" / "tp.json.gz")["metadata"]["algorithm"] == "beam"


def test_resumed_run_that_finishes_saves_no_state(planted, monkeypatch):
    tmp_path, state_file, grid = planted

    def fake_fill(self, timeout=300):
        return FillResult(
            success=False,
            grid=self.grid,
            time_elapsed=0.1,
            slots_filled=3,
            total_slots=10,
            problematic_slots=[],
            iterations=1,
        )

    monkeypatch.setattr("cli.src.fill.beam_search.orchestrator.BeamSearchOrchestrator.fill", fake_fill)

    result = _resume(tmp_path, state_file, "beam")

    assert result.exit_code == 0, result.output
    assert json.loads(result.output.strip().splitlines()[-1])["paused"] is False
    assert not (tmp_path / "state" / "tp.json.gz").exists()


# --- beam interrupt at each layer (#26) ---------------------------------------


class _FlipController:
    """should_pause() turns True once `flip()` is called."""

    def __init__(self):
        self.on = False

    def flip(self):
        self.on = True

    def should_pause(self):
        return self.on

    def clear_pause(self):
        pass


@pytest.fixture
def orchestrator():
    # A 3x3 word square (CAT/ARE/TEN read the same across and down) plus decoys,
    # so expansion of any slot has live candidates.
    wl = WordList(["CAT", "ARE", "TEN", "COT", "BAT", "ACE", "TEA", "OAT"])
    grid = Grid.from_dict({"size": 3, "grid": [["."] * 3 for _ in range(3)]}, strict_size=False)
    pc = _FlipController()
    return BeamSearchOrchestrator(grid, wl, TriePatternMatcher(wl), beam_width=2, pause_controller=pc), pc


def test_pause_during_slot_selection_pauses_before_expanding(orchestrator, monkeypatch):
    orch, pc = orchestrator
    real_select = orch.slot_selector.select_next_slot
    expand_calls = []

    def select(*args, **kwargs):
        pc.flip()
        return real_select(*args, **kwargs)

    monkeypatch.setattr(orch.slot_selector, "select_next_slot", select)
    monkeypatch.setattr(orch.beam_manager, "expand_beam", lambda *a, **k: expand_calls.append(1) or [])

    result = orch.fill(timeout=30)

    assert result.paused is True
    assert expand_calls == [], "a pause seen during selection must not start an expansion"
    assert result.iterations == 2  # selection in iteration 1, pause at the top of iteration 2


def test_pause_during_expansion_discards_the_partial_expansion(orchestrator, monkeypatch):
    orch, pc = orchestrator
    real_expand = orch.beam_manager.expand_beam

    def expand(beam, slot, k, deadline=None, interrupt=None):
        partial = real_expand(beam, slot, k, deadline=deadline, interrupt=interrupt)
        assert partial, "precondition: this expansion produced states"
        pc.flip()
        return partial

    monkeypatch.setattr(orch.beam_manager, "expand_beam", expand)

    result = orch.fill(timeout=30)

    assert result.paused is True
    assert result.slots_filled == 0, "the expansion that saw the pause is discarded, not applied"


def test_expand_beam_stops_on_interrupt_and_on_a_past_deadline(orchestrator):
    orch, _ = orchestrator
    slot = orch.grid.get_empty_slots()[0]
    state = BeamState(grid=orch.grid.clone(), slots_filled=0, total_slots=1, score=0.0)

    assert orch.beam_manager.expand_beam([state], slot, 5, interrupt=lambda: True) == []
    assert orch.beam_manager.expand_beam([state], slot, 5, deadline=time.time() - 1) == []
    assert orch.beam_manager.expand_beam([state], slot, 5, interrupt=lambda: False) != []


def test_lcv_falls_back_to_quality_order_when_interrupted(orchestrator):
    from cli.src.fill.beam_search.selection.value_ordering import LCVValueOrdering

    orch, _ = orchestrator
    lcv = LCVValueOrdering(orch.pattern_matcher, orch._get_min_score_for_length)
    slot = {"row": 0, "col": 0, "length": 3, "direction": "across"}
    state = BeamState(grid=orch.grid.clone(), slots_filled=0, total_slots=1, score=0.0)
    candidates = [("BAT", 10), ("CAT", 50)]

    lcv.interrupt = lambda: True
    assert lcv.order_values(slot, candidates, state) == [("CAT", 50), ("BAT", 10)]

    lcv.interrupt = None
    lcv.deadline = time.time() - 1
    assert lcv.order_values(slot, candidates, state) == [("CAT", 50), ("BAT", 10)]


# --- fill --resume of an already-full grid writes -o (#124) -------------------


@pytest.mark.parametrize("json_flag", [True, False])
def test_fill_resume_of_a_full_grid_writes_output(tmp_path, json_flag):
    rows = [list("CAT"), list("ORE"), list("WED")]
    wordlist = tmp_path / "w.txt"
    wordlist.write_text("CAT\nORE\nWED\nCOW\nARE\nTED\n")
    grid = Grid.from_dict({"size": 3, "grid": rows}, strict_size=False)
    state_file = StateManager(storage_dir=tmp_path / "in").save_csp_state(
        task_id="full", csp_state=_degenerate(grid), metadata={"algorithm": "repair", "wordlists": [str(wordlist)]}
    )
    out = tmp_path / "out.json"

    result = CliRunner().invoke(
        cli,
        ["fill", "--resume", str(state_file), "-o", str(out), "--allow-nonstandard"]
        + (["--json-output"] if json_flag else []),
    )

    assert result.exit_code == 0, result.output
    assert json.loads(out.read_text())["grid"] == rows


# --- fill --resume takes the recorded algorithm when -a is omitted (#163) ------

_ENGINE_FILLS = {
    "beam": "cli.src.fill.beam_search.orchestrator.BeamSearchOrchestrator.fill",
    "repair": "cli.src.fill.iterative_repair.IterativeRepair.fill",
    "hybrid": "cli.src.fill.hybrid_autofill.HybridAutofill.fill",
}


@pytest.fixture
def paused_state(tmp_path):
    """Write the state a paused beam or hybrid fill leaves, with the real writer."""
    wordlist = tmp_path / "w.txt"
    wordlist.write_text("CAT\nBAT\nACE\n")
    grid = Grid.from_dict({"size": 5, "grid": [["."] * 5 for _ in range(5)]}, strict_size=False)

    def write(algorithm):
        return _save_degenerate_pause_state(
            StateManager(storage_dir=tmp_path / "in"),
            "tp",
            grid,
            algorithm=algorithm,
            slots_filled=0,
            total_slots=len(grid.get_word_slots()),
            wordlists=[str(wordlist)],
            min_score=0,
            timeout=30,
            clues_carry={},
        )

    return tmp_path, grid, write


def _fill_resume(tmp_path, state_file, *extra):
    return CliRunner().invoke(
        cli,
        ["fill", "--resume", str(state_file), "-t", "30", "--allow-nonstandard", "-o", str(tmp_path / "out.json")]
        + ["--state-dir", str(tmp_path / "state"), "--pause-flag-dir", str(tmp_path / "flags")]
        + list(extra),
    )


def _spy_engines(monkeypatch, grid):
    ran = []
    for name, target in _ENGINE_FILLS.items():

        def fake_fill(self, *args, _name=name, **kwargs):
            ran.append(_name)
            return FillResult(
                success=False,
                grid=grid.clone(),
                time_elapsed=0.1,
                slots_filled=0,
                total_slots=len(grid.get_word_slots()),
                problematic_slots=[],
                iterations=1,
            )

        monkeypatch.setattr(target, fake_fill)
    return ran


@pytest.mark.parametrize("recorded", ["beam", "hybrid"])
def test_fill_resume_without_a_runs_the_recorded_algorithm(paused_state, monkeypatch, recorded):
    """#163: `fill --resume` with no -a used to re-seed with repair, fill's -a default."""
    tmp_path, grid, write = paused_state
    state_file = write(recorded)
    ran = _spy_engines(monkeypatch, grid)

    result = _fill_resume(tmp_path, state_file)

    assert result.exit_code == 0, result.output
    assert ran == [recorded]
    assert f"Algorithm: {recorded} (" in result.output


def test_fill_resume_with_an_explicit_a_still_wins(paused_state, monkeypatch):
    tmp_path, grid, write = paused_state
    state_file = write("beam")
    ran = _spy_engines(monkeypatch, grid)

    # -a repair is fill's default value, given explicitly: the parameter source, not
    # the value, is what separates it from an omitted -a.
    result = _fill_resume(tmp_path, state_file, "-a", "repair")

    assert result.exit_code == 0, result.output
    assert ran == ["repair"]


@pytest.mark.parametrize("recorded", [None, "csp", "BEAM"])
def test_fill_resume_ignores_a_record_that_is_not_a_fill_algorithm(tmp_path, monkeypatch, recorded):
    """A missing or unknown record leaves fill's own default, repair, in place."""
    wordlist = tmp_path / "w.txt"
    wordlist.write_text("CAT\nBAT\nACE\n")
    grid = Grid.from_dict({"size": 5, "grid": [["."] * 5 for _ in range(5)]}, strict_size=False)
    metadata = {"wordlists": [str(wordlist)]}
    if recorded is not None:
        metadata["algorithm"] = recorded
    state_file = StateManager(storage_dir=tmp_path / "in").save_csp_state(
        task_id="tp", csp_state=_degenerate(grid), metadata=metadata
    )
    ran = _spy_engines(monkeypatch, grid)

    result = _fill_resume(tmp_path, state_file)

    assert result.exit_code == 0, result.output
    assert ran == ["repair"]


# --- a position-exact resume re-pauses as the classic engine it is (#163) -----

_CSP_WORDS = ["CAT", "COT", "CUT", "DOG", "EAT", "TEA", "ATE", "OAT", "TOT", "TAT", "ACT", "TAB", "BAT", "CAB"]


@pytest.fixture
def positioned_state(tmp_path):
    """A real CSP pause (non-empty domains) recorded as `recorded`, saved by the engine itself."""
    from cli.src.fill.autofill import Autofill

    wordlist = tmp_path / "w.txt"
    wordlist.write_text("\n".join(_CSP_WORDS) + "\n")
    state_dir = tmp_path / "state"

    def write(recorded):
        grid = Grid(11)
        autofill = Autofill(
            grid,
            WordList(_CSP_WORDS),
            None,
            60,
            0,
            recorded,
            None,
            state_manager=StateManager(storage_dir=state_dir),
        )
        autofill.wordlist_paths = [str(wordlist)]
        slots = grid.get_empty_slots()
        autofill._initialize_csp(slots)
        autofill.slots_sorted = autofill._sort_slots_by_constraint(slots)
        autofill._handle_pause(0, "tp", len(slots))
        return state_dir / "tp.json.gz"

    return tmp_path, write


@pytest.mark.parametrize("given", ["beam", "repair", "hybrid"])
@pytest.mark.parametrize("recorded", ["trie", "regex"])
def test_fill_resume_at_position_re_pauses_without_losing_the_position(positioned_state, monkeypatch, recorded, given):
    """#163: `-a beam|repair|hybrid` on a real CSP state still continues under classic
    Autofill (DD3), but the pause block took the given name and wrote a degenerate state
    over the position the engine had just saved."""
    tmp_path, write = positioned_state
    state_file = write(recorded)
    monkeypatch.setattr(PauseController, "should_pause", lambda self: True)

    result = CliRunner().invoke(
        cli,
        ["fill", "--resume", str(state_file), "-a", given, "-t", "30", "--allow-nonstandard"]
        + ["-o", str(tmp_path / "out.json"), "--json-output"]
        + ["--state-dir", str(tmp_path / "state"), "--pause-flag-dir", str(tmp_path / "flags")],
    )

    assert result.exit_code == 0, result.output
    assert json.loads(result.output.splitlines()[-1])["paused"] is True
    assert "is not used" not in result.output  # the note is text output only
    env = _read_envelope(state_file)
    assert env["state_data"]["domains"], "the saved position was overwritten by a degenerate state"
    assert env["metadata"]["algorithm"] == recorded


def _resume_positioned(tmp_path, state_file, *extra):
    return CliRunner().invoke(
        cli,
        ["fill", "--resume", str(state_file), "-t", "30", "--allow-nonstandard", "-o", str(tmp_path / "out.json")]
        + ["--state-dir", str(tmp_path / "state"), "--pause-flag-dir", str(tmp_path / "flags")]
        + list(extra),
    )


def test_fill_resume_at_position_says_an_explicit_a_is_not_used(positioned_state, monkeypatch):
    tmp_path, write = positioned_state
    state_file = write("regex")
    monkeypatch.setattr(PauseController, "should_pause", lambda self: True)

    result = _resume_positioned(tmp_path, state_file, "-a", "beam")

    assert result.exit_code == 0, result.output
    assert "running regex, -a beam is not used" in result.output
    assert "Algorithm: regex (" in result.output


def test_fill_resume_at_position_with_a_non_classic_record_runs_trie_silently(positioned_state, monkeypatch):
    """A positioned state recorded as beam (what the #163 bug's classic run wrote) and no
    -a: the record is not an engine that can take the position, so trie does, and the
    user, who chose nothing, gets no note about a choice."""
    tmp_path, write = positioned_state
    state_file = write("beam")
    monkeypatch.setattr(PauseController, "should_pause", lambda self: True)

    result = _resume_positioned(tmp_path, state_file)

    assert result.exit_code == 0, result.output
    assert "is not used" not in result.output
    assert "Algorithm: trie (" in result.output
    env = _read_envelope(state_file)
    assert env["state_data"]["domains"] and env["metadata"]["algorithm"] == "trie"


@pytest.mark.parametrize("recorded, given", [("trie", "regex"), ("regex", "trie")])
def test_fill_resume_at_position_runs_an_explicit_classic_a(positioned_state, monkeypatch, recorded, given):
    """An explicit -a that names a classic engine can take the position, so it wins over
    the record, as -a does everywhere else, and the state re-pauses under that name."""
    tmp_path, write = positioned_state
    state_file = write(recorded)
    monkeypatch.setattr(PauseController, "should_pause", lambda self: True)

    result = _resume_positioned(tmp_path, state_file, "-a", given)

    assert result.exit_code == 0, result.output
    assert "is not used" not in result.output
    assert f"Algorithm: {given} (" in result.output
    env = _read_envelope(state_file)
    assert env["state_data"]["domains"] and env["metadata"]["algorithm"] == given


# --- the locks a `fill --resume` carries (spec 0.2.31 section 2.1) ------------
#
# In process, with the repair engine replaced: what `fill` does with a state's lock set around
# the solver. The real-subprocess runs are in cli/tests/integration/test_resume_keeps_locks.py.

LOCK_ROWS = [list("XQZ"), list("..."), list("...")]


def _locked_state(tmp_path, locked, rows=LOCK_ROWS):
    """A repair state whose grid carries the lock list `locked`, or no such key for None; returns (state file, word list)."""
    wordlist = tmp_path / "w.txt"
    wordlist.write_text("CAT\nORE\nWED\n")
    grid_dict = Grid.from_dict({"size": 3, "grid": rows}, strict_size=False).to_dict()
    if locked is not None:
        grid_dict["locked"] = locked
    state = _degenerate(Grid(3, validate_size=False))
    state.grid_dict = grid_dict
    state_file = StateManager(storage_dir=tmp_path / "in").save_csp_state(
        task_id="lk", csp_state=state, metadata={"algorithm": "repair", "wordlists": [str(wordlist)]}
    )
    return state_file, wordlist


def _stub_repair_engine(monkeypatch, result_for):
    """Replace IterativeRepair with a stub returning `result_for(grid)`; returns what it saw.

    `seen["locked"]` is the grid's `locked_cells` when the engine was constructed."""
    import cli.src.fill.iterative_repair as repair_module

    seen = {}

    class _Stub:
        def __init__(self, grid, *args, **kwargs):
            self.grid = grid
            seen["locked"] = set(grid.locked_cells)

        def fill(self, timeout=None):
            return result_for(self.grid)

    monkeypatch.setattr(repair_module, "IterativeRepair", _Stub)
    return seen


def _fill_resume_args(tmp_path, state_file, out, *extra, grid_file=None):
    return (
        ["fill"]
        + ([str(grid_file)] if grid_file else [])
        + ["--resume", str(state_file), "--allow-nonstandard", "--json-output", "-t", "10"]
        + ["--state-dir", str(tmp_path / "state"), "--pause-flag-dir", str(tmp_path / "flags"), "-o", str(out)]
        + list(extra)
    )


def _finished(grid, success=True, problematic_slots=()):
    return FillResult(
        success=success,
        grid=grid,
        time_elapsed=0.1,
        slots_filled=6 if success else 2,
        total_slots=6,
        problematic_slots=list(problematic_slots),
        iterations=1,
    )


def test_fill_resume_refuses_a_result_that_changed_a_locked_letter(tmp_path, monkeypatch):
    """The locked-letter postcondition covers `--resume`, from the
    state's own locks: the engine changes the locked X, so the run exits 1 with the message and writes no `-o`.

    Mutant it catches: `input_letters = {}` on the resume branch of `fill`."""
    from cli.src.fill.locked_letters import POSTCONDITION_MESSAGE

    def changed(grid):
        out = grid.clone()
        out.locked_cells = set()
        out.set_letter(0, 0, "D")
        return _finished(out)

    _stub_repair_engine(monkeypatch, changed)
    state_file, _ = _locked_state(tmp_path, [[0, 0], [0, 1], [0, 2]])
    out = tmp_path / "out.json"

    result = CliRunner().invoke(cli, _fill_resume_args(tmp_path, state_file, out))

    assert result.exit_code == 1, (result.output, result.exception)
    assert json.loads(result.output.strip().splitlines()[-1])["error"] == POSTCONDITION_MESSAGE
    assert not out.exists()


XQZ = [[0, 0], [0, 1], [0, 2]]


@pytest.mark.parametrize(
    "rows, locked, reason, expected",
    [
        pytest.param(LOCK_ROWS, XQZ, "invalid_word", XQZ, id="whole-word-locked"),
        pytest.param(LOCK_ROWS, [[0, 1]], "invalid_word", [[0, 1]], id="one-letter-locked"),
        pytest.param(LOCK_ROWS, None, "invalid_word", [], id="state-saved-without-locks"),
        pytest.param([list("XQ."), list("..."), list("...")], [[0, 0], [0, 1]], "unfilled", [], id="open-slot"),
    ],
)
def test_fill_resume_marks_the_locked_letters_of_an_invalid_entry(tmp_path, monkeypatch, rows, locked, reason, expected):
    """Spec 0.2.32 section 2.1: a resumed run lists in `stuck_cells` the locked letters, and only those, of
    an entry repair reports as `invalid_word`, as a fresh run does. An open slot no word fits lists nothing:
    a resume builds no word index, and that check needs one."""

    def unfinished(grid):
        entry = {"slot": (0, 0, "across"), "pattern": "".join(rows[0]).replace(".", "?"), "reason": reason}
        return _finished(grid, success=False, problematic_slots=[entry])

    _stub_repair_engine(monkeypatch, unfinished)
    state_file, _ = _locked_state(tmp_path, locked, rows=rows)

    result = CliRunner().invoke(cli, _fill_resume_args(tmp_path, state_file, tmp_path / "out.json"))

    assert result.exit_code == 0, (result.output, result.exception)
    payload = json.loads(result.output.strip().splitlines()[-1])
    assert payload["success"] is False
    assert payload["stuck_cells"] == expected


@pytest.mark.parametrize(
    "state_locked, file_locked, flag, expected",
    [
        pytest.param([[0, 0], [0, 1], [0, 2]], [[2, 0]], "--no-lock-filled", {(0, 0), (0, 1), (0, 2)}, id="no-lock-filled"),
        pytest.param([], None, "--lock-filled", set(), id="lock-filled-file-without-key"),
        pytest.param([], [[2, 0]], "--lock-filled", set(), id="lock-filled-file-with-other-key"),
    ],
)
def test_the_state_decides_the_locks_not_the_command_line(tmp_path, monkeypatch, state_locked, file_locked, flag, expected):
    """With `--resume`, neither `--lock-filled/--no-lock-filled` nor the grid file's own `"locked"`
    key has any effect: the engine's grid carries exactly the state's lock set.

    Mutant it catches: calling `apply_lock_mode(grid, <the grid file's data>, lock_filled)` on the
    resume branch after the state's grid is built. Only the first and second cases catch that mutant (a
    file `"locked"` key under `--lock-filled` leaves the set as it was); the third pins the other
    reading, locks taken from the file's key."""
    seen = _stub_repair_engine(monkeypatch, lambda grid: _finished(grid))
    state_file, _ = _locked_state(tmp_path, state_locked)
    file_data = {"size": 3, "grid": [list("XQZ"), list("..."), list("A..")]}
    if file_locked is not None:
        file_data["locked"] = file_locked
    grid_file = tmp_path / "file.json"
    grid_file.write_text(json.dumps(file_data))

    result = CliRunner().invoke(cli, _fill_resume_args(tmp_path, state_file, tmp_path / "out.json", flag, grid_file=grid_file))

    assert result.exit_code == 0, (result.output, result.exception)
    assert seen["locked"] == expected


# --- `fill --resume` of a grid that is already full ----------------------------------------


def _full_state(tmp_path, rows, algorithm, locked=(), words="CAT\nDOG\nPIG\n"):
    wordlist = tmp_path / "w.txt"
    wordlist.write_text(words)
    full = [list(r) + ["#", "#"] for r in (rows[0], "###", rows[1], "###", rows[2])]
    grid = Grid.from_dict({"size": 5, "grid": full, "locked": [list(c) for c in locked]}, strict_size=False)
    state = _degenerate(grid)
    state.grid_dict = grid.to_dict(include_locks=True)
    return StateManager(storage_dir=tmp_path / "in").save_csp_state(
        task_id="full", csp_state=state, metadata={"algorithm": algorithm, "wordlists": [str(wordlist)]}
    )


def _resume_full(tmp_path, state_file, *extra):
    out = tmp_path / "out.json"
    args = _fill_resume_args(tmp_path, state_file, out, "--min-score", "1", *extra)
    result = CliRunner().invoke(cli, args)
    assert result.exit_code == 0, (result.output, result.exception)
    payload = json.loads(result.output.strip().splitlines()[-1])
    assert json.loads(out.read_text())["grid"] == payload["grid"]
    return payload, ["".join(payload["grid"][r][:3]) for r in (0, 2, 4)]


@pytest.mark.parametrize("algorithm", ["repair", "hybrid"])
@pytest.mark.parametrize("first", ["CAT", "XQZ"], ids=["repeat", "non-word"])
def test_resuming_a_full_grid_goes_on_repairing_it(tmp_path, algorithm, first):
    state_file = _full_state(tmp_path, [first, "CAT", "DOG"], algorithm)
    extra = ["-t", "30"] if algorithm == "hybrid" else []

    payload, words = _resume_full(tmp_path, state_file, *extra)

    assert payload["success"] is True
    assert sorted(words) == ["CAT", "DOG", "PIG"]


@pytest.mark.parametrize("algorithm", ["beam", "trie", "regex"])
@pytest.mark.parametrize("first", ["CAT", "XQZ"], ids=["repeat", "non-word"])
def test_resuming_a_full_grid_under_an_engine_that_cannot_repair_reports_the_problem(tmp_path, algorithm, first):
    state_file = _full_state(tmp_path, [first, "CAT", "DOG"], algorithm)

    payload, words = _resume_full(tmp_path, state_file)

    assert payload["success"] is False
    assert payload["all_slots_filled"] is True
    assert payload["problematic_slots_count"] == (2 if first == "CAT" else 1)
    assert words == [first, "CAT", "DOG"]


@pytest.mark.parametrize("algorithm", ["repair", "beam", "trie"])
def test_resuming_a_full_grid_accepts_what_the_user_typed(tmp_path, algorithm):
    """The same word typed twice, and a typed word in no list, are the user's: nothing to repair."""
    typed = [(r, c) for r in (0, 2, 4) for c in range(3)]
    for rows in (["CAT", "CAT", "DOG"], ["XQZ", "CAT", "DOG"]):
        payload, words = _resume_full(tmp_path, _full_state(tmp_path, rows, algorithm, locked=typed))

        assert payload["success"] is True
        assert payload["message"] == "Grid was already completely filled"
        assert words == rows


def test_resuming_a_full_grid_marks_the_typed_letters_of_a_problem_red(tmp_path):
    state_file = _full_state(tmp_path, ["CAT", "CAT", "DOG"], "beam", locked=[(2, 1)])

    payload, _ = _resume_full(tmp_path, state_file)

    assert payload["stuck_cells"] == [[2, 1]]
