"""
CLIAdapter.theme_report (milestone-1 theme-set spec, section 4, Decision 14).

``_run_command`` is patched, so these pin the argv the adapter builds, the temp file it
hands the CLI, and how it reads each exit. The adapter writes the dict it is given as it
is; choosing ``size`` and ``theme`` out of a request body is the route's work (see
backend/tests/unit/test_theme_report_routes.py). The argv is fed to the real click parser
in backend/tests/integration/test_theme_report_e2e.py.

The output-error class is reached through the module, so each test fails on its own while
the class does not exist.
"""

import json
import subprocess
from pathlib import Path
from unittest.mock import patch

import pytest

import backend.core.cli_adapter as cli_adapter_mod
from backend.core.cli_adapter import CLIAdapter

MARKER = "CLI-OUTPUT-MARKER-8e1c"

# Task 4's example, transcribed from the spec's worked example. Not computed.
THEME = {
    "title": "Thirty Rock",
    "entries": [
        {"text": "Tina Fey"},
        {"text": "AMYPOEHLER"},
        {"text": "café au lait"},
        {"text": "Kenneth", "centre": True},
        {"text": "tinafey"},
        {"text": "Hi"},
        {"text": "It's a Wonderful Life", "revealer": True},
    ],
}

EXPECTED = {
    "success": True,
    "size": 15,
    "title": "Thirty Rock",
    "entries": [
        {
            "index": 0,
            "text": "Tina Fey",
            "normalized": "TINAFEY",
            "length": 7,
            "centre": False,
            "revealer": False,
            "status": "orphan",
        },
        {
            "index": 1,
            "text": "AMYPOEHLER",
            "normalized": "AMYPOEHLER",
            "length": 10,
            "centre": False,
            "revealer": False,
            "status": "paired",
        },
        {
            "index": 2,
            "text": "café au lait",
            "normalized": "CAFEAULAIT",
            "length": 10,
            "centre": False,
            "revealer": False,
            "status": "paired",
        },
        {
            "index": 3,
            "text": "Kenneth",
            "normalized": "KENNETH",
            "length": 7,
            "centre": True,
            "revealer": False,
            "status": "centre",
        },
        {
            "index": 4,
            "text": "tinafey",
            "normalized": "TINAFEY",
            "length": 7,
            "centre": False,
            "revealer": False,
            "status": "duplicate",
        },
        {
            "index": 5,
            "text": "Hi",
            "normalized": "HI",
            "length": 2,
            "centre": False,
            "revealer": False,
            "status": "too_short",
        },
        {
            "index": 6,
            "text": "It's a Wonderful Life",
            "normalized": "ITSAWONDERFULLIFE",
            "length": 17,
            "centre": False,
            "revealer": True,
            "status": "too_long",
        },
    ],
    "lengths": [{"length": 7, "indexes": [0]}, {"length": 10, "indexes": [1, 2]}],
    "orphans": [0],
    "centre": {"index": 3, "fits": True},
}

REFUSAL = {
    "success": False,
    "code": "INVALID_THEME",
    "error": 'Invalid theme: "centre" must be true or false',
}


@pytest.fixture
def adapter(tmp_path):
    exe = tmp_path / "crossword"
    exe.touch()
    return CLIAdapter(cli_path=str(exe))


