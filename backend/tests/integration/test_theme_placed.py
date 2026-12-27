"""
POST /api/theme/placed over the real ``crossword theme placed``, run as a subprocess.
"""

import pytest


@pytest.fixture
def client():
    from backend.app import create_app

    with create_app(testing=True).test_client() as c:
        yield c


def test_the_commands_answer_comes_back_through_the_route(client):
    grid = [["."] * 7 for _ in range(7)]
    grid[0][:6] = list("BLORP#")
    grid[2][:4] = list("ZAF#")
    theme = {"entries": [{"text": word} for word in ("zaf", "MIRK", "Blorp")]}
    response = client.post("/api/theme/placed", json={"size": 7, "grid": grid, "theme": theme})
    assert response.status_code == 200, response.get_data(as_text=True)
    assert response.get_json() == {
        "success": True,
        "on_grid": [0, 2],
        "places": [
            {"index": 0, "row": 2, "col": 0, "direction": "across", "length": 3},
            {"index": 2, "row": 0, "col": 0, "direction": "across", "length": 5},
        ],
    }
