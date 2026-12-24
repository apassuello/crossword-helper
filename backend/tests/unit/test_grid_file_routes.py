"""
Route tests for POST /api/grid/import and POST /api/grid/export (#114).

The subprocess layer is mocked at class level (CLIAdapter._run_command), so the real
adapter's handling runs. Every row asserts the status code first.
"""

import json
import subprocess
from unittest.mock import patch

import pytest

from backend.api import grid_file_routes
from backend.core.cli_adapter import CLIAdapter

IMPORT = "/api/grid/import"
EXPORT = "/api/grid/export"
GRID = [["C", "A", "T"], [".", "#", "."], [".", ".", "."]]
MARKER = "NOT-JSON-MARKER-91c2"
THEME = {"entries": [{"text": "TINAFEY"}, {"text": "AMYPOEHLER"}]}
# Unsorted and doubled, so a route that rewrote the list would be seen (novice-readiness spec, section 3.10).
THEME_CELLS = [[2, 0], [0, 1], [0, 1]]
ANY_THEME_CELLS = [THEME_CELLS, [], None, "x"]
ANY_THEME_CELLS_IDS = ["marks", "empty-list", "null", "string"]


@pytest.fixture
def client():
    from backend.app import create_app

    app = create_app(testing=True)
    with app.test_client() as c:
        yield c


def _post(client, url, body):
    return client.post(url, data=json.dumps(body), content_type="application/json")


def _error(resp):
    err = resp.get_json()["error"]
    return err["code"], err["message"]


def _patched(stdout, stderr="", returncode=0):
    return patch.object(CLIAdapter, "_run_command", return_value=(stdout, stderr, returncode))


# ---------------------------------------------------------------------------
# Shared body checks (both routes)
# ---------------------------------------------------------------------------


@pytest.mark.parametrize("url", [IMPORT, EXPORT])
class TestBody:
    def test_not_json_content_type_is_400(self, client, url):
        resp = client.post(url, data="x", content_type="text/plain")
        assert resp.status_code == 400
        assert _error(resp)[0] == "INVALID_CONTENT_TYPE"

    def test_unparsable_body_is_400(self, client, url):
        resp = client.post(url, data="{oops", content_type="application/json")
        assert resp.status_code == 400
        assert _error(resp)[0] == "INVALID_JSON"

    def test_null_body_is_400(self, client, url):
        resp = client.post(url, data="null", content_type="application/json")
        assert resp.status_code == 400
        assert _error(resp)[0] == "EMPTY_BODY"

    def test_non_object_body_is_400(self, client, url):
        resp = client.post(url, data="[1]", content_type="application/json")
        assert resp.status_code == 400
        assert _error(resp) == ("INVALID_JSON", "Request body must be a JSON object")


# ---------------------------------------------------------------------------
# /api/grid/import
# ---------------------------------------------------------------------------


