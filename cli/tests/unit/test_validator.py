"""
Unit tests for GridValidator class.
"""

import json

import pytest
from click.testing import CliRunner
from src.core.grid import Grid
from src.core.short_entry_lines import short_entry_lines
from src.core.validator import GridValidator

import cli.src.cli as cli_module


class TestSymmetryValidation:
    """Test symmetry validation."""

    def test_symmetric_grid_passes(self):
        """Test that symmetric grid passes validation."""
        grid = Grid(11)
        grid.set_black_square(0, 0)  # Automatically sets (10, 10)
        grid.set_black_square(1, 5)  # Automatically sets (9, 5)

        is_valid, errors = GridValidator.validate_all(grid)

        # Should have no symmetry errors
        symmetry_errors = [e for e in errors if "symmetry" in e.lower()]
        assert len(symmetry_errors) == 0

    def test_asymmetric_grid_fails(self):
        """Test that asymmetric grid fails validation."""
        grid = Grid(11)
        grid.set_black_square(0, 0, enforce_symmetry=False)
        # (10, 10) is not black, breaking symmetry

        is_valid, errors = GridValidator.validate_all(grid)

        assert not is_valid
        assert any("symmetry" in e.lower() for e in errors)


class TestConnectivityValidation:
    """Test connectivity validation."""

    def test_empty_grid_is_connected(self):
        """Test that empty grid is connected."""
        grid = Grid(11)

        is_valid, errors = GridValidator.validate_all(grid)

        # Should have no connectivity errors
        connectivity_errors = [e for e in errors if "connected" in e.lower() or "isolated" in e.lower()]
        assert len(connectivity_errors) == 0

    def test_connected_grid_passes(self):
        """Test that connected grid passes validation."""
        grid = Grid(11)
        # Add black squares but keep grid connected
        grid.set_black_square(0, 5)
        grid.set_black_square(1, 5)
        grid.set_black_square(2, 5)

        is_valid, errors = GridValidator.validate_all(grid)

        # Should have no connectivity errors
        connectivity_errors = [e for e in errors if "connected" in e.lower() or "isolated" in e.lower()]
        assert len(connectivity_errors) == 0

    def test_disconnected_grid_fails(self):
        """Test that disconnected grid fails validation."""
        grid = Grid(11)
        # Create a wall of black squares that disconnects the grid
        for col in range(11):
            grid.set_black_square(5, col, enforce_symmetry=False)

        is_valid, errors = GridValidator.validate_all(grid)

        assert not is_valid
        assert any("connected" in e.lower() or "isolated" in e.lower() for e in errors)

    def test_isolated_corner_fails(self):
        """Test that grid with isolated corner fails validation."""
        grid = Grid(11)
        # Isolate top-left corner
        for row in range(11):
            grid.set_black_square(row, 1, enforce_symmetry=False)
        for col in range(11):
            grid.set_black_square(1, col, enforce_symmetry=False)

        is_valid, errors = GridValidator.validate_all(grid)

        assert not is_valid
        assert any("connected" in e.lower() or "isolated" in e.lower() for e in errors)


class TestMinimumWordLength:
    """Test minimum word length validation."""

    def test_grid_with_long_words_passes(self):
        """Test that grid with all words ≥3 letters passes."""
        grid = Grid(11)
        # Create pattern with 3+ letter words
        grid.set_black_square(0, 3)
        grid.set_black_square(0, 7)
        # This creates words of length 3 and 4

        is_valid, errors = GridValidator.validate_all(grid)

        assert (is_valid, errors) == (True, [])

    def test_grid_with_short_across_word_fails(self):
        """Test that grid with 2-letter across word fails with a word-length error."""
        grid = Grid(11)
        # Create 2-letter word: row 0, columns 0-1
        grid.set_black_square(0, 2, enforce_symmetry=False)
        grid.set_black_square(0, 3, enforce_symmetry=False)

        is_valid, errors = GridValidator.validate_all(grid)

        assert not is_valid
        assert any(e.startswith("1 Across (row 1, column 1) has 2 squares and needs 3. ") for e in errors), errors

    def test_grid_with_short_down_word_fails(self):
        """Test that grid with 2-letter down word fails with a word-length error."""
        grid = Grid(11)
        # Create 2-letter word: column 0, rows 0-1
        grid.set_black_square(2, 0, enforce_symmetry=False)
        grid.set_black_square(3, 0, enforce_symmetry=False)

        is_valid, errors = GridValidator.validate_all(grid)

        assert not is_valid
        assert any(e.startswith("1 Down (row 1, column 1) has 2 squares and needs 3. ") for e in errors), errors

    def test_single_letter_word_fails(self):
        """Test that grid with 1-letter word fails."""
        grid = Grid(11)
        # Create isolated cell surrounded by black squares
        grid.set_black_square(1, 0, enforce_symmetry=False)
        grid.set_black_square(0, 1, enforce_symmetry=False)

        is_valid, errors = GridValidator.validate_all(grid)

        # This fails connectivity (isolated cell) AND minimum word length
        assert not is_valid
        for direction in ("Across", "Down"):
            what = f"The {direction} entry at row 1, column 1 has 1 square and needs 3. "
            assert any(e.startswith(what) for e in errors), errors

    def test_symmetric_grid_with_short_word_fails(self):
        """Regression test: a symmetric, connected grid whose only flaw is a
        2-letter word must be INVALID (the short-word check used to be dead
        code because get_word_slots() filtered out slots shorter than 3)."""
        grid = Grid(11)
        # Black at (0, 2) with symmetry adds (10, 8): creates 2-letter across
        # words at (0,0)-(0,1) and (10,9)-(10,10). Grid stays connected.
        grid.set_black_square(0, 2)

        assert grid.check_symmetry()

        is_valid, errors = GridValidator.validate_all(grid)

        assert not is_valid
        assert errors == [
            "1 Across (row 1, column 1) has 2 squares and needs 3."
            " Turn row 1, column 3 white, or its 2 squares black, and the mirrors (. key).",
            "22 Across (row 11, column 10) has 2 squares and needs 3."
            " Turn row 11, column 9 white, or its 2 squares black, and the mirrors (. key).",
        ]


class TestBlackSquarePercentage:
    """Test black square percentage validation."""

    def test_black_squares_at_the_11x11_limit_give_no_line(self):
        """Decision 16: 20 black squares at 11x11 is the limit itself, so no line."""
        grid = Grid(11)
        for i in range(10):
            grid.set_black_square(0, i)
        assert len(grid.get_black_squares()) == 20

        assert GridValidator.limit_warnings(grid) == []

    def test_high_black_square_percentage_is_not_an_error(self):
        """Decision 17 (milestone-1 spec, section 5): above 17% black is no longer an error.
        Was ``test_high_black_square_percentage_fails``, which pinned the error."""
        grid = Grid(11)
        # 11×11 = 121 cells. Add 30 black squares (with symmetry = 60 total) = 49.6%
        for i in range(30):
            row = i // 11
            col = i % 11
            if row < 11 and col < 11:
                grid.set_black_square(row, col)

        is_valid, errors = GridValidator.validate_all(grid)

        assert not any("black square" in e.lower() and ("%" in e or "percentage" in e.lower()) for e in errors)


class TestValidateAll:
    """Test comprehensive validation."""

    def test_perfect_grid_passes(self):
        """Test that well-formed grid passes all validations."""
        grid = Grid(15)
        # Add some symmetric black squares in a good pattern
        grid.set_black_square(0, 3)
        grid.set_black_square(0, 11)
        grid.set_black_square(3, 0)
        grid.set_black_square(3, 7)

        is_valid, errors = GridValidator.validate_all(grid)

        assert is_valid
        assert len(errors) == 0

    def test_multiple_violations(self):
        """Test that grid with multiple violations reports all of them."""
        grid = Grid(11)
        # Violate symmetry
        grid.set_black_square(0, 0, enforce_symmetry=False)
        # Create short word
        grid.set_black_square(1, 2, enforce_symmetry=False)

        is_valid, errors = GridValidator.validate_all(grid)

        assert not is_valid
        # Should have at least 1 error (symmetry)
        assert len(errors) >= 1


