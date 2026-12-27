"""
POST /api/theme/placed: what the route hands to the adapter, and what it makes of its answer.

``theme_placed`` is patched here; the timeout and the unreadable output patch ``_run_command`` under the
real adapter. The same route over the real command is backend/tests/integration/test_theme_placed.py.
"""

import subprocess
from unittest.mock import patch

import pytest

import backend.api.theme_routes as theme_routes
from backend.core.cli_adapter import CLIAdapter

SET = {"entries": [{"text": "MIRK"}, {"text": "ZAF"}]}
GRID = [["Z", "A", "F"], [".", "#", "."], [".", ".", "."]]
BODY = {"size": 3, "grid": GRID, "theme": SET}
ANSWER = {"success": True, "on_grid": [1]}

PLACED = {"success": True, "on_grid": [1], "places": [{"index": 1, "row": 0, "col": 0, "direction": "across", "length": 3}]}

BAD_SIZE = "'size' must be a whole number"
BAD_GRID_OR_THEME = "'grid' must be a list of rows and 'theme' an object"


@pytest.fixture
def client():
    from backend.app import create_app

    with create_app(testing=True).test_client() as c:
        yield c


@pytest.fixture
def adapter(monkeypatch):
    """Answers ``theme_placed`` with ``adapter.answer``; ``adapter.calls`` has the documents."""

    class Stub:
        answer = ANSWER
        calls = []

        def theme_placed(self, document):
            self.calls.append(document)
            return self.answer

    stub = Stub()
    stub.calls = []
    monkeypatch.setattr(theme_routes, "cli_adapter", stub)
    return stub


def _ask(client, body):
    return client.post("/api/theme/placed", json=body)


def _assert_invalid_request(response, adapter, message):
    assert response.status_code == 400, response.get_data(as_text=True)
    assert response.get_json()["error"] == {"code": "INVALID_REQUEST", "message": message}
    assert adapter.calls == []


def test_hands_over_the_grid_the_size_and_the_set(client, adapter):
    response = _ask(client, BODY)
    assert response.status_code == 200, response.get_data(as_text=True)
    (document,) = adapter.calls
    assert {key: document[key] for key in ("size", "grid", "theme")} == BODY


@pytest.mark.parametrize("answer", [ANSWER, {"success": True, "on_grid": []}, {"success": True, "on_grid": [0, 3]}, PLACED])
def test_relays_the_commands_answer_unchanged(client, adapter, answer):
    adapter.answer = answer
    response = _ask(client, BODY)
    assert (response.status_code, response.get_json()) == (200, answer)


@pytest.mark.parametrize("code", ["INVALID_GRID", "INVALID_THEME"])
def test_a_refusal_is_a_400_with_the_commands_code(client, adapter, code):
    adapter.answer = {"success": False, "code": code, "error": "x"}
    response = _ask(client, BODY)
    assert response.status_code == 400, response.get_data(as_text=True)
    assert response.get_json()["error"]["code"] == code


@pytest.mark.parametrize("size", ["3", 1.5, True, None, [3], {}])
def test_a_size_that_is_not_a_whole_number_is_an_invalid_request(client, adapter, size):
    _assert_invalid_request(_ask(client, {**BODY, "size": size}), adapter, BAD_SIZE)


def test_a_missing_size_is_an_invalid_request(client, adapter):
    _assert_invalid_request(_ask(client, {"grid": GRID, "theme": SET}), adapter, BAD_SIZE)


@pytest.mark.parametrize(
    "field, value",
    [
        *[("grid", value) for value in ("ZAF", 3, {}, True, None)],
        *[("theme", value) for value in ("ZAF", 3, [], True, None)],
    ],
)
def test_a_grid_or_a_theme_of_the_wrong_type_is_an_invalid_request(client, adapter, field, value):
    _assert_invalid_request(_ask(client, {**BODY, field: value}), adapter, BAD_GRID_OR_THEME)


@pytest.mark.parametrize("field", ["grid", "theme"])
def test_a_missing_grid_or_theme_is_an_invalid_request(client, adapter, field):
    body = {key: value for key, value in BODY.items() if key != field}
    _assert_invalid_request(_ask(client, body), adapter, BAD_GRID_OR_THEME)


def test_a_timeout_is_a_504(client):
    with patch.object(CLIAdapter, "_run_command", side_effect=subprocess.TimeoutExpired("crossword", 60)):
        response = _ask(client, BODY)
    assert response.status_code == 504, response.get_data(as_text=True)
    assert response.get_json()["error"]["code"] == "TIMEOUT"


def test_unreadable_output_is_a_500(client):
    with patch.object(CLIAdapter, "_run_command", return_value=("not json", "", 0)):
        response = _ask(client, BODY)
    assert response.status_code == 500, response.get_data(as_text=True)
    assert response.get_json()["error"]["code"] == "INTERNAL_ERROR"