class TestImport:
    def test_success_replies_200_with_size_grid_and_clues(self, client):
        cli = {"success": True, "size": 3, "grid": GRID, "clues": None}
        with _patched(json.dumps(cli)):
            resp = _post(client, IMPORT, {"text": "{}"})
        assert resp.status_code == 200
        assert resp.get_json() == {"size": 3, "grid": GRID, "clues": None}

    def test_success_with_no_clues_key_has_none_in_the_reply(self, client):
        with _patched(json.dumps({"success": True, "size": 3, "grid": GRID})):
            resp = _post(client, IMPORT, {"text": "{}"})
        assert resp.status_code == 200
        assert "clues" not in resp.get_json()

    def test_a_refused_file_is_400_invalid_grid_with_the_cli_message(self, client):
        refusal = {"success": False, "error": "Invalid grid size: 2. Must be between 3 and 25."}
        with _patched(json.dumps(refusal), returncode=1):
            resp = _post(client, IMPORT, {"text": "{}"})
        assert resp.status_code == 400
        assert _error(resp) == ("INVALID_GRID", "Invalid grid size: 2. Must be between 3 and 25.")

    @pytest.mark.parametrize("theme", [THEME, {}, None], ids=["theme-set", "empty-object", "null"])
    def test_theme_in_the_cli_result_is_copied_to_the_reply_unchanged(self, client, theme):
        cli = {"success": True, "size": 3, "grid": GRID, "theme": theme}
        with _patched(json.dumps(cli)):
            resp = _post(client, IMPORT, {"text": "{}"})
        assert resp.status_code == 200
        body = resp.get_json()
        assert "theme" in body
        assert body["theme"] == theme

    def test_no_theme_key_in_the_cli_result_means_no_theme_key_in_the_reply(self, client):
        with _patched(json.dumps({"success": True, "size": 3, "grid": GRID, "clues": None})):
            resp = _post(client, IMPORT, {"text": "{}"})
        assert resp.status_code == 200
        assert "theme" not in resp.get_json()

    def test_a_theme_refusal_is_400_invalid_grid_with_the_cli_message(self, client):
        message = 'Invalid grid data: "theme" must be an object'
        with _patched(json.dumps({"success": False, "error": message}), returncode=1):
            resp = _post(client, IMPORT, {"text": "{}"})
        assert resp.status_code == 400
        assert _error(resp) == ("INVALID_GRID", message)

    @pytest.mark.parametrize("theme_cells", ANY_THEME_CELLS, ids=ANY_THEME_CELLS_IDS)
    def test_theme_cells_in_the_cli_result_are_copied_to_the_reply_unchanged(self, client, theme_cells):
        cli = {"success": True, "size": 3, "grid": GRID, "theme_cells": theme_cells}
        with _patched(json.dumps(cli)):
            resp = _post(client, IMPORT, {"text": "{}"})
        assert resp.status_code == 200
        body = resp.get_json()
        assert "theme_cells" in body
        assert body["theme_cells"] == theme_cells

    def test_no_theme_cells_key_in_the_cli_result_means_none_in_the_reply(self, client):
        with _patched(json.dumps({"success": True, "size": 3, "grid": GRID})):
            resp = _post(client, IMPORT, {"text": "{}"})
        assert resp.status_code == 200
        assert "theme_cells" not in resp.get_json()

    @pytest.mark.parametrize("body", [{}, {"text": 5}, {"text": None}])
    def test_text_that_is_not_a_string_is_400(self, client, body):
        resp = _post(client, IMPORT, body)
        assert resp.status_code == 400
        assert _error(resp) == ("MISSING_PARAMETER", "Field 'text' must be a string")

    def test_text_over_the_limit_is_400_and_never_reaches_the_cli(self, client):
        with patch.object(CLIAdapter, "_run_command") as run:
            resp = _post(client, IMPORT, {"text": "x" * (grid_file_routes.MAX_IMPORT_TEXT + 1)})
        assert resp.status_code == 400
        assert _error(resp) == ("INVALID_GRID", "The grid file is too large to import")
        run.assert_not_called()

    def test_unreadable_cli_output_is_500_and_carries_none_of_it(self, client):
        with _patched(MARKER, returncode=2):
            resp = _post(client, IMPORT, {"text": "{}"})
        assert resp.status_code == 500
        assert _error(resp) == ("INTERNAL_ERROR", "Grid import returned unreadable output")
        assert MARKER not in resp.get_data(as_text=True)

    def test_timeout_is_504(self, client):
        with patch.object(CLIAdapter, "_run_command", side_effect=subprocess.TimeoutExpired("x", 60)):
            resp = _post(client, IMPORT, {"text": "{}"})
        assert resp.status_code == 504
        assert _error(resp) == ("TIMEOUT", "Grid import timed out")

    def test_any_other_failure_is_500(self, client):
        with patch.object(CLIAdapter, "_run_command", side_effect=OSError(MARKER)):
            resp = _post(client, IMPORT, {"text": "{}"})
        assert resp.status_code == 500
        assert _error(resp) == ("INTERNAL_ERROR", "Grid import failed")
        assert MARKER not in resp.get_data(as_text=True)


