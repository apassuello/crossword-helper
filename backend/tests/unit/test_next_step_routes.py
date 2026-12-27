"""
Route tests for POST /api/assistant/next-step (``docs/superpowers/plans/2026-12-22-assistant-five-pieces.md``,
section A, point 10, with the "Note" column of the table under point 2).

``CLIAdapter.grid_state`` is replaced on the class, so the real list resolver runs and no command does. Every row
asserts the status code first.
"""

import copy
import json
import subprocess
import sys
from pathlib import Path
from types import ModuleType
from unittest.mock import patch

import pytest

from backend.app import create_app
from backend.assistant.availability import missing_items
from backend.core.cli_adapter import CLIAdapter, FillCheckOutputError

URL = "/api/assistant/next-step"
KEY = "sk-test-2c7e-not-a-real-key"
MARKER = "FAILURE-MARKER-5b20"
GRID = [["A", ".", "."], ["#", "#", "#"], [".", ".", "."]]
THEME = {"entries": [{"text": "Second wind"}]}
BODY = {"grid": GRID, "size": 3}

# The table's rows, written out from the plan: the step, a line of that step, and its note.
STEPS = [
    ("theme", "Next: a theme. Add its entries under Theme, or start on the black squares.", None),
    ("partner", "Next: a partner for SECONDWIND, 10 letters.", "repair"),
    ("place", "Next: place the theme. 1 of 3 on the grid.", "placing-theme"),
    ("squares", "Next: black squares. 12 in, 38 is the usual maximum.", "black-squares"),
    ("mend", "Next: mend the pattern. 2 entries under three letters.", "black-squares"),
    ("dead_end", "Next: a way out of the dead end at 17 Across.", "fill-dead-end"),
    ("words", "Next: 2 theme words still to place: HAIL, FOG.", "placing-theme"),
    ("fill", "Next: fill. The tightest entry is 35 Down, 44 words left.", "fill-order"),
    ("review", "Next: review the full grid. 1 word is in none of your lists.", "full-grid"),
]

# What the stubbed command says under ``steps``. It matches no row above: the route passes it on and derives nothing.
SENT_STEPS = {
    "current": {"step": "fill", "title": "Fill the grid", "progress": "17 squares left"},
    "following": {"step": "review", "title": "Review the full grid"},
    "pool": {"on_grid": 0, "total": 5},
}


@pytest.fixture
def client():
    with create_app(testing=True).test_client() as c:
        yield c


def _state(step="squares", text="Next: black squares. 12 in, 38 is the usual maximum."):
    """A whole answer of ``grid-report --state``, of which the route gives back ``next`` and ``steps`` alone."""
    return {
        "success": True,
        "size": 3,
        "rows": ["A..", "###", "..."],
        "counts": {"words": 2, "black_squares": 3, "three_letter_words": 2},
        "refuted": False,
        "tightest": [],
        "theme": {"on_grid": [], "off_grid": [], "aside": []},
        "off_list": [],
        "next": {"step": step, "text": text},
        "steps": copy.deepcopy(SENT_STEPS),
    }


def _answering(answer):
    """``grid_state`` replaced: it records what it was asked, then returns ``answer`` or raises it."""
    asked = []

    def fake(self, document, wordlist_paths, min_score=None, any_score_up_to=None):
        asked.append(
            {
                "document": copy.deepcopy(document),
                "paths": list(wordlist_paths),
                "min_score": min_score,
                "any_score_up_to": any_score_up_to,
            }
        )
        if isinstance(answer, BaseException):
            raise answer
        return copy.deepcopy(answer)

    return patch.object(CLIAdapter, "grid_state", new=fake), asked


def _post(client, body, answer=None):
    """The reply, and what the adapter was asked while the route made it."""
    patched, asked = _answering(_state() if answer is None else answer)
    with patched:
        resp = client.post(URL, data=json.dumps(body), content_type="application/json")
    return resp, asked


def _error(resp):
    err = resp.get_json()["error"]
    return err["code"], err["message"]


