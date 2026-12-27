"""
CLIAdapter.theme_placed: the argv it builds and how it reads each exit.

``_run_command`` is patched. One test hands the argv to the real click parser.
"""

import json
import subprocess
from pathlib import Path
from unittest.mock import patch

import pytest
from click.testing import CliRunner

from backend.core.cli_adapter import CLIAdapter
from cli.src.cli import cli

DOCUMENT = {
    "size": 5,
    "grid": [["Z", "A", "F", "#", "."], *[["."] * 5 for _ in range(4)]],
    "theme": {"entries": [{"text": "MIRK"}, {"text": "ZAF"}]},
}
ANSWER = {"success": True, "on_grid": [1], "places": [{"index": 1, "row": 0, "col": 0, "direction": "across", "length": 3}]}


@pytest.fixture
def adapter(tmp_path):
    exe = tmp_path / "crossword"
    exe.touch()
    return CLIAdapter(cli_path=str(exe))


def _call(adapter, stdout=json.dumps(ANSWER), returncode=0):
    seen = {}

    def fake(argv, timeout=None, check_success=True):
        seen["argv"] = list(argv)
        seen["document"] = json.loads(Path(argv[2]).read_text(encoding="utf-8"))
        if check_success and returncode != 0:
            raise subprocess.CalledProcessError(returncode, argv, stdout, "")
        return stdout, "", returncode

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        return adapter.theme_placed(DOCUMENT), seen


def test_runs_theme_placed_on_a_file_holding_the_document_and_names_no_word_list(adapter):
    _, seen = _call(adapter)
    assert seen["argv"][:2] == ["theme", "placed"]
    assert seen["argv"][3:] in ([], ["--json-output"])
    assert seen["document"] == DOCUMENT


def test_the_real_click_parser_accepts_the_argv(adapter):
    ran = {}

    def fake(argv, timeout=None, check_success=True):
        # Inside the fake: the adapter removes its temporary file when it returns.
        result = CliRunner().invoke(cli, list(argv))
        ran["exit_code"], ran["output"] = result.exit_code, result.output
        return result.stdout, "", result.exit_code

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        answer = adapter.theme_placed(DOCUMENT)
    assert ran["exit_code"] == 0, ran["output"]
    assert answer == ANSWER


def test_exit_0_returns_the_answer_parsed(adapter):
    result, _ = _call(adapter)
    assert result == ANSWER


@pytest.mark.parametrize("code", ["INVALID_GRID", "INVALID_THEME"])
def test_exit_1_returns_the_refusal_parsed(adapter, code):
    refusal = {"success": False, "code": code, "error": "x"}
    result, _ = _call(adapter, stdout=json.dumps(refusal), returncode=1)
    assert result == refusal


@pytest.mark.parametrize("stdout", ["", "not json CLI-OUTPUT-MARKER", '["CLI-OUTPUT-MARKER"]'])
def test_output_that_is_not_one_json_object_raises_without_quoting_it(adapter, stdout):
    with pytest.raises(RuntimeError) as raised:
        _call(adapter, stdout=stdout)
    assert "CLI-OUTPUT-MARKER" not in str(raised.value)


def test_a_timeout_reaches_the_caller(adapter):
    with patch.object(CLIAdapter, "_run_command", side_effect=subprocess.TimeoutExpired("crossword", 60)):
        with pytest.raises(subprocess.TimeoutExpired):
            adapter.theme_placed(DOCUMENT)
