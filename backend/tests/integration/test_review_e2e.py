"""
Real-subprocess seam tests for POST /api/grid/review (``docs/specs/CLI_SPEC.md``, ``review``).

Flask test client -> real CLIAdapter -> real CLI subprocess. Nothing is mocked, except in the argv contract
test, which captures the adapter's argv and feeds it to the real click parser in-process while the adapter's
grid file still exists. The route's list resolver is pointed at a folder of the test's own.

Deliberately UNMARKED (no `slow`): it must run in the default suite.
"""

import json
from unittest.mock import patch

import pytest
from click.testing import CliRunner

import backend.api.fill_check_routes as fill_check_routes
import backend.core.wordlist_resolver as resolver
from backend.core.cli_adapter import CLIAdapter

URL = "/api/grid/review"
WORDS = "SEA;35\nEAR;40\nTAR;10\n"
# 1 and 3 Across repeat SEA; 2 Across, ZZQ, is in no list; 4 Across is open; TAR is the theme entry.
ROWS = ["SEA#ZZQ", "#######", "SEA#...", "#######", "TAR#EAR", "#######", "#######"]
GRID = [list(row) for row in ROWS]
THEME = {"entries": [{"text": "TAR"}]}


def _place(number, row, col):
    return {"number": number, "direction": "across", "row": row, "col": col}


def _entry(number, row, col, word, score, theme=False):
    # every list here is written WORD;SCORE (plan 1, point 8)
    scored_by = None if score is None else "list"
    found = {
        "word": word,
        "score": score,
        "in_lists": score is not None,
        "theme": theme,
        "scored_by": scored_by,
        "rejected": False,
    }
    return {**_place(number, row, col), **found}


ANSWER = {
    "success": True,
    "open": 1,
    "entries": [
        {**_entry(2, 0, 4, "ZZQ", None), "obscure": True},
        {**_entry(1, 0, 0, "SEA", 35), "obscure": True},
        {**_entry(3, 2, 0, "SEA", 35), "obscure": True},
        {**_entry(6, 4, 4, "EAR", 40), "obscure": False},
        {**_entry(5, 4, 0, "TAR", 10, theme=True), "obscure": False},
    ],
    "repeats": [{"word": "SEA", "entries": [_place(1, 0, 0), _place(3, 2, 0)]}],
    # the black rows leave no Down entry, so nothing crosses
    "obscure_crossings": [],
}


@pytest.fixture
def client():
    from backend.app import create_app

    app = create_app(testing=True)
    with app.test_client() as c:
        yield c


@pytest.fixture
def own_lists(tmp_path, monkeypatch):
    """A word-list folder of the test's own, which the route is pointed at."""
    (tmp_path / "comprehensive.txt").write_text(WORDS)
    monkeypatch.setattr(
        fill_check_routes,
        "resolve_wordlist_paths_strict",
        lambda names: resolver.resolve_wordlist_paths_strict(names, data_dir=tmp_path),
    )
    return tmp_path


def _post(client, body):
    return client.post(URL, data=json.dumps(body), content_type="application/json")


def test_argv_contract_real_click_parser_accepts_the_adapters_arguments(tmp_path):
    """Parse the actual argv, on the grid file the adapter wrote, not just --help."""
    from cli.src.cli import cli

    words = tmp_path / "words.txt"
    words.write_text(WORDS)
    seen = {}

    def fake(args, timeout=None, check_success=True):
        seen["result"] = CliRunner().invoke(cli, list(args))
        return seen["result"].stdout, "", seen["result"].exit_code

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        answer = CLIAdapter().review({"size": 7, "grid": GRID, "theme": THEME}, [str(words)])

    assert seen["result"].exit_code == 0, seen["result"].output
    assert answer == ANSWER


def test_the_review_reaches_the_browser_through_the_real_command(client, own_lists):
    resp = _post(client, {"grid": GRID, "size": 7, "wordlists": ["comprehensive"], "theme": THEME})
    assert resp.status_code == 200
    assert resp.get_json() == ANSWER


def test_a_theme_the_command_refuses_is_a_400_with_its_code(client, own_lists):
    resp = _post(client, {"grid": GRID, "size": 7, "wordlists": ["comprehensive"], "theme": {"entries": "TAR"}})
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVALID_THEME"


def test_obscure_crossings_reach_the_browser_through_the_real_command(client, own_lists):
    """Plan 6 of milestone 3, points 3, 4 and 11: SEA (35 in the list) and SAT (in no list) share their S."""
    grid = [list(row) for row in ("SEA", "A##", "T##")]
    sea = {**_entry(1, 0, 0, "SEA", 35), "obscure": True}
    sat = {**_entry(1, 0, 0, "SAT", None), "direction": "down", "obscure": True}

    resp = _post(client, {"grid": grid, "size": 3, "wordlists": ["comprehensive"]})

    assert resp.status_code == 200
    assert resp.get_json() == {
        "success": True,
        "open": 0,
        "entries": [sat, sea],
        "repeats": [],
        "obscure_crossings": [{"row": 0, "col": 0, "letter": "S", "across": sea, "down": sat}],
    }
