"""Audit S6-8 (docs/dev/audit/ledger.md): the suite keeps solver states and pause
flags in a directory of its own, never the machine-wide defaults a dev server uses."""

import os
import tempfile

from backend.core import state_paths


def test_state_dirs_are_not_the_machine_wide_defaults():
    assert str(state_paths.STATE_DIR) != "/tmp/crossword_states"
    assert str(state_paths.PAUSE_FLAG_DIR) != "/tmp"


def test_state_dirs_follow_the_environment():
    assert str(state_paths.STATE_DIR) == os.environ["CROSSWORD_STATE_DIR"]
    assert str(state_paths.PAUSE_FLAG_DIR) == os.environ["CROSSWORD_PAUSE_FLAG_DIR"]
    assert str(state_paths.STATE_DIR).startswith(tempfile.gettempdir())