class TestGridStats:
    """Test grid statistics."""

    def test_empty_grid_stats(self):
        """Test statistics for empty grid."""
        grid = Grid(11)
        stats = GridValidator.get_grid_stats(grid)

        assert stats["size"] == 11
        assert stats["total_squares"] == 121
        assert stats["black_squares"] == 0
        assert stats["white_squares"] == 121
        assert stats["black_square_percentage"] == 0.0
        assert stats["is_symmetric"] is True
        assert stats["is_connected"] is True

    def test_grid_with_content_stats(self):
        """Test statistics for grid with content."""
        grid = Grid(11)
        # Add 10 black squares (20 with symmetry)
        for i in range(10):
            grid.set_black_square(0, i)

        stats = GridValidator.get_grid_stats(grid)

        assert stats["size"] == 11
        assert stats["total_squares"] == 121
        assert stats["black_squares"] == 20
        assert stats["white_squares"] == 101
        assert 16.0 < stats["black_square_percentage"] < 17.0
        assert stats["is_symmetric"] is True
        assert stats["is_connected"] is True

    def test_word_count_estimate(self):
        """Test word count estimation."""
        grid = Grid(11)
        # Create simple grid with known word count
        # Grid with one horizontal divider creates roughly 22 words (11 across top + 11 across bottom)
        for col in range(11):
            grid.set_black_square(5, col, enforce_symmetry=False)

        stats = GridValidator.get_grid_stats(grid)

        # Should have some word count estimate
        assert "word_count" in stats
        assert stats["word_count"] > 0

    def test_meets_nyt_standards(self):
        """Test NYT standards flag."""
        grid = Grid(15)
        # Create a good grid
        grid.set_black_square(0, 3)
        grid.set_black_square(0, 11)

        stats = GridValidator.get_grid_stats(grid)

        # Should meet NYT standards (symmetric, connected, no short words, no limit line)
        assert "meets_nyt_standards" in stats
        assert stats["meets_nyt_standards"] is True

    def test_fails_nyt_standards(self):
        """Test NYT standards detection for bad grid."""
        grid = Grid(11)
        # Break symmetry
        grid.set_black_square(0, 0, enforce_symmetry=False)

        stats = GridValidator.get_grid_stats(grid)

        assert stats["meets_nyt_standards"] is False


class TestValidateStructural:
    """Test validate_structural: connectivity + short-word(<3) via _check_minimum_word_length
    (the single implementation of the min-word-length rule; see D1:C / #10)."""

    def test_isolated_region_reported(self):
        grid = Grid(11)
        for col in range(11):
            grid.set_black_square(5, col, enforce_symmetry=False)
        ok, errors = GridValidator.validate_structural(grid)
        assert ok is False and any("isolated" in e.lower() for e in errors)

    def test_clean_grid_passes(self):
        ok, errors = GridValidator.validate_structural(Grid(11))
        assert ok is True and errors == []

    def test_short_word_reported(self):
        grid = Grid(11)
        grid.set_black_square(0, 2, enforce_symmetry=False)
        grid.set_black_square(0, 3, enforce_symmetry=False)  # 2-letter across run at (0,0)-(0,1)
        ok, errors = GridValidator.validate_structural(grid)
        assert ok is False and any("2" in e and "across" in e.lower() for e in errors)

    def test_short_word_line_names_the_entry_and_what_removes_it(self):
        """The line of a short entry: its number, its place counted from 1, its size, and what removes it."""
        grid = Grid(11)
        grid.set_black_square(0, 2, enforce_symmetry=False)
        grid.set_black_square(0, 3, enforce_symmetry=False)  # 2-letter across run at (0,0)-(0,1)
        ok, errors = GridValidator.validate_structural(grid)
        assert ok is False
        assert errors == [
            "1 Across (row 1, column 1) has 2 squares and needs 3."
            " Turn row 1, column 3 white, or its 2 squares black (. key)."
        ]


class TestGetWordSlotsUnchangedByRunEnumeratorRefactor:
    """Regression: get_word_slots() must be byte-identical after being refactored to
    filter(length>=3) over the new shared Grid.enumerate_white_runs() (DD2)."""

    @staticmethod
    def _expected_slots(grid: Grid) -> list:
        """Pre-refactor algorithm, reimplemented verbatim as an oracle."""
        slots = []

        for row in range(grid.size):
            col = 0
            while col < grid.size:
                if not grid.is_black(row, col):
                    start_col = col
                    length = 0
                    pattern = []
                    while col < grid.size and not grid.is_black(row, col):
                        pattern.append(grid.get_cell(row, col))
                        length += 1
                        col += 1
                    if length >= 3:
                        slots.append(
                            {
                                "direction": "across",
                                "row": row,
                                "col": start_col,
                                "length": length,
                                "pattern": "".join(pattern),
                            }
                        )
                else:
                    col += 1

        for col in range(grid.size):
            row = 0
            while row < grid.size:
                if not grid.is_black(row, col):
                    start_row = row
                    length = 0
                    pattern = []
                    while row < grid.size and not grid.is_black(row, col):
                        pattern.append(grid.get_cell(row, col))
                        length += 1
                        row += 1
                    if length >= 3:
                        slots.append(
                            {
                                "direction": "down",
                                "row": start_row,
                                "col": col,
                                "length": length,
                                "pattern": "".join(pattern),
                            }
                        )
                else:
                    row += 1

        return slots

    def test_empty_grid(self):
        grid = Grid(11)
        assert grid.get_word_slots() == self._expected_slots(grid)

    def test_grid_with_black_squares(self):
        grid = Grid(15)
        grid.set_black_square(0, 3)
        grid.set_black_square(0, 11)
        grid.set_black_square(3, 0)
        grid.set_black_square(3, 7)
        assert grid.get_word_slots() == self._expected_slots(grid)

    def test_grid_with_short_and_isolated_runs(self):
        grid = Grid(11)
        grid.set_black_square(0, 2, enforce_symmetry=False)
        grid.set_black_square(0, 3, enforce_symmetry=False)
        grid.set_black_square(1, 0, enforce_symmetry=False)
        grid.set_black_square(0, 1, enforce_symmetry=False)
        assert grid.get_word_slots() == self._expected_slots(grid)

    def test_disconnected_wall_grid(self):
        grid = Grid(11)
        for col in range(11):
            grid.set_black_square(5, col, enforce_symmetry=False)
        assert grid.get_word_slots() == self._expected_slots(grid)


def _all_black(size: int) -> Grid:
    """A grid with every cell black — zero white squares."""
    grid = Grid(size, validate_size=False)
    for row in range(size):
        for col in range(size):
            grid.set_black_square(row, col, enforce_symmetry=False)
    return grid


def _single_white_cell(size: int, row: int, col: int) -> Grid:
    """Every cell black except (row, col) — a length-1 run in both directions."""
    grid = Grid(size, validate_size=False)
    for r in range(size):
        for c in range(size):
            if (r, c) != (row, col):
                grid.set_black_square(r, c, enforce_symmetry=False)
    return grid


def _black_row(size: int, row: int) -> Grid:
    """An otherwise-empty grid with one full black row."""
    grid = Grid(size)
    for col in range(size):
        grid.set_black_square(row, col, enforce_symmetry=False)
    return grid


def _black_col(size: int, col: int) -> Grid:
    """An otherwise-empty grid with one full black column."""
    grid = Grid(size)
    for row in range(size):
        grid.set_black_square(row, col, enforce_symmetry=False)
    return grid


def _short_words_from_runs(grid: Grid) -> list:
    """Short (length 1-2) words as found by Grid.enumerate_white_runs() — the walker
    _scan_short_words used before its deletion."""
    return sorted(
        (direction, r, c, n) for (cells, n, direction) in grid.enumerate_white_runs() if 1 <= n <= 2 for (r, c) in [cells[0]]
    )


def _short_words_from_slots(grid: Grid) -> list:
    """Short (length 1-2) words as found by Grid.get_word_slots(min_length=1), which filters
    Grid.enumerate_white_runs(); _check_minimum_word_length reads those runs itself."""
    return sorted(
        (slot["direction"], slot["row"], slot["col"], slot["length"])
        for slot in grid.get_word_slots(min_length=1)
        if slot["length"] < 3
    )


