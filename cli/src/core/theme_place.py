"""
Writing a theme word into a grid: what forbids it, and the black squares it brings.

The one conflict check of theme placement: cell and crossing conflicts, a letter
against either end of the word (the entry would run on), black squares whose
180-degree twin falls on a letter, and new black squares that leave a letter
(an existing one or the word's own) in an entry of one or two squares. The
suggester (``theme_suggest``) and the apply-placement route both call it, so a
suggested place is never one the apply step refuses (issue #15).

`check_placement` and `validate_placement` are read-only. The one write step —
letters with `isThemeLocked`, then the boundary and twin black squares — is
`apply_checked_placement`, shared by that route and the suggester's joint-plan
search (TH4).
"""

from typing import Any, Dict, List, Tuple

from .fill_check import FillCheckError
from .grid import Grid, mirror_square
from .stranding import empty_short_entries, stranded_runs

Cell = Tuple[int, int]


class PlacementConflict(ValueError):
    """A word that cannot go where it was asked to; ``conflicts`` has every reason, for the user to read."""

    def __init__(self, conflicts: List[str]):
        super().__init__("Placement conflicts detected")
        self.conflicts = conflicts


def place(grid: Grid, word: str, row: int, col: int, direction: str) -> Dict[str, Any]:
    """
    What writing ``word`` at (row, col) changes in ``grid``, which is left as it is.

    ``letters`` has every letter of the word as ``[row, col, letter]``, one that is there already included;
    ``black_squares`` has the squares that become black, as ``[row, col]``: those at the word's open ends, then
    their mirror squares. A word that is already there whole gets the black squares its ends still miss.

    Raises ``FillCheckError("INVALID_WORD")`` for a word that is not letters A to Z, and ``PlacementConflict``.
    """
    if not (word.isascii() and word.isalpha()):
        raise FillCheckError("INVALID_WORD", f"A word to place is letters A to Z only, got {word!r}")
    word = word.upper()
    placement = {"word": word, "row": row, "col": col, "direction": direction}
    conflicts, boundary, twins = check_placement(grid.to_dict()["grid"], placement)
    if conflicts:
        raise PlacementConflict(conflicts)
    down = direction == "down"
    return {
        "letters": [[row + i * down, col + i * (not down), letter] for i, letter in enumerate(word)],
        "black_squares": [[r, c] for r, c in boundary + twins],
    }


def _cell_state(grid: List[List], r: int, c: int) -> Tuple[str, str]:
    """Return ('black'|'letter'|'empty', letter) for a cell. Read-only."""
    cell = grid[r][c]
    if isinstance(cell, dict):
        if cell.get("isBlack", False):
            return "black", None
        letter_value = (cell.get("letter") or "").strip()
        if letter_value and letter_value != ".":
            return "letter", letter_value.upper()
        return "empty", None
    if cell == "#":
        return "black", None
    if not cell or cell in (".", ""):
        return "empty", None
    return "letter", str(cell).strip().upper()


