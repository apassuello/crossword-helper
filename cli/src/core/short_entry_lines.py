"""
The error line of each entry under three squares: what it is, and what removes it.

A change is named only after it was made on a copy of the grid and left nothing worse there.
"""

from typing import Dict, FrozenSet, Iterable, List, NamedTuple, Optional, Set, Tuple

from .grid import Grid, mirror_square
from .numbering import GridNumbering
from .stranding import MIN_ENTRY_LENGTH, Cell

Run = Tuple[str, Tuple[Cell, ...]]

NO_CHANGE = "No single change here removes it: move the black squares around it."


class _Look(NamedTuple):
    short: List[Run]
    finished: Set[Run]
    pieces: int


def short_entry_lines(grid: Grid) -> List[str]:
    """One line for each run of one or two squares, in the order of ``Grid.enumerate_white_runs``. ``grid`` is not changed."""
    changes = _Changes(grid)
    if not changes.now.short:
        return []
    numbers = GridNumbering.auto_number(grid)
    return [f"{_what_it_is(grid, numbers, run)} {changes.what_removes(run)}" for run in changes.now.short]


def _what_it_is(grid: Grid, numbers: Dict[Cell, int], run: Run) -> str:
    direction, cells = run
    row, col = cells[0]
    if len(cells) == 1:
        # A square alone in this direction starts no entry, so a number in it is that of the other direction.
        name = f"The {direction.capitalize()} entry at row {row + 1}, column {col + 1} has 1 square"
    else:
        name = f"{numbers[cells[0]]} {direction.capitalize()}, at row {row + 1}, column {col + 1}, has {len(cells)} squares"
    letters = ""
    if any(grid.has_letter(*cell) for cell in cells):
        letters = f" ({''.join(grid.get_cell(*cell) if grid.has_letter(*cell) else '?' for cell in cells)})"
    return f"{name}{letters} and needs at least {MIN_ENTRY_LENGTH}."


class _Changes:
    """The changes tried on copies of one grid; several entries can share one, so each is looked at once."""

    def __init__(self, grid: Grid):
        self.grid = grid
        self.symmetric = grid.check_symmetry()
        self.now = _look(grid)
        self._opened: Dict[FrozenSet[Cell], Optional[int]] = {}

    def what_removes(self, run: Run) -> str:
        cells = run[1]
        opening = self._best_opening(run)
        blackened = self._with_mirrors(cells)
        can_blacken = self._blackens(blackened)

        one = len(cells) == 1
        own = "its square" if one else f"its {len(cells)} squares"
        if opening is not None:
            row, col = opening
            opened = self._with_mirrors([opening])
            white = f"row {row + 1}, column {col + 1} white"
            if can_blacken:
                mirrors = len(opened) > 1 or len(blackened) > len(cells)
                return f"Turn {white}, or {own} black{', with the mirror squares' if mirrors else ''} (the . key)."
            return f"Turn {white}{', with its mirror square' if len(opened) > 1 else ''} (the . key)."
        if can_blacken:
            mirrored = ", with its mirror square" if one else ", with their mirror squares"
            return f"Turn {own} black{mirrored if len(blackened) > len(cells) else ''} (the . key)."
        return NO_CHANGE

    def _with_mirrors(self, cells: Iterable[Cell]) -> FrozenSet[Cell]:
        changed = set(cells)
        if self.symmetric:
            changed |= {mirror_square(self.grid.size, *cell) for cell in changed}
        return frozenset(changed)

    def _best_opening(self, run: Run) -> Optional[Cell]:
        """The black square at an end of ``run`` whose opening leaves the fewest short entries, the one before it first."""
        direction, cells = run
        step = (0, 1) if direction == "across" else (1, 0)
        (first_row, first_col), (last_row, last_col) = cells[0], cells[-1]
        ends = [(first_row - step[0], first_col - step[1]), (last_row + step[0], last_col + step[1])]
        inside = [end for end in ends if all(0 <= place < self.grid.size for place in end)]
        left = [(short, end) for end in inside if (short := self._short_after_opening(end)) is not None]
        return min(left, key=lambda found: found[0])[1] if left else None

    def _short_after_opening(self, square: Cell) -> Optional[int]:
        """How many short entries opening ``square`` leaves; None when it leaves a new one, or lengthens a finished entry."""
        opened = self._with_mirrors([square])
        if opened not in self._opened:
            tried = self.grid.clone()
            for cell in opened:
                tried.open_square(*cell)
            after = _look(tried)
            fits = self._no_worse(after) and self.now.finished <= after.finished
            self._opened[opened] = len(after.short) if fits else None
        return self._opened[opened]

    def _blackens(self, squares: FrozenSet[Cell]) -> bool:
        if any(self.grid.has_letter(*cell) for cell in squares):
            return False
        tried = self.grid.clone()
        for cell in squares:
            tried.set_black_square(*cell, enforce_symmetry=False)
        return self._no_worse(_look(tried))

    def _no_worse(self, after: _Look) -> bool:
        return set(after.short) <= set(self.now.short) and after.pieces <= self.now.pieces


def _look(grid: Grid) -> _Look:
    runs = [((direction, tuple(cells)), length) for cells, length, direction in grid.enumerate_white_runs()]
    return _Look(
        short=[run for run, length in runs if length < MIN_ENTRY_LENGTH],
        finished={run for run, length in runs if length >= MIN_ENTRY_LENGTH and all(grid.has_letter(*c) for c in run[1])},
        pieces=_pieces(grid),
    )


def _pieces(grid: Grid) -> int:
    """In how many separate regions the white squares lie."""
    left = {(row, col) for row in range(grid.size) for col in range(grid.size) if not grid.is_black(row, col)}
    pieces = 0
    while left:
        pieces += 1
        stack = [left.pop()]
        while stack:
            row, col = stack.pop()
            for cell in ((row - 1, col), (row + 1, col), (row, col - 1), (row, col + 1)):
                if cell in left:
                    left.remove(cell)
                    stack.append(cell)
    return pieces