class TestShortWordWalkerEquivalence:
    """Equivalence gate for #10: enumerate_white_runs() and get_word_slots(min_length=1)
    must identify the exact same set of short (<3 letter) words on every grid, including
    degenerate ones. This is what licenses deleting _scan_short_words in favour of routing
    validate_structural through _check_minimum_word_length alone — it stays in the suite
    permanently to catch any future divergence between the two call paths.

    Grids use validate_size=False for non-standard sizes, matching how grid_routes.py:231
    builds structural-check grids in production (Grid.from_dict(..., strict_size=False))."""

    @pytest.mark.parametrize(
        "grid",
        [
            pytest.param(_all_black(5), id="all_black"),
            pytest.param(_all_black(11), id="zero_white_squares_standard_size"),
            pytest.param(Grid(11), id="all_white"),
            pytest.param(_single_white_cell(5, 0, 0), id="single_cell_top_left_corner"),
            pytest.param(_single_white_cell(5, 0, 4), id="single_cell_top_right_corner"),
            pytest.param(_single_white_cell(5, 4, 0), id="single_cell_bottom_left_corner"),
            pytest.param(_single_white_cell(5, 4, 4), id="single_cell_bottom_right_corner"),
            pytest.param(_single_white_cell(5, 0, 2), id="single_cell_top_edge"),
            pytest.param(_single_white_cell(5, 4, 2), id="single_cell_bottom_edge"),
            pytest.param(_single_white_cell(5, 2, 0), id="single_cell_left_edge"),
            pytest.param(_single_white_cell(5, 2, 4), id="single_cell_right_edge"),
            pytest.param(_black_row(11, 0), id="full_black_row_top"),
            pytest.param(_black_row(11, 5), id="full_black_row_middle"),
            pytest.param(_black_row(11, 10), id="full_black_row_bottom"),
            pytest.param(_black_col(11, 0), id="full_black_col_left"),
            pytest.param(_black_col(11, 5), id="full_black_col_middle"),
            pytest.param(_black_col(11, 10), id="full_black_col_right"),
        ],
    )
    def test_walkers_agree_on_short_words(self, grid):
        assert _short_words_from_runs(grid) == _short_words_from_slots(grid)


# --- Slice 3 (milestone-1 spec, section 5, Decisions 15 to 17) --------------------------------------
#
# The grids below are drawn once ('#' black, '.' white) and each test asserts its own premise first
# (symmetric, connected, no word under 3 letters, and the counts it relies on), so a test cannot pass
# or fail because the grid breaks some other rule.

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

# 15x15, 38 black squares, 66 words, 17 three-letter words: under every limit.
CLEAN_15 = [
    "....##...###...",
    "....##.....#...",
    ".....#.....#...",
    "........#......",
    "......#........",
    "......#......##",
    "...........#...",
    "...###...###...",
    "...#...........",
    "##......#......",
    "........#......",
    "......#........",
    "...#.....#.....",
    "...#.....##....",
    "...###...##....",
]

# 15x15, 38 black squares, 68 words, 20 three-letter words: at the limit on two counts.
AT_LIMITS_15 = [
    ".....#...##....",
    ".........#.....",
    "...............",
    ".......#...#...",
    ".......##.....#",
    "#.....##......#",
    "...##....#.....",
    "...###...###...",
    ".....#....##...",
    "#......##.....#",
    "#.....##.......",
    "...#...#.......",
    "...............",
    ".....#.........",
    "....##...#.....",
]

# 15x15, 38 black squares (16.9%, under the old 17% error), 68 words, 31 three-letter words: over the
# three-letter limit (20) only.
MANY_THREES_15 = [
    "......###.....#",
    "..............#",
    "..............#",
    "##...#.........",
    "#...#...#......",
    "...##.....##...",
    "......#.......#",
    ".....#...#.....",
    "#.......#......",
    "...##.....##...",
    "......#...#...#",
    ".........#...##",
    "#..............",
    "#..............",
    "#.....###......",
]

# 13x13, 40 black squares, 66 words, 37 three-letter words: more than any set holds, and 13 has none.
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

# 11x11, 10 black squares, 34 words, 4 three-letter words: symmetric, connected, no word under 3 letters,
# under every limit of the 11x11 set (20 black squares), so no line and no error.
CLEAN_11 = [
    "#....#.....",
    ".....#.....",
    "...........",
    "....#......",
    ".......#...",
    "...........",
    "...#.......",
    "......#....",
    "...........",
    ".....#.....",
    ".....#....#",
]


# 15x15, 69 black squares, 88 words, 76 three-letter words: four bands of 3x3 blocks, the last block of
# each band 3x7. Over all three limits, with the words count (88) different from the three-letter
# count (76). Not connected, which limit_warnings does not look at.
WORDS_AND_THREES_DIFFER_15 = ["###############" if r in (3, 7, 11) else "...#...#......." for r in range(15)]

# 15x15, 81 black squares, 84 words of 3 letters or more, 96 runs of 1 letter or more, 72 three-letter
# words: a 2-letter-wide column between 3-letter-wide ones, so every row that is not all black has a
# 2-letter across run. Not connected and full of short-word errors, which limit_warnings does not look at.
TWO_LETTER_RUNS_15 = ["###############" if r in (3, 7, 11) else "...#..#...#...." for r in range(15)]


def _grid_from_rows(rows, validate_size=True):
    grid = Grid(len(rows), validate_size=validate_size)
    for r, line in enumerate(rows):
        for c, ch in enumerate(line):
            if ch == "#":
                grid.set_black_square(r, c, enforce_symmetry=False)
            elif ch != ".":
                grid.set_letter(r, c, ch)
    return grid


def _three_letter_words(grid):
    return sum(1 for s in grid.get_word_slots() if s["length"] == 3)


def _assert_no_error(grid):
    """The grid breaks no rule at all: validate_all finds nothing."""
    is_valid, errors = GridValidator.validate_all(grid)
    assert (is_valid, errors) == (True, []), errors


def _assert_other_rules_hold(grid):
    """Symmetric, connected, no word under 3 letters. Stated without validate_all, so it holds
    whatever validate_all says about black squares (it said 17% before Decision 17)."""
    assert grid.check_symmetry()
    assert GridValidator.validate_structural(grid) == (True, [])


class TestLimitCounts:
    """``GridValidator.limit_counts(grid)``: the three counts the limits are about, for the grid's own
    figures beside its limits (plan of 2026-12-18, item A). Words are entries of three letters or more."""

    def test_the_three_counts_of_a_grid(self):
        assert GridValidator.limit_counts(_grid_from_rows(OVER_BLACK_15)) == {
            "words": 68,
            "black_squares": 40,
            "three_letter_words": 19,
        }
        assert GridValidator.limit_counts(_grid_from_rows(MANY_THREES_15)) == {
            "words": 68,
            "black_squares": 38,
            "three_letter_words": 31,
        }

    def test_a_run_of_two_letters_is_not_a_word(self):
        # Row 0 and column 2 each hold a two-letter run. The words are rows 1 and 2 and columns 0 and 1.
        grid = _grid_from_rows(["..#", "...", "..."], validate_size=False)
        assert GridValidator.limit_counts(grid) == {"words": 4, "black_squares": 1, "three_letter_words": 4}

    def test_the_stats_carry_the_three_letter_count(self):
        assert GridValidator.get_grid_stats(_grid_from_rows(OVER_BLACK_15))["three_letter_word_count"] == 19

    def test_validate_prints_the_three_letter_count_and_the_limits_of_the_size(self, tmp_path):
        path = tmp_path / "grid.json"
        path.write_text(json.dumps({"size": 15, "grid": [list(line) for line in OVER_BLACK_15]}))

        result = CliRunner().invoke(cli_module.cli, ["validate", str(path)])

        assert "Three-letter words: 19" in result.output
        assert "Usual maximums for 15x15: 78 words, 38 black squares, 20 three-letter words" in result.output

    def test_validate_prints_only_the_limits_a_size_has(self, tmp_path):
        path = tmp_path / "grid.json"
        path.write_text(json.dumps({"size": 11, "grid": [list(line) for line in CLEAN_11]}))

        result = CliRunner().invoke(cli_module.cli, ["validate", str(path)])

        assert "Usual maximums for 11x11: 20 black squares\n" in result.output

    def test_validate_prints_no_limits_for_a_size_with_none(self, tmp_path):
        path = tmp_path / "grid.json"
        path.write_text(json.dumps({"size": 13, "grid": [list(line) for line in BIG_13]}))

        result = CliRunner().invoke(cli_module.cli, ["validate", str(path), "--allow-nonstandard"])

        assert "Three-letter words:" in result.output
        assert "Usual maximums" not in result.output


