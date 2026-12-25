"""
Route tests for POST /api/grid/check-fill (milestone 2 core plan,
docs/superpowers/plans/2026-12-17-milestone-2-core.md).

The subprocess layer is mocked at class level (CLIAdapter._run_command), so the real adapter's JSON
handling and the real list resolver run. Every row asserts the status code first.
"""

import json
import subprocess
from pathlib import Path
from unittest.mock import patch

import pytest

from backend.core.cli_adapter import CLIAdapter

URL = "/api/grid/check-fill"
MARKER = "NOT-JSON-MARKER-91ad"
GRID = [["A", ".", "."], ["#", "#", "#"], [".", ".", "."]]
ENTRY = {"row": 0, "col": 0, "direction": "across", "length": 3, "pattern": "A??", "cells": [[0, 0], [0, 1], [0, 2]]}
REFUTED = {"success": True, "refuted": True, "entry": ENTRY}


@pytest.fixture
def client():
    from backend.app import create_app

    app = create_app(testing=True)
    with app.test_client() as c:
        yield c


def _post(client, body):
    return client.post(URL, data=json.dumps(body), content_type="application/json")


def _error(resp):
    err = resp.get_json()["error"]
    return err["code"], err["message"]


def _answering(answer, returncode=0):
    """A _run_command replacement that records what it was handed and prints ``answer``."""
    seen = {}

    def fake(args, timeout=None, check_success=True, **options):
        seen["argv"] = list(args)
        seen["document"] = json.loads(Path(args[1]).read_text(encoding="utf-8"))
        return (answer if isinstance(answer, str) else json.dumps(answer)), "", returncode

    return patch.object(CLIAdapter, "_run_command", side_effect=fake), seen


def _lists(argv):
    return [argv[i + 1] for i, a in enumerate(argv) if a == "-w"]


def test_the_commands_answer_reaches_the_browser_unchanged(client):
    patched, _ = _answering(REFUTED)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "wordlists": ["comprehensive"]})
    assert resp.status_code == 200
    assert resp.get_json() == REFUTED


def test_the_command_reads_the_grid_and_size_sent_and_nothing_else(client):
    patched, seen = _answering(REFUTED)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "wordlists": ["comprehensive"], "clues": {"1A": "x"}})
    assert resp.status_code == 200
    assert seen["document"] == {"size": 3, "grid": GRID}


def test_named_lists_reach_the_command_as_paths_inside_the_list_folder(client):
    patched, seen = _answering(REFUTED)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "wordlists": ["core/crosswordese", "comprehensive"]})
    assert resp.status_code == 200
    paths = _lists(seen["argv"])
    assert [Path(p).name for p in paths] == ["crosswordese.txt", "comprehensive.txt"]
    assert all(Path(p).is_absolute() for p in paths)


def test_take_back_true_asks_the_command_for_the_words_and_relays_them(client):
    word = {"row": 0, "col": 2, "direction": "down", "length": 3, "pattern": "SPY", "cells": [[0, 2], [1, 2], [2, 2]]}
    with_words = {**REFUTED, "take_back": [word], "take_back_timed_out": False}
    patched, seen = _answering(with_words)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "take_back": True})
    assert resp.status_code == 200
    assert resp.get_json() == with_words
    assert seen["argv"].count("--take-back") == 1
    assert seen["document"] == {"size": 3, "grid": GRID}


@pytest.mark.parametrize("body", [{}, {"take_back": False}], ids=["absent", "false"])
def test_without_take_back_the_command_is_not_asked_for_the_words(client, body):
    patched, seen = _answering(REFUTED)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, **body})
    assert resp.status_code == 200
    assert "--take-back" not in seen["argv"]


@pytest.mark.parametrize("take_back", ["true", 1, 0, None, []])
def test_take_back_that_is_not_a_boolean_is_refused(client, take_back):
    patched, seen = _answering(REFUTED)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "take_back": take_back})
    assert resp.status_code == 400
    assert _error(resp)[0] == "INVALID_REQUEST"
    assert "argv" not in seen


def test_free_squares_true_asks_the_command_for_them_and_relays_them(client):
    with_squares = {**REFUTED, "free_squares": [{"row": 0, "col": 1}], "free_squares_timed_out": False}
    patched, seen = _answering(with_squares)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "free_squares": True})
    assert resp.status_code == 200
    assert resp.get_json() == with_squares
    assert seen["argv"].count("--free-squares") == 1
    assert seen["document"] == {"size": 3, "grid": GRID}


@pytest.mark.parametrize("body", [{}, {"free_squares": False}], ids=["absent", "false"])
def test_without_free_squares_the_command_is_not_asked_for_them(client, body):
    patched, seen = _answering(REFUTED)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "take_back": True, **body})
    assert resp.status_code == 200
    assert "--free-squares" not in seen["argv"]


