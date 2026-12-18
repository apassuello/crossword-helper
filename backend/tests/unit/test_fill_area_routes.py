"""
Adapter and route tests for POST /api/grid/fill-area (item B of the plan page,
docs/superpowers/plans/2026-12-18-counts-area-fill-placement.md).

CLIAdapter._run_command is patched, so the real adapter's argv and JSON handling and the real list
resolver run. What the grid questions share (reading the body, list names, refusals of the command) is
pinned in test_fill_check_routes.py and test_fill_check_adapter.py; the rows here are this route's own,
and one per shared path to show that it is wired to it. The argv is fed to the real click parser in
backend/tests/integration/test_fill_area_e2e.py.

POST /api/grid/fill-area/with-progress starts the same command and answers at once with where to listen
(``_start``, with the runner stood in). What the runner and the stream do with a real command is the e2e file's.
"""

import json
import subprocess
import threading
from pathlib import Path
from unittest.mock import patch

import pytest

from backend.core.cli_adapter import CLIAdapter

URL = "/api/grid/fill-area"
STREAM_URL = "/api/grid/fill-area/with-progress"
GRID = [["A", ".", "."], [".", ".", "."], [".", ".", "."]]
CELLS = [[0, 1], [0, 2], [1, 0]]
ANSWER = {
    "success": True,
    "refuted": False,
    "entry": {"row": 0, "col": 0, "direction": "across", "length": 3, "pattern": "A??", "cells": [[0, 0], [0, 1], [0, 2]]},
    "cells": CELLS,
    "alternatives": [{"word": "ABC", "letters": [{"row": 0, "col": 1, "letter": "B"}], "seconds": 1.5}],
    "tried": 1,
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

    def fake(args, timeout=None, check_success=True):
        seen.update(argv=list(args), timeout=timeout)
        seen["document"] = json.loads(Path(args[1]).read_text(encoding="utf-8"))
        if raises:
            raise raises
        return (answer if isinstance(answer, str) else json.dumps(answer)), "", returncode

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        resp = client.post(URL, data=json.dumps(body), content_type="application/json")
    return resp, seen


def _start(client, body):
    """POST ``body`` to the streamed route with the runner stood in; return (response, what the runner was given)."""
    import backend.api.fill_check_routes as routes

    seen, ran = {}, threading.Event()

    def fake(task_id, cmd_args, timeout=300, temp_files=None, reword=None):
        seen.update(task_id=task_id, argv=list(cmd_args), timeout=timeout, temp_files=list(temp_files or []))
        seen["reword"] = reword
        seen["document"] = json.loads(Path(cmd_args[1]).read_text(encoding="utf-8"))
        ran.set()

    with patch.object(routes, "run_cli_with_progress", side_effect=fake):
        resp = client.post(STREAM_URL, data=json.dumps(body), content_type="application/json")
        if resp.status_code == 202:
            assert ran.wait(5), "the runner was not started"
    return resp, seen


def _option(argv, name):
    return argv[argv.index(name) + 1]


def test_the_command_gets_the_grid_the_cells_and_the_lists_and_its_answer_comes_back_unchanged(client):
    resp, seen = _ask(client, {**BODY, "wordlists": ["core/crosswordese"], "locked": [[0, 0]]})
    assert resp.status_code == 200
    assert resp.get_json() == ANSWER
    argv = seen["argv"]
    assert argv[0] == "fill-area"
    assert "--json-output" in argv
    assert seen["document"] == {"size": 3, "grid": GRID}
    assert json.loads(_option(argv, "--cells")) == CELLS
    assert Path(_option(argv, "-w")).name == "crosswordese.txt"
    assert "--min-score" not in argv and "--algorithm" not in argv


def test_the_panels_minimum_score_and_algorithm_are_passed_on_when_given(client):
    resp, seen = _ask(client, {**BODY, "min_score": 50, "algorithm": "beam"})
    assert resp.status_code == 200
    assert (_option(seen["argv"], "--min-score"), _option(seen["argv"], "--algorithm")) == ("50", "beam")


def test_the_streamed_route_starts_the_same_command_and_answers_with_where_to_listen(client):
    from backend.api import progress_routes

    body = {**BODY, "wordlists": ["core/crosswordese"], "min_score": 50, "algorithm": "beam", "locked": [[0, 0]]}
    _, asked = _ask(client, body)

    resp, seen = _start(client, body)

    assert resp.status_code == 202
    reply = resp.get_json()
    assert set(reply) == {"task_id", "progress_url", "ceiling_seconds"}
    assert reply["progress_url"] == f"/api/progress/{reply['task_id']}"
    assert reply["task_id"] in progress_routes.progress_queues
    assert seen["task_id"] == reply["task_id"]
    # The same argv as the one-reply route but for the grid's temp file, which the runner removes at its end.
    assert seen["argv"][:1] + seen["argv"][2:] == asked["argv"][:1] + asked["argv"][2:]
    assert seen["document"] == {"size": 3, "grid": GRID}
    assert seen["temp_files"] == [seen["argv"][1]]
    assert seen["timeout"] == reply["ceiling_seconds"] == asked["timeout"]


def test_the_streams_errors_name_a_list_as_the_browser_named_it(client):
    _, seen = _start(client, {**BODY, "wordlists": ["core/crosswordese"]})
    path = _option(seen["argv"], "-w")

    assert seen["reword"](f"{path} is not UTF-8 text") == "core/crosswordese is not UTF-8 text"


def test_the_algorithms_the_route_accepts_are_the_commands(client):
    import backend.api.fill_check_routes as routes
    from cli.src.cli import FILL_ALGORITHMS

    assert routes.FILL_ALGORITHMS == FILL_ALGORITHMS


def test_the_command_gets_the_time_its_slowest_run_can_take(client):
    """Six starting words at the hybrid engine's thirty seconds each, and the lists to read before them."""
    _, seen = _ask(client, BODY)
    assert seen["timeout"] >= 6 * 30 + 30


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
        {"min_score": True},
        {"algorithm": "fastest"},
        {"algorithm": None},
        {"wordlists": "comprehensive"},
    ],
    ids=str,
)
@pytest.mark.parametrize("post", [_ask, _start], ids=["one reply", "streamed"])
def test_a_field_of_the_wrong_kind_is_refused_before_the_command_runs(client, change, post):
    resp, seen = post(client, {**BODY, **change})
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVALID_REQUEST"
    assert seen == {}


@pytest.mark.parametrize("post", [_ask, _start], ids=["one reply", "streamed"])
def test_an_unknown_list_is_refused_by_name(client, post):
    resp, seen = post(client, {**BODY, "wordlists": ["no-such-list"]})
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "UNKNOWN_WORDLIST"
    assert seen == {}


def test_the_commands_refusal_is_a_400_with_its_code(client):
    refusal = {"success": False, "code": "INVALID_AREA", "error": "The area has no empty cell"}
    resp, _ = _ask(client, BODY, answer=refusal, returncode=1)
    assert resp.status_code == 400
    assert resp.get_json()["error"] == {"code": "INVALID_AREA", "message": "The area has no empty cell"}


def test_unreadable_output_is_a_500_that_does_not_quote_it(client):
    resp, _ = _ask(client, BODY, answer="NOT-JSON-MARKER")
    assert resp.status_code == 500
    assert "NOT-JSON-MARKER" not in resp.get_data(as_text=True)


def test_a_command_that_runs_out_of_time_is_a_504(client):
    resp, _ = _ask(client, BODY, raises=subprocess.TimeoutExpired(cmd="crossword", timeout=1))
    assert resp.status_code == 504
    assert resp.get_json()["error"]["code"] == "TIMEOUT"
