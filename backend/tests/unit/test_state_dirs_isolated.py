"""Audit S6-8 (docs/dev/audit/ledger.md): the suite keeps solver states and pause
flags in a directory of its own, never the machine-wide defaults a dev server uses."""

import importlib
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import pytest

from backend.core import state_paths
from cli.src.fill import pause_controller, state_manager

REPO_ROOT = Path(__file__).resolve().parents[3]


def test_state_dirs_are_not_the_machine_wide_defaults():
    assert str(state_paths.STATE_DIR) != "/tmp/crossword_states"
    assert str(state_paths.PAUSE_FLAG_DIR) != "/tmp"


def test_state_dirs_follow_the_environment():
    assert str(state_paths.STATE_DIR) == os.environ["CROSSWORD_STATE_DIR"]
    assert str(state_paths.PAUSE_FLAG_DIR) == os.environ["CROSSWORD_PAUSE_FLAG_DIR"]
    assert str(state_paths.STATE_DIR).startswith(tempfile.gettempdir())


@pytest.mark.parametrize("value", [None, ""], ids=["unset", "empty"])
def test_state_paths_fall_back_to_the_clis_defaults(tmp_path, monkeypatch, value):
    """The backend's fallback is the CLI's, not a copy of it, and an empty variable counts as
    unset (2026-12-12 review of PR 160). The CLI defaults are patched to tmp dirs, so this
    passes only if state_paths reads them."""
    monkeypatch.setattr(state_manager, "DEFAULT_STATE_DIR", tmp_path / "states")
    monkeypatch.setattr(pause_controller, "DEFAULT_PAUSE_FLAG_DIR", tmp_path / "flags")
    for name in ("CROSSWORD_STATE_DIR", "CROSSWORD_PAUSE_FLAG_DIR"):
        if value is None:
            monkeypatch.delenv(name)
        else:
            monkeypatch.setenv(name, value)
    try:
        reloaded = importlib.reload(state_paths)
        assert reloaded.STATE_DIR == tmp_path / "states"
        assert reloaded.PAUSE_FLAG_DIR == tmp_path / "flags"
    finally:
        # Put the suite's own dirs back for every later test that imports state_paths.
        monkeypatch.undo()
        importlib.reload(state_paths)


def test_a_dir_preset_in_the_shell_is_not_the_suites(tmp_path):
    """A shell that runs ``python run.py`` with CROSSWORD_STATE_DIR set to the real store must
    not lend it to the suite: the root conftest replaces a preset value with a run dir of its
    own (2026-12-12 review of PR 160). Imports the conftest in a fresh interpreter, as pytest
    does at startup, with both variables preset."""
    real = tmp_path / "real_store"
    env = {k: v for k, v in os.environ.items() if k != "CROSSWORD_TESTS_RUN_DIR"}
    env.update(CROSSWORD_STATE_DIR=str(real / "states"), CROSSWORD_PAUSE_FLAG_DIR=str(real / "flags"))
    probe = "import conftest, os; print(os.environ['CROSSWORD_STATE_DIR']); print(os.environ['CROSSWORD_PAUSE_FLAG_DIR'])"
    out = subprocess.run(
        [sys.executable, "-c", probe], cwd=REPO_ROOT, env=env, capture_output=True, text=True, check=True
    ).stdout.split()
    assert len(out) == 2
    assert not any(path.startswith(str(real)) for path in out), out
