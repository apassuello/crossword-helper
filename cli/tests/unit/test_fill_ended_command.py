"""
``crossword fill`` says why a run ended: the ``ended`` key of ``--json-output``, and the ``Ended: `` line of the
human output of an unfilled run. The solvers' own endings are in ``test_fill_ended_solvers.py``, whose grids,
word lists and clock are used here.
"""

import json

import pytest
from click.testing import CliRunner

from cli.src.cli import _save_degenerate_pause_state, cli
from cli.src.core.grid import Grid
from cli.src.fill import iterative_repair
from cli.src.fill.autofill import FillResult
from cli.src.fill.state_manager import StateManager
from cli.tests.unit.test_fill_ended_solvers import (
    DEAD_WORDS,
    ELL,
    PAST_THE_100,
    TWIN_WORDS,
    TWINS,
    Clock,
    rows_of,
    saved_search,
)

FILLABLE_WORDS = [("CAT", 50), ("CODS", 50)]


def write_grid(tmp_path, rows):
    path = tmp_path / "grid.json"
    path.write_text(json.dumps({"size": len(rows), "grid": [list(row) for row in rows]}))
    return str(path)


def write_words(tmp_path, words):
    path = tmp_path / "words.txt"
    path.write_text("".join(f"{word};{score}\n" for word, score in words))
    return str(path)


def fill(tmp_path, rows, words, *extra, algorithm="trie", json_output=True):
    args = ["fill", write_grid(tmp_path, rows), "-w", write_words(tmp_path, words)]
    args += ["-a", algorithm, "-t", "30", "--min-score", "30", "-o", str(tmp_path / "out.json"), *extra]
    if json_output:
        args.append("--json-output")
    return CliRunner().invoke(cli, args)


def payload_of(result, exit_code=0):
    assert result.exit_code == exit_code, (result.output, result.exception)
    return json.loads(result.stdout.strip().splitlines()[-1])


def ended_lines(result):
    assert result.exit_code == 0, (result.output, result.exception)
    return [line for line in result.stdout.splitlines() if line.startswith("Ended: ")]


# --- Real engines ------------------------------------------------------------


@pytest.mark.parametrize(
    "algorithm, extra", [("trie", ()), ("regex", ()), ("trie", ("--attempts", "3")), ("trie", ("--adaptive",))]
)
def test_classic_dead_entry_is_no_fill(tmp_path, algorithm, extra):
    payload = payload_of(fill(tmp_path, ELL, DEAD_WORDS, *extra, algorithm=algorithm))

    assert payload["success"] is False
    assert payload.get("ended") == "no_fill"


def test_check_fill_refutes_the_grid_fill_calls_no_fill(tmp_path):
    payload = payload_of(fill(tmp_path, ELL, DEAD_WORDS))
    check = CliRunner().invoke(
        cli,
        ["check-fill", str(tmp_path / "grid.json"), "-w", str(tmp_path / "words.txt"), "--min-score", "30"]
        + ["--index-dir", str(tmp_path / "index")],
    )

    assert payload.get("ended") == "no_fill"
    assert payload_of(check)["refuted"] is True


def test_a_kept_unlocked_letter_that_leaves_an_entry_without_a_word_is_no_fill(tmp_path):
    """The proof is about the grid as it stands, its unlocked letters included: without the Z it would fill."""
    grid = tmp_path / "grid.json"
    rows = [list(row) for row in ELL]
    rows[0][0] = "Z"
    grid.write_text(json.dumps({"size": len(rows), "grid": rows, "locked": []}))
    words = write_words(tmp_path, FILLABLE_WORDS)

    run = CliRunner().invoke(
        cli,
        ["fill", str(grid), "-w", words, "-a", "trie", "-t", "30", "--min-score", "30", "--lock-filled"]
        + ["-o", str(tmp_path / "out.json"), "--json-output"],
    )
    check = CliRunner().invoke(
        cli, ["check-fill", str(grid), "-w", words, "--min-score", "30", "--index-dir", str(tmp_path / "index")]
    )

    payload = payload_of(run)
    assert (payload["blocked"], payload["success"]) == (False, False)
    assert payload.get("ended") == "no_fill"
    assert payload_of(check)["refuted"] is True


@pytest.mark.parametrize(
    "algorithm, rows, words",
    [("trie", TWINS, TWIN_WORDS), ("trie", ELL, PAST_THE_100), ("beam", ELL, DEAD_WORDS)],
    ids=["classic-search-empty", "classic-past-the-100", "beam-dead-entry"],
)
def test_a_run_that_proves_nothing_is_gave_up(tmp_path, monkeypatch, algorithm, rows, words):
    Clock(monkeypatch)

    payload = payload_of(fill(tmp_path, rows, words, algorithm=algorithm))

    assert payload["success"] is False
    assert payload.get("ended") == "gave_up"


