"""
Route tests for POST /api/fill/search-area.

CLIAdapter._run_command is patched, so the real adapter's argv and JSON handling and the real list
resolver run. What the grid questions share (reading the body, list names, refusals of the command) is
pinned in test_fill_check_routes.py; the rows here are this route's own, and one per shared path to show
that it is wired to it. The route on the real command is in backend/tests/integration/test_search_area_e2e.py.
"""

import json
import subprocess
from pathlib import Path
from unittest.mock import patch

import pytest

from backend.core.cli_adapter import CLIAdapter

URL = "/api/fill/search-area"
MARKER = "NOT-JSON-MARKER-5c20"
GRID = [["A", ".", "."], [".", ".", "."], [".", ".", "."]]
CELLS = [[0, 1], [0, 2], [1, 0]]
ENTRY = {
    "number": 1,
    "row": 0,
    "col": 0,
    "direction": "across",
    "length": 3,
    "pattern": "A??",
    "cells": [[0, 0], [0, 1], [0, 2]],
}
ANSWER = {
    "success": True,
    "cells": CELLS,
    "entries": [ENTRY],
    "fills": [],
    "dropped": 0,
    "ended": "timed_out",
    "no_word": [],
    "dead_entry": None,
    "differ_in": ENTRY,
    "tightest": {"number": 1, "row": 0, "col": 0, "direction": "across", "count": 4},
    "tried": 9,
    "differ_in_words": [{"word": "ABC", "score": 50, "fill": 0}],
    "differ_in_complete": False,
    "shared_letters": [],
}
BODY = {"grid": GRID, "size": 3, "cells": CELLS}


@pytest.fixture
def client():
    from backend.app import create_app

    app = create_app(testing=True)
    with app.test_client() as c:
        yield c


def _ask(client, body, answer=ANSWER, returncode=0, raises=None):
    """POST ``body`` with the command answering ``answer``; return (response, what the command was given)."""
    seen = {}

    def fake(args, timeout=None, check_success=True, replaces_previous=False):
        seen.update(argv=list(args), timeout=timeout, replaces_previous=replaces_previous)
        seen["document"] = json.loads(Path(args[1]).read_text(encoding="utf-8"))
        if raises:
            raise raises
        return (answer if isinstance(answer, str) else json.dumps(answer)), "", returncode

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        resp = client.post(URL, data=json.dumps(body), content_type="application/json")
    return resp, seen


def _option(argv, name):
    return argv[argv.index(name) + 1]


def _lists(argv):
    return [argv[i + 1] for i, a in enumerate(argv) if a == "-w"]


def test_the_command_gets_what_was_sent_and_its_answer_comes_back_unchanged(client):
    body = {
        **BODY,
        "wordlists": ["core/crosswordese", "comprehensive"],
        "differ_in": [0, 0, "down"],
        "min_score": 50,
        "any_score_up_to": 3,
    }
    resp, seen = _ask(client, body)
    assert resp.status_code == 200, resp.get_data(as_text=True)
    assert resp.get_json() == ANSWER
    argv = seen["argv"]
    assert argv[0] == "search-area"
    assert seen["document"] == {"size": 3, "grid": GRID}
    assert json.loads(_option(argv, "--cells")) == CELLS
    assert json.loads(_option(argv, "--differ-in")) == [0, 0, "down"]
    assert (_option(argv, "--min-score"), _option(argv, "--any-score-up-to")) == ("50", "3")
    assert [Path(p).name for p in _lists(argv)] == ["crosswordese.txt", "comprehensive.txt"]
    assert (_option(argv, "--count"), seen["timeout"]) == ("40", 60)
    assert "--ways-out" not in argv


def test_what_is_left_out_is_left_to_the_command(client):
    resp, seen = _ask(client, BODY)
    assert resp.status_code == 200, resp.get_data(as_text=True)
    argv = seen["argv"]
    assert not {"--differ-in", "--min-score", "--any-score-up-to", "--ways-out"} & set(argv)
    assert _option(argv, "--count") == "40"
    assert [Path(p).name for p in _lists(argv)] == ["comprehensive.txt"]