@pytest.mark.parametrize("free_squares", ["true", 1, 0, None, []])
def test_free_squares_that_is_not_a_boolean_is_refused(client, free_squares):
    patched, seen = _answering(REFUTED)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "free_squares": free_squares})
    assert resp.status_code == 400
    assert _error(resp)[0] == "INVALID_REQUEST"
    assert "argv" not in seen


def test_corners_reach_the_command_only_when_true_and_its_answer_the_browser(client):
    corner = {"corner": "top left", "row": 0, "col": 0, "size": 1, "state": "no_fill"}
    with_corners = {"success": True, "refuted": False, "entry": None, "corners": [corner]}
    patched, seen = _answering(with_corners)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "corners": True})
        assert resp.status_code == 200
        assert resp.get_json() == with_corners
        assert seen["argv"].count("--corners") == 1
        assert seen["document"] == {"size": 3, "grid": GRID}

        for body in ({}, {"corners": False}):
            assert _post(client, {"grid": GRID, "size": 3, **body}).status_code == 200
            assert "--corners" not in seen["argv"]


@pytest.mark.parametrize("corners", ["true", "", 1, 0, None, []])
def test_corners_that_is_not_a_boolean_is_refused(client, corners):
    patched, seen = _answering(REFUTED)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "corners": corners})
    assert resp.status_code == 400
    assert _error(resp) == ("INVALID_REQUEST", "'corners' must be true or false")
    assert "argv" not in seen


def test_letters_at_reaches_the_command_and_its_letters_the_browser(client):
    with_letters = {**REFUTED, "letters": None, "letters_timed_out": False}
    patched, seen = _answering(with_letters)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "letters_at": [0, 1]})
    assert resp.status_code == 200
    assert resp.get_json() == with_letters
    assert json.loads(seen["argv"][seen["argv"].index("--letters-at") + 1]) == [0, 1]
    assert seen["document"] == {"size": 3, "grid": GRID}


@pytest.mark.parametrize("square", [None, "0,1", {}, [], [1], [0, 1, 2], [0, "1"], [True, 1], [0, 1.0], [[0, 1]]])
def test_letters_at_of_another_form_is_refused(client, square):
    patched, seen = _answering(REFUTED)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "letters_at": square})
    assert resp.status_code == 400
    assert _error(resp)[0] == "INVALID_REQUEST"
    assert "argv" not in seen


def test_written_reaches_the_command_and_its_square_the_browser(client):
    with_square = {**REFUTED, "went_dead_at": {"row": 0, "col": 1}, "went_dead_timed_out": False}
    patched, seen = _answering(with_square)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "written": [[0, 1, ""], [0, 2, "Q"]]})
    assert resp.status_code == 200
    assert resp.get_json() == with_square
    assert json.loads(seen["argv"][seen["argv"].index("--written") + 1]) == [[0, 1, ""], [0, 2, "Q"]]
    assert seen["document"] == {"size": 3, "grid": GRID}


def test_without_written_the_command_is_not_asked_for_a_square(client):
    patched, seen = _answering(REFUTED)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "take_back": True})
    assert resp.status_code == 200
    assert "--written" not in seen["argv"]


@pytest.mark.parametrize("written", [None, "x", {}, [1], [[0, 1]], [[0, 1, None]], [[0, "1", ""]], [[True, 1, ""]]])
def test_written_of_another_form_is_refused(client, written):
    patched, seen = _answering(REFUTED)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "written": written})
    assert resp.status_code == 400
    assert _error(resp)[0] == "INVALID_REQUEST"
    assert "argv" not in seen


def test_no_wordlists_field_means_the_default_list(client):
    patched, seen = _answering(REFUTED)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3})
    assert resp.status_code == 200
    assert [Path(p).name for p in _lists(seen["argv"])] == ["comprehensive.txt"]


def test_an_empty_wordlists_array_is_refused(client):
    patched, seen = _answering(REFUTED)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "wordlists": []})
    assert resp.status_code == 400
    assert _error(resp)[0] == "NO_WORDLIST"
    assert "argv" not in seen


@pytest.mark.parametrize("wordlists", ["comprehensive", [1], None, {"a": 1}])
def test_wordlists_that_is_not_an_array_of_names_is_refused(client, wordlists):
    patched, seen = _answering(REFUTED)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "wordlists": wordlists})
    assert resp.status_code == 400
    assert _error(resp)[0] == "INVALID_REQUEST"
    assert "argv" not in seen


@pytest.mark.parametrize("name", ["no-such-list", "../../etc/passwd", "/etc/passwd"])
def test_an_unknown_list_is_refused_and_named(client, name):
    patched, seen = _answering(REFUTED)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "wordlists": ["comprehensive", name]})
    assert resp.status_code == 400
    assert _error(resp)[0] == "UNKNOWN_WORDLIST"
    assert resp.get_json()["error"]["details"] == {"unknown_wordlists": [name]}
    assert "argv" not in seen