@pytest.mark.parametrize("step, text, note", STEPS, ids=[row[0] for row in STEPS])
def test_the_answer_is_the_commands_next_step_with_the_tables_note(client, step, text, note):
    resp, asked = _post(client, BODY, _state(step, text))
    assert resp.status_code == 200
    assert resp.get_json() == {"step": step, "text": text, "note": note, "steps": SENT_STEPS}
    assert len(asked) == 1


def test_the_commands_steps_are_passed_on_with_their_nulls(client):
    sent = {"current": {"step": "review", "title": "Review the full grid", "progress": None}, "following": None, "pool": None}
    resp, _ = _post(client, BODY, {**_state(), "steps": sent})
    assert resp.status_code == 200
    assert resp.get_json() == {
        "step": "squares",
        "text": "Next: black squares. 12 in, 38 is the usual maximum.",
        "note": "black-squares",
        "steps": sent,
    }


def test_the_command_reads_the_size_grid_and_set_sent_and_nothing_else(client):
    resp, asked = _post(client, {**BODY, "theme": THEME, "clues": {"1A": "x"}})
    assert resp.status_code == 200
    assert asked[0]["document"] == {"size": 3, "grid": GRID, "theme": THEME}


def test_the_set_may_be_absent(client):
    resp, asked = _post(client, BODY)
    assert resp.status_code == 200
    document = asked[0]["document"]
    assert (document["size"], document["grid"]) == (3, GRID)
    assert document.get("theme", {"entries": []}) == {"entries": []}


def test_named_lists_reach_the_command_as_paths_inside_the_list_folder(client):
    resp, asked = _post(client, {**BODY, "wordlists": ["core/crosswordese", "comprehensive"]})
    assert resp.status_code == 200
    paths = asked[0]["paths"]
    assert [Path(p).name for p in paths] == ["crosswordese.txt", "comprehensive.txt"]
    assert all(Path(p).is_absolute() for p in paths)


def test_no_wordlists_field_means_the_default_list(client):
    resp, asked = _post(client, BODY)
    assert resp.status_code == 200
    assert [Path(p).name for p in asked[0]["paths"]] == ["comprehensive.txt"]


@pytest.mark.parametrize("min_score", [0, 50, 100])
def test_a_minimum_score_reaches_the_command(client, min_score):
    resp, asked = _post(client, {**BODY, "min_score": min_score})
    assert resp.status_code == 200
    assert asked[0]["min_score"] == min_score


@pytest.mark.parametrize("cut_off", [0, 3, 25])
def test_a_short_entry_cut_off_reaches_the_command(client, cut_off):
    resp, asked = _post(client, {**BODY, "any_score_up_to": cut_off})
    assert resp.status_code == 200
    assert asked[0]["any_score_up_to"] == cut_off


def test_without_a_minimum_score_or_a_cut_off_the_command_gets_none(client):
    resp, asked = _post(client, BODY)
    assert resp.status_code == 200
    assert (asked[0]["min_score"], asked[0]["any_score_up_to"]) == (None, None)


def test_an_empty_wordlists_array_is_refused(client):
    resp, asked = _post(client, {**BODY, "wordlists": []})
    assert resp.status_code == 400
    assert _error(resp)[0] == "NO_WORDLIST"
    assert asked == []


@pytest.mark.parametrize("wordlists", ["comprehensive", [1], None, {"a": 1}])
def test_wordlists_that_is_not_an_array_of_names_is_refused(client, wordlists):
    resp, asked = _post(client, {**BODY, "wordlists": wordlists})
    assert resp.status_code == 400
    assert _error(resp)[0] == "INVALID_REQUEST"
    assert asked == []


@pytest.mark.parametrize("name", ["no-such-list", "../../etc/passwd", "/etc/passwd"])
def test_an_unknown_list_is_refused_and_named(client, name):
    resp, asked = _post(client, {**BODY, "wordlists": ["comprehensive", name]})
    assert resp.status_code == 400
    assert _error(resp)[0] == "UNKNOWN_WORDLIST"
    assert resp.get_json()["error"]["details"] == {"unknown_wordlists": [name]}
    assert asked == []


@pytest.mark.parametrize("min_score", ["50", -1, 101, True, 2.5, None])
def test_a_minimum_score_that_is_not_a_whole_number_from_0_to_100_is_refused(client, min_score):
    resp, asked = _post(client, {**BODY, "min_score": min_score})
    assert resp.status_code == 400
    assert _error(resp)[0] == "INVALID_REQUEST"
    assert asked == []