@pytest.mark.parametrize("algorithm", ["repair", "hybrid"])
def test_repair_and_hybrid_never_print_no_fill(tmp_path, monkeypatch, algorithm):
    Clock(monkeypatch, tick=0.01)

    payload = payload_of(fill(tmp_path, ELL, DEAD_WORDS, algorithm=algorithm))

    assert payload["success"] is False
    assert payload.get("ended") in ("timed_out", "gave_up")


def test_a_filled_grid_is_filled(tmp_path):
    payload = payload_of(fill(tmp_path, ELL, FILLABLE_WORDS))

    assert payload["success"] is True
    assert payload.get("ended") == "filled"


def test_a_grid_that_was_already_full_is_filled(tmp_path):
    payload = payload_of(fill(tmp_path, rows_of("CAT", "O", "D", "S"), FILLABLE_WORDS))

    assert payload["success"] is True
    assert payload.get("ended") == "filled"


def test_guard_blocked_output_has_no_ended(tmp_path):
    payload = payload_of(fill(tmp_path, ELL, [("CAT", 50)]), exit_code=3)

    assert payload["blocked"] is True
    assert "ended" not in payload


def test_a_resumed_fill_prints_its_ending(tmp_path):
    state_path = StateManager(storage_dir=tmp_path / "states").save_csp_state(
        task_id="dead", csp_state=saved_search(ELL, DEAD_WORDS), metadata={}, compress=True
    )

    result = CliRunner().invoke(
        cli,
        ["fill", "--resume", str(state_path), "-w", write_words(tmp_path, DEAD_WORDS), "-a", "trie"]
        + ["-t", "30", "--min-score", "30", "-o", str(tmp_path / "out.json"), "--json-output"],
    )

    payload = payload_of(result)
    assert payload["success"] is False
    assert payload.get("ended") == "gave_up"


# --- What the command makes of the solver's result ----------------------------


def stub_repair(monkeypatch, ending=None, *, paused=False, returns_none=False, cleanup_success=None, fill_all=False):
    """
    A repair solver whose result, never a success, carries ``ending``; its cleanup returns a new result without
    one. With ``fill_all`` it first puts an X in every square of every entry.
    """

    def result_for(grid, won, was_paused=False):
        total = len(grid.get_word_slots())
        return FillResult(
            success=won,
            grid=grid,
            time_elapsed=0.1,
            slots_filled=total - len(grid.get_empty_slots()),
            total_slots=total,
            problematic_slots=[],
            iterations=1,
            paused=was_paused,
        )

    class Repair:
        def __init__(self, grid, *args, **kwargs):
            self.grid = grid

        def fill(self, timeout=None):
            if returns_none:
                return None
            if fill_all:
                for slot in self.grid.get_word_slots():
                    self.grid.place_word("X" * slot["length"], slot["row"], slot["col"], slot["direction"])
            result = result_for(self.grid, False, paused)
            result.ended = ending
            return result

        def cleanup_grid(self):
            return result_for(self.grid, bool(cleanup_success))

    monkeypatch.setattr(iterative_repair, "IterativeRepair", Repair)


@pytest.mark.parametrize("ending", ["no_fill", "timed_out", "gave_up"])
def test_the_result_s_ending_is_printed(tmp_path, monkeypatch, ending):
    stub_repair(monkeypatch, ending)

    payload = payload_of(fill(tmp_path, ELL, DEAD_WORDS, algorithm="repair"))

    assert payload.get("ended") == ending


@pytest.mark.parametrize("fill_all", [False, True], ids=["partial", "full-with-bad-entries"])
def test_a_result_without_an_ending_is_gave_up(tmp_path, monkeypatch, fill_all):
    stub_repair(monkeypatch, None, fill_all=fill_all)

    payload = payload_of(fill(tmp_path, ELL, DEAD_WORDS, algorithm="repair"))

    assert (payload["success"], payload["all_slots_filled"]) == (False, fill_all)
    assert payload.get("ended") == "gave_up"


@pytest.mark.parametrize("ending", ["timed_out", "no_fill"])
def test_the_cleanup_pass_keeps_the_ending(tmp_path, monkeypatch, ending):
    stub_repair(monkeypatch, ending, cleanup_success=False)

    payload = payload_of(fill(tmp_path, ELL, DEAD_WORDS, "--cleanup", algorithm="repair"))

    assert payload.get("ended") == ending


def test_a_grid_the_cleanup_pass_leaves_filled_is_filled(tmp_path, monkeypatch):
    stub_repair(monkeypatch, "gave_up", cleanup_success=True)

    payload = payload_of(fill(tmp_path, ELL, DEAD_WORDS, "--cleanup", algorithm="repair"))

    assert payload["success"] is True
    assert payload.get("ended") == "filled"


def task_args(tmp_path):
    return ["--task-id", "t1", "--state-dir", str(tmp_path / "states"), "--pause-flag-dir", str(tmp_path / "flags")]


@pytest.mark.parametrize("returns_none", [False, True], ids=["paused-result", "paused-before-any-work"])
def test_a_paused_task_is_paused(tmp_path, monkeypatch, returns_none):
    stub_repair(monkeypatch, "gave_up", paused=True, returns_none=returns_none)

    payload = payload_of(fill(tmp_path, ELL, DEAD_WORDS, *task_args(tmp_path), algorithm="repair"))

    assert payload["paused"] is True
    assert payload.get("ended") == "paused"


