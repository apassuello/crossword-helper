"""
CLIAdapter.theme_partner: the argv it builds and how it reads each exit.

``_run_command`` is patched. The argv is fed to the real click parser by
backend/tests/integration/test_theme_partner.py, whose route runs the real command.
"""

import json
import subprocess
from pathlib import Path
from unittest.mock import patch

import pytest

from backend.core.cli_adapter import CLIAdapter

DOCUMENT = {"size": 5, "grid": [["."] * 5 for _ in range(5)], "theme": {"entries": [{"text": "CAT", "centre": True}]}}
ANSWER = {
    "success": True,
    "word": "CAT",
    "place": {"row": 4, "col": 2, "direction": "across", "length": 3},
    "entries": [{"word": "DOG", "black_squares": [[4, 1]]}],
}


@pytest.fixture
def adapter(tmp_path):
    exe = tmp_path / "crossword"
    exe.touch()
    return CLIAdapter(cli_path=str(exe))


def _call(adapter, *args, stdout=json.dumps(ANSWER), returncode=0):
    seen = {}

    def fake(argv, timeout=None, check_success=True):
        seen["argv"] = list(argv)
        seen["document"] = json.loads(Path(argv[2]).read_text(encoding="utf-8"))
        if check_success and returncode != 0:
            raise subprocess.CalledProcessError(returncode, argv, stdout, "")
        return stdout, "", returncode

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        return adapter.theme_partner(*args), seen


def _option(argv, name):
    """The value of ``name``, given as ``--name=value`` or as two arguments."""
    for i, arg in enumerate(argv):
        if arg == name:
            return argv[i + 1]
        if arg.startswith(name + "="):
            return arg[len(name) + 1 :]
    raise AssertionError(f"{name} is not in {argv}")


def test_runs_theme_partner_on_a_file_holding_the_document_as_given(adapter):
    _, seen = _call(adapter, DOCUMENT, 0, 1, "across")
    assert seen["argv"][:2] == ["theme", "partner"]
    assert seen["document"] == DOCUMENT


@pytest.mark.parametrize("row, col, direction", [(0, 2, "down"), (-1, 3, "across")])
def test_passes_the_row_the_column_and_the_direction(adapter, row, col, direction):
    _, seen = _call(adapter, DOCUMENT, row, col, direction)
    argv = seen["argv"]
    assert [_option(argv, name) for name in ("--row", "--col", "--direction")] == [str(row), str(col), direction]


def test_exit_0_returns_the_answer_parsed(adapter):
    result, _ = _call(adapter, DOCUMENT, 0, 0, "across")
    assert result == ANSWER


@pytest.mark.parametrize("code", ["NO_WORD", "INVALID_GRID", "INVALID_THEME"])
def test_exit_1_returns_the_refusal_parsed(adapter, code):
    refusal = {"success": False, "code": code, "error": "x"}
    result, _ = _call(adapter, DOCUMENT, 0, 0, "across", stdout=json.dumps(refusal), returncode=1)
    assert result == refusal


@pytest.mark.parametrize("stdout", ["", "not json CLI-OUTPUT-MARKER", '["CLI-OUTPUT-MARKER"]'])
def test_output_that_is_not_one_json_object_raises_without_quoting_it(adapter, stdout):
    with pytest.raises(RuntimeError) as raised:
        _call(adapter, DOCUMENT, 0, 0, "across", stdout=stdout)
    assert "CLI-OUTPUT-MARKER" not in str(raised.value)


def test_a_timeout_reaches_the_caller(adapter):
    with patch.object(CLIAdapter, "_run_command", side_effect=subprocess.TimeoutExpired("crossword", 60)):
        with pytest.raises(subprocess.TimeoutExpired):
            adapter.theme_partner(DOCUMENT, 0, 0, "across")
