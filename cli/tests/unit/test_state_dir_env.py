"""Audit S6-8 (docs/dev/audit/ledger.md): the CLI's default state and pause-flag
dirs read the same variables as backend/core/state_paths.py, so one setting moves
the backend and every bare CLI run together."""

import pytest

from cli.src.fill import pause_controller, state_manager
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


# 2026-12-12 review of PR 160: an empty variable counts as unset (Path("") is the cwd, so state
# and pid files would land wherever the CLI runs), and the fallback is the module's one default,
# which backend/core/state_paths.py reads too. The default is patched to a tmp dir so the test
# never creates the machine-wide one.
@pytest.mark.parametrize("value", [None, ""], ids=["unset", "empty"])
def test_an_unset_or_empty_var_falls_back_to_the_default(tmp_path, monkeypatch, value):
    monkeypatch.setattr(state_manager, "DEFAULT_STATE_DIR", tmp_path / "states")
    monkeypatch.setattr(pause_controller, "DEFAULT_PAUSE_FLAG_DIR", tmp_path / "flags")
    for name in ("CROSSWORD_STATE_DIR", "CROSSWORD_PAUSE_FLAG_DIR"):
        if value is None:
            monkeypatch.delenv(name)
        else:
            monkeypatch.setenv(name, value)
    assert StateManager().storage_dir == tmp_path / "states"
    assert PauseController(task_id="t3").pause_dir == tmp_path / "flags"


# The --help of every command that takes these flags names the variable it falls back to
# (2026-12-12 review of PR 160): without it, a user who set the variable for the web app
# could not tell from --help that a bare CLI run follows it.
@pytest.mark.parametrize(
    "command,flag,var",
    [
        ("fill", "state_dir", "$CROSSWORD_STATE_DIR"),
        ("fill", "pause_flag_dir", "$CROSSWORD_PAUSE_FLAG_DIR"),
        ("resume", "state_dir", "$CROSSWORD_STATE_DIR"),
        ("resume", "pause_flag_dir", "$CROSSWORD_PAUSE_FLAG_DIR"),
        ("pause", "pause_flag_dir", "$CROSSWORD_PAUSE_FLAG_DIR"),
        ("list-states", "state_dir", "$CROSSWORD_STATE_DIR"),
    ],
)
def test_dir_option_help_names_the_env_default(command, flag, var):
    from cli.src.cli import cli

    (option,) = [p for p in cli.commands[command].params if p.name == flag]
    assert var in option.help