class TestLimitWarnings:
    """Decision 17: ``GridValidator.limit_warnings(grid)`` returns the lines of Decision 16."""

    def test_over_the_black_square_limit_returns_the_black_squares_line_with_the_grids_count(self):
        grid = _grid_from_rows(OVER_BLACK_15)
        _assert_other_rules_hold(grid)
        assert len(grid.get_black_squares()) == 40
        assert len(grid.get_word_slots()) == 68
        assert _three_letter_words(grid) == 19

        assert GridValidator.limit_warnings(grid) == ["40 black squares: the usual maximum for 15x15 is 38."]

    def test_over_the_three_letter_limit_returns_the_three_letter_line_with_the_grids_count(self):
        grid = _grid_from_rows(MANY_THREES_15)
        _assert_other_rules_hold(grid)
        assert len(grid.get_black_squares()) == 38
        assert len(grid.get_word_slots()) == 68
        assert _three_letter_words(grid) == 31

        assert GridValidator.limit_warnings(grid) == ["31 three-letter words: more than 20 is a lot for 15x15."]

    def test_over_the_word_ceiling_returns_the_words_line_first_with_the_grids_count(self):
        """Decision 17: the words count is the grid's own. 3x3 blocks between black rows and
        columns 3, 7 and 11 give 16 blocks of 6 three-letter words. The grid is not connected,
        which limit_warnings does not look at."""
        rows = ["###############" if r in (3, 7, 11) else "...#...#...#..." for r in range(15)]
        grid = _grid_from_rows(rows)
        assert len(grid.get_word_slots()) == 96
        assert len(grid.get_black_squares()) == 81
        assert _three_letter_words(grid) == 96

        assert GridValidator.limit_warnings(grid) == [
            "96 words: the usual maximum for 15x15 is 78.",
            "81 black squares: the usual maximum for 15x15 is 38.",
            "96 three-letter words: more than 20 is a lot for 15x15.",
        ]

    def test_the_words_count_is_the_grids_words_not_its_three_letter_words(self):
        """Decision 16 (milestone-1 spec, section 5): words are the slots of ``get_word_slots()``, so
        the words line carries every slot, three-letter or not, and its count differs from the
        three-letter line's when the grid has longer words."""
        grid = _grid_from_rows(WORDS_AND_THREES_DIFFER_15)
        assert len(grid.get_word_slots()) == 88
        assert _three_letter_words(grid) == 76
        assert len(grid.get_black_squares()) == 69

        assert GridValidator.limit_warnings(grid) == [
            "88 words: the usual maximum for 15x15 is 78.",
            "69 black squares: the usual maximum for 15x15 is 38.",
            "76 three-letter words: more than 20 is a lot for 15x15.",
        ]

    def test_two_letter_runs_are_not_words_in_the_lines(self):
        """Decision 16 (milestone-1 spec, section 5): words are the slots of ``get_word_slots()``, whose
        default hides runs under 3 letters. Counted as words they would make the grid 96, not 84."""
        grid = _grid_from_rows(TWO_LETTER_RUNS_15)
        assert len(grid.get_word_slots(min_length=1)) == 96  # the 2-letter runs are there (the grid has no 1-letter run)
        assert len(grid.get_word_slots()) == 84
        assert _three_letter_words(grid) == 72
        assert len(grid.get_black_squares()) == 81

        assert GridValidator.limit_warnings(grid) == [
            "84 words: the usual maximum for 15x15 is 78.",
            "81 black squares: the usual maximum for 15x15 is 38.",
            "72 three-letter words: more than 20 is a lot for 15x15.",
        ]

    def test_a_clean_15x15_under_every_limit_returns_nothing(self):
        grid = _grid_from_rows(CLEAN_15)
        _assert_other_rules_hold(grid)
        assert len(grid.get_black_squares()) == 38
        assert len(grid.get_word_slots()) == 66
        assert _three_letter_words(grid) == 17

        assert GridValidator.limit_warnings(grid) == []

    def test_a_15x15_at_the_black_square_and_three_letter_limits_returns_nothing(self):
        grid = _grid_from_rows(AT_LIMITS_15)
        _assert_other_rules_hold(grid)
        assert len(grid.get_black_squares()) == 38
        assert _three_letter_words(grid) == 20

        assert GridValidator.limit_warnings(grid) == []

    def test_a_13x13_built_with_non_standard_sizes_allowed_returns_nothing(self):
        grid = _grid_from_rows(BIG_13, validate_size=False)
        _assert_other_rules_hold(grid)
        assert grid.size == 13
        assert len(grid.get_black_squares()) == 40

        assert GridValidator.limit_warnings(grid) == []

    def test_limit_warnings_does_not_change_validate_all_or_validate_structural(self):
        grid = _grid_from_rows(OVER_BLACK_15)
        before = (GridValidator.validate_all(grid), GridValidator.validate_structural(grid))
        GridValidator.limit_warnings(grid)
        assert (GridValidator.validate_all(grid), GridValidator.validate_structural(grid)) == before


class TestMeetsNytStandardsFollowsLimitLines:
    """Decision 17: ``meets_nyt_standards`` is true when the size has a set, there is no error and no line."""

    def test_false_for_a_grid_with_no_error_and_one_limit_line(self):
        grid = _grid_from_rows(MANY_THREES_15)
        _assert_other_rules_hold(grid)
        # 38 black squares is 16.9%, under the old 17% error; 68 words and 38 black squares are at or
        # under their limits. The only limit crossed is 31 three-letter words against 20.
        assert len(grid.get_black_squares()) == 38
        assert len(grid.get_word_slots()) == 68
        assert _three_letter_words(grid) == 31

        assert GridValidator.get_grid_stats(grid)["meets_nyt_standards"] is False

    def test_true_for_a_grid_with_neither(self):
        grid = _grid_from_rows(CLEAN_15)
        _assert_other_rules_hold(grid)
        assert len(grid.get_black_squares()) == 38
        assert len(grid.get_word_slots()) == 66
        assert _three_letter_words(grid) == 17

        assert GridValidator.get_grid_stats(grid)["meets_nyt_standards"] is True

    def test_stays_false_for_a_grid_with_an_error_and_no_line(self):
        grid = Grid(11)
        grid.set_black_square(0, 0, enforce_symmetry=False)  # breaks symmetry
        assert GridValidator.get_grid_stats(grid)["meets_nyt_standards"] is False


class TestValidateCommandWarnings:
    """Decision 17: the ``validate`` command prints the lines under ``Warnings:`` and its return code
    depends on the errors alone."""

    @staticmethod
    def _write(tmp_path, rows):
        path = tmp_path / "grid.json"
        path.write_text(json.dumps({"size": len(rows), "grid": [list(line) for line in rows]}))
        return str(path)

    def test_over_the_black_square_limit_is_a_warning_and_exit_0(self, tmp_path):
        grid = _grid_from_rows(OVER_BLACK_15)
        _assert_no_error(grid)  # symmetric, connected, no word under 3 letters, so only the limit is in play
        assert len(grid.get_black_squares()) == 40
        path = self._write(tmp_path, OVER_BLACK_15)

        result = CliRunner().invoke(cli_module.cli, ["validate", path])

        assert result.exit_code == 0, (result.output, result.exception)
        assert "Warnings:" in result.output
        assert "40 black squares: the usual maximum for 15x15 is 38." in result.output
        assert result.output.index("Warnings:") < result.output.index("40 black squares:")
        assert "VALID - no errors" in result.output
        assert "meets all standards" not in result.output

    def test_a_real_error_still_exits_1(self, tmp_path):
        rows = list(CLEAN_15)
        rows[0] = "#" + rows[0][1:]  # one black square with no partner at (14, 14): breaks symmetry
        path = self._write(tmp_path, rows)

        result = CliRunner().invoke(cli_module.cli, ["validate", path])

        assert result.exit_code == 1, (result.output, result.exception)
        assert "symmetry" in result.output

    def test_a_grid_with_errors_and_over_a_limit_prints_the_warnings_and_exits_1(self, tmp_path):
        """Decision 17 (milestone-1 spec, section 5): the lines are printed under ``Warnings:`` whether
        or not the grid has errors, and the return code is the errors' alone."""
        grid = _grid_from_rows(TWO_LETTER_RUNS_15)
        is_valid, errors = GridValidator.validate_all(grid)
        assert not is_valid and errors  # premise: the grid has errors
        path = self._write(tmp_path, TWO_LETTER_RUNS_15)

        result = CliRunner().invoke(cli_module.cli, ["validate", path])

        assert result.exit_code == 1, (result.output, result.exception)
        assert "INVALID" in result.output
        assert "Warnings:" in result.output
        for line in (
            "84 words: the usual maximum for 15x15 is 78.",
            "81 black squares: the usual maximum for 15x15 is 38.",
            "72 three-letter words: more than 20 is a lot for 15x15.",
        ):
            assert line in result.output, result.output
            assert result.output.index("Warnings:") < result.output.index(line), result.output


