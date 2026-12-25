"""
CLIAdapter.check_fill (milestone 2 core plan, docs/superpowers/plans/2026-12-17-milestone-2-core.md).

``_run_command`` is patched, so these pin the argv the adapter builds, the grid file it writes and how
it reads each exit. The argv is fed to the real click parser in
backend/tests/integration/test_fill_check_e2e.py.

The output-error class is reached through the module, so each test fails on its own while the class
does not exist.
"""

import json
import subprocess
from pathlib import Path
from unittest.mock import patch

import pytest

import backend.core.cli_adapter as cli_adapter_mod
from backend.core.cli_adapter import CLIAdapter

MARKER = "CLI-OUTPUT-MARKER-7be2"
GRID = {"size": 3, "grid": [["A", ".", "."], ["#", "#", "#"], [".", ".", "."]]}
ANSWER = {"success": True, "refuted": False, "entry": None}
REFUSAL = {"success": False, "code": "INVALID_GRID", "error": "Grid must be 3×3, got 1 rows"}


@pytest.fixture
def adapter(tmp_path):
    exe = tmp_path / "crossword"
    exe.touch()
    return CLIAdapter(cli_path=str(exe))


def _call(adapter, grid=GRID, lists=("/lists/one.txt",), stdout=None, returncode=0, **kwargs):
    """Run check_fill with _run_command patched; return (result, seen), ``seen`` holding the argv,
    the timeout and what the grid file held while the command ran."""
    seen = {}

    def fake(args, timeout=None, check_success=True, **options):
        seen.update(argv=list(args), timeout=timeout, check_success=check_success)
        seen["document"] = json.loads(Path(args[1]).read_text(encoding="utf-8"))
        return (json.dumps(ANSWER) if stdout is None else stdout), "", returncode

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        result = adapter.check_fill(grid, list(lists), **kwargs)
    return result, seen


def test_argv_runs_check_fill_on_a_file_holding_the_grid_as_given(adapter):
    _, seen = _call(adapter)
    assert seen["argv"][0] == "check-fill"
    assert "--json-output" in seen["argv"]
    assert seen["document"] == GRID


def test_argv_holds_each_list_path_in_the_order_given(adapter):
    _, seen = _call(adapter, lists=["/lists/two.txt", "/lists/one.txt"])
    argv = seen["argv"]
    assert [argv[i + 1] for i, a in enumerate(argv) if a == "-w"] == ["/lists/two.txt", "/lists/one.txt"]


def test_the_words_to_take_back_are_asked_for_only_when_wanted(adapter):
    _, seen = _call(adapter)
    assert "--take-back" not in seen["argv"]
    _, seen = _call(adapter, take_back=False)
    assert "--take-back" not in seen["argv"]
    _, seen = _call(adapter, take_back=True)
    assert seen["argv"].count("--take-back") == 1


def test_the_squares_that_would_free_the_grid_are_asked_for_only_when_wanted(adapter):
    for kwargs in ({}, {"free_squares": False}):
        _, seen = _call(adapter, **kwargs)
        assert "--free-squares" not in seen["argv"]
    _, seen = _call(adapter, free_squares=True)
    assert seen["argv"].count("--free-squares") == 1


def test_the_square_whose_letters_are_wanted_is_sent_only_when_given(adapter):
    _, seen = _call(adapter)
    assert "--letters-at" not in seen["argv"]
    _, seen = _call(adapter, letters_at=[0, 1])
    argv = seen["argv"]
    assert argv.count("--letters-at") == 1
    assert json.loads(argv[argv.index("--letters-at") + 1]) == [0, 1]


def test_the_corners_are_searched_only_when_wanted(adapter):
    for kwargs in ({"corners": False}, {}):
        _, seen = _call(adapter, **kwargs)
        assert "--corners" not in seen["argv"]
    _, seen = _call(adapter, corners=True)
    assert seen["argv"].count("--corners") == 1


def test_the_squares_written_are_sent_only_when_given_an_empty_list_too(adapter):
    _, seen = _call(adapter)
    assert "--written" not in seen["argv"]
    for written in ([[0, 1, ""], [0, 2, "Q"]], []):
        _, seen = _call(adapter, written=written)
        argv = seen["argv"]
        assert argv.count("--written") == 1
        assert json.loads(argv[argv.index("--written") + 1]) == written


def test_the_grid_file_is_gone_after_the_call(adapter):
    _, seen = _call(adapter)
    assert not Path(seen["argv"][1]).exists()


def test_the_grid_file_is_gone_after_a_timeout(adapter):
    seen = {}

    def fake(args, timeout=None, check_success=True):
        seen["path"] = args[1]
        raise subprocess.TimeoutExpired(args, timeout)

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        with pytest.raises(subprocess.TimeoutExpired):
            adapter.check_fill(GRID, ["/lists/one.txt"])
    assert not Path(seen["path"]).exists()


def test_the_command_gets_longer_than_the_five_seconds_the_screen_waits(adapter):
    """A first run builds the saved index; killed at the screen's limit it would never be saved."""
    _, seen = _call(adapter)
    assert seen["timeout"] >= 30


def test_exit_0_returns_the_answer_parsed(adapter):
    result, _ = _call(adapter)
    assert result == ANSWER


def test_exit_1_returns_the_refusal_parsed_and_does_not_raise(adapter):
    result, seen = _call(adapter, stdout=json.dumps(REFUSAL), returncode=1)
    assert result == REFUSAL
    assert seen["check_success"] is False


@pytest.mark.parametrize("stdout", [MARKER, "", json.dumps([1, 2]), json.dumps(MARKER)])
def test_output_that_is_not_one_json_object_raises_without_quoting_it(adapter, stdout):
    with pytest.raises(cli_adapter_mod.FillCheckOutputError) as excinfo:
        _call(adapter, stdout=stdout)
    assert MARKER not in str(excinfo.value)
    assert not isinstance(excinfo.value, ValueError)