def test_a_paused_result_without_a_task_is_paused(tmp_path, monkeypatch):
    stub_repair(monkeypatch, "gave_up", paused=True)

    payload = payload_of(fill(tmp_path, ELL, DEAD_WORDS, algorithm="repair"))

    assert payload["paused"] is True
    assert "iterations" in payload  # set-up: the ordinary output, not the task's paused one
    assert payload.get("ended") == "paused"


# --- Human output ------------------------------------------------------------


def says_timed_out(line):
    return "time limit" in line and "ran out" in line


def says_gave_up(line):
    return "before" in line and "time limit" in line


def says_no_fill(line):
    return "no fill exists" in line


SAYS = {"timed_out": says_timed_out, "gave_up": says_gave_up, "no_fill": says_no_fill}


@pytest.mark.parametrize("ending", list(SAYS))
def test_an_unfilled_run_has_one_ended_line(tmp_path, monkeypatch, ending):
    stub_repair(monkeypatch, ending)

    lines = ended_lines(fill(tmp_path, ELL, DEAD_WORDS, algorithm="repair", json_output=False))

    assert len(lines) == 1, lines
    assert [name for name, says in SAYS.items() if says(lines[0].lower())] == [ending], lines[0]


def test_the_human_output_of_a_dead_entry_says_no_fill_exists(tmp_path):
    lines = ended_lines(fill(tmp_path, ELL, DEAD_WORDS, json_output=False))

    assert len(lines) == 1, lines
    assert says_no_fill(lines[0].lower()), lines[0]


def test_guard_a_filled_run_has_no_ended_line(tmp_path):
    assert ended_lines(fill(tmp_path, ELL, FILLABLE_WORDS, json_output=False)) == []


# --- A resume that starts over from the grid a paused run left -----------------

# ELL fills with DOG and DOGS. A repair, beam or hybrid run paused after placing CAT has left no word for column 0.
TRAP_WORDS = [("CAT", 50), ("DOG", 50), ("DOGS", 50)]
CAT_PLACED = rows_of("CAT", ".", ".", ".")

RESUMES = [("trie", ()), ("regex", ()), ("trie", ("--attempts", "3")), ("trie", ("--adaptive",))]


def resume_from_cat_placed(tmp_path, algorithm, *extra, json_output=True):
    """``fill --resume`` of the state repair saves on a pause, CAT placed by the run and unlocked."""
    start = payload_of(fill(tmp_path, ELL, TRAP_WORDS))
    assert start["success"] is True  # set-up: the grid the user started from fills
    paused_grid = Grid.from_dict({"size": 11, "grid": [list(row) for row in CAT_PLACED], "locked": []})
    words = write_words(tmp_path, TRAP_WORDS)
    state_path = _save_degenerate_pause_state(
        StateManager(storage_dir=tmp_path / "states"),
        "paused",
        paused_grid,
        algorithm="repair",
        slots_filled=1,
        total_slots=2,
        wordlists=[words],
        min_score=30,
        timeout=30,
        clues_carry={},
    )
    args = ["fill", "--resume", str(state_path), "-w", words, "-a", algorithm, "-t", "30", "--min-score", "30"]
    args += ["-o", str(tmp_path / "resumed.json"), *extra]
    if json_output:
        args.append("--json-output")
    return CliRunner().invoke(cli, args)


@pytest.mark.parametrize("algorithm, extra", RESUMES)
def test_a_resume_that_starts_over_is_gave_up_never_no_fill(tmp_path, algorithm, extra):
    payload = payload_of(resume_from_cat_placed(tmp_path, algorithm, *extra))

    assert payload["success"] is False
    assert [row[0] for row in payload["grid"][:4]] == ["C", ".", ".", "."]  # set-up: CAT stayed, column 0 is open
    assert payload.get("ended") == "gave_up"


@pytest.mark.parametrize("algorithm, extra", RESUMES)
def test_the_human_output_of_a_resume_that_starts_over_says_it_stopped_by_itself(tmp_path, algorithm, extra):
    lines = ended_lines(resume_from_cat_placed(tmp_path, algorithm, *extra, json_output=False))

    assert len(lines) == 1, lines
    assert [name for name, says in SAYS.items() if says(lines[0].lower())] == ["gave_up"], lines[0]


def test_guard_a_fresh_fill_of_the_grid_with_cat_placed_is_no_fill(tmp_path):
    grid = tmp_path / "placed.json"
    grid.write_text(json.dumps({"size": 11, "grid": [list(row) for row in CAT_PLACED], "locked": []}))

    result = CliRunner().invoke(
        cli,
        ["fill", str(grid), "-w", write_words(tmp_path, TRAP_WORDS), "-a", "trie", "-t", "30", "--min-score", "30"]
        + ["-o", str(tmp_path / "out.json"), "--json-output"],
    )

    assert payload_of(result).get("ended") == "no_fill"