# ---------------------------------------------------------------------------
# /api/grid/export
# ---------------------------------------------------------------------------


class TestExport:
    BODY = {"size": 3, "grid": GRID, "clues": {}}
    CONTENT = '{\n  "size": 3\n}\n'

    def test_success_replies_200_with_the_cli_stdout_as_content(self, client):
        with _patched(self.CONTENT):
            resp = _post(client, EXPORT, self.BODY)
        assert resp.status_code == 200
        assert resp.get_json() == {"content": self.CONTENT}

    @pytest.mark.parametrize("size,flag", [(3, True), (15, False)])
    def test_allow_nonstandard_follows_the_size(self, client, size, flag):
        body = {"size": size, "grid": [["."] * size for _ in range(size)]}
        with _patched(self.CONTENT) as run:
            _post(client, EXPORT, body)
        assert ("--allow-nonstandard" in run.call_args[0][0]) is flag

    def test_only_size_grid_and_clues_reach_the_cli(self, client):
        seen = {}

        def fake(args, timeout=None, check_success=True):
            with open(args[1]) as f:
                seen["doc"] = json.load(f)
            return self.CONTENT, "", 0

        body = {**self.BODY, "numbering": {"0,0": 9}, "extra": 1}
        with patch.object(CLIAdapter, "_run_command", side_effect=fake):
            _post(client, EXPORT, body)
        assert seen["doc"] == self.BODY

    def test_no_clues_key_sends_none(self, client):
        seen = {}

        def fake(args, timeout=None, check_success=True):
            with open(args[1]) as f:
                seen["doc"] = json.load(f)
            return self.CONTENT, "", 0

        with patch.object(CLIAdapter, "_run_command", side_effect=fake):
            _post(client, EXPORT, {"size": 3, "grid": GRID})
        assert "clues" not in seen["doc"]

    @pytest.mark.parametrize("theme", [THEME, {}, [], None], ids=["theme-set", "empty-object", "array", "null"])
    def test_a_request_theme_reaches_the_cli_whatever_its_value(self, client, theme):
        seen = {}

        def fake(args, timeout=None, check_success=True):
            with open(args[1]) as f:
                seen["doc"] = json.load(f)
            return self.CONTENT, "", 0

        with patch.object(CLIAdapter, "_run_command", side_effect=fake):
            resp = _post(client, EXPORT, {**self.BODY, "theme": theme})
        assert resp.status_code == 200
        assert "theme" in seen["doc"]
        assert seen["doc"]["theme"] == theme

    def test_no_theme_in_the_request_means_no_theme_key_for_the_cli(self, client):
        seen = {}

        def fake(args, timeout=None, check_success=True):
            with open(args[1]) as f:
                seen["doc"] = json.load(f)
            return self.CONTENT, "", 0

        with patch.object(CLIAdapter, "_run_command", side_effect=fake):
            resp = _post(client, EXPORT, self.BODY)
        assert resp.status_code == 200
        assert "theme" not in seen["doc"]

    def test_a_theme_refusal_is_400_invalid_grid_with_the_cli_message(self, client):
        stderr = 'Error: Invalid grid data: "theme" must be an object\n'
        with _patched("", stderr, returncode=1):
            resp = _post(client, EXPORT, {**self.BODY, "theme": []})
        assert resp.status_code == 400
        assert _error(resp) == ("INVALID_GRID", 'Invalid grid data: "theme" must be an object')

    @pytest.mark.parametrize("file_format", ["json", "html"])
    @pytest.mark.parametrize("theme_cells", ANY_THEME_CELLS, ids=ANY_THEME_CELLS_IDS)
    def test_request_theme_cells_reach_the_cli_whatever_their_value(self, client, theme_cells, file_format):
        seen = {}

        def fake(args, timeout=None, check_success=True):
            with open(args[1]) as f:
                seen["doc"] = json.load(f)
            return self.CONTENT, "", 0

        with patch.object(CLIAdapter, "_run_command", side_effect=fake):
            resp = _post(client, EXPORT, {**self.BODY, "theme_cells": theme_cells, "format": file_format})
        assert resp.status_code == 200
        assert "theme_cells" in seen["doc"]
        assert seen["doc"]["theme_cells"] == theme_cells

    @pytest.mark.parametrize("file_format", ["json", "html"])
    def test_no_theme_cells_in_the_request_means_none_for_the_cli(self, client, file_format):
        seen = {}

        def fake(args, timeout=None, check_success=True):
            with open(args[1]) as f:
                seen["doc"] = json.load(f)
            return self.CONTENT, "", 0

        with patch.object(CLIAdapter, "_run_command", side_effect=fake):
            resp = _post(client, EXPORT, {**self.BODY, "format": file_format})
        assert resp.status_code == 200
        assert "theme_cells" not in seen["doc"]

    @pytest.mark.parametrize("solution", [True, False])
    def test_html_replies_with_the_page_and_the_warnings(self, client, solution):
        with _patched("<!DOCTYPE html>", "Warning: No clue: 1 Across.\n") as run:
            resp = _post(client, EXPORT, {**self.BODY, "format": "html", "solution": solution})
        assert resp.status_code == 200
        assert resp.get_json() == {"content": "<!DOCTYPE html>", "warnings": ["No clue: 1 Across."]}
        assert ("--solution" in run.call_args[0][0]) is solution

    @pytest.mark.parametrize(
        "extra,message",
        [
            ({"format": "pdf"}, "Field 'format' must be 'json' or 'html'"),
            ({"format": ["html"]}, "Field 'format' must be 'json' or 'html'"),
            ({"format": "html", "solution": "yes"}, "Field 'solution' must be true or false"),
        ],
    )
    def test_an_unknown_format_or_solution_is_400_and_never_reaches_the_cli(self, client, extra, message):
        with patch.object(CLIAdapter, "_run_command") as run:
            resp = _post(client, EXPORT, {**self.BODY, **extra})
        assert resp.status_code == 400
        assert _error(resp) == ("INVALID_REQUEST", message)
        run.assert_not_called()

    def test_a_request_the_validator_refuses_is_400_and_never_reaches_the_cli(self, client):
        with patch.object(CLIAdapter, "_run_command") as run:
            resp = _post(client, EXPORT, {"grid": GRID})
        assert resp.status_code == 400
        assert _error(resp) == ("INVALID_GRID", "Field 'size' is required")
        run.assert_not_called()

    def test_a_cli_refusal_is_400_with_its_message(self, client):
        with _patched("", 'Error: Invalid clue "9,9,across": bad\n', returncode=1):
            resp = _post(client, EXPORT, self.BODY)
        assert resp.status_code == 400
        assert _error(resp) == ("INVALID_GRID", 'Invalid clue "9,9,across": bad')

    def test_timeout_is_504(self, client):
        with patch.object(CLIAdapter, "_run_command", side_effect=subprocess.TimeoutExpired("x", 60)):
            resp = _post(client, EXPORT, self.BODY)
        assert resp.status_code == 504
        assert _error(resp) == ("TIMEOUT", "Grid export timed out")

    def test_any_other_failure_is_500(self, client):
        with patch.object(CLIAdapter, "_run_command", side_effect=OSError(MARKER)):
            resp = _post(client, EXPORT, self.BODY)
        assert resp.status_code == 500
        assert _error(resp) == ("INTERNAL_ERROR", "Grid export failed")
        assert MARKER not in resp.get_data(as_text=True)