class TestASizeWithNoSetNeverMeetsTheStandards:
    """Decision 17 (milestone-1 spec, section 5, 0.3.2): ``meets_nyt_standards`` is true when the size
    has a set, there is no error and there is no line; ``validate`` prints "Meets NYT standards" and the
    banner "Grid meets all standards!" only then. "Has a set" is ``limits_for(size) is not None``.
    Rows are numbered as in the behaviour table of the option-A brief."""

    _write = staticmethod(TestValidateCommandWarnings._write)

    @staticmethod
    def _error_free_13():
        """BIG_13: symmetric, connected, no short word, no error, and no line because 13 has no set."""
        grid = _grid_from_rows(BIG_13, validate_size=False)
        _assert_no_error(grid)
        assert grid.size == 13
        assert len(grid.get_black_squares()) == 40
        assert len(grid.get_word_slots()) == 66
        assert _three_letter_words(grid) == 37
        assert GridValidator.limit_warnings(grid) == []
        return grid

    # Row 1: a size with a set, no error, no line.
    def test_row1_clean_15x15_meets_the_standards_and_validate_says_so(self, tmp_path):
        grid = _grid_from_rows(CLEAN_15)
        _assert_no_error(grid)
        assert GridValidator.limit_warnings(grid) == []
        assert GridValidator.get_grid_stats(grid)["meets_nyt_standards"] is True

        result = CliRunner().invoke(cli_module.cli, ["validate", self._write(tmp_path, CLEAN_15)])

        assert result.exit_code == 0, (result.output, result.exception)
        assert "VALID - Grid meets all standards!" in result.output
        assert "Meets NYT standards" in result.output

    # Row 2: a size with a set, no error, one line.
    def test_row2_15x15_over_a_limit_does_not_meet_the_standards(self, tmp_path):
        grid = _grid_from_rows(OVER_BLACK_15)
        _assert_no_error(grid)
        assert GridValidator.limit_warnings(grid) == ["40 black squares: the usual maximum for 15x15 is 38."]
        assert GridValidator.get_grid_stats(grid)["meets_nyt_standards"] is False

        result = CliRunner().invoke(cli_module.cli, ["validate", self._write(tmp_path, OVER_BLACK_15)])

        assert result.exit_code == 0, (result.output, result.exception)
        assert "VALID - no errors" in result.output
        assert "Meets NYT standards" not in result.output
        assert "meets all standards" not in result.output

    # Row 3: another size with a set (11 has a black-square limit of 20 only).
    def test_row3_clean_11x11_meets_the_standards_and_validate_says_so(self, tmp_path):
        grid = _grid_from_rows(CLEAN_11)
        _assert_no_error(grid)
        assert len(grid.get_black_squares()) == 10
        assert len(grid.get_word_slots()) == 34
        assert GridValidator.limit_warnings(grid) == []
        assert GridValidator.get_grid_stats(grid)["meets_nyt_standards"] is True

        result = CliRunner().invoke(cli_module.cli, ["validate", self._write(tmp_path, CLEAN_11)])

        assert result.exit_code == 0, (result.output, result.exception)
        assert "VALID - Grid meets all standards!" in result.output
        assert "Meets NYT standards" in result.output

    # Row 4: a size with no set, no error. The flag and the line are what the 0.3.2 ruling changes.
    def test_row4_stats_flag_is_false_for_an_error_free_13x13(self):
        grid = self._error_free_13()

        assert GridValidator.get_grid_stats(grid)["meets_nyt_standards"] is False

    def test_row4_validate_says_no_errors_and_not_meets_the_standards_for_an_error_free_13x13(self, tmp_path):
        self._error_free_13()
        path = self._write(tmp_path, BIG_13)

        result = CliRunner().invoke(cli_module.cli, ["validate", path, "--allow-nonstandard"])

        assert result.exit_code == 0, (result.output, result.exception)
        assert "VALID - no errors" in result.output
        assert "meets all standards" not in result.output
        assert "Meets NYT standards" not in result.output

    # Row 5: a size with no set, with an error. Guard: the INVALID branch is untouched.
    def test_row5_13x13_with_an_error_is_invalid_and_exits_1(self, tmp_path):
        rows = list(BIG_13)
        rows[0] = "#" + rows[0][1:]  # one black square with no partner at (12, 12): breaks symmetry
        grid = _grid_from_rows(rows, validate_size=False)
        is_valid, errors = GridValidator.validate_all(grid)
        assert not is_valid and any("symmetry" in e for e in errors), errors
        assert GridValidator.get_grid_stats(grid)["meets_nyt_standards"] is False
        path = self._write(tmp_path, rows)

        result = CliRunner().invoke(cli_module.cli, ["validate", path, "--allow-nonstandard"])

        assert result.exit_code == 1, (result.output, result.exception)
        assert "INVALID - Grid has errors:" in result.output
        assert "Meets NYT standards" not in result.output
        assert "meets all standards" not in result.output

    # Row 6: ``number`` reads the same flag through get_grid_stats.
    def test_row6_number_json_reports_false_for_an_error_free_13x13(self, tmp_path):
        self._error_free_13()
        path = self._write(tmp_path, BIG_13)

        result = CliRunner().invoke(cli_module.cli, ["number", path, "--json-output", "--allow-nonstandard"])

        assert result.exit_code == 0, (result.output, result.exception)
        info = json.loads(result.output)["grid_info"]
        assert info["size"] == [13, 13]
        assert info["meets_nyt_standards"] is False

    # Row 7: "has a set" comes from limits_for (the profile table), not from a list of sizes.
    def test_row7_a_set_given_to_13_makes_the_error_free_13x13_meet_the_standards(self, monkeypatch):
        import src.core.profile as profile  # the copy GridValidator (src.core.validator) reads

        grid = self._error_free_13()
        assert profile.limits_for(13) is None
        monkeypatch.setitem(
            profile._LIMITS,
            13,
            profile.SizeLimits(word_ceiling=999, black_limit=999, three_letter_words=999),
        )
        assert profile.limits_for(13) is not None
        assert GridValidator.limit_warnings(grid) == []  # no line: 66 words, 40 black, 37 threes are under 999

        assert GridValidator.get_grid_stats(grid)["meets_nyt_standards"] is True


# --- The VIOLATIONS line of an entry under three squares ----------------------------------------------
#
# Grids are drawn once ('#' black, '.' empty, a letter for a filled square). Each line is what the entry
# is, a space, and what removes it. Rows and columns in a line count from 1; the premises count from 0.


def _drawn(*rows):
    return _grid_from_rows(list(rows), validate_size=False)


def _short_runs(grid):
    return [(s["direction"], s["row"], s["col"], s["length"]) for s in grid.get_word_slots(min_length=1) if s["length"] < 3]


def _assert_lines(grid, *lines):
    """validate_structural and validate_all give these lines, in this order, after their other errors."""
    pieces = [] if GridValidator._check_connectivity(grid) else ["Grid has isolated white square regions"]
    lopsided = [] if grid.check_symmetry() else ["Grid lacks 180° rotational symmetry"]
    assert GridValidator.validate_structural(grid) == (False, pieces + list(lines))
    assert GridValidator.validate_all(grid) == (False, lopsided + pieces + list(lines))


def _around(row0, last="....#.."):
    """7x7, symmetric black squares at (0,2) and (6,4): a two-square entry top left and bottom right."""
    return _drawn(row0, ".......", ".......", ".......", ".......", ".......", last)


_TOP = "1 Across (row 1, column 1) has 2 squares and needs 3."
_BOTTOM = "14 Across (row 7, column 6) has 2 squares and needs 3."
_TOP_BOTH = "Turn row 1, column 3 white, or its 2 squares black, and the mirrors (. key)."
_BOTTOM_BOTH = "Turn row 7, column 5 white, or its 2 squares black, and the mirrors (. key)."
_TOP_OPEN = "Turn row 1, column 3 white, and its mirror (. key)."
_BOTTOM_OPEN = "Turn row 7, column 5 white, and its mirror (. key)."
_BLACK_2 = "Turn its 2 squares black, and their mirrors (. key)."
_NEITHER = "No single change here removes it: move the black squares around it."
_AROUND_RUNS = [("across", 0, 0, 2), ("across", 6, 5, 2)]


