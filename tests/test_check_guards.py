"""Regression tests for scripts/check-guards.sh staged mode (audit slice 8).

Each test builds a scratch git repo, copies the TRACKED script into it and runs
it there: staged mode reads the index of the repo it runs in, so the copy
checks the scratch repo, not this one. (docs-check.sh is different: its
live_code() enumerates via `git ls-files` of the real tree; see .claude/CLAUDE.md.)
"""

import os
import shutil
import subprocess
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent
SCRIPT = REPO_ROOT / "scripts" / "check-guards.sh"

# One environment for the fixture's git calls and for the guard, so the git the
# skip condition finds is the git both of them run. The caller's global and
# system git config are cut off: a global `commit.gpgsign=true` made the
# fixture's commit fail and errored every test (2026-12-12 review of PR 155).
GUARD_PATH = "/usr/bin:/bin:/usr/local/bin"
GIT_ENV = {"PATH": GUARD_PATH, "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"}
TIMEOUT = 120  # seconds; a hung git or guard fails the test instead of the run

pytestmark = pytest.mark.skipif(shutil.which("git", path=GUARD_PATH) is None, reason="needs git on GUARD_PATH")


def _git(repo: Path, *args: str) -> None:
    subprocess.run(
        ["git", "-c", "commit.gpgsign=false", *args],
        cwd=repo,
        check=True,
        capture_output=True,
        env=GIT_ENV,
        timeout=TIMEOUT,
    )


@pytest.fixture
def repo(tmp_path: Path) -> Path:
    _git(tmp_path, "init", "-q")
    _git(tmp_path, "config", "user.email", "t@example.com")
    _git(tmp_path, "config", "user.name", "t")
    (tmp_path / "scripts").mkdir()
    shutil.copy(SCRIPT, tmp_path / "scripts" / "check-guards.sh")
    (tmp_path / ".gitignore").write_text(".scrub-patterns\n")
    (tmp_path / ".scrub-patterns").write_text("PRIVATENAME\n")
    (tmp_path / "src" / "api").mkdir(parents=True)
    (tmp_path / "src" / "components").mkdir()
    (tmp_path / "src" / "api" / "client.js").write_text("export const a = 1;\nexport const b = 2;\nexport const c = 3;\n")
    _git(tmp_path, "add", "-A")
    _git(tmp_path, "commit", "-q", "--no-verify", "-m", "init")
    return tmp_path


def _run_guard(repo: Path) -> subprocess.CompletedProcess:
    # CI=1 skips Guard 4 (hook installation), which a scratch repo cannot pass.
    return subprocess.run(
        ["bash", "scripts/check-guards.sh"],
        cwd=repo,
        capture_output=True,
        text=True,
        env={**GIT_ENV, "CI": "1"},
        timeout=TIMEOUT,
    )


def test_scrub_guard_catches_small_file(repo: Path) -> None:
    (repo / "notes.txt").write_text("PRIVATENAME\n")
    _git(repo, "add", "notes.txt")
    result = _run_guard(repo)
    assert result.returncode == 1
    assert "SCRUB GUARD" in result.stderr


def test_scrub_guard_catches_large_file_with_early_match(repo: Path) -> None:
    """S8-1: grep -q on a pipe under pipefail lost the match to SIGPIPE."""
    (repo / "big.txt").write_text("PRIVATENAME\n" + "a" * 3_000_000 + "\n")
    _git(repo, "add", "big.txt")
    result = _run_guard(repo)
    assert result.returncode == 1, result.stderr
    assert "SCRUB GUARD" in result.stderr


def test_api_url_guard_catches_large_file_with_early_match(repo: Path) -> None:
    """S8-1, Guard 2 half: printf | grep -Fq had the same SIGPIPE miss."""
    (repo / "src" / "components" / "Big.jsx").write_text("fetch('/api/x');\n" + "// pad\n" * 500_000)
    _git(repo, "add", "-A")
    result = _run_guard(repo)
    assert result.returncode == 1, result.stderr
    assert "API-URL GUARD" in result.stderr


def test_api_url_guard_checks_renamed_files(repo: Path) -> None:
    """S8-2: --diff-filter=ACM left out renames, so a moved file was never read."""
    _git(repo, "mv", "src/api/client.js", "src/components/client.js")
    with open(repo / "src" / "components" / "client.js", "a") as f:
        f.write("fetch(1);\n")
    _git(repo, "add", "-A")
    status = subprocess.run(
        ["git", "diff", "--cached", "--name-status"],
        cwd=repo,
        capture_output=True,
        text=True,
        check=True,
        env=GIT_ENV,
        timeout=TIMEOUT,
    ).stdout
    assert status.startswith("R"), status  # the case under test is a detected rename
    result = _run_guard(repo)
    assert result.returncode == 1, result.stderr
    assert "API-URL GUARD" in result.stderr


def test_clean_staged_file_passes(repo: Path) -> None:
    (repo / "src" / "components" / "Ok.jsx").write_text("export default function Ok() { return null; }\n")
    _git(repo, "add", "-A")
    result = _run_guard(repo)
    assert result.returncode == 0, result.stderr
