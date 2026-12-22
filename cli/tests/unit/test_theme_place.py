"""
Unit tests for cli.src.core.theme_place (issue #15).

The one conflict check of theme placement: cell and crossing conflicts, and the black squares at a word's
ends with their 180-degree twins. ``theme place`` and ThemePlacer.suggest_placements both call it; these
tests pin the contract they both depend on.
"""

import copy

from cli.src.core.theme_place import apply_checked_placement, check_placement, validate_placement


def _empty_grid(size=15):
    return [["." for _ in range(size)] for _ in range(size)]


class TestValidatePlacement:
    """Unit acceptance test #2 from the task-3 brief."""

    def test_rejects_boundary_twin_conflict_with_exact_message(self):
        """CROSSWORD (9 letters) at (7, 5, across) needs a boundary black at
        (7, 4); its 180-degree twin (7, 10) falls inside the word itself.
        """
        grid = _empty_grid(15)
        placement = {"word": "CROSSWORD", "row": 7, "col": 5, "direction": "across"}

        conflicts = validate_placement(grid, placement)

        assert (
            "Boundary black square at (8, 5) requires a symmetric "
            "black square at (8, 11), which is occupied by this "
            "word — placement would break grid symmetry"
        ) in conflicts

    def test_accepts_centered_placement_and_computes_symmetric_blacks(self):
        """The centered placement of CROSSWORD on row 7 is col 3: it is
        valid, and it needs boundary blacks at (7, 2) and (7, 12) — each is
        the other's 180-degree twin, so no extra twin squares are required.
        """
        grid = _empty_grid(15)
        placement = {"word": "CROSSWORD", "row": 7, "col": 3, "direction": "across"}

        conflicts, boundary_blacks, twin_blacks = check_placement(grid, placement)

        assert conflicts == []
        assert validate_placement(grid, placement) == []
        assert sorted(list(boundary_blacks) + list(twin_blacks)) == [(7, 2), (7, 12)]

    def test_is_read_only(self):
        """A validator that mutates the grid it is checking would corrupt
        every candidate the suggester tests against it.
        """
        grid = _empty_grid(15)
        placement = {"word": "CROSSWORD", "row": 7, "col": 5, "direction": "across"}

        import copy

        before = copy.deepcopy(grid)
        validate_placement(grid, placement)

        assert grid == before


class TestApplyCheckedPlacement:
    """The one write step, the joint-plan search included."""

    def test_writes_the_letters_and_the_black_squares(self):
        grid = _empty_grid(11)
        conflicts, added = apply_checked_placement(grid, {"word": "hello", "row": 2, "col": 3, "direction": "across"})
        assert (conflicts, added) == ([], [[2, 2], [2, 8], [8, 8], [8, 2]])
        assert "".join(grid[2]) == "..#HELLO#.."
        assert "".join(grid[8]) == "..#.....#.."
        assert sum(row.count(".") for row in grid) == 121 - 5 - 4

    def test_a_whole_entry_gets_no_black_square(self):
        # The theme list's Place sends only whole entries of the grid as it stands (2026-12-20 plan page,
        # Build 3): a black square and the grid's edge close each one, so nothing is added.
        grid = _empty_grid(11)
        for r, c in [(2, 5), (8, 5), (5, 2), (5, 8)]:
            grid[r][c] = "#"
        before = sum(row.count("#") for row in grid)
        for placement in (
            {"word": "HELLO", "row": 2, "col": 0, "direction": "across"},
            {"word": "WORLD", "row": 2, "col": 6, "direction": "across"},
            {"word": "ISLES", "row": 0, "col": 2, "direction": "down"},
            {"word": "QUART", "row": 6, "col": 2, "direction": "down"},
        ):
            conflicts, added = apply_checked_placement(grid, placement)
            assert (conflicts, added) == ([], []), placement
        assert sum(row.count("#") for row in grid) == before == 4

    def test_conflict_leaves_grid_untouched(self):
        grid = _empty_grid(15)
        grid[7][6] = "Z"
        before = copy.deepcopy(grid)
        conflicts, added = apply_checked_placement(grid, {"word": "HELLO", "row": 7, "col": 5, "direction": "across"})
        assert conflicts and added == []
        assert grid == before


