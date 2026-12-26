"""
CLIAdapter.theme_fit: the list of theme entries not on the grid, with their places.

``_run_command`` is patched, so these pin the argv the adapter builds, the file it writes and how it
reads each exit. The argv is fed to the real click parser in
backend/tests/integration/test_theme_fit_e2e.py.
"""

import json
from pathlib import Path
from unittest.mock import patch

import pytest

import backend.core.cli_adapter as cli_adapter_mod
from backend.core.cli_adapter import CLIAdapter

DOCUMENT = {"size": 3, "grid": [["."] * 3 for _ in range(3)], "theme": {"entries": [{"text": "XYZ"}]}}
ANSWER = {"success": True, "entries": []}
REFUSAL = {"success": False, "code": "INVALID_THEME", "error": 'Invalid theme: "aside" must be true or false'}


@pytest.fixture
def adapter(tmp_path):
    exe = tmp_path / "crossword"
    exe.touch()
    return CLIAdapter(cli_path=str(exe))


def _call(adapter, lists=("/lists/one.txt",), stdout=None, returncode=0, **kwargs):
    seen = {}

    def fake(args, timeout=None, check_success=True, **run_options):
        seen.update(argv=list(args), timeout=timeout, check_success=check_success, run_options=run_options)
        seen["document"] = json.loads(Path(args[2]).read_text(encoding="utf-8"))
        return (json.dumps(ANSWER) if stdout is None else stdout), "", returncode

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        result = adapter.theme_fit(DOCUMENT, list(lists), **kwargs)
    return result, seen


def test_argv_runs_theme_fit_on_a_file_holding_the_document_as_given(adapter):
    _, seen = _call(adapter)
    assert seen["argv"][:2] == ["theme", "fit"]
    assert "--json-output" in seen["argv"]
    assert seen["document"] == DOCUMENT


def test_argv_holds_each_list_path_in_the_order_given(adapter):
    _, seen = _call(adapter, lists=["/lists/two.txt", "/lists/one.txt"])
    argv = seen["argv"]
    assert [argv[i + 1] for i, a in enumerate(argv) if a == "-w"] == ["/lists/two.txt", "/lists/one.txt"]


def test_the_minimum_score_is_passed_only_when_one_is_given(adapter):
    _, without = _call(adapter)
    _, with_it = _call(adapter, min_score=50)
    assert "--min-score" not in without["argv"]
    assert with_it["argv"][with_it["argv"].index("--min-score") + 1] == "50"


def test_the_short_entry_cut_off_is_passed_only_when_one_is_given(adapter):
    _, without = _call(adapter, min_score=50)
    _, with_it = _call(adapter, min_score=50, any_score_up_to=3)
    assert "--any-score-up-to" not in without["argv"]
    assert with_it["argv"][with_it["argv"].index("--any-score-up-to") + 1] == "3"


def test_the_file_is_gone_after_the_call(adapter):
    _, seen = _call(adapter)
    assert not Path(seen["argv"][2]).exists()


def test_the_command_gets_at_least_its_budget_and_time_to_read_the_lists(adapter):
    from cli.src.core.theme_fit import BUDGET_SECONDS

    _, seen = _call(adapter)
    assert seen["timeout"] >= BUDGET_SECONDS + 30
    assert seen["check_success"] is False


def test_exit_1_returns_the_refusal_parsed_and_does_not_raise(adapter):
    result, _ = _call(adapter, stdout=json.dumps(REFUSAL), returncode=1)
    assert result == REFUSAL


@pytest.mark.parametrize("stdout", ["", "not json CLI-OUTPUT-MARKER", "[1, 2]"])
def test_output_that_is_not_one_json_object_raises_without_quoting_it(adapter, stdout):
    with pytest.raises(cli_adapter_mod.FillCheckOutputError) as raised:
        _call(adapter, stdout=stdout)
    assert "CLI-OUTPUT-MARKER" not in str(raised.value)


@pytest.mark.parametrize("word", ["Tina Fey", ""], ids=["a word", "an empty string"])
def test_a_word_is_passed_as_given_and_its_run_replaces_the_one_before(adapter, word):
    _, seen = _call(adapter, word=word)
    argv = seen["argv"]
    assert argv.count("--word") == 1
    assert argv[argv.index("--word") + 1] == word
    assert seen["run_options"] == {"replaces_previous": True}


@pytest.mark.parametrize("kwargs", [{}, {"word": None}], ids=["left out", "None"])
def test_without_a_word_none_is_passed_and_the_run_replaces_nothing(adapter, kwargs):
    _, seen = _call(adapter, **kwargs)
    assert "--word" not in seen["argv"]
    assert seen["run_options"].get("replaces_previous", False) is False


@pytest.mark.parametrize(
    "kwargs, timeout_name",
    [
        ({}, "THEME_FIT_TIMEOUT"),
        ({"word": None}, "THEME_FIT_TIMEOUT"),
        ({"word": "Tina Fey"}, "THEME_FIT_WORD_TIMEOUT"),
        ({"word": ""}, "THEME_FIT_WORD_TIMEOUT"),
    ],
    ids=["left out", "None", "a word", "an empty string"],
)
def test_only_a_search_for_a_word_is_given_the_word_s_timeout(adapter, kwargs, timeout_name):
    _, seen = _call(adapter, **kwargs)
    assert seen["timeout"] == getattr(cli_adapter_mod, timeout_name)


def test_the_list_of_the_whole_set_keeps_the_timeout_it_had():
    # The value on a7deb790, before there was a search for a word: git show a7deb790:backend/core/cli_adapter.py
    assert cli_adapter_mod.THEME_FIT_TIMEOUT == 60


def test_a_search_for_a_word_is_waited_for_as_long_as_its_budgets_can_add_up_to():
    from cli.src.core.area_search import CORNER_SECONDS
    from cli.src.core.theme_fit import BUDGET_SECONDS, CORNERS_BUDGET_SECONDS

    # Four corners for the grid as it stands, and four for the place that has begun when the seconds have passed.
    one_grid = 4 * CORNER_SECONDS
    assert cli_adapter_mod.THEME_FIT_WORD_TIMEOUT >= BUDGET_SECONDS + one_grid + CORNERS_BUDGET_SECONDS + one_grid
