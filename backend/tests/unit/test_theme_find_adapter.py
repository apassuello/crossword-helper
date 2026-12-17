"""
CLIAdapter.theme_find (theme-assistant spec, section 3.5).

``_run_command`` is patched, so these pin the argv the adapter builds and how it reads each exit.
The argv is fed to the real click parser in backend/tests/integration/test_theme_find_e2e.py.

The output-error class is reached through the module, so each test fails on its own while the
class does not exist.
"""

import json
import subprocess
from unittest.mock import patch

import pytest

import backend.core.cli_adapter as cli_adapter_mod
from backend.core.cli_adapter import CLIAdapter

MARKER = "CLI-OUTPUT-MARKER-51fd"

FOUND = {
    "success": True,
    "word": "cat",
    "normalized": "CAT",
    "at": "any",
    "lengths": [],
    "total": 1,
    "truncated": False,
    "results": [
        {
            "text": "cat nap",
            "normalized": "CATNAP",
            "length": 6,
            "score": 80,
            "list": "/lists/one.txt",
            "lists": ["/lists/one.txt"],
            "match": "word",
        }
    ],
}

REFUSAL = {"success": False, "code": "INVALID_OPTION", "error": "--at must be start, end or any"}


@pytest.fixture
def adapter(tmp_path):
    exe = tmp_path / "crossword"
    exe.touch()
    return CLIAdapter(cli_path=str(exe))


def _call(adapter, *args, stdout=None, returncode=0, **kwargs):
    """Run theme_find with _run_command patched; return (result, mock)."""
    out = json.dumps(FOUND) if stdout is None else stdout
    with patch.object(CLIAdapter, "_run_command", return_value=(out, "", returncode)) as mock:
        result = adapter.theme_find(*args, **kwargs)
    return result, mock


def _argv(mock):
    return mock.call_args[0][0]


def _values(argv, flag):
    """Every value that follows ``flag`` before the ``--``."""
    options = argv[: argv.index("--")]
    return [options[i + 1] for i, a in enumerate(options) if a == flag]


def test_argv_runs_theme_find_with_json_output(adapter):
    _, mock = _call(adapter, "cat", ["/lists/one.txt"])
    argv = _argv(mock)
    assert argv[:2] == ["theme", "find"]
    assert "--json-output" in argv[: argv.index("--")]


def test_argv_holds_each_list_path_in_the_order_given(adapter):
    _, mock = _call(adapter, "cat", ["/lists/two.txt", "/lists/one.txt"])
    assert _values(_argv(mock), "-w") == ["/lists/two.txt", "/lists/one.txt"]


@pytest.mark.parametrize("word", ["cat", "-ing", "--at"])
def test_argv_ends_with_the_double_hyphen_and_the_word(adapter, word):
    _, mock = _call(adapter, word, ["/lists/one.txt"])
    assert _argv(mock)[-2:] == ["--", word]


def test_argv_without_options_leaves_the_commands_defaults(adapter):
    _, mock = _call(adapter, "cat", ["/lists/one.txt"])
    argv = _argv(mock)
    assert _values(argv, "--at") in ([], ["any"])
    assert "--length" not in argv
    assert "--max-results" not in argv


def test_argv_holds_the_options_given(adapter):
    _, mock = _call(adapter, "cat", ["/lists/one.txt"], at="start", lengths=[6, 7], max_results=5)
    argv = _argv(mock)
    assert _values(argv, "--at") == ["start"]
    assert _values(argv, "--length") == ["6", "7"]
    assert _values(argv, "--max-results") == ["5"]


def test_option_values_of_any_type_reach_the_command_as_text(adapter):
    """Decision 44: the command judges the values."""
    _, mock = _call(adapter, "cat", ["/lists/one.txt"], at=3, lengths=[True], max_results=5.0)
    argv = _argv(mock)
    assert _values(argv, "--at") == ["3"]
    assert _values(argv, "--length") == ["True"]
    assert _values(argv, "--max-results") == ["5.0"]


def test_max_results_zero_is_handed_on_and_not_taken_for_absent(adapter):
    _, mock = _call(adapter, "cat", ["/lists/one.txt"], max_results=0)
    assert _values(_argv(mock), "--max-results") == ["0"]


def test_limit_is_sixty_seconds_and_exit_one_is_read_not_raised(adapter):
    _, mock = _call(adapter, "cat", ["/lists/one.txt"])
    assert mock.call_args.kwargs == {"timeout": 60, "check_success": False}


def test_exit_zero_returns_the_parsed_object(adapter):
    result, _ = _call(adapter, "cat", ["/lists/one.txt"])
    assert result == FOUND


def test_exit_one_returns_the_refusal_without_raising(adapter):
    result, _ = _call(adapter, "cat", ["/lists/one.txt"], stdout=json.dumps(REFUSAL), returncode=1)
    assert result == REFUSAL


@pytest.mark.parametrize(
    "stdout, returncode",
    [(MARKER, 0), ("", 2), ("[]", 0), ("1", 0), ('"x"', 0), ("null", 0)],
    ids=["not-json", "empty-exit-two", "array", "number", "string", "null"],
)
def test_output_that_is_not_one_object_raises_the_output_error(adapter, stdout, returncode):
    with pytest.raises(cli_adapter_mod.ThemeFindOutputError) as ei:
        _call(adapter, "cat", ["/lists/one.txt"], stdout=stdout, returncode=returncode)
    exc = ei.value
    assert str(exc) == "Theme find returned unreadable output"
    assert MARKER not in repr(exc)
    assert exc.__cause__ is None
    assert exc.__context__ is None or exc.__suppress_context__
    assert (isinstance(exc, RuntimeError), isinstance(exc, ValueError)) == (True, False)


def test_timeout_propagates_unchanged(adapter):
    exc = subprocess.TimeoutExpired(cmd="crossword", timeout=1)
    with patch.object(CLIAdapter, "_run_command", side_effect=exc):
        with pytest.raises(subprocess.TimeoutExpired) as ei:
            adapter.theme_find("cat", ["/lists/one.txt"])
    assert ei.value is exc
