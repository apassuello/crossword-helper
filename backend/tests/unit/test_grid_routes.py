"""Unit tests for backend/api/grid_routes.py — POST /api/grid/validate."""

import re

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

    def test_validate_warns_of_a_two_square_entry_with_its_name_and_what_removes_it(self, client):
        grid = [["." for _ in range(11)] for _ in range(11)]
        grid[0][2] = grid[10][8] = "#"
        resp = client.post("/api/grid/validate", json={"grid": grid, "grid_size": 11})
        assert resp.status_code == 200, resp_diag(resp)
        data = resp.get_json()
        assert data["valid"] is False
        assert data["warnings"] == [
            "1 Across (row 1, column 1) has 2 squares and needs 3."
            " Turn row 1, column 3 white, or its 2 squares black, and the mirrors (. key).",
            "22 Across (row 11, column 10) has 2 squares and needs 3."
            " Turn row 11, column 9 white, or its 2 squares black, and the mirrors (. key).",
        ]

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


# The app's Symmetry switch, sent as ``symmetry``: whether a change is tried with its mirror squares.

FIRST_LINE = "1 Across (row 1, column 1) has 2 squares and needs 3. Turn row 1, column 3 white"
SECOND_LINE = "22 Across (row 11, column 10) has 2 squares and needs 3. Turn row 11, column 9 white"
ALONE = ", or its 2 squares black (. key)."
MIRRORED = ", or its 2 squares black, and the mirrors (. key)."

SYMMETRIC_MIRRORED = [FIRST_LINE + MIRRORED, SECOND_LINE + MIRRORED]
SYMMETRIC_ALONE = [FIRST_LINE + ALONE, SECOND_LINE + ALONE]


def _lopsided_11(letter_on_the_mirror):
    """One black square at row 1, column 3; ``Z`` at row 11, column 11 is the mirror of the first square."""
    grid = [["." for _ in range(11)] for _ in range(11)]
    grid[0][2] = "#"
    if letter_on_the_mirror:
        grid[10][10] = "Z"
    return grid


def _symmetric_11():
    grid = [["." for _ in range(11)] for _ in range(11)]
    grid[0][2] = grid[10][8] = "#"
    return grid


def _warnings(client, grid, **body):
    resp = client.post("/api/grid/validate", json={"grid": grid, "grid_size": 11, **body})
    assert resp.status_code == 200, resp_diag(resp)
    return resp.get_json()["warnings"]


class TestValidateGridSymmetrySwitch:
    def test_true_on_a_grid_with_no_symmetry_leaves_a_mirrored_letter_alone(self, client):
        assert _warnings(client, _lopsided_11(True), symmetry=True) == [FIRST_LINE + " (. key)."]

    def test_true_on_a_grid_with_no_symmetry_names_the_mirrors(self, client):
        assert _warnings(client, _lopsided_11(False), symmetry=True) == [FIRST_LINE + MIRRORED]

    def test_false_on_a_symmetric_grid_tries_no_mirror(self, client):
        assert _warnings(client, _symmetric_11(), symmetry=False) == SYMMETRIC_ALONE

    def test_true_on_a_symmetric_grid_is_as_without_it(self, client):
        assert _warnings(client, _symmetric_11(), symmetry=True) == SYMMETRIC_MIRRORED

    def test_false_on_a_grid_with_no_symmetry_is_as_without_it(self, client):
        assert _warnings(client, _lopsided_11(True), symmetry=False) == [FIRST_LINE + ALONE]

    @pytest.mark.parametrize("body", [{}, {"symmetry": None}], ids=["absent", "null"])
    def test_absent_or_null_goes_by_the_shape_of_the_grid(self, client, body):
        assert _warnings(client, _symmetric_11(), **body) == SYMMETRIC_MIRRORED
        assert _warnings(client, _lopsided_11(True), **body) == [FIRST_LINE + ALONE]

    @pytest.mark.parametrize(
        "value, shown",
        [("true", "'true'"), ("", "''"), (1, "1"), (0, "0"), ([], "[]")],
        ids=["string", "empty string", "one", "zero", "list"],
    )
    def test_any_other_value_is_400(self, client, value, shown):
        resp = client.post("/api/grid/validate", json={"grid": _symmetric_11(), "grid_size": 11, "symmetry": value})
        assert resp.status_code == 400, resp_diag(resp)
        assert resp.get_json() == {"error": f"symmetry must be true or false, got {shown}"}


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


