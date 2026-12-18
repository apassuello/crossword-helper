"""
Grid validation functions.

Validates crossword grids against NYT-style construction rules:
- Connectivity (all white squares connected)
- Minimum word length (3 letters)
- Symmetry (180° rotational)

Black squares are not an error: going over the limits of the grid's size (words, black squares,
three-letter words, from ``profile.py``) is a warning line, see ``GridValidator.limit_warnings``
(Decision 17, milestone-1 spec, section 5).
"""

from typing import Dict, List, Tuple

from .grid import Grid
from .profile import limit_lines, limits_for


class GridValidator:
    """Validates crossword grid construction rules."""

    @staticmethod
    def validate_all(grid: Grid) -> Tuple[bool, List[str]]:
        """
        Validate grid against all rules.

        Decision 17 (milestone-1 spec, section 5): symmetry, connectivity and the minimum word
        length are errors; black squares are not (see ``limit_warnings``).

        Args:
            grid: Grid to validate

        Returns:
            (is_valid, list_of_errors)
        """
        errors = []

        # Check symmetry
        if not grid.check_symmetry():
            errors.append("Grid lacks 180° rotational symmetry")

        # Check connectivity
        if not GridValidator._check_connectivity(grid):
            errors.append("Grid has isolated white square regions")

        # Check minimum word length
        min_word_errors = GridValidator._check_minimum_word_length(grid)
        errors.extend(min_word_errors)

        return (len(errors) == 0, errors)

    @staticmethod
    def limit_warnings(grid: Grid) -> List[str]:
        """
        Decision 17 (milestone-1 spec, section 5): the warning lines of Decision 16 for this grid.

        Words are the slots of ``Grid.get_word_slots()``, three-letter words those of length 3,
        black squares ``Grid.get_black_squares()``. A size with no set gives no line.
        """
        counts = GridValidator.limit_counts(grid)
        return limit_lines(grid.size, counts["words"], counts["black_squares"], counts["three_letter_words"])

    @staticmethod
    def limit_counts(grid: Grid) -> Dict[str, int]:
        """
        The three counts the limits of a size are about (Decision 15, milestone-1 spec, section 5),
        whatever the size: ``words``, ``black_squares`` and ``three_letter_words``.

        Words are the slots of ``Grid.get_word_slots()``, so entries of three letters or more: a
        shorter run is an error ``validate_structural`` reports, not a word. The limit lines,
        ``get_grid_stats`` (and so ``validate``'s report) and the backend's grid check all take
        their counts here; the editor's Words and 3-letter figures are that check's answer.
        """
        slots = grid.get_word_slots()
        return {
            "words": len(slots),
            "black_squares": len(grid.get_black_squares()),
            "three_letter_words": sum(1 for s in slots if s["length"] == 3),
        }

    @staticmethod
    def _check_connectivity(grid: Grid) -> bool:
        """
        Check if all white squares are connected.

        Uses flood fill to ensure no isolated regions.

        Returns:
            True if all white squares connected
        """
        # Find first white square
        start = None
        white_count = 0

        for row in range(grid.size):
            for col in range(grid.size):
                if not grid.is_black(row, col):
                    white_count += 1
                    if start is None:
                        start = (row, col)

        if white_count == 0:
            return True  # All black is technically "connected"

        # Flood fill from start position
        visited = set()
        stack = [start]

        while stack:
            row, col = stack.pop()

            if (row, col) in visited:
                continue

            if not (0 <= row < grid.size and 0 <= col < grid.size):
                continue

            if grid.is_black(row, col):
                continue

            visited.add((row, col))

            # Add neighbors
            stack.extend(
                [
                    (row - 1, col),  # up
                    (row + 1, col),  # down
                    (row, col - 1),  # left
                    (row, col + 1),  # right
                ]
            )

        # Check if visited all white squares
        return len(visited) == white_count

    @staticmethod
    def validate_structural(grid: Grid) -> Tuple[bool, List[str]]:
        """Connectivity + short-word(<3) only. Excludes symmetry (owned elsewhere) and the limits per
        size, which are warnings, not errors: ``limit_warnings`` builds them (Decision 17,
        milestone-1 spec, section 5).
        Short-word detection routes through _check_minimum_word_length -- the single
        implementation of the min-word-length rule (see #10). There is no separate
        run-length walker; both call paths share the same messages and the same
        underlying Grid.enumerate_white_runs() walk."""
        errors = []
        if not GridValidator._check_connectivity(grid):
            errors.append("Grid has isolated white square regions")
        errors.extend(GridValidator._check_minimum_word_length(grid))
        return (len(errors) == 0, errors)

    @staticmethod
    def _check_minimum_word_length(grid: Grid) -> List[str]:
        """
        Check that all words are at least 3 letters.

        Returns:
            List of error messages for short words
        """
        errors = []
        # min_length=1 so runs of 1-2 cells are visible here
        # (the default get_word_slots() filters them out for autofill use)
        slots = grid.get_word_slots(min_length=1)

        for slot in slots:
            if slot["length"] < 3:
                errors.append(
                    f"{slot['direction'].capitalize()} word at "
                    f"({slot['row']}, {slot['col']}) is only {slot['length']} "
                    f"letter{'s' if slot['length'] != 1 else ''} (minimum is 3)"
                )

        return errors

    @staticmethod
    def _get_black_square_percentage(grid: Grid) -> float:
        """
        Calculate percentage of black squares.

        Returns:
            Percentage (0-100)
        """
        black_count = len(grid.get_black_squares())
        total = grid.size * grid.size
        return (black_count / total) * 100.0

    @staticmethod
    def get_grid_stats(grid: Grid) -> dict:
        """
        Get comprehensive grid statistics.

        Decision 17 (milestone-1 spec, section 5, 0.3.2): ``meets_nyt_standards`` is true when the
        size has a set, there is no error and there is no line. A size with no set never meets the
        standards.

        Returns:
            Dictionary with grid statistics
        """
        word_slots = grid.get_word_slots()
        across_words = [s for s in word_slots if s["direction"] == "across"]
        down_words = [s for s in word_slots if s["direction"] == "down"]

        counts = GridValidator.limit_counts(grid)
        total_squares = grid.size * grid.size
        white_squares = total_squares - counts["black_squares"]

        return {
            "size": grid.size,
            "total_squares": total_squares,
            "black_squares": counts["black_squares"],
            "white_squares": white_squares,
            "black_square_percentage": GridValidator._get_black_square_percentage(grid),
            "word_count": counts["words"],
            "three_letter_word_count": counts["three_letter_words"],
            "across_word_count": len(across_words),
            "down_word_count": len(down_words),
            "is_symmetric": grid.check_symmetry(),
            "is_connected": GridValidator._check_connectivity(grid),
            "meets_nyt_standards": (
                limits_for(grid.size) is not None
                and GridValidator.validate_all(grid)[0]
                and not GridValidator.limit_warnings(grid)
            ),
        }