class TestMessagePositionsAreOneBased:
    """#94: the grid labels rows and columns from 1, so every position in a
    conflict message is the zero-based index plus one. Display only."""

    def test_letter_conflict_reports_one_based_position(self):
        grid = _empty_grid(15)
        grid[5][6] = "A"
        conflicts = validate_placement(grid, {"word": "BC", "row": 5, "col": 6, "direction": "across"})
        assert "Letter conflict at (6, 7): trying to place 'B' but cell already contains 'A'" in conflicts

    def test_black_cell_reports_one_based_position(self):
        grid = _empty_grid(15)
        grid[3][4] = "#"
        conflicts = validate_placement(grid, {"word": "AB", "row": 3, "col": 4, "direction": "across"})
        assert "Cannot place 'A' at (4, 5): cell is black" in conflicts

    def test_out_of_bounds_reports_one_based_position(self):
        grid = _empty_grid(15)
        across = validate_placement(grid, {"word": "ABC", "row": 2, "col": 13, "direction": "across"})
        assert "Position (3, 16) out of bounds" in across
        down = validate_placement(grid, {"word": "ABC", "row": 13, "col": 2, "direction": "down"})
        assert "Position (16, 3) out of bounds" in down

    def test_boundary_twin_letter_reports_one_based_positions(self):
        grid = _empty_grid(15)
        grid[12][12] = "Q"
        conflicts = validate_placement(grid, {"word": "HELLO", "row": 2, "col": 3, "direction": "across"})
        assert (
            "Boundary black square at (3, 3) requires a symmetric black square at (13, 13), but that cell contains 'Q'"
        ) in conflicts


class TestBoundaryLetterRunsOn:
    """A letter directly before or after a word does not terminate it, unlike a
    black square or the grid edge: the run continues and the real entry is
    longer than the word. Such a placement used to be accepted (and suggested)
    as if the letter were a black square.
    """

    def _grid_with_s(self):
        grid = [["." for _ in range(7)] for _ in range(7)]
        grid[3][3] = "S"
        return grid

    def test_rejects_letter_after_word(self):
        grid = self._grid_with_s()
        conflicts = validate_placement(grid, {"word": "CAT", "row": 3, "col": 0, "direction": "across"})
        assert "Cell (4, 4) next to the word contains 'S': the entry would run on past the word" in conflicts

    def test_rejects_letter_before_word_down(self):
        grid = self._grid_with_s()
        conflicts = validate_placement(grid, {"word": "CAT", "row": 4, "col": 3, "direction": "down"})
        assert "Cell (4, 4) next to the word contains 'S': the entry would run on past the word" in conflicts

    def test_rejects_letter_before_word_across(self):
        grid = _empty_grid(7)
        grid[3][3] = "S"
        assert validate_placement(grid, {"word": "CAT", "row": 3, "col": 4, "direction": "across"}) != []

    def test_black_square_and_edge_still_terminate(self):
        grid = self._grid_with_s()
        grid[3][3] = "#"
        assert validate_placement(grid, {"word": "CAT", "row": 3, "col": 0, "direction": "across"}) == []
        assert validate_placement(grid, {"word": "CAT", "row": 3, "col": 4, "direction": "across"}) == []

    def test_word_crossing_the_letter_is_still_valid(self):
        grid = self._grid_with_s()
        assert validate_placement(grid, {"word": "ASK", "row": 3, "col": 2, "direction": "across"}) == []


class TestBlackSquareStubs:
    """Blacks a placement adds split the runs they land in. A resulting 1-2 cell
    stub is a conflict only when it holds an existing letter (owner ruling,
    2026-10-29); an empty stub is left for the user to black out.
    """

    PLACEMENT = {"word": "EASTERN", "row": 6, "col": 4, "direction": "across"}

    def test_rejects_stub_cutting_a_filled_crossing_entry(self):
        # EASTERN needs blacks at (6,3) and its twin (8,3), stranding the N at
        # (7,3) as a 1-letter down entry.
        grid = [["." for _ in range(15)] for _ in range(15)]
        grid[7][3] = "N"
        conflicts = validate_placement(grid, self.PLACEMENT)
        assert "Black square at (7, 4) would leave a 1-letter entry at (8, 4)-(8, 4)" in conflicts

    def test_empty_stub_is_allowed(self):
        # Same blacks on an empty grid strand an empty (7,3): allowed.
        grid = [["." for _ in range(15)] for _ in range(15)]
        assert validate_placement(grid, self.PLACEMENT) == []

    def test_suggester_never_strands_an_existing_letter(self):
        from cli.src.core.theme_suggest import ThemePlacer

        grid = [["." for _ in range(15)] for _ in range(15)]
        grid[7][3] = "N"
        results = ThemePlacer(15).suggest_placements(["EASTERN"], existing_grid=grid, max_suggestions_per_word=500)
        placed = {(s["row"], s["col"], s["direction"]) for s in results[0]["suggestions"]}
        assert results[0]["suggestions"]
        assert (6, 4, "across") not in placed

    def test_rejects_stub_holding_a_letter_of_the_word_itself(self):
        # Greptile repro (PR #109): RESTLESS at (6,4) adds a twin black at
        # (8,11); with (5,11) already black, the word's final S at (6,11) is
        # stranded in a 2-cell down entry (6,11)-(7,11).
        grid = [["." for _ in range(15)] for _ in range(15)]
        grid[5][11] = "#"
        grid[9][3] = "#"
        conflicts = validate_placement(grid, {"word": "RESTLESS", "row": 6, "col": 4, "direction": "across"})
        assert "Black square at (9, 12) would leave a 2-letter entry at (7, 12)-(8, 12)" in conflicts