# --- Slice 3 (milestone-1 spec, section 5, Decision 18) ------------------------------------------------
#
# Grids are drawn once ('#' black, '.' white), turned into the CLI-string cells the structural check
# reads, and each test asserts its own premise from the route's own answer (word and black-square
# counts, valid) so a test cannot pass or fail because the grid breaks another rule.

# 15x15, 40 black squares, 68 words, 19 three-letter words: over the black-square limit (38) only.
OVER_BLACK_15 = [
    "....##...###...",
    "....##.....#...",
    ".....#.....#...",
    "........#......",
    "......#........",
    "......#......##",
    ".....#.....#...",
    "...###...###...",
    "...#.....#.....",
    "##......#......",
    "........#......",
    "......#........",
    "...#.....#.....",
    "...#.....##....",
    "...###...##....",
]

# 21x21, 64 black squares, 116 words: above the old 100-word range, under the ceiling of 140.
WORDS_101_TO_140_21 = [
    "....##...#..........#",
    ".....................",
    ".....................",
    "...#......#.....#....",
    ".........##...#......",
    "....#.....#..........",
    "#...##......##.......",
    "#...###....##...#....",
    "...#.......#....##...",
    ".......#........#...#",
    ".......#.....#.......",
    "#...#........#.......",
    "...##....#.......#...",
    "....#...##....###...#",
    ".......##......##...#",
    "..........#.....#....",
    "......#...##.........",
    "....#.....#......#...",
    ".....................",
    ".....................",
    "#..........#...##....",
]

# 13x13, 40 black squares: more than any set holds, and 13 has none.
BIG_13 = [
    "...##....#...",
    "...#.....#...",
    ".............",
    "###....##...#",
    "#....##...###",
    "....##...#...",
    ".............",
    "...#...##....",
    "###...##....#",
    "#...##....###",
    ".............",
    "...#.....#...",
    "...#....##...",
]

# 15x15, 81 black squares, 84 words, 72 three-letter words: over all three limits, and not connected
# (the structural check says so) with a 2-letter across run on every row that is not all black.
INVALID_OVER_LIMITS_15 = ["###############" if r in (3, 7, 11) else "...#..#...#...." for r in range(15)]

WORDS_LINE = re.compile(r"^\d+ words:")


def _cli_cells(rows):
    return [list(line) for line in rows]


def _dict_cells(rows):
    """The webapp's cell form, which Grid.from_dict refuses, so the structural check is skipped."""
    return [[{"letter": "", "isBlack": ch == "#"} for ch in line] for line in rows]


def _validate(client, grid, size):
    resp = client.post("/api/grid/validate", json={"grid": grid, "grid_size": size})
    assert resp.status_code == 200, resp_diag(resp)
    return resp.get_json()


