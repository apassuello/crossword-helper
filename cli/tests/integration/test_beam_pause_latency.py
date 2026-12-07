"""
Beam pause on a blank 15x15, where one iteration outlasts the run (#26).

This is the issue's own probe as a test. On a fully open grid one beam
iteration (LCV value ordering over 15-letter slots) runs for the whole
timeout, so a pause polled only between iterations is inert: the run ends at
its timeout with paused=False. The pause check is now threaded into slot
selection, expansion and value ordering as an interrupt predicate.
"""

import json
import subprocess
import sys
import time
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[3]
WORDLIST = REPO_ROOT / "data" / "wordlists" / "comprehensive.txt"


@pytest.mark.slow
@pytest.mark.parametrize("algorithm", ["beam", "hybrid"])
def test_pause_lands_inside_an_expensive_beam_iteration(tmp_path, algorithm):
    grid_file = tmp_path / "grid.json"
    grid_file.write_text(json.dumps({"size": 15, "grid": [["."] * 15 for _ in range(15)]}))
    flags_dir = tmp_path / "flags"
    state_dir = tmp_path / "state"
    task_id = f"t26-{algorithm}"
    timeout = 60

    proc = subprocess.Popen(
        [
            sys.executable,
            "-m",
            "cli.src.cli",
            "fill",
            str(grid_file),
            "-w",
            str(WORDLIST),
            "-a",
            algorithm,
            "-t",
            str(timeout),
            "--min-score",
            "10",
            "--json-output",
            "--task-id",
            task_id,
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
    marker = flags_dir / f"crossword_running_{task_id}.pid"
    deadline = time.time() + 30
    while not marker.exists():
        assert time.time() < deadline, "running marker never appeared"
        time.sleep(0.05)
    time.sleep(2)  # wordlist loaded and inside the first beam iteration

    requested = time.time()
    (flags_dir / f"crossword_pause_{task_id}.flag").touch()
    stdout, stderr = proc.communicate(timeout=timeout + 60)
    latency = time.time() - requested

    assert proc.returncode == 0, stderr[-1500:]
    out = json.loads(stdout.strip().splitlines()[-1])
    assert out["paused"] is True, f"pause was not observed; run ended after {latency:.1f}s: {out}"
    # Pre-fix the run went to its 60s timeout. A generous fixed ceiling, well
    # under that, keeps this stable on a loaded runner.
    assert latency < 15, f"pause took {latency:.1f}s to land"
    assert (state_dir / f"{task_id}.json.gz").exists()
