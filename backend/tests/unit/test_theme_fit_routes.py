"""
POST /api/theme/fit with the adapter patched: what the route reads, what it hands to the command and how
it answers. The real command runs in backend/tests/integration/test_theme_fit_e2e.py.
"""

import json
import subprocess
from unittest.mock import patch

import pytest

import backend.api.fill_check_routes as fill_check_routes
import backend.api.theme_routes as theme_routes
from backend.core.cli_adapter import FillCheckOutputError, SearchReplaced

GRID = [["."] * 3 for _ in range(3)]
THEME = {"entries": [{"text": "XYZ"}]}
BODY = {"size": 3, "grid": GRID, "theme": THEME, "wordlists": ["one", "two"]}
ANSWER = {"success": True, "refuted": False, "entries": [], "timed_out": False}


@pytest.fixture
def client(monkeypatch):
    from backend.app import create_app

    monkeypatch.setattr(
        fill_check_routes,
        "resolve_wordlist_paths_strict",
        lambda names: ([f"/lists/{name}.txt" for name in names if name != "absent"], [n for n in names if n == "absent"]),
    )
    with create_app(testing=True).test_client() as c:
        yield c


def post(client, answer=ANSWER, side_effect=None, **change):
    body = {**BODY, **change}
    body = {key: value for key, value in body.items() if value is not ...}
    with patch.object(theme_routes.cli_adapter, "theme_fit", return_value=answer, side_effect=side_effect) as asked:
        resp = client.post("/api/theme/fit", data=json.dumps(body), content_type="application/json")
    return resp, asked


def test_the_answer_is_the_command_s_unchanged(client):
    resp, _ = post(client)
    assert (resp.status_code, resp.get_json()) == (200, ANSWER)


def test_the_command_gets_the_size_the_grid_and_the_theme_and_nothing_else(client):
    _, asked = post(client, title="Mine", clues={"1,1,across": "x"})
    document, paths = asked.call_args.args
    assert document == {"size": 3, "grid": GRID, "theme": THEME}
    assert paths == ["/lists/one.txt", "/lists/two.txt"]
    assert asked.call_args.kwargs == {"min_score": None, "any_score_up_to": None}


def test_a_body_without_a_theme_set_is_passed_on_without_one(client):
    _, asked = post(client, theme=...)
    assert asked.call_args.args[0] == {"size": 3, "grid": GRID}


def test_the_minimum_score_is_passed_on(client):
    _, asked = post(client, min_score=50)
    assert asked.call_args.kwargs == {"min_score": 50, "any_score_up_to": None}


def test_the_short_entry_cut_off_is_passed_on(client):
    _, asked = post(client, min_score=50, any_score_up_to=3)
    assert asked.call_args.kwargs == {"min_score": 50, "any_score_up_to": 3}


@pytest.mark.parametrize("min_score", [-1, 101, "50", 1.5, True, None])
def test_a_minimum_score_that_is_not_a_whole_number_from_0_to_100_is_refused_here(client, min_score):
    resp, asked = post(client, min_score=min_score)
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVALID_REQUEST"
    assert not asked.called


@pytest.mark.parametrize("any_score_up_to", [-1, 26, "3", 1.5, True, None])
def test_a_cut_off_that_is_not_a_whole_number_from_0_to_25_is_refused_here(client, any_score_up_to):
    resp, asked = post(client, any_score_up_to=any_score_up_to)
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVALID_REQUEST"
    assert not asked.called


def test_a_list_name_nobody_knows_is_refused_as_for_the_fill_check(client):
    resp, asked = post(client, wordlists=["one", "absent"])
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "UNKNOWN_WORDLIST"
    assert not asked.called


def test_the_command_s_refusal_is_a_400_with_its_code_and_the_list_s_name_for_its_path(client):
    refusal = {"success": False, "code": "INVALID_WORDLIST", "error": "Cannot read /lists/two.txt: gone"}
    resp, _ = post(client, answer=refusal)
    error = resp.get_json()["error"]
    assert (resp.status_code, error["code"]) == (400, "INVALID_WORDLIST")
    assert "/lists/" not in error["message"] and "two" in error["message"]


def test_unreadable_output_is_a_500_and_a_timeout_a_504(client):
    resp, _ = post(client, side_effect=FillCheckOutputError("theme fit returned unreadable output"))
    assert resp.status_code == 500
    resp, _ = post(client, side_effect=subprocess.TimeoutExpired("crossword", 60))
    assert resp.status_code == 504


@pytest.mark.parametrize("word", ["Tina Fey", ""], ids=["a word", "an empty string"])
def test_the_word_is_passed_on_as_given_and_is_no_part_of_the_document(client, word):
    resp, asked = post(client, word=word, min_score=50)
    assert resp.status_code == 200, resp.get_json()
    assert asked.call_args.args[0] == {"size": 3, "grid": GRID, "theme": THEME}
    assert asked.call_args.kwargs == {"min_score": 50, "any_score_up_to": None, "word": word}


@pytest.mark.parametrize("word", [5, ["XYZ"], {"text": "XYZ"}, True, None], ids=["number", "list", "object", "true", "null"])
def test_a_word_that_is_not_a_string_is_refused_here(client, word):
    resp, asked = post(client, word=word)
    assert resp.status_code == 400
    assert resp.get_json() == {"error": {"code": "INVALID_REQUEST", "message": "'word' must be a string"}}
    assert not asked.called


def test_a_search_that_a_newer_one_ended_is_a_409(client):
    resp, _ = post(client, side_effect=SearchReplaced(), word="XYZ")
    assert resp.status_code == 409
    assert resp.get_json() == {"error": {"code": "SEARCH_REPLACED", "message": "A newer search for a word replaced this one"}}


def test_the_command_s_refusal_of_a_word_is_a_400_with_its_code_and_message(client):
    refusal = {"success": False, "code": "INVALID_WORD", "error": "The word needs three letters or more"}
    resp, _ = post(client, answer=refusal, word="AB")
    assert resp.status_code == 400
    assert resp.get_json() == {"error": {"code": "INVALID_WORD", "message": refusal["error"]}}


def test_an_answer_for_a_word_is_relayed_unchanged(client):
    corners = [{"corner": "top left", "row": 0, "col": 0, "size": 3, "state": "no_fill"}]
    answer = {**ANSWER, "pattern_in": True, "corners": None, "corners_timed_out": True}
    answer["entries"] = [{"index": 0, "places": [{"row": 0, "col": 0, "corners": corners}]}]
    resp, _ = post(client, answer=answer, word="XYZ")
    assert (resp.status_code, resp.get_json()) == (200, answer)
