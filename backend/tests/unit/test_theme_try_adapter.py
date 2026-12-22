"""
CLIAdapter.theme_try: several words tried at places of one grid.

``_run_command`` is patched, so these pin the argv the adapter builds, the file it writes and how it
reads each exit. The argv is fed to the real click parser in
backend/tests/integration/test_theme_try_e2e.py.
"""

import json
from pathlib import Path
from unittest.mock import patch

import pytest

import backend.core.cli_adapter as cli_adapter_mod
from backend.core.cli_adapter import CLIAdapter

DOCUMENT = {"size": 3, "grid": [["."] * 3 for _ in range(3)], "theme": {"entries": [{"text": "XYZ"}]}}
PLACES = [[2, 0, "across", "XYZ"], [0, 1, "down", "-b y"]]
ANSWER = {"success": True, "places": []}
REFUSAL = {"success": False, "code": "PLACEMENT_CONFLICT", "error": "XYZ cannot go.", "refused": []}


@pytest.fixture
def adapter(tmp_path):
    exe = tmp_path / "crossword"
    exe.touch()
    return CLIAdapter(cli_path=str(exe))


def _call(adapter, lists=("/lists/one.txt",), stdout=None, returncode=0, places=PLACES, **kwargs):
    seen = {}

    def fake(args, timeout=None, check_success=True):
        seen.update(argv=list(args), check_success=check_success)
        seen["document"] = json.loads(Path(args[2]).read_text(encoding="utf-8"))
        return (json.dumps(ANSWER) if stdout is None else stdout), "", returncode

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        result = adapter.theme_try(DOCUMENT, list(lists), places, **kwargs)
    return result, seen


def _value(argv, option):
    """The value of ``option``, given as ``--option value`` or ``--option=value``."""
    for i, argument in enumerate(argv):
        if argument == option:
            return argv[i + 1]
        if argument.startswith(f"{option}="):
            return argument[len(option) + 1 :]
    return None


def test_argv_runs_theme_try_on_a_file_holding_the_document_as_given(adapter):
    result, seen = _call(adapter)
    assert result == ANSWER
    assert seen["argv"][:2] == ["theme", "try"]
    assert "--json-output" in seen["argv"]
    assert seen["document"] == DOCUMENT


def test_the_places_go_as_json_in_the_order_given(adapter):
    _, seen = _call(adapter)
    assert json.loads(_value(seen["argv"], "--places")) == PLACES


def test_argv_holds_each_list_path_in_the_order_given(adapter):
    _, seen = _call(adapter, lists=["/lists/two.txt", "/lists/one.txt"])
    argv = seen["argv"]
    assert [argv[i + 1] for i, a in enumerate(argv) if a == "-w"] == ["/lists/two.txt", "/lists/one.txt"]


def test_the_minimum_score_and_the_cut_off_are_passed_only_when_given(adapter):
    _, without = _call(adapter)
    _, with_them = _call(adapter, min_score=50, any_score_up_to=3)
    assert _value(without["argv"], "--min-score") is None
    assert _value(without["argv"], "--any-score-up-to") is None
    assert _value(with_them["argv"], "--min-score") == "50"
    assert _value(with_them["argv"], "--any-score-up-to") == "3"


def test_the_file_is_gone_after_the_call(adapter):
    _, seen = _call(adapter)
    assert not Path(seen["argv"][2]).exists()


def test_exit_1_returns_the_refusal_parsed_and_does_not_raise(adapter):
    result, seen = _call(adapter, stdout=json.dumps(REFUSAL), returncode=1)
    assert result == REFUSAL
    assert seen["check_success"] is False


@pytest.mark.parametrize("stdout", ["", "not json CLI-OUTPUT-MARKER", "[1, 2]"])
def test_output_that_is_not_one_json_object_raises_without_quoting_it(adapter, stdout):
    with pytest.raises(cli_adapter_mod.FillCheckOutputError) as raised:
        _call(adapter, stdout=stdout)
    assert "CLI-OUTPUT-MARKER" not in str(raised.value)