def test_a_refusal_of_the_command_is_a_400_with_its_code_and_message(client):
    patched, _ = _answering({"success": False, "code": "INVALID_GRID", "error": "Grid must be 3×3, got 1 rows"}, 1)
    with patched:
        resp = _post(client, {"grid": [GRID[0]], "size": 3})
    assert resp.status_code == 400
    assert _error(resp) == ("INVALID_GRID", "Grid must be 3×3, got 1 rows")


def test_a_refusal_naming_a_list_shows_its_name_and_no_path(client):
    seen = {}

    def fake(args, timeout=None, check_success=True):
        seen["path"] = _lists(args)[0]
        refusal = {"success": False, "code": "INVALID_WORDLIST", "error": f"{seen['path']} is not UTF-8 text"}
        return json.dumps(refusal), "", 1

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        resp = _post(client, {"grid": GRID, "size": 3, "wordlists": ["comprehensive"]})
    assert resp.status_code == 400
    assert _error(resp) == ("INVALID_WORDLIST", "comprehensive is not UTF-8 text")
    assert seen["path"] not in resp.get_data(as_text=True)


def test_a_missing_grid_is_left_to_the_command_to_refuse(client):
    patched, seen = _answering({"success": False, "code": "INVALID_GRID", "error": "Dictionary must contain 'grid' key"}, 1)
    with patched:
        resp = _post(client, {"size": 3})
    assert resp.status_code == 400
    assert _error(resp)[0] == "INVALID_GRID"
    assert seen["document"] == {"size": 3}


@pytest.mark.parametrize("stdout", [MARKER, json.dumps([1])])
def test_unreadable_output_is_a_500_that_quotes_none_of_it(client, stdout):
    patched, _ = _answering(stdout)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3})
    assert resp.status_code == 500
    assert _error(resp)[0] == "INTERNAL_ERROR"
    assert MARKER not in resp.get_data(as_text=True)


def test_a_command_that_times_out_is_a_504(client):
    with patch.object(CLIAdapter, "_run_command", side_effect=subprocess.TimeoutExpired(["x"], 60)):
        resp = _post(client, {"grid": GRID, "size": 3})
    assert resp.status_code == 504
    assert _error(resp)[0] == "TIMEOUT"


def test_any_other_failure_is_a_500_without_its_text(client):
    with patch.object(CLIAdapter, "_run_command", side_effect=RuntimeError(MARKER)):
        resp = _post(client, {"grid": GRID, "size": 3})
    assert resp.status_code == 500
    assert MARKER not in resp.get_data(as_text=True)


@pytest.mark.parametrize(
    "data, content_type, code",
    [
        ("{not json", "application/json", "INVALID_JSON"),
        ("[1]", "application/json", "INVALID_JSON"),
        ("grid", "text/plain", "INVALID_CONTENT_TYPE"),
    ],
)
def test_a_body_that_is_not_a_json_object_is_refused(client, data, content_type, code):
    resp = client.post(URL, data=data, content_type=content_type)
    assert resp.status_code == 400
    assert _error(resp)[0] == code


@pytest.mark.parametrize("min_score", [0, 50, 100])
def test_a_minimum_score_reaches_the_command(client, min_score):
    patched, seen = _answering(REFUTED)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "min_score": min_score})
    assert resp.status_code == 200
    assert seen["argv"][seen["argv"].index("--min-score") + 1] == str(min_score)


def test_without_a_minimum_score_the_command_gets_none(client):
    patched, seen = _answering(REFUTED)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3})
    assert resp.status_code == 200
    assert "--min-score" not in seen["argv"]


@pytest.mark.parametrize("min_score", ["50", -1, 101, True, 2.5, None])
def test_a_minimum_score_that_is_not_a_whole_number_from_0_to_100_is_refused(client, min_score):
    patched, seen = _answering(REFUTED)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "min_score": min_score})
    assert resp.status_code == 400
    assert _error(resp)[0] == "INVALID_REQUEST"
    assert "argv" not in seen


@pytest.mark.parametrize("cut_off", [0, 3, 25])
def test_a_short_entry_cut_off_reaches_the_command(client, cut_off):
    patched, seen = _answering(REFUTED)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "min_score": 50, "any_score_up_to": cut_off})
    assert resp.status_code == 200
    assert seen["argv"][seen["argv"].index("--any-score-up-to") + 1] == str(cut_off)


def test_without_a_cut_off_the_command_gets_none(client):
    patched, seen = _answering(REFUTED)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "min_score": 50})
    assert resp.status_code == 200
    assert "--any-score-up-to" not in seen["argv"]


@pytest.mark.parametrize("cut_off", ["3", -1, 26, True, 2.5, None])
def test_a_cut_off_that_is_not_a_whole_number_from_0_to_25_is_refused(client, cut_off):
    patched, seen = _answering(REFUTED)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "any_score_up_to": cut_off})
    assert resp.status_code == 400
    assert _error(resp)[0] == "INVALID_REQUEST"
    assert "argv" not in seen
