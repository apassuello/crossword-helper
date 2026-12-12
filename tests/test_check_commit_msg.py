"""Regression tests for scripts/check-commit-msg.sh (audit slice 8, S8-1).

The script reads only the message file it is given, so each test writes one
and runs the TRACKED script on it.
"""

import shutil
import subprocess
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent
SCRIPT = REPO_ROOT / "scripts" / "check-commit-msg.sh"

SCRIPT_PATH = "/usr/bin:/bin:/usr/local/bin"
TIMEOUT = 120  # seconds

pytestmark = pytest.mark.skipif(shutil.which("bash", path=SCRIPT_PATH) is None, reason="needs bash")


def _run(tmp_path: Path, message: str) -> subprocess.CompletedProcess:
    msg = tmp_path / "COMMIT_EDITMSG"
    msg.write_text(message)
    return subprocess.run(
        ["bash", str(SCRIPT), str(msg)],
        capture_output=True,
        text=True,
        env={"PATH": SCRIPT_PATH},
        timeout=TIMEOUT,
    )


def test_partial_closure_is_rejected(tmp_path: Path) -> None:
    result = _run(tmp_path, "fix(x): y\n\nCloses #21 item 2\n")
    assert result.returncode == 1, result.stderr


def test_bare_closure_is_accepted(tmp_path: Path) -> None:
    result = _run(tmp_path, "fix(x): y\n\nCloses #21\n")
    assert result.returncode == 0, result.stderr


def test_partial_closure_is_rejected_in_a_long_message(tmp_path: Path) -> None:
    """S8-1: `printf | grep -q` under pipefail. grep -q exits on the first
    match, printf dies of SIGPIPE writing the rest, and pipefail turned the
    match into "no match", so a message over a pipe buffer with the trailer
    near its top was accepted."""
    padding = "\n\n".join(f"paragraph {i} " + "x" * 200 for i in range(2000))
    result = _run(tmp_path, f"fix(x): y\n\nCloses #21 item 2\n\n{padding}\n")
    assert result.returncode == 1, result.stderr
