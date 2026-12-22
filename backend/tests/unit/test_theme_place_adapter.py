"""
CLIAdapter.theme_suggest, .theme_place and .theme_short_entries: the argv they build and how they read each exit.

``_run_command`` is patched. The argv is fed to the real click parser by
backend/tests/integration/test_theme_placement_conflicts.py, whose routes run the real commands.
"""

import json
from pathlib import Path
from unittest.mock import patch

import pytest

import backend.core.cli_adapter as cli_adapter_mod
from backend.core.cli_adapter import CLIAdapter

DOCUMENT = {"grid": [["."] * 5 for _ in range(5)]}


@pytest.fixture
def adapter(tmp_path):
    exe = tmp_path / "crossword"
    exe.touch()
    return CLIAdapter(cli_path=str(exe))


def _call(method, *args, stdout='{"success": true}', returncode=0, **options):
    seen = {}

    def fake(argv, timeout=None, check_success=True):
        seen.update(argv=list(argv), check_success=check_success)
        seen["document"] = json.loads(Path(argv[2]).read_text(encoding="utf-8"))
        return stdout, "", returncode

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        return method(*args, **options), seen


def test_suggest_runs_theme_suggest_on_a_file_holding_the_document_as_given(adapter):
    document = {**DOCUMENT, "size": 5, "theme": {"entries": [{"text": "CAT", "centre": True}]}}
    _, seen = _call(adapter.theme_suggest, document, 3)
    assert seen["argv"][:2] == ["theme", "suggest"]
    assert seen["argv"][3:] == ["--json-output", "--max-suggestions", "3"]
    assert seen["document"] == document


def test_place_runs_theme_place_on_a_file_holding_the_document(adapter):
    _, seen = _call(adapter.theme_place, DOCUMENT, "CAT", 2, -1, "down")
    argv = seen["argv"]
    assert argv[:2] == ["theme", "place"]
    assert seen["document"] == DOCUMENT
    assert argv[3:] == ["--json-output", "--word=CAT", "--row=2", "--col=-1", "--direction=down"]
    assert seen["check_success"] is False


@pytest.mark.parametrize("mirror_ends", [True, False])
def test_place_passes_mirror_ends_to_the_command_only_when_asked(adapter, mirror_ends):
    _, seen = _call(adapter.theme_place, DOCUMENT, "CAT", 0, 0, "across", mirror_ends=mirror_ends)
    assert ("--mirror-ends" in seen["argv"]) is mirror_ends


def test_short_entries_passes_the_squares_as_one_json_list(adapter):
    _, seen = _call(adapter.theme_short_entries, DOCUMENT, [[0, 3], [4, 1]])
    argv = seen["argv"]
    assert argv[:2] == ["theme", "short-entries"]
    assert seen["document"] == DOCUMENT
    assert json.loads(argv[argv.index("--squares") + 1]) == [[0, 3], [4, 1]]


def test_exit_1_returns_the_refusal_parsed(adapter):
    refusal = {"success": False, "code": "PLACEMENT_CONFLICT", "error": "x", "conflicts": ["y"]}
    result, _ = _call(adapter.theme_place, DOCUMENT, "CAT", 0, 0, "across", stdout=json.dumps(refusal), returncode=1)
    assert result == refusal


@pytest.mark.parametrize("stdout", ["", "not json CLI-OUTPUT-MARKER", "[1]"])
def test_output_that_is_not_one_json_object_raises_without_quoting_it(adapter, stdout):
    with pytest.raises(cli_adapter_mod.FillCheckOutputError) as raised:
        _call(adapter.theme_place, DOCUMENT, "CAT", 0, 0, "across", stdout=stdout)
    assert "CLI-OUTPUT-MARKER" not in str(raised.value)