@pytest.mark.parametrize("cut_off", ["3", -1, 26, True, 2.5, None])
def test_a_cut_off_that_is_not_a_whole_number_from_0_to_25_is_refused(client, cut_off):
    resp, asked = _post(client, {**BODY, "any_score_up_to": cut_off})
    assert resp.status_code == 400
    assert _error(resp)[0] == "INVALID_REQUEST"
    assert asked == []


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


@pytest.mark.parametrize(
    "code, message",
    [("INVALID_GRID", "Grid must be 3×3, got 1 rows"), ("INVALID_THEME", "theme.entries[0] has no text")],
)
def test_a_refusal_of_the_command_is_a_400_with_its_code_and_message(client, code, message):
    resp, _ = _post(client, BODY, {"success": False, "code": code, "error": message})
    assert resp.status_code == 400
    assert _error(resp) == (code, message)


def test_a_refusal_naming_a_list_shows_its_name_and_no_path(client):
    seen = []

    def fake(self, document, wordlist_paths, min_score=None, any_score_up_to=None):
        seen.extend(wordlist_paths)
        return {"success": False, "code": "INVALID_WORDLIST", "error": f"{seen[0]} is not UTF-8 text"}

    with patch.object(CLIAdapter, "grid_state", new=fake):
        resp = client.post(URL, json={**BODY, "wordlists": ["comprehensive"]})
    assert resp.status_code == 400
    assert _error(resp) == ("INVALID_WORDLIST", "comprehensive is not UTF-8 text")
    assert seen[0] not in resp.get_data(as_text=True)


def test_a_missing_grid_is_left_to_the_command_to_refuse(client):
    refusal = {"success": False, "code": "INVALID_GRID", "error": "Dictionary must contain 'grid' key"}
    resp, asked = _post(client, {"size": 3}, refusal)
    assert resp.status_code == 400
    assert _error(resp)[0] == "INVALID_GRID"
    assert asked[0]["document"]["size"] == 3
    assert "grid" not in asked[0]["document"]


@pytest.mark.parametrize(
    "failure, status, code",
    [
        (FillCheckOutputError(MARKER), 500, "INTERNAL_ERROR"),
        (subprocess.TimeoutExpired([MARKER], 60), 504, "TIMEOUT"),
        (RuntimeError(MARKER), 500, "INTERNAL_ERROR"),
    ],
    ids=["unreadable output", "timeout", "any other failure"],
)
def test_a_failure_has_its_status_and_code_and_none_of_its_text(client, failure, status, code):
    resp, _ = _post(client, BODY, failure)
    assert resp.status_code == status
    assert _error(resp)[0] == code
    assert MARKER not in resp.get_data(as_text=True)


@pytest.mark.parametrize("missing", ["credentials", "package", "python"])
def test_it_answers_when_the_assistant_cannot_run(client, monkeypatch, missing):
    monkeypatch.setattr("backend.assistant.availability.PYTHON", (3, 9) if missing == "python" else (3, 12))
    monkeypatch.setitem(sys.modules, "anthropic", None if missing == "package" else ModuleType("anthropic"))
    if missing != "credentials":
        monkeypatch.setenv("ANTHROPIC_API_KEY", KEY)
    assert missing_items() == [missing]

    resp, _ = _post(client, BODY)
    assert resp.status_code == 200
    assert resp.get_json()["note"] == "black-squares"


def test_no_client_of_anthropic_is_opened(client, monkeypatch):
    """Point 6: the line sends nothing to Anthropic, on a machine where the assistant could."""
    opened = []
    sdk = ModuleType("anthropic")
    sdk.Anthropic = sdk.AsyncAnthropic = lambda *given, **named: opened.append("sdk")
    monkeypatch.setitem(sys.modules, "anthropic", sdk)
    monkeypatch.setattr("backend.assistant.loop.open_client", lambda: opened.append("loop"))
    monkeypatch.setenv("ANTHROPIC_API_KEY", KEY)

    resp, _ = _post(client, BODY)
    assert resp.status_code == 200
    assert opened == []