def check_placement(grid: List[List], placement: Dict) -> Tuple[List[str], List[Cell], List[Cell]]:
    """
    Check a placement against a grid for conflicts.

    Returns (conflicts, boundary_blacks, twin_blacks):
      - conflicts: human-readable messages; [] means the placement is valid.
      - boundary_blacks: currently-empty cells immediately before/after the
        word that would need to become black squares.
      - twin_blacks: those boundary squares' 180-degree rotational twins that
        would also need to become black squares (excluding twins that are
        themselves boundary squares, or already black).

    boundary_blacks/twin_blacks are only meaningful when conflicts is empty —
    a rejected placement's blacks are not a valid grid edit.

    Read-only — does not mutate grid.
    """
    word = placement["word"].upper()
    row = placement["row"]
    col = placement["col"]
    direction = placement["direction"]
    grid_size = len(grid)

    # Messages are user-facing and the grid labels rows/columns from 1, so every
    # position printed below is the zero-based index + 1 (#94). Indices stay zero-based.
    conflicts: List[str] = []

    out_of_bounds = False
    for i, letter in enumerate(word):
        if direction == "across":
            target_row, target_col = row, col + i
        else:  # down
            target_row, target_col = row + i, col
        # Both bounds, on both axes: a negative index used to wrap to the
        # opposite edge and a row past the grid raised IndexError (audit S4-4).
        if not (0 <= target_row < grid_size and 0 <= target_col < len(grid[target_row])):
            conflicts.append(f"Position ({target_row + 1}, {target_col + 1}) out of bounds")
            out_of_bounds = True
            continue

        # _cell_state reads both cell formats, and a dict cell whose letter is
        # None (the frontend's empty cell) as empty (audit S4-4).
        state, existing_letter = _cell_state(grid, target_row, target_col)

        if state == "black":
            conflicts.append(f"Cannot place '{letter}' at ({target_row + 1}, {target_col + 1}): cell is black")
        elif state == "letter" and existing_letter != letter:
            # Only report conflict if letters DON'T match
            conflicts.append(
                f"Letter conflict at ({target_row + 1}, {target_col + 1}): "
                f"trying to place '{letter}' but cell already contains '{existing_letter}'"
            )
        # If existing_letter matches letter, that's a valid intersection - allow it

    if out_of_bounds:
        # A word that leaves the grid has no boundary cells to check, and a
        # rejected placement's blacks are not a valid grid edit (docstring).
        return conflicts, [], []

    # Compute the word's cells and the boundary black squares this placement
    # needs (cell before the word and cell after it, when those cells are
    # currently empty).
    word_cells = set()
    for i in range(len(word)):
        if direction == "across":
            word_cells.add((row, col + i))
        else:
            word_cells.add((row + i, col))

    if direction == "across":
        boundary_candidates = [(row, col - 1), (row, col + len(word))]
    else:
        boundary_candidates = [(row - 1, col), (row + len(word), col)]

    boundary_blacks: List[Cell] = []
    for br, bc in boundary_candidates:
        if not (0 <= br < grid_size and 0 <= bc < len(grid[br])):
            continue
        state, boundary_letter = _cell_state(grid, br, bc)
        if state == "empty":
            boundary_blacks.append((br, bc))
        elif state == "letter":
            # A letter does not terminate an entry: the run would continue
            # through it, so the grid's actual entry is longer than the word
            # (e.g. CAT before an existing S reads CATS...). Only a black
            # square or the grid edge ends a word.
            conflicts.append(
                f"Cell ({br + 1}, {bc + 1}) next to the word contains "
                f"'{boundary_letter}': the entry would run on past the word"
            )
        # 'black' needs nothing

    # Every added black square must get its 180-degree rotational twin, or
    # the resulting grid fails the symmetry check. Refuse placements whose
    # twin cell would land on a letter (including a letter of the word being
    # placed).
    twin_blacks: List[Cell] = []
    for br, bc in boundary_blacks:
        tr, tc = mirror_square(grid_size, br, bc)
        if (tr, tc) == (br, bc) or (tr, tc) in boundary_blacks:
            continue  # Twin is itself / another boundary square
        if (tr, tc) in word_cells:
            conflicts.append(
                f"Boundary black square at ({br + 1}, {bc + 1}) requires a symmetric "
                f"black square at ({tr + 1}, {tc + 1}), which is occupied by this "
                f"word — placement would break grid symmetry"
            )
            continue
        state, twin_letter = _cell_state(grid, tr, tc)
        if state == "letter":
            conflicts.append(
                f"Boundary black square at ({br + 1}, {bc + 1}) requires a symmetric "
                f"black square at ({tr + 1}, {tc + 1}), but that cell contains "
                f"'{twin_letter}'"
            )
        elif state == "empty":
            twin_blacks.append((tr, tc))
        # 'black' twin already exists — nothing to add

    # New blacks must not strand a letter in a 1-2 cell entry; empty stubs are
    # allowed (owner ruling, 2026-10-29). The rule lives in
    # stranding.py, shared with BlackSquareSuggester (#110). The
    # word's own cells count as letters: they are filled once the placement is
    # applied.
    for (br, bc), run in stranded_runs(
        grid_size,
        set(boundary_blacks) | set(twin_blacks),
        is_black=lambda r, c: _cell_state(grid, r, c)[0] == "black",
        has_letter=lambda r, c: (r, c) in word_cells or _cell_state(grid, r, c)[0] == "letter",
    ):
        first, last = min(run), max(run)
        conflicts.append(
            f"Black square at ({br + 1}, {bc + 1}) would leave a {len(run)}-letter "
            f"entry at ({first[0] + 1}, {first[1] + 1})-({last[0] + 1}, {last[1] + 1})"
        )

    return conflicts, boundary_blacks, twin_blacks