class TestValidateGridLimits:
    """Decision 18: the limit lines join ``warnings``, ``suggestions`` is an empty list and ``limits``
    replaces ``word_count_range``."""

    def test_15x15_over_the_black_square_limit_warns_with_the_exact_line(self, client):
        data = _validate(client, _cli_cells(OVER_BLACK_15), 15)

        # Premises: 40 black squares, 68 words, and the grid is valid for every other rule.
        assert data["black_square_count"] == 40
        assert data["word_count"] == 68
        assert data["valid"] is True
        # The only warning is the Decision 16 line; the 16% warning of the old check is gone.
        assert data["warnings"] == ["40 black squares: the usual maximum for 15x15 is 38."]

    def test_15x15_over_the_black_square_limit_has_no_suggestions(self, client):
        data = _validate(client, _cli_cells(OVER_BLACK_15), 15)

        assert data["word_count"] == 68  # 68 words was "Low word count" (below 72) to the old check
        assert data["suggestions"] == []

    def test_the_three_letter_count_comes_with_the_other_two(self, client):
        data = _validate(client, _cli_cells(OVER_BLACK_15), 15)

        assert (data["word_count"], data["black_square_count"], data["three_letter_word_count"]) == (68, 40, 19)

    def test_the_counts_of_a_grid_the_cli_reads_are_the_clis(self, client, monkeypatch):
        """Plan of 2026-12-18, item A: one count, the CLI's (``GridValidator.limit_counts``), in place of
        the backend's own. The backend's counter is made to answer 999 and must not be heard."""
        from backend.core.black_square_suggester import BlackSquareSuggester

        monkeypatch.setattr(BlackSquareSuggester, "_count_words", lambda self, grid: 999)

        assert _validate(client, _cli_cells(OVER_BLACK_15), 15)["word_count"] == 68

    def test_cells_the_cli_cannot_read_get_no_three_letter_count(self, client):
        data = _validate(client, _dict_cells(OVER_BLACK_15), 15)

        assert (data["word_count"], data["black_square_count"]) == (68, 40)
        assert data["three_letter_word_count"] is None

    def test_15x15_limits_replace_word_count_range(self, client):
        data = _validate(client, _cli_cells(OVER_BLACK_15), 15)

        assert data.get("limits") == {"word_ceiling": 78, "black_limit": 38, "three_letter_words": 20}
        assert "word_count_range" not in data

    def test_21x21_between_101_and_140_words_gets_no_words_line_and_no_suggestion(self, client):
        data = _validate(client, _cli_cells(WORDS_101_TO_140_21), 21)

        # Premises: the word count the route reports is in range; 64 black squares is under 74.
        assert 101 <= data["word_count"] <= 140
        assert data["black_square_count"] == 64
        assert data["valid"] is True
        assert not any(WORDS_LINE.match(w) for w in data["warnings"]), data["warnings"]
        assert data["warnings"] == []
        assert data["suggestions"] == []
        assert data.get("limits") == {"word_ceiling": 140, "black_limit": 74, "three_letter_words": None}

    def test_11x11_with_few_words_has_no_suggestion_and_none_for_its_two_nones(self, client):
        data = _validate(client, _cli_cells(["." * 11] * 11), 11)

        assert data["word_count"] == 22  # far below the old 60-68 range for 11x11
        assert data["warnings"] == []
        assert data["suggestions"] == []
        assert data.get("limits") == {"word_ceiling": None, "black_limit": 20, "three_letter_words": None}

    def test_13x13_has_limits_null_and_no_limit_line(self, client):
        data = _validate(client, _cli_cells(BIG_13), 13)

        assert data["black_square_count"] == 40  # more than any set allows
        assert data["valid"] is True
        assert "limits" in data and data["limits"] is None
        assert data["warnings"] == []
        assert data["suggestions"] == []

    def test_15x15_with_cells_the_structural_check_cannot_read_gets_no_limit_line(self, client):
        data = _validate(client, _dict_cells(OVER_BLACK_15), 15)

        assert data["black_square_count"] == 40  # the same grid, over the limit
        assert data["valid"] is True
        assert data["warnings"] == []
        assert data["suggestions"] == []

    def test_15x15_the_structural_check_reads_but_finds_invalid_still_gets_the_limit_lines(self, client):
        """Decision 18 (milestone-1 spec, section 5): the lines come from the same ``Grid`` the structural
        check builds, so a grid it can read but rejects has them as well as its errors."""
        data = _validate(client, _cli_cells(INVALID_OVER_LIMITS_15), 15)

        # Premises: the structural check read the grid and rejected it, and the grid is over all three limits.
        assert data["valid"] is False
        assert any("isolated" in w.lower() for w in data["warnings"]), data["warnings"]
        assert data["black_square_count"] == 81
        assert data["warnings"][-3:] == [
            "84 words: the usual maximum for 15x15 is 78.",
            "81 black squares: the usual maximum for 15x15 is 38.",
            "72 three-letter words: more than 20 is a lot for 15x15.",
        ]
