"""
CLIAdapter.theme_list_file: the argv it builds and how it reads each exit.

``_run_command`` is patched. One test hands the argv to the real click parser. The route over the real
command is backend/tests/integration/test_theme_list_file_route_e2e.py.
"""

import json
import subprocess
from pathlib import Path
from unittest.mock import patch

import pytest
from click.testing import CliRunner

import backend.core.cli_adapter as cli_adapter_mod
from backend.core.cli_adapter import CLIAdapter
from cli.src.cli import cli

MARKER = "CLI-OUTPUT-MARKER-41ac"
DOCUMENT = {"size": 15, "theme": {"title": "Thirty Rock", "entries": [{"text": "Tina Fey"}, {"text": "TV"}]}}
ANSWER = {"success": True, "words": ["TINAFEY"]}


@pytest.fixture
def adapter(tmp_path):
    exe = tmp_path / "crossword"
    exe.touch()
    return CLIAdapter(cli_path=str(exe))


@pytest.fixture
def out(tmp_path):
    return tmp_path / "theme_thirty_rock.txt"


def _call(adapter, out, stdout=json.dumps(ANSWER), returncode=0, seen=None):
    seen = {} if seen is None else seen

    def fake(argv, timeout=None, check_success=True):
        seen["argv"] = list(argv)
        seen["document"] = json.loads(Path(argv[2]).read_text(encoding="utf-8"))
        if check_success and returncode != 0:
            raise subprocess.CalledProcessError(returncode, argv, stdout, "")
        return stdout, "", returncode

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        return adapter.theme_list_file(DOCUMENT, out), seen


@pytest.mark.parametrize("as_type", [str, Path])
def test_runs_theme_list_file_with_the_out_path_and_nothing_else(adapter, out, as_type):
    _, seen = _call(adapter, as_type(out))
    argv = seen["argv"]
    assert argv[:2] == ["theme", "list-file"]
    options = [arg for arg in argv[3:] if arg != "--json-output"]
    assert options == ["--out", str(out)]
    assert argv.count("--json-output") <= 1


def test_the_temp_file_holds_the_document_as_given(adapter, out):
    _, seen = _call(adapter, out)
    assert seen["document"] == DOCUMENT
    assert Path(seen["argv"][2]) != out


def test_the_temp_file_is_removed_afterwards(adapter, out):
    _, seen = _call(adapter, out)
    assert not Path(seen["argv"][2]).exists()


def test_the_temp_file_is_removed_after_a_timeout(adapter, out):
    seen = {}

    def fake(argv, timeout=None, check_success=True):
        seen["temp"] = Path(argv[2])
        raise subprocess.TimeoutExpired("crossword", 60)

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        with pytest.raises(subprocess.TimeoutExpired):
            adapter.theme_list_file(DOCUMENT, out)
    assert not seen["temp"].exists()


def test_exit_0_returns_the_answer_parsed(adapter, out):
    result, _ = _call(adapter, out)
    assert result == ANSWER


@pytest.mark.parametrize("code", ["INVALID_GRID", "INVALID_THEME", "NOT_A_THEME_LIST", "CANNOT_WRITE"])
def test_exit_1_returns_the_refusal_as_it_is(adapter, out, code):
    refusal = {"success": False, "code": code, "error": "x"}
    result, _ = _call(adapter, out, stdout=json.dumps(refusal), returncode=1)
    assert result == refusal


@pytest.mark.parametrize("stdout", ["", f"not json {MARKER}", f'["{MARKER}"]'])
def test_output_that_is_not_one_json_object_raises_without_quoting_it(adapter, out, stdout):
    with pytest.raises(cli_adapter_mod.FillCheckOutputError) as raised:
        _call(adapter, out, stdout=stdout)
    assert MARKER not in str(raised.value)


def test_the_real_click_parser_accepts_the_argv(adapter, out):
    ran = {}

    def fake(argv, timeout=None, check_success=True):
        # Inside the fake: the adapter removes its temporary file when it returns.
        result = CliRunner().invoke(cli, list(argv))
        ran["exit_code"], ran["output"] = result.exit_code, result.output
        return result.stdout, "", result.exit_code

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        answer = adapter.theme_list_file(DOCUMENT, out)
    assert ran["exit_code"] == 0, ran["output"]
    assert answer == ANSWER
    assert out.is_file()
