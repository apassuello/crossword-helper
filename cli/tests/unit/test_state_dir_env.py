"""Audit S6-8 (docs/dev/audit/ledger.md): the CLI's default state and pause-flag
dirs read the same variables as backend/core/state_paths.py, so one setting moves
the backend and every bare CLI run together."""

from cli.src.fill.pause_controller import PauseController
from cli.src.fill.state_manager import StateManager


def test_state_manager_default_reads_the_env(tmp_path, monkeypatch):
    monkeypatch.setenv("CROSSWORD_STATE_DIR", str(tmp_path / "states"))
    assert StateManager().storage_dir == tmp_path / "states"


def test_pause_controller_default_reads_the_env(tmp_path, monkeypatch):
    monkeypatch.setenv("CROSSWORD_PAUSE_FLAG_DIR", str(tmp_path / "flags"))
    assert PauseController(task_id="t1").pause_file == tmp_path / "flags" / "crossword_pause_t1.flag"


def test_an_explicit_dir_still_wins(tmp_path, monkeypatch):
    monkeypatch.setenv("CROSSWORD_STATE_DIR", str(tmp_path / "env"))
    assert StateManager(storage_dir=tmp_path / "given").storage_dir == tmp_path / "given"


def test_the_suite_runs_on_its_own_dirs():
    # Set by the root conftest.py for every run; a bare CLI child inherits it.
    assert str(StateManager().storage_dir) != "/tmp/crossword_states"
    assert str(PauseController(task_id="t2").pause_dir) != "/tmp"
