"""
A cell locked in the original run stays locked after a resume (real subprocess).

A paused state used to store the grid without its lock set: `_save_degenerate_pause_state`
(repair, beam, hybrid) and `StateManager.capture_csp_state` (trie, regex) both call
`grid.to_dict()`. On resume every letter then looked like the solver's own, so repair swapped
a typed word that is in no word list, or one copy of a word typed twice.

The lock set travels inside the state's `grid_dict` as the existing `"locked"` key. Each test
runs the real CLI as a subprocess and reads the state file it wrote.

The grid: 9x9, each word alone on its row so no slot crosses another. `XQZ` is typed and
locked; the two `LAMB` rows are unlocked and are a conflict repair cannot remove, so its loop
spins until it is paused; row 6 stays open because `HORSE` scores below the floor.
"""

import gzip
import json
import subprocess
import sys
import time
from pathlib import Path

import pytest

from cli.src.core.grid import Grid
from cli.src.fill.state_manager import StateManager

REPO_ROOT = Path(__file__).resolve().parents[3]
WORDLIST = REPO_ROOT / "data" / "wordlists" / "comprehensive.txt"

SPIN_WORDS = "CAT;50\nDOG;50\nPIG;50\nLAMB;50\nHORSE;5\n"
XQZ_CELLS = [[0, 0], [0, 1], [0, 2]]


def _row(word: str, size: int = 9) -> list:
    return list(word) + ["#"] * (size - len(word))


def spin_rows() -> list:
    """XQZ, LAMB, LAMB typed; row 6 and row 8 open; every other cell black."""
    blank = ["#"] * 9
    return [
        _row("XQZ"),
        blank[:],
        _row("LAMB"),
        blank[:],
        _row("LAMB"),
        blank[:],
        _row("....."),
        blank[:],
        _row("..."),
    ]


def finishable_rows() -> list:
    """XQZ typed, an open 3-cell row 2 and an open 4-cell row 4: repair finishes at once on SPIN_WORDS,
    so a guard run that only needs a resumed fill to end does not spin for its whole timeout."""
    blank = ["#"] * 9
    return [_row("XQZ"), blank[:], _row("..."), blank[:], _row("...."), blank[:], blank[:], blank[:], blank[:]]


def write_spin_grid(path: Path, locked=None, rows=None) -> Path:
    data = {"size": 9, "grid": rows or spin_rows()}
    data["locked"] = XQZ_CELLS if locked is None else locked
    path.write_text(json.dumps(data))
    return path


def write_spin_words(path: Path) -> Path:
    path.write_text(SPIN_WORDS)
    return path