class TestShortEntryLineNamesTheEntry:
    """The first half of the line."""

    def test_a_two_square_entry_has_its_number_and_both_changes(self):
        grid = _around("..#....")
        assert grid.check_symmetry() and _short_runs(grid) == _AROUND_RUNS

        _assert_lines(grid, f"{_TOP} {_TOP_BOTH}", f"{_BOTTOM} {_BOTTOM_BOTH}")

    def test_a_two_square_down_entry_is_a_number_down(self):
        grid = _drawn(".......", ".......", "#......", ".......", "......#", ".......", ".......")
        assert grid.check_symmetry() and _short_runs(grid) == [("down", 0, 0, 2), ("down", 5, 6, 2)]

        _assert_lines(
            grid,
            "1 Down (row 1, column 1) has 2 squares and needs 3."
            " Turn row 3, column 1 white, or its 2 squares black, and the mirrors (. key).",
            "13 Down (row 6, column 7) has 2 squares and needs 3."
            " Turn row 5, column 7 white, or its 2 squares black, and the mirrors (. key).",
        )

    @pytest.mark.parametrize(
        "row0, letters",
        [("A.#....", "A?"), (".B#....", "?B"), ("AB#....", "AB")],
        ids=["first", "second", "both"],
    )
    def test_the_letters_follow_the_count_with_a_question_mark_for_an_empty_square(self, row0, letters):
        grid = _around(row0)
        assert grid.check_symmetry() and _short_runs(grid) == _AROUND_RUNS

        _assert_lines(
            grid,
            f"1 Across (row 1, column 1) has 2 squares ({letters}) and needs 3. {_TOP_OPEN}",
            f"{_BOTTOM} {_BOTTOM_OPEN}",
        )

    def test_across_lines_come_before_down_lines(self):
        grid = _drawn(
            ".........",
            ".........",
            ".....#...",
            ".........",
            ".........",
            "..#......",
            ".........",
            ".........",
            ".........",
        )
        assert not grid.check_symmetry() and _short_runs(grid) == [("across", 5, 0, 2), ("down", 0, 5, 2)]

        _assert_lines(
            grid,
            "16 Across (row 6, column 1) has 2 squares and needs 3."
            " Turn row 6, column 3 white, or its 2 squares black (. key).",
            "6 Down (row 1, column 6) has 2 squares and needs 3."
            " Turn row 3, column 6 white, or its 2 squares black (. key).",
        )


class TestShortEntryOfOneSquare:
    """A one-square run has no number of its own, and "its square" for "its 2 squares"."""

    TOP = "The Across entry at row 1, column 1 has 1 square and needs 3."
    BOTTOM = "The Across entry at row 7, column 7 has 1 square and needs 3."

    @staticmethod
    def _grid(row0):
        """7x7, symmetric black squares at (0,1) and (6,5)."""
        return _drawn(row0, ".......", ".......", ".......", ".......", ".......", ".....#.")

    def _premises(self, grid):
        assert grid.check_symmetry() and _short_runs(grid) == [("across", 0, 0, 1), ("across", 6, 6, 1)]

    def test_both_changes(self):
        grid = self._grid(".#.....")
        self._premises(grid)

        _assert_lines(
            grid,
            f"{self.TOP} Turn row 1, column 2 white, or its square black, and the mirrors (. key).",
            f"{self.BOTTOM} Turn row 7, column 6 white, or its square black, and the mirrors (. key).",
        )

    def test_open_only_and_the_letter_after_the_count(self):
        grid = self._grid("Q#.....")
        self._premises(grid)

        _assert_lines(
            grid,
            "The Across entry at row 1, column 1 has 1 square (Q) and needs 3."
            " Turn row 1, column 2 white, and its mirror (. key).",
            f"{self.BOTTOM} Turn row 7, column 6 white, and its mirror (. key).",
        )

    def test_black_only(self):
        grid = self._grid(".#HELLO")
        self._premises(grid)

        _assert_lines(
            grid,
            f"{self.TOP} Turn its square black, and its mirror (. key).",
            f"{self.BOTTOM} Turn its square black, and its mirror (. key).",
        )

    def test_neither(self):
        grid = self._grid("Q#HELLO")
        self._premises(grid)

        _assert_lines(
            grid,
            f"The Across entry at row 1, column 1 has 1 square (Q) and needs 3. {_NEITHER}",
            f"{self.BOTTOM} {_NEITHER}",
        )

    def test_a_one_square_down_entry(self):
        grid = _drawn(".......", "#......", ".......", ".......", ".......", "......#", ".......")
        assert grid.check_symmetry() and _short_runs(grid) == [("down", 0, 0, 1), ("down", 6, 6, 1)]

        _assert_lines(
            grid,
            "The Down entry at row 1, column 1 has 1 square and needs 3."
            " Turn row 2, column 1 white, or its square black, and the mirrors (. key).",
            "The Down entry at row 7, column 7 has 1 square and needs 3."
            " Turn row 6, column 7 white, or its square black, and the mirrors (. key).",
        )


class TestOpeningThatCounts:
    """Opening an end square counts only when it helps and spoils nothing."""

    @pytest.mark.parametrize(
        "rows",
        [
            ["..#WORD", ".......", ".......", ".......", ".......", ".......", "....#.."],
            ["..#....", "..A....", "..B....", "..C....", "..D....", "..E....", "..F.#.."],
        ],
        ids=["the entry along the run", "the entry across the opened square"],
    )
    def test_not_one_that_makes_a_finished_entry_longer_even_on_the_mirror(self, rows):
        grid = _drawn(*rows)
        assert grid.check_symmetry() and _short_runs(grid) == _AROUND_RUNS

        _assert_lines(grid, f"{_TOP} {_BLACK_2}", f"{_BOTTOM} {_BLACK_2}")

    @pytest.mark.parametrize(
        "rows",
        [
            ["..#WOR.", ".......", ".......", ".......", ".......", ".......", "....#.."],
            ["..#....", "..A....", "..B....", ".......", "..D....", "..E....", "..F.#.."],
            ["..#....", "ABCDEFG", ".......", ".......", ".......", ".......", "....#.."],
        ],
        ids=["along the run, one square empty", "across, one square empty", "a finished entry that stays as long"],
    )
    def test_an_entry_with_an_empty_square_may_grow(self, rows):
        grid = _drawn(*rows)
        assert grid.check_symmetry() and _short_runs(grid) == _AROUND_RUNS

        _assert_lines(grid, f"{_TOP} {_TOP_BOTH}", f"{_BOTTOM} {_BOTTOM_BOTH}")

    @pytest.mark.parametrize(
        "row0, tail",
        [
            (".#.....", "Turn row 1, column 2 white, or its square black (. key)."),
            (".##....", "Turn its square black (. key)."),
        ],
        ids=["it gives a long entry", "it gives two squares"],
    )
    def test_not_one_that_leaves_the_entry_at_two_squares(self, row0, tail):
        grid = _drawn(row0, *["......."] * 6)
        assert not grid.check_symmetry() and _short_runs(grid) == [("across", 0, 0, 1)]

        _assert_lines(grid, f"The Across entry at row 1, column 1 has 1 square and needs 3. {tail}")

    @pytest.mark.parametrize(
        "row1, tail",
        [
            ("..........", "Turn row 1, column 4 white, or its 2 squares black (. key)."),
            ("...#......", "Turn its 2 squares black (. key)."),
        ],
        ids=["no new short entry", "a new one-square entry down"],
    )
    def test_not_one_that_makes_a_new_short_entry(self, row1, tail):
        """The square after the entry would make CAT longer, so only the one before it is in question."""
        grid = _drawn("...#..#CAT", row1, *[".........."] * 8)
        assert not grid.check_symmetry() and _short_runs(grid) == [("across", 0, 4, 2)]

        _assert_lines(grid, f"4 Across (row 1, column 5) has 2 squares and needs 3. {tail}")

    def test_of_two_the_one_that_leaves_fewer_short_entries(self):
        """Opening (0,6) removes both short entries, opening (0,3) only the first."""
        grid = _drawn("...#..#..", *["........."] * 8)
        assert not grid.check_symmetry() and _short_runs(grid) == [("across", 0, 4, 2), ("across", 0, 7, 2)]

        tail = "Turn row 1, column 7 white, or its 2 squares black (. key)."
        _assert_lines(
            grid,
            f"4 Across (row 1, column 5) has 2 squares and needs 3. {tail}",
            f"6 Across (row 1, column 8) has 2 squares and needs 3. {tail}",
        )


