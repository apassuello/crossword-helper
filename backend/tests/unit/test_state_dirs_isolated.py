"""Audit S6-8 (docs/dev/audit/ledger.md): the suite keeps solver states and pause
flags in a directory of its own, never the machine-wide defaults a dev server uses."""

import importlib
import os
import tempfile

import pytest

from backend.core import state_paths
from cli.src.fill import pause_controller, state_manager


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