def _wait_for(path: Path, timeout: float = 30.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        if path.exists():
            return
        time.sleep(0.05)
    raise AssertionError(f"{path} never appeared")


def read_state(path: Path) -> dict:
    with gzip.open(path, "rt", encoding="utf-8") as f:
        return json.load(f)


def state_grid_dict(path: Path) -> dict:
    return read_state(path)["state_data"]["grid_dict"]


def row_text(rows, index: int) -> str:
    return "".join(rows[index])


def run_paused(args, task_id: str, flags_dir: Path, settle: float = 3.0, marker: str = "running", marker_timeout=30.0):
    """Start a CLI run, wait for its `marker` (`running`: the pid file; `searching`: the flag a
    classic CSP run writes once its setup is done) plus `settle` seconds, touch the pause flag, and
    return (returncode, parsed last stdout line, stderr)."""
    flags_dir.mkdir(parents=True, exist_ok=True)
    proc = subprocess.Popen(
        [sys.executable, "-m", "cli.src.cli", *args],
        cwd=str(REPO_ROOT),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    name = f"crossword_running_{task_id}.pid" if marker == "running" else f"crossword_searching_{task_id}.flag"
    _wait_for(flags_dir / name, marker_timeout)
    time.sleep(settle)
    (flags_dir / f"crossword_pause_{task_id}.flag").touch()
    stdout, stderr = proc.communicate(timeout=120)
    return proc.returncode, json.loads(stdout.strip().splitlines()[-1]), stderr


def run_to_end(args, timeout: float = 180):
    proc = subprocess.run(
        [sys.executable, "-m", "cli.src.cli", *args],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        timeout=timeout,
    )
    out = json.loads(proc.stdout.strip().splitlines()[-1]) if proc.stdout.strip() else None
    return proc.returncode, out, proc.stderr


def fill_args(grid_file: Path, words: Path, task_id: str, state_dir: Path, flags_dir: Path, out: Path, *extra):
    return [
        "fill",
        str(grid_file),
        "-w",
        str(words),
        "--min-score",
        "10",
        "-t",
        "40",
        "-a",
        "repair",
        "--allow-nonstandard",
        "--json-output",
        "--task-id",
        task_id,
        "--state-dir",
        str(state_dir),
        "--pause-flag-dir",
        str(flags_dir),
        "-o",
        str(out),
        *extra,
    ]


def assert_paused(code, out, stderr):
    assert code == 0, stderr[-1500:]
    assert out["paused"] is True, (out, stderr[-1500:])


def _degenerate_state(tmp_path: Path, task_id: str, grid: Grid, words: Path, algorithm: str = "repair") -> Path:
    """The state `_save_degenerate_pause_state` writes for `grid`, through the CLI's own function."""
    from cli.src.cli import _save_degenerate_pause_state

    return _save_degenerate_pause_state(
        StateManager(storage_dir=tmp_path / "state"),
        task_id,
        grid,
        algorithm=algorithm,
        slots_filled=0,
        total_slots=len(grid.get_word_slots()),
        wordlists=[str(words)],
        min_score=10,
        timeout=40,
        clues_carry={},
    )


def _grid_with_xqz(locked: bool, rows=None) -> Grid:
    grid = Grid.from_dict({"size": 9, "grid": rows or spin_rows()}, strict_size=False)
    grid.locked_cells = {(0, 0), (0, 1), (0, 2)} if locked else set()
    return grid


# --- two pauses, two resumes ----------------------------------------------------------


def test_xqz_stays_locked_through_pause_resume_pause_resume(tmp_path):
    """Fill -> pause -> `fill --resume` (pause) -> `resume` (finish).

    After each stage XQZ is still on row 0; both paused states list exactly the three XQZ
    cells (not the LAMB or row 8 letters). The final `-o` file carries no locks."""
    words = write_spin_words(tmp_path / "words.txt")
    grid_file = write_spin_grid(tmp_path / "grid.json")
    state_dir, flags_dir = tmp_path / "state", tmp_path / "flags"
    state_file = state_dir / "t1.json.gz"

    # Stage 1: the original run.
    code, out, err = run_paused(
        fill_args(grid_file, words, "t1", state_dir, flags_dir, tmp_path / "out1.json"), "t1", flags_dir
    )
    assert_paused(code, out, err)
    grid_dict = state_grid_dict(state_file)
    assert row_text(grid_dict["grid"], 0)[:3] == "XQZ"
    assert grid_dict.get("locked") == XQZ_CELLS

    # Stage 2: `fill --resume`, paused again.
    resume_args = [
        "fill",
        "--resume",
        str(state_file),
        "-w",
        str(words),
        "--min-score",
        "10",
        "-t",
        "40",
        "--allow-nonstandard",
        "--json-output",
        "--state-dir",
        str(state_dir),
        "--pause-flag-dir",
        str(flags_dir),
        "-o",
        str(tmp_path / "out2.json"),
    ]
    code, out, err = run_paused(resume_args, "t1", flags_dir)
    assert_paused(code, out, err)
    grid_dict = state_grid_dict(state_file)
    assert row_text(grid_dict["grid"], 0)[:3] == "XQZ"
    assert grid_dict.get("locked") == XQZ_CELLS

    # Stage 3: the `resume` command, left to finish at repair's own 10 s floor.
    final_out = tmp_path / "final.json"
    code, out, err = run_to_end(
        [
            "resume",
            str(state_file),
            "--json-output",
            "--min-score",
            "10",
            "-t",
            "10",
            "-w",
            str(words),
            "--state-dir",
            str(state_dir),
            "--pause-flag-dir",
            str(flags_dir),
            "-o",
            str(final_out),
        ]
    )
    assert out is not None, err[-1500:]
    assert out.get("paused") is not True, out
    written = json.loads(final_out.read_text())
    assert row_text(written["grid"], 0)[:3] == "XQZ"
    # The output file carries no locks.
    assert "locked" not in written


# --- --no-lock-filled -----------------------------------------------------------------


def test_no_lock_filled_run_records_an_empty_lock_set(tmp_path):
    """A `--no-lock-filled` run records `"locked": []`, not every letter."""
    words = write_spin_words(tmp_path / "words.txt")
    grid_file = write_spin_grid(tmp_path / "grid.json")
    state_dir, flags_dir = tmp_path / "state", tmp_path / "flags"

    code, out, err = run_paused(
        fill_args(grid_file, words, "t2a", state_dir, flags_dir, tmp_path / "out.json", "--no-lock-filled"),
        "t2a",
        flags_dir,
    )
    assert_paused(code, out, err)
    assert state_grid_dict(state_dir / "t2a.json.gz").get("locked") == []


def test_unlocked_xqz_is_still_swapped_after_resume(tmp_path):
    """Guard: A state written from a grid holding XQZ with an empty lock set, resumed, loses
    XQZ. The test above cannot show this: its first run swaps XQZ itself before the pause."""
    words = write_spin_words(tmp_path / "words.txt")
    state_file = _degenerate_state(tmp_path, "t2b", _grid_with_xqz(locked=False, rows=finishable_rows()), words)
    final_out = tmp_path / "final.json"
    code, out, err = run_to_end(
        [
            "resume",
            str(state_file),
            "--json-output",
            "--min-score",
            "10",
            "-t",
            "10",
            "-w",
            str(words),
            "--state-dir",
            str(tmp_path / "state"),
            "--pause-flag-dir",
            str(tmp_path / "flags"),
            "-o",
            str(final_out),
        ]
    )
    assert out is not None, err[-1500:]
    assert row_text(json.loads(final_out.read_text())["grid"], 0)[:3] != "XQZ"


# --- a state saved without locks ------------------------------------------------------


def test_state_without_a_locked_key_behaves_as_before(tmp_path):
    """Guard: Take a paused state, delete its `"locked"` key, resume: XQZ is swapped and
    the run exits 0. A state saved before the fix loads and behaves as it did."""
    words = write_spin_words(tmp_path / "words.txt")
    grid_file = write_spin_grid(tmp_path / "grid.json")
    state_dir, flags_dir = tmp_path / "state", tmp_path / "flags"
    code, out, err = run_paused(
        fill_args(grid_file, words, "t3", state_dir, flags_dir, tmp_path / "out.json"), "t3", flags_dir
    )
    assert_paused(code, out, err)

    state_file = state_dir / "t3.json.gz"
    env = read_state(state_file)
    env["state_data"]["grid_dict"].pop("locked", None)
    with gzip.open(state_file, "wt", encoding="utf-8") as f:
        json.dump(env, f)

    final_out = tmp_path / "final.json"
    code, out, err = run_to_end(
        [
            "resume",
            str(state_file),
            "--json-output",
            "--min-score",
            "10",
            "-t",
            "10",
            "-w",
            str(words),
            "--state-dir",
            str(state_dir),
            "--pause-flag-dir",
            str(flags_dir),
            "-o",
            str(final_out),
        ]
    )
    assert code == 0, err[-1500:]
    assert row_text(json.loads(final_out.read_text())["grid"], 0)[:3] != "XQZ"


# --- red cells and output files -------------------------------------------------------


def test_a_resume_that_finishes_cleanly_reports_no_red_cell_and_writes_no_locks(tmp_path):
    """Guard: a `fill --resume` that fills the grid reports `stuck_cells`, `off_list_cells` and
    `blocked_cells` as `[]`, and its `-o` file has no `"locked"` key."""
    words = write_spin_words(tmp_path / "words.txt")
    state_file = _degenerate_state(tmp_path, "t4", _grid_with_xqz(locked=True, rows=finishable_rows()), words)
    final_out = tmp_path / "final.json"
    code, out, err = run_to_end(
        [
            "fill",
            "--resume",
            str(state_file),
            "-w",
            str(words),
            "--min-score",
            "10",
            "-t",
            "10",
            "--allow-nonstandard",
            "--json-output",
            "--state-dir",
            str(tmp_path / "state"),
            "--pause-flag-dir",
            str(tmp_path / "flags"),
            "-o",
            str(final_out),
        ]
    )
    assert out is not None, err[-1500:]
    for key in ("stuck_cells", "off_list_cells", "blocked_cells"):
        assert out.get(key) == [], (key, out)
    assert "locked" not in json.loads(final_out.read_text())


# --- every other engine's saved list --------------------------------------------------

BLOCK_ALGORITHMS = ["beam", "hybrid"]
CSP_ALGORITHMS = ["trie", "regex"]


def _typed_pause_grid(path: Path, algorithm: str) -> tuple:
    """The block grids of test_fill_pause_resume._write_pause_grid with one word typed in row 0.

    Returns (path, the typed cells as [[row, col], ...])."""
    if algorithm in ("beam", "hybrid"):
        rows = [["#" if (r % 8 == 7 or c % 8 == 7) else "." for c in range(15)] for r in range(15)]
        word = "ACROBAT"
    else:
        rows = json.loads((REPO_ROOT / "data" / "grids" / "example_15x15.json").read_text())["grid"]
        word = "ABOUT"
    rows = [list(r) for r in rows]
    for c, ch in enumerate(word):
        rows[0][c] = ch
    path.write_text(json.dumps({"size": 15, "grid": rows}))
    return path, [[0, c] for c in range(len(word))]


@pytest.mark.slow
@pytest.mark.parametrize("algorithm", BLOCK_ALGORITHMS + CSP_ALGORITHMS)
def test_paused_state_lists_exactly_the_typed_cells(tmp_path, algorithm):
    """A real paused beam, hybrid, trie or regex run writes a state whose `"locked"` list is
    exactly the typed cells (the letters the solver placed are not listed)."""
    grid_file, typed = _typed_pause_grid(tmp_path / "grid.json", algorithm)
    state_dir, flags_dir = tmp_path / "state", tmp_path / "flags"
    task_id = f"t5{algorithm}"
    args = [
        "fill",
        str(grid_file),
        "-w",
        str(WORDLIST),
        "-a",
        algorithm,
        "-t",
        "120",
        "--json-output",
        "--task-id",
        task_id,
        "--state-dir",
        str(state_dir),
        "--pause-flag-dir",
        str(flags_dir),
        "-o",
        str(tmp_path / "out.json"),
    ]
    marker = "searching" if algorithm in CSP_ALGORITHMS else "running"
    code, out, err = run_paused(args, task_id, flags_dir, marker=marker, marker_timeout=90.0)
    assert_paused(code, out, err)
    assert state_grid_dict(state_dir / f"{task_id}.json.gz").get("locked") == typed


# --- theme entries --------------------------------------------------------------------


def test_theme_entry_cells_are_in_the_paused_lock_list(tmp_path):
    """A run with `--theme-entries` under repair also records the theme word's cells, which
    the solver locks itself."""
    words = write_spin_words(tmp_path / "words.txt")
    grid_file = write_spin_grid(tmp_path / "grid.json")
    theme_file = tmp_path / "theme.json"
    theme_file.write_text(json.dumps({"(8,0,across)": "PIG"}))
    state_dir, flags_dir = tmp_path / "state", tmp_path / "flags"
    args = fill_args(grid_file, words, "t6", state_dir, flags_dir, tmp_path / "out.json", "--theme-entries", str(theme_file))
    code, out, err = run_paused(args, "t6", flags_dir)
    assert_paused(code, out, err)
    locked = state_grid_dict(state_dir / "t6.json.gz").get("locked")
    assert locked == XQZ_CELLS + [[8, 0], [8, 1], [8, 2]]


# --- hybrid's repair phase ------------------------------------------------------------


@pytest.mark.slow
def test_hybrid_resume_keeps_a_locked_word_through_its_repair_phase(tmp_path):
    """A hybrid state written by `_save_degenerate_pause_state` with XQZ locked, resumed
    with `-t 30` on a grid whose beam phase cannot succeed, so the repair phase runs: XQZ is kept.

    Row 6 is six open cells and the word list has no six-letter word, so no beam can fill it. With
    the five-cell row of the other tests beam fills it with HORSE and repair never runs."""
    words = write_spin_words(tmp_path / "words.txt")
    rows = spin_rows()
    rows[6] = _row("......")
    state_file = _degenerate_state(tmp_path, "t7", _grid_with_xqz(locked=True, rows=rows), words, algorithm="hybrid")
    final_out = tmp_path / "final.json"
    code, out, err = run_to_end(
        [
            "resume",
            str(state_file),
            "--json-output",
            "--min-score",
            "10",
            "-t",
            "30",
            "-w",
            str(words),
            "--state-dir",
            str(tmp_path / "state"),
            "--pause-flag-dir",
            str(tmp_path / "flags"),
            "-o",
            str(final_out),
        ]
    )
    assert out is not None, err[-1500:]
    assert row_text(json.loads(final_out.read_text())["grid"], 0)[:3] == "XQZ"


# --- a run paused in repair's swap loop, on a full grid ------------------------------------


@pytest.mark.slow
def test_a_run_paused_on_a_full_grid_is_not_called_done_while_a_word_repeats(tmp_path):
    """Real pause: CAT stands in two slots and the list holds no other word to swap in, so repair is still
    trying when the pause lands and the grid is full. `fill --resume` used to answer "already completely
    filled", success true. With PIG added to the list, the same state is finished instead."""
    words = tmp_path / "words.txt"
    words.write_text("CAT;50\nDOG;50\n")
    blank = ["#"] * 9
    rows = [_row("CAT"), blank, _row("CAT"), blank, _row("..."), blank, blank, blank, blank]
    grid_file = write_spin_grid(tmp_path / "grid.json", locked=[[0, 0], [0, 1], [0, 2]], rows=rows)
    state_dir, flags_dir = tmp_path / "state", tmp_path / "flags"
    code, out, err = run_paused(
        fill_args(grid_file, words, "full", state_dir, flags_dir, tmp_path / "out.json"), "full", flags_dir
    )
    assert_paused(code, out, err)
    state_file = state_dir / "full.json.gz"
    assert not any("." in row for row in state_grid_dict(state_file)["grid"]), "the paused grid must be full"
    kept = state_file.read_bytes()

    def resume(name):
        state_file.write_bytes(kept)
        return run_to_end(
            ["fill", "--resume", str(state_file), "-w", str(words), "--min-score", "10", "-t", "10", "--json-output"]
            + ["--allow-nonstandard", "--state-dir", str(state_dir), "--pause-flag-dir", str(flags_dir)]
            + ["-o", str(tmp_path / name)]
        )

    code, out, err = resume("stuck.json")
    assert code == 0, err[-1500:]
    assert (out["success"], out["problematic_slots_count"]) == (False, 1)
    assert row_text(out["grid"], 0)[:3] == row_text(out["grid"], 2)[:3] == "CAT"

    words.write_text("CAT;50\nDOG;50\nPIG;50\n")
    code, out, err = resume("fixed.json")
    assert out["success"] is True, (out, err[-1500:])
    assert [row_text(out["grid"], r)[:3] for r in (0, 2, 4)] == ["CAT", "PIG", "DOG"]