def validate_placement(grid: List[List], placement: Dict) -> List[str]:
    """
    Check a placement against a grid for conflicts.

    Returns a list of human-readable conflict messages; an empty list means
    the placement is valid. This is the single gate both the apply-placement
    route and ThemePlacer's suggestion filtering call — see module docstring.

    Read-only — does not mutate grid.
    """
    conflicts, _, _ = check_placement(grid, placement)
    return conflicts


def closeness_to_parallel_entries(grid: List[List], placement: Dict) -> Tuple[int, int]:
    """(sides on which a parallel entry is on the very next line, how near the parallel entries are).

    Both are 0 when three lines or more lie between. Two neighbouring squares with letters on one
    line are a parallel entry there; a single one is an entry that crosses or ends there. Read-only.
    """
    row, col, down = placement["row"], placement["col"], placement["direction"] == "down"
    size = len(grid)
    touching = nearness = 0
    for side in (-1, 1):
        for distance in (1, 2, 3):
            line = (col if down else row) + side * distance
            if not 0 <= line < size:
                break
            letters = [
                _cell_state(grid, *((row + i, line) if down else (line, col + i)))[0] == "letter"
                for i in range(len(placement["word"]))
            ]
            if any(a and b for a, b in zip(letters, letters[1:])):
                touching += distance == 1
                nearness += 4 - distance
                break
    return touching, nearness


def _set_black(grid: List[List], r: int, c: int) -> None:
    """Turn a cell into a black square, preserving cell format."""
    if isinstance(grid[r][c], dict):
        grid[r][c] = {"letter": "", "isBlack": True}
    else:
        grid[r][c] = "#"


def apply_checked_placement(grid: List[List], placement: Dict) -> Tuple[List[str], List[List[int]]]:
    """
    Check a placement and, if it has no conflicts, write it into `grid`.

    Returns (conflicts, added_blacks). On conflicts the grid is untouched and
    added_blacks is []. Otherwise the word's letters are written as
    theme-locked dict cells and the boundary and twin black squares are set
    (conflicts were already checked, so neither can clobber a letter).

    Mutates only the row lists of `grid`: every cell is replaced, never edited
    in place, so a caller can search on `[row[:] for row in grid]` without a
    deep copy. Works on both cell formats check_placement reads.
    """
    conflicts, boundary_blacks, twin_blacks = check_placement(grid, placement)
    if conflicts:
        return conflicts, []

    word = placement["word"].upper()
    row = placement["row"]
    col = placement["col"]
    direction = placement["direction"]

    for i, letter in enumerate(word):
        if direction == "across":
            target_row, target_col = row, col + i
        else:
            target_row, target_col = row + i, col
        cell = grid[target_row][target_col]
        if isinstance(cell, dict):
            new_cell = dict(cell)
            new_cell["letter"] = letter
            new_cell["isThemeLocked"] = True
        else:
            new_cell = {"letter": letter, "isBlack": False, "isThemeLocked": True}
        grid[target_row][target_col] = new_cell

    added_blacks: List[List[int]] = []
    for br, bc in boundary_blacks + twin_blacks:
        _set_black(grid, br, bc)
        added_blacks.append([br, bc])
    return conflicts, added_blacks


def short_entries_left(grid: List[List], black_squares: List[List[int]]) -> List[List[List[int]]]:
    """The empty 1-2 cell entries beside `black_squares` in `grid` (#111).

    `grid` is the grid the user has now: the client sends the grid it kept
    after merging the apply reply with any edits made while the request was
    out, so the runs are recomputed on it, not read off the server's reply
    (Greptile, PR #137). `black_squares` are the squares the apply (or an
    Apply All batch) added; one that is no longer black there is ignored.
    `check_placement` allows these stubs (owner ruling, 2026-10-29) though
    `validate` rejects them, so the UI tells the user (issue #111, option A,
    the default since 2026-11-30). Each entry is its cells as [row, col],
    zero-based, sorted. Read-only.
    """
    size = len(grid)

    def is_black(r: int, c: int) -> bool:
        return _cell_state(grid, r, c)[0] == "black"

    still_black = [(r, c) for r, c in (tuple(b) for b in black_squares) if 0 <= r < size and 0 <= c < size and is_black(r, c)]
    return [
        [[r, c] for r, c in run]
        for run in empty_short_entries(
            size,
            still_black,
            is_black=is_black,
            has_letter=lambda r, c: _cell_state(grid, r, c)[0] == "letter",
        )
    ]