class TestBlackThatCounts:
    """Blackening the entry's squares (and their mirrors) counts only when it spoils nothing."""

    def test_not_when_a_mirror_square_holds_a_letter(self):
        clean, lettered = _around("..#...."), _around("..#....", last="....#.Z")
        assert lettered.check_symmetry() and _short_runs(lettered) == _AROUND_RUNS

        _assert_lines(clean, f"{_TOP} {_TOP_BOTH}", f"{_BOTTOM} {_BOTTOM_BOTH}")
        _assert_lines(
            lettered,
            f"{_TOP} {_TOP_OPEN}",
            f"14 Across (row 7, column 6) has 2 squares (?Z) and needs 3. {_BOTTOM_OPEN}",
        )

    def test_neither_change_counts(self):
        grid = _around("AB#WORD")
        assert grid.check_symmetry() and _short_runs(grid) == _AROUND_RUNS

        _assert_lines(
            grid,
            f"1 Across (row 1, column 1) has 2 squares (AB) and needs 3. {_NEITHER}",
            f"{_BOTTOM} {_NEITHER}",
        )

    @pytest.mark.parametrize(
        "row3, tail",
        [
            (".........", "Turn row 1, column 3 white, or its 2 squares black (. key)."),
            ("#........", "Turn row 1, column 3 white (. key)."),
        ],
        ids=["no new short entry", "a new two-square entry down"],
    )
    def test_not_one_that_makes_a_new_short_entry(self, row3, tail):
        grid = _drawn("..#......", ".........", ".........", row3, *["........."] * 5)
        assert not grid.check_symmetry() and _short_runs(grid) == [("across", 0, 0, 2)]

        _assert_lines(grid, f"1 Across (row 1, column 1) has 2 squares and needs 3. {tail}")

    def test_not_one_that_cuts_the_grid_and_of_two_equal_openings_the_one_before(self):
        """Black on either entry and its mirror fills row 3. Both openings of each entry leave no
        short entry, so the square before it is named; before the second entry that is the centre."""
        grid = _drawn(".......", ".......", ".......", "#..#..#", ".......", ".......", ".......")
        assert grid.check_symmetry() and _short_runs(grid) == [("across", 3, 1, 2), ("across", 3, 4, 2)]

        _assert_lines(
            grid,
            "10 Across (row 4, column 2) has 2 squares and needs 3." " Turn row 4, column 1 white, and its mirror (. key).",
            "11 Across (row 4, column 5) has 2 squares and needs 3. Turn row 4, column 4 white (. key).",
        )

    def test_counts_on_a_grid_already_in_two_pieces_that_it_leaves_at_two(self):
        grid = _drawn(
            "..#......",
            ".........",
            ".........",
            ".........",
            "#########",
            ".........",
            ".........",
            ".........",
            "......#..",
        )
        assert grid.check_symmetry() and _short_runs(grid) == [("across", 0, 0, 2), ("across", 8, 7, 2)]

        _assert_lines(
            grid,
            f"{_TOP} {_TOP_BOTH}",
            "25 Across (row 9, column 8) has 2 squares and needs 3."
            " Turn row 9, column 7 white, or its 2 squares black, and the mirrors (. key).",
        )

    def test_not_one_that_would_make_a_third_piece_of_a_grid_already_in_two(self):
        """Column 3 keeps the two halves apart, and the entry is all that joins the left one."""
        grid = _drawn("...#...", "...#...", "...#...", "#..#...", "...#...", "...#...", "...#...")
        assert not grid.check_symmetry() and _short_runs(grid) == [("across", 3, 1, 2)]

        _assert_lines(grid, "11 Across (row 4, column 2) has 2 squares and needs 3. Turn row 4, column 1 white (. key).")


class TestShortEntryLineAndMirrors:
    """The words about mirrors are left out when there is no other square to change."""

    @pytest.mark.parametrize(
        "row0, last, count, tail",
        [
            ("..#....", ".......", "", "Turn row 1, column 3 white, or its 2 squares black (. key)."),
            ("..#....", "......Z", "", "Turn row 1, column 3 white, or its 2 squares black (. key)."),
            ("AB#....", ".......", " (AB)", "Turn row 1, column 3 white (. key)."),
            ("..#WORD", ".......", "", "Turn its 2 squares black (. key)."),
            ("AB#WORD", ".......", " (AB)", _NEITHER),
        ],
        ids=["both", "a letter opposite blocks nothing", "open only", "black only", "neither"],
    )
    def test_a_grid_with_no_symmetry(self, row0, last, count, tail):
        grid = _around(row0, last=last)
        assert not grid.check_symmetry() and _short_runs(grid) == [("across", 0, 0, 2)]

        _assert_lines(grid, f"1 Across (row 1, column 1) has 2 squares{count} and needs 3. {tail}")

    @staticmethod
    def _centre(row4):
        """9x9, a one-square entry in the middle square."""
        grid = _drawn(*["........."] * 4, row4, *["........."] * 4)
        assert grid.check_symmetry() and _short_runs(grid) == [("across", 4, 4, 1)]
        return grid

    def test_the_middle_square_blackened_is_its_own_mirror(self):
        _assert_lines(
            self._centre("CAT#.#DOG"),
            "The Across entry at row 5, column 5 has 1 square and needs 3. Turn its square black (. key).",
        )

    def test_the_mirrors_are_named_when_only_the_opened_square_has_one(self):
        _assert_lines(
            self._centre("...#.#..."),
            "The Across entry at row 5, column 5 has 1 square and needs 3."
            " Turn row 5, column 4 white, or its square black, and the mirrors (. key).",
        )

    def test_the_mirrors_are_named_when_only_the_blackened_squares_have_them(self):
        """Before the second entry is the middle square, its own mirror."""
        grid = _drawn(*["..........."] * 5, "...#.#.#...", *["..........."] * 5)
        assert grid.check_symmetry() and _short_runs(grid) == [("across", 5, 4, 1), ("across", 5, 6, 1)]

        _assert_lines(
            grid,
            "The Across entry at row 6, column 5 has 1 square and needs 3."
            " Turn row 6, column 4 white, or its square black, and the mirrors (. key).",
            "The Across entry at row 6, column 7 has 1 square and needs 3."
            " Turn row 6, column 6 white, or its square black, and the mirrors (. key).",
        )

    def test_two_openings_that_give_the_same_grid_name_the_square_before(self):
        _assert_lines(
            self._centre("...#Q#..."),
            "The Across entry at row 5, column 5 has 1 square (Q) and needs 3."
            " Turn row 5, column 4 white, and its mirror (. key).",
        )


class TestShortEntryLineChangesNothingElse:
    def test_the_grid_passed_in_is_left_as_it_was(self):
        grid = _around("..#....")
        grid.set_letter(0, 0, "A", lock=True)
        cells, locked = grid.cells.copy(), set(grid.locked_cells)

        _assert_lines(
            grid,
            f"1 Across (row 1, column 1) has 2 squares (A?) and needs 3. {_TOP_OPEN}",
            f"{_BOTTOM} {_BOTTOM_OPEN}",
        )

        assert (grid.cells == cells).all()
        assert grid.locked_cells == locked
        assert _short_runs(grid) == _AROUND_RUNS

    def test_validate_prints_the_line_and_still_exits_1(self, tmp_path):
        path = tmp_path / "grid.json"
        rows = ["..#....", ".......", ".......", ".......", ".......", ".......", "......."]
        path.write_text(json.dumps({"size": 7, "grid": [list(line) for line in rows]}))

        result = CliRunner().invoke(cli_module.cli, ["validate", str(path), "--allow-nonstandard"])

        assert result.exit_code == 1, (result.output, result.exception)
        line = f"{_TOP} Turn row 1, column 3 white, or its 2 squares black (. key)."
        assert line in result.output, result.output


# --- The mirrors follow the app's Symmetry switch ----------------------------------------------------
#
# ``mirrored`` says whether each change is tried with its mirror squares: True, False, or None (the
# default) for "when the grid is symmetric". All grids here are in one piece.


def _assert_mirrored(grid, mirrored, *lines):
    assert short_entry_lines(grid, mirrored=mirrored) == list(lines)
    assert GridValidator.validate_structural(grid, mirrored=mirrored) == (False, list(lines))