class TestThemeReport:
    """Decision 14: the adapter runs ``theme report`` on a temporary file."""

    DOC = {"size": 15, "theme": THEME}
    # The adapter writes what it is given; this one has keys the route would have left out.
    WHOLE = {
        "size": 15,
        "grid": [["."] * 15 for _ in range(15)],
        "clues": {"0,0,across": {"text": "A clue", "answer": "?????"}},
        "theme": THEME,
    }

    def _call(self, adapter, stdout, returncode=0, document=None):
        """Run theme_report with _run_command patched; return (result, mock, seen)."""
        seen = {}

        def fake(args, timeout=None, check_success=True):
            path = Path(args[2])
            seen["path"] = path
            seen["existed"] = path.exists()
            seen["content"] = json.loads(path.read_text()) if path.exists() else None
            return stdout, "", returncode

        with patch.object(CLIAdapter, "_run_command", side_effect=fake) as mock:
            result = adapter.theme_report(self.DOC if document is None else document)
        return result, mock, seen

    def test_argv(self, adapter):
        _, mock, seen = self._call(adapter, json.dumps(EXPECTED))
        assert mock.call_args[0][0] == ["theme", "report", str(seen["path"]), "--json-output"]

    def test_timeout_is_sixty(self, adapter):
        _, mock, _ = self._call(adapter, json.dumps(EXPECTED))
        assert mock.call_args.kwargs["timeout"] == 60

    def test_check_success_is_false_so_exit_one_is_read_not_raised(self, adapter):
        _, mock, _ = self._call(adapter, json.dumps(EXPECTED))
        assert mock.call_args.kwargs["check_success"] is False

    def test_temp_file_held_the_document_during_the_call(self, adapter):
        _, _, seen = self._call(adapter, json.dumps(EXPECTED))
        assert (seen["existed"], seen["path"].suffix, seen["content"]) == (True, ".json", self.DOC)

    def test_adapter_writes_the_dict_as_given_with_extra_keys(self, adapter):
        """Picking size and theme is the route's work; the adapter does not filter."""
        _, _, seen = self._call(adapter, json.dumps(EXPECTED), document=self.WHOLE)
        assert seen["content"] == self.WHOLE

    def test_temp_file_removed_after_success(self, adapter):
        _, _, seen = self._call(adapter, json.dumps(EXPECTED))
        assert seen["path"].exists() is False

    def test_temp_file_removed_after_non_json(self, adapter):
        seen = {}

        def fake(args, timeout=None, check_success=True):
            seen["path"] = Path(args[2])
            return MARKER, "", 0

        with patch.object(CLIAdapter, "_run_command", side_effect=fake):
            with pytest.raises(cli_adapter_mod.ThemeReportOutputError):
                adapter.theme_report(self.DOC)
        assert seen["path"].exists() is False

    def test_temp_file_removed_after_run_command_raised(self, adapter):
        seen = {}

        def fake(args, timeout=None, check_success=True):
            seen["path"] = Path(args[2])
            seen["existed"] = seen["path"].exists()
            raise subprocess.TimeoutExpired(cmd="crossword", timeout=1)

        with patch.object(CLIAdapter, "_run_command", side_effect=fake):
            with pytest.raises(subprocess.TimeoutExpired):
                adapter.theme_report(self.DOC)
        assert (seen["existed"], seen["path"].exists()) == (True, False)

    def test_exit_zero_returns_the_parsed_dict(self, adapter):
        result, _, _ = self._call(adapter, json.dumps(EXPECTED), returncode=0)
        assert result == EXPECTED

    def test_exit_one_refusal_returns_the_dict_without_raising(self, adapter):
        result, _, _ = self._call(adapter, json.dumps(REFUSAL), returncode=1)
        assert result == REFUSAL

    def test_non_json_output_raises_the_output_error_with_a_fixed_message_and_no_leak(self, adapter):
        def fake(args, timeout=None, check_success=True):
            return MARKER, "", 0

        with patch.object(CLIAdapter, "_run_command", side_effect=fake):
            with pytest.raises(cli_adapter_mod.ThemeReportOutputError) as ei:
                adapter.theme_report(self.DOC)
        exc = ei.value
        assert str(exc) == "Theme report returned unreadable output"
        assert MARKER not in str(exc)
        assert MARKER not in repr(exc)
        assert MARKER not in repr(exc.args)
        assert exc.__suppress_context__ is True

    def test_the_output_error_is_a_runtime_error_and_not_a_value_error(self, adapter):
        """JSONDecodeError is a ValueError; the route must be able to tell the two apart."""
        with patch.object(CLIAdapter, "_run_command", return_value=(MARKER, "", 0)):
            with pytest.raises(cli_adapter_mod.ThemeReportOutputError) as ei:
                adapter.theme_report(self.DOC)
        assert (isinstance(ei.value, RuntimeError), isinstance(ei.value, ValueError)) == (True, False)

    def test_empty_stdout_with_exit_two_raises_the_output_error(self, adapter):
        with patch.object(CLIAdapter, "_run_command", return_value=("", "", 2)):
            with pytest.raises(cli_adapter_mod.ThemeReportOutputError):
                adapter.theme_report(self.DOC)

    @pytest.mark.parametrize(
        "stdout",
        ["[]", "1", json.dumps("x"), "null"],
        ids=["array", "number", "string", "null"],
    )
    def test_json_that_is_not_an_object_raises_the_output_error(self, adapter, stdout):
        with patch.object(CLIAdapter, "_run_command", return_value=(stdout, "", 0)):
            with pytest.raises(cli_adapter_mod.ThemeReportOutputError) as ei:
                adapter.theme_report(self.DOC)
        assert str(ei.value) == "Theme report returned unreadable output"
        assert isinstance(ei.value, ValueError) is False

    def test_timeout_propagates_unchanged(self, adapter):
        exc = subprocess.TimeoutExpired(cmd="crossword", timeout=1)
        with patch.object(CLIAdapter, "_run_command", side_effect=exc):
            with pytest.raises(subprocess.TimeoutExpired) as ei:
                adapter.theme_report(self.DOC)
        assert ei.value is exc
