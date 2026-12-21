"""
CLIAdapter.review (fill design, package 4, section 6.3: ``crossword review``).

``_run_command`` is patched, so these pin the argv the adapter builds, the grid file it writes and how it
reads each exit. The argv is fed to the real click parser in backend/tests/integration/test_review_e2e.py.
"""

import json
import subprocess
from pathlib import Path
from unittest.mock import patch

import pytest

from backend.core.cli_adapter import CLIAdapter, FillCheckOutputError

GRID = {"size": 3, "grid": [["S", "E", "A"], ["#", "#", "#"], [".", ".", "."]], "theme": {"entries": [{"text": "SEA"}]}}
ANSWER = {"success": True, "open": 1, "entries": [], "repeats": []}
REFUSAL = {"success": False, "code": "INVALID_THEME", "error": "Invalid theme"}


@pytest.fixture
def adapter(tmp_path):
    exe = tmp_path / "crossword"
    exe.touch()
    return CLIAdapter(cli_path=str(exe))


def _call(adapter, grid=GRID, lists=("/lists/one.txt",), stdout=None, returncode=0):
    """Run review with _run_command patched; return (result, seen), ``seen`` holding the argv, the timeout
    and what the grid file held while the command ran."""
    seen = {}

    def fake(args, timeout=None, check_success=True):
        seen.update(argv=list(args), timeout=timeout, check_success=check_success)
        seen["document"] = json.loads(Path(args[1]).read_text(encoding="utf-8"))
        return (json.dumps(ANSWER) if stdout is None else stdout), "", returncode

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        result = adapter.review(grid, list(lists))
    return result, seen


def test_argv_runs_review_on_a_file_holding_the_document_as_given(adapter):
    _, seen = _call(adapter)
    assert seen["argv"][0] == "review"
    assert seen["document"] == GRID


def test_argv_holds_each_list_path_in_the_order_given(adapter):
    _, seen = _call(adapter, lists=["/lists/two.txt", "/lists/one.txt"])
    argv = seen["argv"]
    assert [argv[i + 1] for i, a in enumerate(argv) if a == "-w"] == ["/lists/two.txt", "/lists/one.txt"]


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
            adapter.review(GRID, ["/lists/one.txt"])
    assert not Path(seen["path"]).exists()


def test_the_command_has_time_to_build_the_saved_index(adapter):
    _, seen = _call(adapter)
    assert seen["timeout"] >= 30


def test_exit_0_returns_the_answer_parsed(adapter):
    result, _ = _call(adapter)
    assert result == ANSWER


def test_exit_1_returns_the_refusal_parsed(adapter):
    result, seen = _call(adapter, stdout=json.dumps(REFUSAL), returncode=1)
    assert result == REFUSAL
    assert seen["check_success"] is False


@pytest.mark.parametrize("stdout", ["not json", "[1, 2]"])
def test_output_that_is_not_one_object_raises_without_quoting_it(adapter, stdout):
    with pytest.raises(FillCheckOutputError) as e:
        _call(adapter, stdout=stdout)
    assert stdout not in str(e.value)