def test_no_ways_out_and_no_other_count_whatever_the_body_says(client):
    resp, seen = _ask(client, {**BODY, "ways_out": True, "count": 500})
    assert resp.status_code == 200, resp.get_data(as_text=True)
    assert "--ways-out" not in seen["argv"]
    assert _option(seen["argv"], "--count") == "40"


@pytest.mark.parametrize(
    "differ_in",
    [
        '[0, 0, "across"]',
        {"row": 0, "col": 0, "direction": "across"},
        [],
        [0, 0],
        [0, 0, "across", 1],
        [0, "across"],
        ["0", 0, "across"],
        [0, 0.5, "across"],
        [True, 0, "across"],
        [0, None, "across"],
        [0, 0, "up"],
        [0, 0, None],
        [0, 0, ["across"]],
    ],
    ids=str,
)
def test_a_differ_in_of_another_form_is_refused_before_the_command_runs(client, differ_in):
    resp, seen = _ask(client, {**BODY, "differ_in": differ_in})
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVALID_REQUEST"
    assert seen == {}


@pytest.mark.parametrize(
    "change",
    [
        {"cells": None},
        {"cells": []},
        {"cells": "[[0, 1]]"},
        {"cells": [[0]]},
        {"cells": [[0, 1, 2]]},
        {"cells": [[0, "1"]]},
        {"cells": [[0, 1.5]]},
        {"cells": [[True, 1]]},
        {"cells": [{"row": 0, "col": 1}]},
        {"min_score": "50"},
        {"min_score": -1},
        {"min_score": 101},
        {"min_score": True},
        {"min_score": None},
        {"any_score_up_to": "3"},
        {"any_score_up_to": -1},
        {"any_score_up_to": 26},
        {"any_score_up_to": True},
        {"any_score_up_to": None},
        {"wordlists": "comprehensive"},
        {"wordlists": [1]},
    ],
    ids=str,
)
def test_a_field_of_the_wrong_kind_is_refused_before_the_command_runs(client, change):
    resp, seen = _ask(client, {**BODY, **change})
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVALID_REQUEST"
    assert seen == {}


def test_a_body_without_cells_is_refused(client):
    resp, seen = _ask(client, {"grid": GRID, "size": 3})
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVALID_REQUEST"
    assert seen == {}


@pytest.mark.parametrize(
    "wordlists, code", [([], "NO_WORDLIST"), (["no-such-list"], "UNKNOWN_WORDLIST")], ids=["none", "unknown"]
)
def test_lists_that_cannot_be_read_are_refused(client, wordlists, code):
    resp, seen = _ask(client, {**BODY, "wordlists": wordlists})
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == code
    assert seen == {}


def test_a_body_that_is_not_a_json_object_is_refused(client):
    resp = client.post(URL, data="[1]", content_type="application/json")
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVALID_JSON"


@pytest.mark.parametrize("code", ["INVALID_DIFFER_IN", "INVALID_AREA"])
def test_the_commands_refusal_is_a_400_with_its_code_and_message(client, code):
    refusal = {"success": False, "code": code, "error": "No open entry of the area starts there"}
    resp, _ = _ask(client, {**BODY, "differ_in": [2, 2, "across"]}, answer=refusal, returncode=1)
    assert resp.status_code == 400
    assert resp.get_json()["error"] == {"code": code, "message": "No open entry of the area starts there"}


def test_a_command_that_runs_out_of_time_is_a_504(client):
    resp, _ = _ask(client, BODY, raises=subprocess.TimeoutExpired(cmd="crossword", timeout=60))
    assert resp.status_code == 504
    assert resp.get_json()["error"]["code"] == "TIMEOUT"


@pytest.mark.parametrize("stdout", [MARKER, json.dumps([1])])
def test_unreadable_output_is_a_500_that_quotes_none_of_it(client, stdout):
    resp, _ = _ask(client, BODY, answer=stdout)
    assert resp.status_code == 500
    assert resp.get_json()["error"]["code"] == "INTERNAL_ERROR"
    assert MARKER not in resp.get_data(as_text=True)
