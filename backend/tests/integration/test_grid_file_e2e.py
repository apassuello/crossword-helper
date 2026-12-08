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


def test_export_of_an_invalid_clue_map_is_400_with_the_cli_message(client):
    resp = _post(client, "/api/grid/export", {"size": 3, "grid": GRID, "clues": {"9,9,across": {"text": "x", "answer": "Y"}}})
    assert resp.status_code == 400
    err = resp.get_json()["error"]
    assert err["code"] == "INVALID_GRID"
    assert err["message"].startswith('Invalid clue "9,9,across"')
