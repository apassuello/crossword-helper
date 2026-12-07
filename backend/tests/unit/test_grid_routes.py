"""Unit tests for backend/api/grid_routes.py — POST /api/grid/validate."""

import pytest

from backend.app import create_app
from backend.tests.response_diag import resp_diag


@pytest.fixture
def client():
    app = create_app(testing=True)
    with app.test_client() as client:
        yield client


class TestValidateGridStructuralChecks:
    """Structural checks (connectivity + short-word scan) merged into /api/grid/validate (D1:C)."""

    def test_validate_merges_structural_errors(self, client):
        grid = [["." for _ in range(11)] for _ in range(11)]
        for col in range(11):
            grid[5][col] = "#"
        resp = client.post("/api/grid/validate", json={"grid": grid, "grid_size": 11})
        assert resp.status_code == 200, resp_diag(resp)
        data = resp.get_json()
        assert data["valid"] is False and any("isolated" in w.lower() for w in data["warnings"])

    def test_validate_clean_grid_unaffected(self, client):
        grid = [["." for _ in range(11)] for _ in range(11)]
        resp = client.post("/api/grid/validate", json={"grid": grid, "grid_size": 11})
        assert resp.status_code == 200 and resp.get_json()["valid"] is True

    def test_validate_degrades_gracefully_on_non_cli_string_cells(self, client):
        """DD1 guard: dict-shaped cells (webapp format) make Grid.from_dict raise
        ValueError (non-string cell, #67; AttributeError before that) — the local
        try/except Exception around the structural block must catch this and
        degrade to an empty structural result, never reaching the (broken)
        handle_error(...default_status=) fallback, and always keep HTTP 200."""
        grid = [[{"isBlack": False, "letter": ""} for _ in range(11)] for _ in range(11)]
        resp = client.post("/api/grid/validate", json={"grid": grid, "grid_size": 11})
        assert resp.status_code == 200, resp_diag(resp)
        data = resp.get_json()
        assert data["valid"] is True
        assert data["warnings"] == []


class TestValidateGridRejectsBadShape:
    """#66: a zero/invalid grid_size or an empty grid is a 400, not a 500."""

    @pytest.mark.parametrize("grid_size", [0, -1, "15", True, None])
    def test_bad_grid_size_is_400(self, client, grid_size):
        resp = client.post("/api/grid/validate", json={"grid": [["."]], "grid_size": grid_size})
        assert resp.status_code == 400, resp_diag(resp)
        assert "grid_size" in resp.get_json()["error"]

    @pytest.mark.parametrize("grid", [[], "....", [".", "."]])
    def test_empty_or_flat_grid_is_400(self, client, grid):
        resp = client.post("/api/grid/validate", json={"grid": grid, "grid_size": 15})
        assert resp.status_code == 400, resp_diag(resp)

    def test_size_mismatch_still_reported_as_invalid_200(self, client):
        grid = [["." for _ in range(11)] for _ in range(11)]
        resp = client.post("/api/grid/validate", json={"grid": grid, "grid_size": 15})
        assert resp.status_code == 200, resp_diag(resp)
        assert resp.get_json()["valid"] is False
