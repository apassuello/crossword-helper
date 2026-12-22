"""
POST /api/theme/partner over the real ``crossword theme partner``, run as a subprocess.

The grid and the set are the first example of the requirement: STARLIGHT at (3, 0) across on a 15x15.
"""

import pytest


@pytest.fixture
def client():
    from backend.app import create_app

    with create_app(testing=True).test_client() as c:
        yield c


def _ask(client, row, col):
    grid = [["."] * 15 for _ in range(15)]
    grid[3][:9] = list("STARLIGHT")
    grid[3][9] = grid[11][5] = "#"
    theme = {"entries": [{"text": word} for word in ("STARLIGHT", "MOONBEAMS", "COMET", "ORBIT")]}
    body = {"size": 15, "grid": grid, "theme": theme, "row": row, "col": col, "direction": "across"}
    return client.post("/api/theme/partner", json=body)


def test_the_commands_answer_comes_back_through_the_route(client):
    response = _ask(client, 3, 0)
    assert response.status_code == 200, response.get_data(as_text=True)
    assert response.get_json() == {
        "success": True,
        "word": "STARLIGHT",
        "place": {"row": 11, "col": 6, "direction": "across", "length": 9},
        "entries": [{"word": "MOONBEAMS", "black_squares": []}],
    }


def test_the_commands_refusal_comes_back_as_a_400(client):
    response = _ask(client, 3, 4)
    assert response.status_code == 400, response.get_data(as_text=True)
    assert response.get_json()["error"]["code"] == "NO_WORD"
