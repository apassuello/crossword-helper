"""
Real-subprocess seam tests for POST /api/grid/import and POST /api/grid/export (#114).

Flask test client -> real CLIAdapter -> real CLI subprocess. Nothing is mocked, except
in the argv contract tests, which capture the adapter's argv and feed it to the real
click parser in-process (.claude/CLAUDE.md, "Seam tests").

Deliberately UNMARKED (no `slow`): it must run in the default suite.
"""

import json
from unittest.mock import patch

import pytest
from click.testing import CliRunner

from backend.core.cli_adapter import CLIAdapter

GRID = [["C", "A", "T"], [".", "#", "."], [".", ".", "."]]
CLUES = {"0,0,across": {"text": "Feline", "answer": "CAT"}}
THEME = {"entries": [{"text": "TINAFEY"}, {"text": "AMYPOEHLER"}]}


@pytest.fixture
def client():
    from backend.app import create_app

    app = create_app(testing=True)
    with app.test_client() as c:
        yield c


def _post(client, url, body):
    return client.post(url, data=json.dumps(body), content_type="application/json")


def _real_argv(run, tmp_path, file_text):
    """The adapter's argv with its (deleted) temp path swapped for a real file."""
    argv = list(run.call_args[0][0])
    real = tmp_path / "grid.json"
    real.write_text(file_text)
    argv[1] = str(real)
    return argv


def test_import_argv_contract_real_click_parser_accepts_the_adapters_arguments(tmp_path):
    from cli.src.cli import cli

    text = json.dumps({"size": 3, "grid": GRID})
    with patch.object(CLIAdapter, "_run_command", return_value=('{"success": true}', "", 0)) as run:
        CLIAdapter().import_grid(text)

    result = CliRunner().invoke(cli, _real_argv(run, tmp_path, text))

    assert result.exit_code == 0, result.output
    assert json.loads(result.output) == {"success": True, "size": 3, "grid": GRID}


def test_export_argv_contract_real_click_parser_accepts_the_adapters_arguments(tmp_path):
    from cli.src.cli import cli

    doc = {"size": 3, "grid": GRID, "clues": CLUES}
    with patch.object(CLIAdapter, "_run_command", return_value=("{}", "", 0)) as run:
        CLIAdapter().export_grid_json(doc, allow_nonstandard=True)

    result = CliRunner().invoke(cli, _real_argv(run, tmp_path, json.dumps(doc)))

    assert result.exit_code == 0, result.output
    assert json.loads(result.output)["clues"] == CLUES


def test_import_of_a_valid_file_reaches_the_browser_normalized(client):
    text = json.dumps({"size": 3, "grid": [["C", "A", "T"], ["", "#", "."], [".", ".", "."]], "clues": CLUES})
    resp = _post(client, "/api/grid/import", {"text": text})
    assert resp.status_code == 200
    assert resp.get_json() == {"size": 3, "grid": GRID, "clues": CLUES}


@pytest.mark.parametrize(
    "text,message",
    [
        ("{oops", "Invalid JSON: "),
        # #165: the file is a string in the body, so Flask's body check never parses it; before the fix the
        # first was a CLI traceback (500 INTERNAL_ERROR) and the second reached the size check.
        ('{"size": ' + "9" * 5000 + ', "grid": []}', "Invalid JSON: an integer of 5000 digits is too long"),
        ('{"size": NaN, "grid": []}', "Invalid JSON: NaN is not a JSON value"),
        (json.dumps({"size": 2, "grid": [["."] * 2] * 2}), "Invalid grid size: 2. Must be between 3 and 25."),
        (json.dumps({"size": 3, "grid": [["?", ".", "."], ["."] * 3, ["."] * 3]}), "Invalid cell value at (0, 0): '?'"),
    ],
)
def test_import_refusals_reach_the_browser_as_400_with_the_cli_message(client, text, message):
    resp = _post(client, "/api/grid/import", {"text": text})
    assert resp.status_code == 400
    err = resp.get_json()["error"]
    assert err["code"] == "INVALID_GRID"
    assert err["message"].startswith(message)


def test_export_then_import_round_trips_size_grid_and_clues(client):
    exported = _post(client, "/api/grid/export", {"size": 3, "grid": GRID, "clues": CLUES})
    assert exported.status_code == 200
    content = exported.get_json()["content"]
    assert json.loads(content)["numbering"] == {"0,0": 1, "0,2": 2, "2,0": 3}

    imported = _post(client, "/api/grid/import", {"text": content})
    assert imported.status_code == 200
    assert imported.get_json() == {"size": 3, "grid": GRID, "clues": CLUES}


