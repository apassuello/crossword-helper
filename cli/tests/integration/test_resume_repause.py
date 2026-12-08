"""
Re-pausing a resumed fill through the `resume` command (#28, #124).

Each test hand-writes the degenerate CSP envelope a paused repair/beam/hybrid
`fill` produces (the CLI's DD6 save), runs `crossword resume` on it as a real
subprocess, requests a pause once the run is registered, and asserts the paused
protocol AND that a resumable state landed in --state-dir.

Before the fix: repair was built without a pause_controller on this path, so
the pause never fired (#28); beam and hybrid did pause, but `_execute_resume`
had no save for engines that do not persist their own state, so the run
reported paused and left nothing to resume (#124).
"""

import gzip
import json
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

import pytest

from cli.src.core.grid import Grid
from cli.src.fill.state_manager import CSPState, StateManager

REPO_ROOT = Path(__file__).resolve().parents[3]
WORDLIST = REPO_ROOT / "data" / "wordlists" / "comprehensive.txt"


def _grid_for(algorithm: str, size: int = 15) -> Grid:
    """Same shapes as test_fill_pause_resume._write_pause_grid: 7x7 open blocks
    for beam/hybrid, which they search long enough to pause, a fully open grid
    for repair."""
    if algorithm in ("beam", "hybrid"):
        rows = [["#" if (r % 8 == 7 or c % 8 == 7) else "." for c in range(size)] for r in range(size)]
    else:
        rows = [["." for _ in range(size)] for _ in range(size)]
    return Grid.from_dict({"size": size, "grid": rows}, strict_size=False)


def _write_degenerate_state(state_dir: Path, task_id: str, algorithm: str) -> Path:
    grid = _grid_for(algorithm)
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
        timestamp=datetime.now().isoformat(),
    )
    metadata = {
        "algorithm": algorithm,
        "slots_filled": 0,
        "total_slots": len(grid.get_word_slots()),
        "grid_size": [grid.size, grid.size],
        "wordlists": [str(WORDLIST)],
        "min_score": 30,
        "timeout": 120,
    }
    return StateManager(storage_dir=state_dir).save_csp_state(task_id=task_id, csp_state=state, metadata=metadata)


def _wait_for(path: Path, timeout: float = 20.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        if path.exists():
            return
        time.sleep(0.05)
    raise AssertionError(f"{path} never appeared")


@pytest.mark.slow
@pytest.mark.parametrize("algorithm", ["repair", "beam", "hybrid"])
def test_resumed_fill_can_be_paused_again_and_saves_state(tmp_path, algorithm):
    task_id = f"repause-{algorithm}"
    state_dir = tmp_path / "state"
    flags_dir = tmp_path / "flags"
    flags_dir.mkdir()
    state_file = _write_degenerate_state(state_dir, task_id, algorithm)
    # Move the input aside so the assertion below can only be satisfied by a
    # state the resumed run wrote, not by the one this test planted.
    planted = tmp_path / "planted.json.gz"
    state_file.rename(planted)

    proc = subprocess.Popen(
        [
            sys.executable,
            "-m",
            "cli.src.cli",
            "resume",
            str(planted),
            "-t",
            "120",
            "--json-output",
            "--state-dir",
            str(state_dir),
            "--pause-flag-dir",
            str(flags_dir),
            "-o",
            str(tmp_path / "out.json"),
        ],
        cwd=str(REPO_ROOT),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    # resume runs clear_pause() then mark_running() on the same controller, so
    # once the marker exists a flag touched now cannot be wiped as stale.
    _wait_for(flags_dir / f"crossword_running_{task_id}.pid")
    if algorithm != "repair":
        time.sleep(2)  # let beam get into its main loop
    (flags_dir / f"crossword_pause_{task_id}.flag").touch()
    stdout, stderr = proc.communicate(timeout=120)

    assert proc.returncode == 0, stderr[-1500:]
    out = json.loads(stdout.strip().splitlines()[-1])
    assert out["paused"] is True, (out, stderr[-1500:])

    saved = state_dir / f"{task_id}.json.gz"
    assert saved.exists(), f"resumed {algorithm} run paused but saved no state in {state_dir}"
    assert out.get("state_path") == str(saved)
    with gzip.open(saved, "rt", encoding="utf-8") as f:
        env = json.load(f)
    assert env["metadata"]["algorithm"] == algorithm
    assert env["metadata"]["wordlists"] == [str(WORDLIST)]

    # Flag lifecycle (#21.2): consumed once the state was durably written.
    assert not (flags_dir / f"crossword_pause_{task_id}.flag").exists()
    assert not (flags_dir / f"crossword_running_{task_id}.pid").exists()


@pytest.mark.parametrize("json_flag", [True, False])
def test_fill_resume_of_a_full_grid_writes_the_output_file(tmp_path, json_flag):
    """#124 second half: `fill --resume` on an already-full grid took the
    nothing-to-fill early return before any output write, so -o never existed."""
    rows = [list("CAT"), list("ARE"), list("TEN")]
    grid = Grid.from_dict({"size": 3, "grid": rows}, strict_size=False)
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
        timestamp=datetime.now().isoformat(),
    )
    state_file = StateManager(storage_dir=tmp_path / "state").save_csp_state(
        task_id="full", csp_state=state, metadata={"algorithm": "repair", "wordlists": [str(WORDLIST)]}
    )
    out = tmp_path / "out.json"
    proc = subprocess.run(
        [sys.executable, "-m", "cli.src.cli", "fill", "--resume", str(state_file), "-o", str(out), "--allow-nonstandard"]
        + (["--json-output"] if json_flag else []),
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        timeout=120,
    )
    assert proc.returncode == 0, proc.stderr[-1500:]
    assert out.exists(), "full-grid resume wrote no -o file"
    assert json.loads(out.read_text())["grid"] == rows
