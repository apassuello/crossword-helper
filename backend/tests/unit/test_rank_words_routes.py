"""
Adapter and route tests for POST /api/grid/rank-words (milestone 3 core plan,
docs/superpowers/plans/2026-12-17-milestone-3-core.md).

CLIAdapter._run_command is patched, so the real adapter's argv and JSON handling and the real list
resolver run. What the two grid questions share (reading the body, list names, refusals of the command)
is pinned in test_fill_check_routes.py and test_fill_check_adapter.py; the rows here are this route's own,
and one per shared path to show that it is wired to it.
"""

import json
import subprocess
from pathlib import Path
from unittest.mock import patch

import pytest

from backend.core.cli_adapter import CLIAdapter

URL = "/api/grid/rank-words"
GRID = [["A", ".", "."], ["#", "#", "#"], [".", ".", "."]]
ENTRY = {"row": 0, "col": 0, "direction": "across", "length": 3, "pattern": "A??", "cells": [[0, 0], [0, 1], [0, 2]]}
ANSWER = {
    "success": True,
    "entry": ENTRY,
    "refuted": False,
    "dead_entry": None,
    "total": 2,
    "words": [{"word": "ACE", "score": 90, "room": 4}, {"word": "ATE", "score": 80, "room": None}],
    "next": None,
}
BODY = {"grid": GRID, "size": 3, "row": 0, "col": 1, "direction": "across"}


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
        seen["argv"] = list(args)
        seen["document"] = json.loads(Path(args[1]).read_text(encoding="utf-8"))
        if raises:
            raise raises
        return (answer if isinstance(answer, str) else json.dumps(answer)), "", returncode

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        resp = client.post(URL, data=json.dumps(body), content_type="application/json")
    return resp, seen


def _option(argv, name):
    return argv[argv.index(name) + 1]


def test_the_command_gets_the_grid_the_cell_and_the_lists_and_its_answer_comes_back_unchanged(client):
    resp, seen = _ask(client, {**BODY, "wordlists": ["core/crosswordese"], "clues": {"1A": "x"}})
    assert resp.status_code == 200
    assert resp.get_json() == ANSWER
    argv = seen["argv"]
    assert argv[0] == "rank-words"
    assert seen["document"] == {"size": 3, "grid": GRID}
    assert [_option(argv, o) for o in ("--row", "--col", "--direction", "--offset")] == ["0", "1", "across", "0"]
    assert Path(_option(argv, "-w")).name == "crosswordese.txt"
    assert "--drop-blocking" not in argv


def test_the_theme_set_goes_to_the_command_so_its_words_come_first(client):
    theme = {"entries": [{"text": "Ace"}]}
    resp, seen = _ask(client, {**BODY, "theme": theme})
    assert resp.status_code == 200
    assert seen["document"] == {"size": 3, "grid": GRID, "theme": theme}


def test_a_later_page_and_the_trial_are_asked_for_when_wanted(client):
    resp, seen = _ask(client, {**BODY, "offset": 40, "drop_blocking": True})
    assert resp.status_code == 200
    assert _option(seen["argv"], "--offset") == "40"
    assert seen["argv"].count("--drop-blocking") == 1


def test_the_next_request_asks_from_next_and_not_tried_comes_back(client):
    # Plan 2, points 3 and 5.
    stopped = {**ANSWER, "total": 9, "words": [], "next": 5, "left_out": 3, "timed_out": True, "not_tried": 4}
    resp, seen = _ask(client, {**BODY, "offset": 2, "drop_blocking": True}, answer=stopped)
    assert resp.status_code == 200
    assert resp.get_json() == stopped
    assert _option(seen["argv"], "--offset") == "2"
    assert seen["argv"].count("--drop-blocking") == 1


@pytest.mark.parametrize(
    "change",
    [
        {"row": None},
        {"row": "0"},
        {"row": True},
        {"col": 1.5},
        {"direction": "up"},
        {"direction": None},
        {"direction": ["across"]},
        {"offset": -1},
        {"offset": "40"},
        {"offset": False},
        {"drop_blocking": "true"},
        {"drop_blocking": 1},
        {"wordlists": "comprehensive"},
    ],
    ids=str,
)
def test_a_field_of_the_wrong_kind_is_refused_before_the_command_runs(client, change):
    resp, seen = _ask(client, {**BODY, **change})
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVALID_REQUEST"
    assert seen == {}


def test_an_unknown_list_is_refused_by_name(client):
    resp, seen = _ask(client, {**BODY, "wordlists": ["no-such-list"]})
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "UNKNOWN_WORDLIST"
    assert seen == {}


def test_the_commands_refusal_is_a_400_with_its_code(client):
    refusal = {"success": False, "code": "INVALID_ENTRY", "error": "No entry there"}
    resp, _ = _ask(client, BODY, answer=refusal, returncode=1)
    assert resp.status_code == 400
    assert resp.get_json()["error"] == {"code": "INVALID_ENTRY", "message": "No entry there"}


def test_unreadable_output_is_a_500_that_does_not_quote_it(client):
    resp, _ = _ask(client, BODY, answer="NOT-JSON-MARKER")
    assert resp.status_code == 500
    assert "NOT-JSON-MARKER" not in resp.get_data(as_text=True)


def test_a_timeout_is_a_504(client):
    resp, _ = _ask(client, BODY, raises=subprocess.TimeoutExpired("rank-words", 60))
    assert resp.status_code == 504


def test_a_minimum_score_reaches_the_command_and_none_when_absent(client):
    _, with_it = _ask(client, {**BODY, "min_score": 50})
    _, without = _ask(client, BODY)
    assert _option(with_it["argv"], "--min-score") == "50"
    assert "--min-score" not in without["argv"]


@pytest.mark.parametrize("min_score", ["50", -1, 101, False])
def test_a_minimum_score_that_is_not_a_whole_number_from_0_to_100_is_refused(client, min_score):
    resp, seen = _ask(client, {**BODY, "min_score": min_score})
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVALID_REQUEST"
    assert "argv" not in seen


def test_a_short_entry_cut_off_reaches_the_command_and_none_when_absent(client):
    _, with_it = _ask(client, {**BODY, "min_score": 50, "any_score_up_to": 3})
    _, without = _ask(client, BODY)
    assert _option(with_it["argv"], "--any-score-up-to") == "3"
    assert "--any-score-up-to" not in without["argv"]


@pytest.mark.parametrize("cut_off", ["3", -1, 26, False, None])
def test_a_cut_off_that_is_not_a_whole_number_from_0_to_25_is_refused(client, cut_off):
    resp, seen = _ask(client, {**BODY, "any_score_up_to": cut_off})
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVALID_REQUEST"
    assert "argv" not in seen