def test_html_argv_contract_real_click_parser_accepts_the_adapters_arguments(tmp_path):
    from cli.src.cli import cli

    doc = {"size": 3, "grid": GRID, "clues": CLUES}
    with patch.object(CLIAdapter, "_run_command", return_value=("", "", 0)) as run:
        CLIAdapter().export_grid_html(doc, solution=True, allow_nonstandard=True)

    result = CliRunner().invoke(cli, _real_argv(run, tmp_path, json.dumps(doc)))

    assert result.exit_code == 0, result.output
    assert result.output.startswith("<!DOCTYPE html>")


def test_the_printable_pages_and_their_warnings_come_through_the_route(client):
    body = {
        "size": 3,
        "grid": GRID,
        "clues": {"0,0,across": {"text": "Caf\u00e9 pet", "answer": "COW"}},
        "theme": {"title": "Pets", "entries": []},
        "format": "html",
    }
    puzzle = _post(client, "/api/grid/export", body)
    assert puzzle.status_code == 200
    page = puzzle.get_json()["content"]
    assert "<h1>Pets</h1>" in page
    assert "Caf&#233; pet" in page
    assert 'class="letter"' not in page
    assert puzzle.get_json()["warnings"] == [
        "No clue: 3 Across, 1 Down, 2 Down.",
        "Clue written for other letters: 1 Across.",
    ]

    solution = _post(client, "/api/grid/export", {**body, "solution": True})
    assert solution.status_code == 200
    assert solution.get_json()["content"].count('class="letter"') == 3
    assert solution.get_json()["warnings"] == []


def test_export_of_an_invalid_clue_map_is_400_with_the_cli_message(client):
    resp = _post(client, "/api/grid/export", {"size": 3, "grid": GRID, "clues": {"9,9,across": {"text": "x", "answer": "Y"}}})
    assert resp.status_code == 400
    err = resp.get_json()["error"]
    assert err["code"] == "INVALID_GRID"
    assert err["message"].startswith('Invalid clue "9,9,across"')


# ---------------------------------------------------------------------------
# The theme set (milestone 1, spec section 3, Decision 5): through both routes, real CLI
# ---------------------------------------------------------------------------


def _file_text(**extra):
    return json.dumps({"size": 3, "grid": GRID, **extra})


@pytest.mark.parametrize("theme", [THEME, {}], ids=["theme-set", "empty-object"])
def test_import_of_a_file_with_a_theme_object_returns_it_unchanged(client, theme):
    resp = _post(client, "/api/grid/import", {"text": _file_text(theme=theme)})
    assert resp.status_code == 200
    body = resp.get_json()
    assert "theme" in body
    assert body["theme"] == theme


def test_import_of_a_file_with_no_theme_returns_no_theme_key(client):
    resp = _post(client, "/api/grid/import", {"text": _file_text()})
    assert resp.status_code == 200
    assert "theme" not in resp.get_json()


def test_import_of_a_file_with_a_null_theme_is_400_with_the_cli_message(client):
    resp = _post(client, "/api/grid/import", {"text": _file_text(theme=None)})
    assert resp.status_code == 400
    err = resp.get_json()["error"]
    assert err["code"] == "INVALID_GRID"
    assert err["message"] == 'Invalid grid data: "theme" must be an object'


@pytest.mark.parametrize("theme", [THEME, {}], ids=["theme-set", "empty-object"])
def test_export_of_a_request_with_a_theme_object_writes_it_last(client, theme):
    resp = _post(client, "/api/grid/export", {"size": 3, "grid": GRID, "clues": CLUES, "theme": theme})
    assert resp.status_code == 200
    doc = json.loads(resp.get_json()["content"])
    assert "theme" in doc
    assert list(doc)[-1] == "theme"
    assert doc["theme"] == theme


def test_export_of_a_request_with_no_theme_writes_no_theme_key(client):
    resp = _post(client, "/api/grid/export", {"size": 3, "grid": GRID, "clues": CLUES})
    assert resp.status_code == 200
    assert "theme" not in json.loads(resp.get_json()["content"])


