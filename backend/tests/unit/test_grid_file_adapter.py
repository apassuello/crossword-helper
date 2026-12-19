"""
CLIAdapter.import_grid and CLIAdapter.export_grid_json (#114).

``_run_command`` is patched, so these pin the argv the adapter builds, the temp file it
hands the CLI, and how it reads each exit. The argv is fed to the real click parser in
backend/tests/integration/test_grid_file_e2e.py.
"""

import json
import subprocess
from pathlib import Path
from unittest.mock import patch

import pytest

from backend.core.cli_adapter import CLIAdapter, GridFileOutputError


@pytest.fixture
def adapter(tmp_path):
    exe = tmp_path / "crossword"
    exe.touch()
    return CLIAdapter(cli_path=str(exe))


def _fake(seen, stdout, stderr="", returncode=0, reader=Path.read_text):
    def fake(args, timeout=None, check_success=True):
        seen["args"] = list(args)
        seen["check_success"] = check_success
        path = Path(args[1])
        seen["path"] = path
        seen["content"] = reader(path) if path.exists() else None
        return stdout, stderr, returncode

    return fake


class TestImportGrid:
    TEXT = '{"size": 3, "grid": [["C","A","T"],[".","#","."],[".",".","."]], "clues": null}'
    OK = {"success": True, "size": 3, "grid": [["C", "A", "T"], [".", "#", "."], [".", ".", "."]], "clues": None}

    def _call(self, adapter, stdout, returncode=0, text=TEXT):
        seen = {}
        with patch.object(CLIAdapter, "_run_command", side_effect=_fake(seen, stdout, returncode=returncode)):
            result = adapter.import_grid(text)
        return result, seen

    def test_argv(self, adapter):
        _, seen = self._call(adapter, json.dumps(self.OK))
        assert seen["args"] == ["import-grid", str(seen["path"])]

    def test_check_success_is_false_so_exit_one_is_read_not_raised(self, adapter):
        _, seen = self._call(adapter, json.dumps(self.OK))
        assert seen["check_success"] is False

    def test_the_temp_file_holds_the_text_exactly(self, adapter):
        text = '  {"size": 3}\né'  # unparsed and not even JSON: the CLI judges it
        _, seen = self._call(adapter, json.dumps(self.OK), text=text)
        assert seen["content"] == text

    def test_the_temp_file_is_removed(self, adapter):
        _, seen = self._call(adapter, json.dumps(self.OK))
        assert not seen["path"].exists()

    def test_exit_zero_returns_the_parsed_object(self, adapter):
        result, _ = self._call(adapter, json.dumps(self.OK))
        assert result == self.OK

    def test_exit_one_returns_the_refusal(self, adapter):
        refusal = {"success": False, "error": "Invalid grid size: 2. Must be between 3 and 25."}
        result, _ = self._call(adapter, json.dumps(refusal), returncode=1)
        assert result == refusal

    @pytest.mark.parametrize("stdout", ["", "Traceback (most recent call last):", "[1, 2]"])
    def test_output_that_is_not_one_json_object_raises(self, adapter, stdout):
        with pytest.raises(GridFileOutputError) as ei:
            self._call(adapter, stdout, returncode=2)
        assert str(ei.value) == "Grid import returned unreadable output"
        assert not isinstance(ei.value, ValueError)

    def test_a_timeout_propagates(self, adapter):
        with patch.object(CLIAdapter, "_run_command", side_effect=subprocess.TimeoutExpired("x", 60)):
            with pytest.raises(subprocess.TimeoutExpired):
                adapter.import_grid(self.TEXT)


class TestExportGridJson:
    DOC = {"size": 3, "grid": [["C", "A", "T"], [".", "#", "."], [".", ".", "."]], "clues": {}}
    CONTENT = '{\n  "size": 3\n}\n'

    def _call(self, adapter, stdout="", stderr="", returncode=0, allow_nonstandard=False):
        seen = {}
        fake = _fake(seen, stdout, stderr, returncode, reader=lambda p: json.loads(p.read_text()))
        with patch.object(CLIAdapter, "_run_command", side_effect=fake):
            result = adapter.export_grid_json(self.DOC, allow_nonstandard=allow_nonstandard)
        return result, seen

    def test_argv_standard(self, adapter):
        _, seen = self._call(adapter, self.CONTENT)
        assert seen["args"] == ["export", str(seen["path"]), "--format", "json", "-o", "-"]

    def test_argv_allow_nonstandard_is_appended_last(self, adapter):
        _, seen = self._call(adapter, self.CONTENT, allow_nonstandard=True)
        assert seen["args"] == ["export", str(seen["path"]), "--format", "json", "-o", "-", "--allow-nonstandard"]

    def test_the_temp_file_holds_the_grid_data_and_is_removed(self, adapter):
        _, seen = self._call(adapter, self.CONTENT)
        assert (seen["content"], seen["path"].exists()) == (self.DOC, False)

    def test_exit_zero_returns_stdout_unchanged_as_content(self, adapter):
        result, _ = self._call(adapter, self.CONTENT)
        assert result == {"success": True, "content": self.CONTENT}

    def test_exit_one_returns_the_last_error_line_without_its_prefix(self, adapter):
        stderr = "Error: Grid must be 3×3, got 2 rows\nHint: something\n"
        result, _ = self._call(adapter, "", stderr, returncode=1)
        assert result == {"success": False, "error": "Grid must be 3×3, got 2 rows"}

    def test_exit_one_with_no_error_line_gives_a_fixed_message(self, adapter):
        result, _ = self._call(adapter, "", "Traceback (most recent call last):\n  boom\n", returncode=1)
        assert result == {"success": False, "error": "Export failed"}


class TestExportGridHtml:
    DOC = TestExportGridJson.DOC
    PAGE = "<!DOCTYPE html>\n"

    def _call(self, adapter, stdout=PAGE, stderr="", returncode=0, **options):
        seen = {}
        fake = _fake(seen, stdout, stderr, returncode, reader=lambda p: json.loads(p.read_text()))
        with patch.object(CLIAdapter, "_run_command", side_effect=fake):
            result = adapter.export_grid_html(self.DOC, **options)
        return result, seen

    def test_argv_of_the_puzzle_page(self, adapter):
        _, seen = self._call(adapter)
        assert seen["args"] == ["export", str(seen["path"]), "--format", "html", "-o", "-"]

    def test_argv_of_the_solution_page(self, adapter):
        _, seen = self._call(adapter, solution=True, allow_nonstandard=True)
        assert seen["args"][3:] == ["html", "-o", "-", "--solution", "--allow-nonstandard"]

    def test_the_warning_lines_come_back_without_their_prefix(self, adapter):
        stderr = "Warning: No clue: 3 Across.\nsomething else\nWarning: Clue written for other letters: 1 Down.\n"
        result, _ = self._call(adapter, stderr=stderr)
        assert result == {
            "success": True,
            "content": self.PAGE,
            "warnings": ["No clue: 3 Across.", "Clue written for other letters: 1 Down."],
        }

    def test_no_warning_is_an_empty_list(self, adapter):
        assert self._call(adapter)[0]["warnings"] == []

    def test_a_refusal_is_read_as_for_json(self, adapter):
        result, seen = self._call(adapter, "", "Error: bad clue\n", returncode=1)
        assert result == {"success": False, "error": "bad clue"}
        assert not seen["path"].exists()