def _lopsided(row0="..#........", last="..........."):
    """11x11, one black square at (0,2), so no symmetry: its mirror (10,8) is white unless ``last`` says otherwise."""
    grid = _drawn(row0, *["..........."] * 9, last)
    assert not grid.check_symmetry()
    return grid


class TestShortEntryLineWithMirrorsAsked:
    """``mirrored=True`` and ``mirrored=False`` whatever the grid's shape."""

    FIRST = "1 Across (row 1, column 1) has 2 squares and needs 3."
    BOTH_ALONE = "Turn row 1, column 3 white, or its 2 squares black (. key)."
    BOTH_MIRRORED = "Turn row 1, column 3 white, or its 2 squares black, and the mirrors (. key)."
    OPEN_ALONE = "Turn row 1, column 3 white (. key)."

    def test_true_does_not_offer_to_blacken_a_mirror_square_that_holds_a_letter(self):
        grid = _lopsided(last="..........Z")
        assert _short_runs(grid) == [("across", 0, 0, 2)]

        _assert_mirrored(grid, True, f"{self.FIRST} {self.OPEN_ALONE}")
        _assert_mirrored(grid, False, f"{self.FIRST} {self.BOTH_ALONE}")

    def test_true_tries_the_mirrors_on_a_grid_with_no_symmetry_and_names_them(self):
        grid = _lopsided()
        assert _short_runs(grid) == [("across", 0, 0, 2)]

        _assert_mirrored(grid, True, f"{self.FIRST} {self.BOTH_MIRRORED}")
        _assert_mirrored(grid, False, f"{self.FIRST} {self.BOTH_ALONE}")

    def test_a_mirror_square_white_already_is_left_with_its_letter_when_its_square_opens(self):
        """Row 11 is a finished entry through the mirror of the opened square: emptied or blackened,
        it would no longer be one, and the opening would not count."""
        grid = _lopsided(last="ABCDEFGHIJK")
        assert _short_runs(grid) == [("across", 0, 0, 2)]

        _assert_mirrored(grid, True, f"{self.FIRST} {self.OPEN_ALONE}")

    def test_an_opening_whose_mirror_would_leave_a_new_one_square_entry_is_not_offered(self):
        """Opening (10,8) with (0,2) leaves it alone between black squares. The mirrors of the two
        squares of the entry are black already, so blackening it changes no mirror and names none."""
        grid = _lopsided(last=".......####")
        assert _short_runs(grid) == [("across", 0, 0, 2)]

        _assert_mirrored(grid, True, f"{self.FIRST} Turn its 2 squares black (. key).")
        _assert_mirrored(grid, False, f"{self.FIRST} {self.BOTH_ALONE}")

    def test_no_mirror_is_named_when_neither_change_would_turn_one(self):
        """The mirror of the opened square is white already and those of the entry black already."""
        grid = _lopsided(last=".........##")
        assert _short_runs(grid) == [("across", 0, 0, 2)]

        _assert_mirrored(grid, True, f"{self.FIRST} {self.BOTH_ALONE}")

    def test_a_blackening_whose_mirrors_would_leave_a_new_two_square_entry_is_not_offered(self):
        """Black at (10,9) and (10,10), with (10,6), leaves (10,7) and (10,8) as an entry of two."""
        grid = _lopsided(last="......#....")
        assert _short_runs(grid) == [("across", 0, 0, 2)]

        _assert_mirrored(grid, True, f"{self.FIRST} {self.OPEN_ALONE}")
        _assert_mirrored(grid, False, f"{self.FIRST} {self.BOTH_ALONE}")

    @staticmethod
    def _two_entries(row0):
        """11x11, black squares at (0,2) and its mirror (10,8), and one at (4,4) with no mirror."""
        grid = _drawn(row0, *["..........."] * 3, "....#......", *["..........."] * 5, "........#..")
        assert not grid.check_symmetry() and _short_runs(grid) == [("across", 0, 0, 2), ("across", 10, 9, 2)]
        return grid

    def test_true_opens_and_blackens_the_mirrors_on_a_grid_with_no_symmetry(self):
        grid = self._two_entries("..#........")
        second = "24 Across (row 11, column 10) has 2 squares and needs 3."

        _assert_mirrored(
            grid,
            True,
            f"{self.FIRST} {self.BOTH_MIRRORED}",
            f"{second} Turn row 11, column 9 white, or its 2 squares black, and the mirrors (. key).",
        )
        _assert_mirrored(
            grid,
            False,
            f"{self.FIRST} {self.BOTH_ALONE}",
            f"{second} Turn row 11, column 9 white, or its 2 squares black (. key).",
        )

    def test_true_names_the_mirror_that_opening_turns_white(self):
        grid = self._two_entries("AB#........")
        first = "1 Across (row 1, column 1) has 2 squares (AB) and needs 3."
        second = "24 Across (row 11, column 10) has 2 squares and needs 3."

        _assert_mirrored(
            grid,
            True,
            f"{first} Turn row 1, column 3 white, and its mirror (. key).",
            f"{second} Turn row 11, column 9 white, and its mirror (. key).",
        )
        _assert_mirrored(
            grid,
            False,
            f"{first} {self.OPEN_ALONE}",
            f"{second} Turn row 11, column 9 white, or its 2 squares black (. key).",
        )

    def test_true_names_the_mirrors_that_blackening_turns_black(self):
        """Opening would lengthen the finished entry after the two squares, so blackening is all there is."""
        grid = _lopsided(row0="..#ABCDEFGH")
        assert _short_runs(grid) == [("across", 0, 0, 2)]

        _assert_mirrored(grid, True, f"{self.FIRST} Turn its 2 squares black, and their mirrors (. key).")
        _assert_mirrored(grid, False, f"{self.FIRST} Turn its 2 squares black (. key).")

    def test_false_blackens_no_mirror_on_a_symmetric_grid(self):
        """The Z is on the mirror of the first entry: only a change tried with mirrors touches it."""
        grid = _around("..#....", last="....#.Z")
        assert grid.check_symmetry() and _short_runs(grid) == _AROUND_RUNS

        _assert_mirrored(
            grid,
            False,
            f"{_TOP} {self.BOTH_ALONE}",
            "14 Across (row 7, column 6) has 2 squares (?Z) and needs 3. Turn row 7, column 5 white (. key).",
        )

    def test_false_opens_no_mirror_on_a_symmetric_grid(self):
        """Opening the second entry's end alone leaves WORD as long as it is; with its mirror it would not."""
        grid = _around("..#WORD")
        assert grid.check_symmetry() and _short_runs(grid) == _AROUND_RUNS

        _assert_mirrored(
            grid,
            False,
            f"{_TOP} Turn its 2 squares black (. key).",
            f"{_BOTTOM} Turn row 7, column 5 white, or its 2 squares black (. key).",
        )

    @pytest.mark.parametrize("asked", [{}, {"mirrored": None}], ids=["not said", "None"])
    def test_left_unsaid_a_symmetric_grid_is_mirrored(self, asked):
        grid = _around("..#....")
        assert grid.check_symmetry() and _short_runs(grid) == _AROUND_RUNS
        lines = [f"{_TOP} {_TOP_BOTH}", f"{_BOTTOM} {_BOTTOM_BOTH}"]

        assert short_entry_lines(grid, **asked) == lines
        assert GridValidator.validate_structural(grid, **asked) == (False, lines)

    @pytest.mark.parametrize("asked", [{}, {"mirrored": None}], ids=["not said", "None"])
    def test_left_unsaid_a_grid_with_no_symmetry_is_not_mirrored(self, asked):
        grid = _lopsided()
        assert _short_runs(grid) == [("across", 0, 0, 2)]
        lines = [f"{self.FIRST} {self.BOTH_ALONE}"]

        assert short_entry_lines(grid, **asked) == lines
        assert GridValidator.validate_structural(grid, **asked) == (False, lines)

    def test_the_grid_passed_in_is_left_as_it_was_when_mirrors_are_asked(self):
        grid = self._two_entries("..#........")
        grid.set_letter(0, 4, "A", lock=True)
        cells, locked = grid.cells.copy(), set(grid.locked_cells)

        _assert_mirrored(
            grid,
            True,
            f"{self.FIRST} {self.BOTH_MIRRORED}",
            "24 Across (row 11, column 10) has 2 squares and needs 3."
            " Turn row 11, column 9 white, or its 2 squares black, and the mirrors (. key).",
        )

        assert (grid.cells == cells).all()
        assert grid.locked_cells == locked
