"""
POST /api/theme/suggest-placements, /apply-placement and /short-entries: what the routes hand to the adapter,
and what they make of its answer.

The adapter's three methods are patched here. The same routes over the real commands are
backend/tests/integration/test_theme_placement_conflicts.py.
"""

import subprocess

import pytest

import backend.api.theme_routes as theme_routes
from backend.core.cli_adapter import FillCheckOutputError

PLACEMENT = {"word": "CAT", "row": 0, "col": 0, "direction": "across"}
EDIT = {"success": True, "letters": [[0, 0, "C"], [0, 1, "A"], [0, 2, "T"]], "black_squares": [[0, 3], [3, 0]]}


def _cells():
    """A 4x4 as the page holds it: numbered cells, an A in place, a black square's mirror still open."""
    grid = [[{"letter": "", "isBlack": False, "number": None} for _ in range(4)] for _ in range(4)]
    grid[0][0]["number"] = 1
    grid[0][1]["letter"] = " a "
    grid[2][2] = {"letter": "", "isBlack": True}
    return grid


@pytest.fixture
def client():
    from backend.app import create_app

    with create_app(testing=True).test_client() as c:
        yield c


@pytest.fixture
def adapter(monkeypatch):
    """Answers each method with ``adapter.answer``, or raises it; ``adapter.calls`` has the arguments."""

    class Stub:
        answer = EDIT
        calls = []

        def _reply(self, *args, **options):
            self.calls.append(args + tuple(options.values()))
            if isinstance(self.answer, Exception):
                raise self.answer
            return self.answer

        theme_suggest = theme_place = theme_short_entries = _reply

    stub = Stub()
    stub.calls = []
    monkeypatch.setattr(theme_routes, "cli_adapter", stub)
    return stub


def _apply(client, grid=None, **change):
    body = {"grid": _cells() if grid is None else grid, "placement": {**PLACEMENT, **change}}
    return client.post("/api/theme/apply-placement", json=body)


SET = {"entries": [{"text": "Make a wish"}, {"text": "CAT", "centre": True}]}


def _suggest(client, **change):
    body = {"size": 3, "grid": [["."] * 3 for _ in range(3)], "theme": SET, **change}
    return client.post("/api/theme/suggest-placements", json=body)


def _short(client, grid=None, squares=None):
    body = {"grid": _cells() if grid is None else grid, "black_squares": squares or [[2, 2]]}
    return client.post("/api/theme/short-entries", json=body)


def test_the_command_gets_the_grid_in_text_cells_and_the_placement(client, adapter):
    _apply(client, row=1, direction="down")
    (document, *placement) = adapter.calls[0]
    assert document == {"grid": [[".", "A", ".", "."], [".", ".", ".", "."], [".", ".", "#", "."], [".", ".", ".", "."]]}
    assert placement[:4] == ["CAT", 1, 0, "down"]
    assert not any(placement[4:])  # mirror_ends, missing from the body


def test_the_edit_is_written_into_the_pages_own_cells(client, adapter):
    reply = _apply(client).get_json()
    expected = _cells()
    expected[0][0] = {"letter": "C", "isBlack": False, "number": 1, "isThemeLocked": True}
    expected[0][1] = {"letter": "A", "isBlack": False, "number": None, "isThemeLocked": True}
    expected[0][2] = {"letter": "T", "isBlack": False, "number": None, "isThemeLocked": True}
    expected[0][3] = expected[3][0] = {"letter": "", "isBlack": True}
    assert reply == {"grid": expected, "applied": True, "added_black_squares": [[0, 3], [3, 0]]}


def test_a_conflict_is_a_400_with_every_reason(client, adapter):
    adapter.answer = {
        "success": False,
        "code": "PLACEMENT_CONFLICT",
        "error": "Placement conflicts detected",
        "conflicts": ["one", "two"],
    }
    resp = _apply(client)
    assert resp.status_code == 400
    assert resp.get_json() == {"error": "Placement conflicts detected", "conflicts": ["one", "two"], "applied": False}


@pytest.mark.parametrize("ask", [_suggest, _apply, _short])
def test_another_refusal_is_a_400_with_the_commands_code(client, adapter, ask):
    adapter.answer = {"success": False, "code": "INVALID_GRID", "error": "Grid must be 4×4, got 3 rows"}
    resp = ask(client)
    assert resp.status_code == 400
    assert resp.get_json()["error"] == {"code": "INVALID_GRID", "message": "Grid must be 4×4, got 3 rows"}


@pytest.mark.parametrize("ask", [_apply, _short])
@pytest.mark.parametrize("grid", [[], [[7]], [["AB"]], ["....", "...."]])
def test_a_grid_that_cannot_be_read_is_a_400_and_nothing_is_asked(client, adapter, ask, grid):
    assert ask(client, grid=grid).status_code == 400
    assert adapter.calls == []


@pytest.mark.parametrize("ask", [_suggest, _apply, _short])
@pytest.mark.parametrize(
    "failure, status, code",
    [
        (subprocess.TimeoutExpired("crossword", 60), 504, "TIMEOUT"),
        (FillCheckOutputError("theme place returned unreadable output"), 500, "INTERNAL_ERROR"),
        (RuntimeError("SECRET-PATH"), 500, "INTERNAL_ERROR"),
    ],
)
def test_a_failure_has_its_status_and_none_of_its_text(client, adapter, ask, failure, status, code):
    adapter.answer = failure
    resp = ask(client)
    assert (resp.status_code, resp.get_json()["error"]["code"]) == (status, code)
    assert "SECRET-PATH" not in resp.get_data(as_text=True)


def test_suggest_says_that_finding_the_places_timed_out(client, adapter):
    adapter.answer = subprocess.TimeoutExpired("crossword", 60)
    resp = _suggest(client)
    assert resp.status_code == 504
    assert resp.get_json() == {"error": {"code": "TIMEOUT", "message": "Finding placements timed out"}}


def test_short_entries_relays_the_commands_list(client, adapter):
    adapter.answer = {"success": True, "short_entries": [[[3, 0], [3, 1]]]}
    resp = _short(client, squares=[[2, 2], [1, 1]])
    assert (resp.status_code, resp.get_json()) == (200, {"short_entries": [[[3, 0], [3, 1]]]})
    document, squares = adapter.calls[0]
    assert document["grid"][2] == [".", ".", "#", "."]
    assert squares == [[2, 2], [1, 1]]


def test_suggest_hands_over_the_grid_the_size_and_the_set_and_relays_the_answer(client, adapter):
    adapter.answer = {"success": True, "suggestions": [{"word": "CAT", "length": 3, "suggestions": []}]}
    resp = _suggest(client, max_suggestions=5, wordlists=["comprehensive"])
    assert (resp.status_code, resp.get_json()) == (200, adapter.answer)
    assert adapter.calls == [({"size": 3, "grid": [["."] * 3 for _ in range(3)], "theme": SET}, 5)]


def test_suggest_asks_for_three_places_when_the_body_says_nothing(client, adapter):
    _suggest(client)
    assert adapter.calls[0][1] == 3


@pytest.mark.parametrize("value", [0, -1, 2.5, "3", True, None])
def test_suggest_refuses_a_number_of_places_that_is_not_a_whole_number_from_1(client, adapter, value):
    resp = _suggest(client, max_suggestions=value)
    assert (resp.status_code, resp.get_json()["error"]["code"]) == (400, "INVALID_REQUEST")
    assert adapter.calls == []
