"""
POST /api/theme/partner: what the route hands to the adapter, and what it makes of its answer.

``theme_partner`` is patched here. The same route over the real command is
backend/tests/integration/test_theme_partner.py.
"""

import subprocess

import pytest

import backend.api.theme_routes as theme_routes

SET = {"entries": [{"text": "STARLIGHT"}, {"text": "CAT", "centre": True}]}
GRID = [["C", "A", "T"], [".", "#", "."], [".", ".", "."]]
BODY = {"size": 3, "grid": GRID, "theme": SET, "row": 0, "col": 0, "direction": "across"}
ANSWER = {
    "success": True,
    "word": "CAT",
    "place": {"row": 2, "col": 0, "direction": "across", "length": 3},
    "entries": [{"word": "DOG", "black_squares": []}],
}


@pytest.fixture
def client():
    from backend.app import create_app

    with create_app(testing=True).test_client() as c:
        yield c


@pytest.fixture
def adapter(monkeypatch):
    """Answers ``theme_partner`` with ``adapter.answer``, or raises it; ``adapter.calls`` has the arguments."""

    class Stub:
        answer = ANSWER
        calls = []

        def theme_partner(self, document, row, col, direction):
            self.calls.append((document, row, col, direction))
            if isinstance(self.answer, Exception):
                raise self.answer
            return self.answer

    stub = Stub()
    stub.calls = []
    monkeypatch.setattr(theme_routes, "cli_adapter", stub)
    return stub


def _ask(client, body):
    return client.post("/api/theme/partner", json=body)


def _assert_invalid_request(response, adapter):
    assert response.status_code == 400, response.get_data(as_text=True)
    assert response.get_json()["error"]["code"] == "INVALID_REQUEST"
    assert adapter.calls == []


def test_hands_over_the_grid_the_size_the_set_and_the_place_asked(client, adapter):
    response = _ask(client, {**BODY, "row": 2, "col": 1, "direction": "down"})
    assert response.status_code == 200
    ((document, row, col, direction),) = adapter.calls
    assert {key: document[key] for key in ("size", "grid", "theme")} == {"size": 3, "grid": GRID, "theme": SET}
    assert (row, col, direction) == (2, 1, "down")


def test_relays_the_commands_answer(client, adapter):
    response = _ask(client, BODY)
    assert (response.status_code, response.get_json()) == (200, ANSWER)


def test_relays_an_answer_with_no_partner_place(client, adapter):
    adapter.answer = {"success": True, "word": "CAT", "place": None, "entries": []}
    response = _ask(client, BODY)
    assert (response.status_code, response.get_json()) == (200, adapter.answer)


@pytest.mark.parametrize("code", ["NO_WORD", "INVALID_GRID", "INVALID_THEME"])
def test_a_refusal_is_a_400_with_the_commands_code(client, adapter, code):
    adapter.answer = {"success": False, "code": code, "error": "x"}
    response = _ask(client, BODY)
    assert response.status_code == 400, response.get_data(as_text=True)
    assert response.get_json()["error"]["code"] == code


@pytest.mark.parametrize("field", ["grid", "size", "theme", "row", "col", "direction"])
def test_a_missing_field_is_an_invalid_request(client, adapter, field):
    body = {key: value for key, value in BODY.items() if key != field}
    _assert_invalid_request(_ask(client, body), adapter)


@pytest.mark.parametrize(
    "field, value",
    [
        *[(field, value) for field in ("size", "row", "col") for value in ("1", 1.5, True, None, [1])],
        *[("grid", value) for value in ("CAT", 3, {}, None)],
        *[("theme", value) for value in ("CAT", 3, [], None)],
        *[("direction", value) for value in ("diagonal", 1, True, None, ["across"])],
    ],
)
def test_a_wrongly_typed_field_is_an_invalid_request(client, adapter, field, value):
    _assert_invalid_request(_ask(client, {**BODY, field: value}), adapter)


def test_a_timeout_is_a_504(client, adapter):
    adapter.answer = subprocess.TimeoutExpired("crossword", 60)
    response = _ask(client, BODY)
    assert response.status_code == 504, response.get_data(as_text=True)