@pytest.mark.parametrize("theme", [[], None], ids=["array", "null"])
def test_export_of_a_request_with_a_theme_that_is_not_an_object_is_400_with_the_cli_message(client, theme):
    resp = _post(client, "/api/grid/export", {"size": 3, "grid": GRID, "clues": CLUES, "theme": theme})
    assert resp.status_code == 400
    err = resp.get_json()["error"]
    assert err["code"] == "INVALID_GRID"
    assert '"theme" must be an object' in err["message"]


def test_export_then_import_round_trips_the_theme_set(client):
    exported = _post(client, "/api/grid/export", {"size": 3, "grid": GRID, "clues": CLUES, "theme": THEME})
    assert exported.status_code == 200
    content = exported.get_json()["content"]

    imported = _post(client, "/api/grid/import", {"text": content})
    assert imported.status_code == 200
    body = imported.get_json()
    assert "theme" in body
    assert body["theme"] == THEME


# ---------------------------------------------------------------------------
# Theme marks (novice-readiness spec, section 3.10): through both routes, real CLI
# ---------------------------------------------------------------------------

# The black square (1, 2) and the empty square (2, 1) are each other with row and column swapped.
MARKABLE_GRID = [["C", "A", "T"], ["O", ".", "#"], ["W", ".", "."]]
# Unsorted, one square twice, and two letters unmarked.
MARKS = [[1, 0], [0, 2], [0, 1], [0, 2]]
SORTED_MARKS = [[0, 1], [0, 2], [1, 0]]
THEME_CELLS_REFUSALS = [
    ([[True, 0]], 'Invalid grid data: "theme_cells" must be a list of [row, col] pairs'),
    ([[0, 3]], "Invalid theme mark at (0, 3): the square is outside the grid"),
    ([[1, 2]], "Invalid theme mark at (1, 2): the square is black"),
    ([[2, 1]], "Invalid theme mark at (2, 1): the square is empty"),
]
THEME_CELLS_REFUSAL_IDS = ["not-pairs", "outside", "black", "empty"]


def test_export_then_import_round_trips_the_theme_cells(client):
    body = {"size": 3, "grid": MARKABLE_GRID, "theme": THEME, "theme_cells": MARKS}
    exported = _post(client, "/api/grid/export", body)
    assert exported.status_code == 200
    content = exported.get_json()["content"]
    doc = json.loads(content)
    assert list(doc)[-1] == "theme_cells"
    assert doc["theme_cells"] == SORTED_MARKS

    imported = _post(client, "/api/grid/import", {"text": content})
    assert imported.status_code == 200
    reply = imported.get_json()
    assert "theme_cells" in reply
    assert reply["theme_cells"] == SORTED_MARKS
    assert reply["grid"] == MARKABLE_GRID
    assert reply["theme"] == THEME


@pytest.mark.parametrize("theme_cells,message", THEME_CELLS_REFUSALS, ids=THEME_CELLS_REFUSAL_IDS)
def test_import_of_bad_theme_cells_is_400_with_the_cli_message(client, theme_cells, message):
    text = json.dumps({"size": 3, "grid": MARKABLE_GRID, "theme_cells": theme_cells})
    resp = _post(client, "/api/grid/import", {"text": text})
    assert resp.status_code == 400
    err = resp.get_json()["error"]
    assert (err["code"], err["message"]) == ("INVALID_GRID", message)


@pytest.mark.parametrize("file_format", ["json", "html"])
@pytest.mark.parametrize("theme_cells,message", THEME_CELLS_REFUSALS, ids=THEME_CELLS_REFUSAL_IDS)
def test_export_of_bad_theme_cells_is_400_with_the_cli_message(client, theme_cells, message, file_format):
    body = {"size": 3, "grid": MARKABLE_GRID, "theme_cells": theme_cells, "format": file_format}
    resp = _post(client, "/api/grid/export", body)
    assert resp.status_code == 400
    err = resp.get_json()["error"]
    assert (err["code"], err["message"]) == ("INVALID_GRID", message)


def test_a_file_without_theme_cells_exports_and_imports_without_the_key(client):
    exported = _post(client, "/api/grid/export", {"size": 3, "grid": MARKABLE_GRID})
    assert exported.status_code == 200
    content = exported.get_json()["content"]
    assert "theme_cells" not in json.loads(content)

    imported = _post(client, "/api/grid/import", {"text": content})
    assert imported.status_code == 200
    assert imported.get_json() == {"size": 3, "grid": MARKABLE_GRID, "clues": {}}
