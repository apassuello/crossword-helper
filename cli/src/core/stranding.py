"""
Stranded-run check for new black squares (#109, #110).

A new black square splits every white run it lands in. A piece left beside it
shorter than 3 cells (the minimum `GridValidator` enforces) is a *stranded run*
when it holds a letter: the partly filled entry is cut to a stub the user
cannot fix without losing letters. An empty stub is not stranded -- the user
can still black it out (owner ruling, 2026-10-29, first applied by #109 in
`backend/core/placement_validation.py`'s `check_placement`).

This is the one implementation of that rule. `check_placement` (theme
placement) and `BlackSquareSuggester` (adaptive fill's black squares) both call
it, so the rule cannot drift between them (#110).

Pure and format-agnostic: the caller supplies `is_black(r, c)` and
`has_letter(r, c)` for the grid as it is *before* the new blacks, so it works
on the web app's dict cells, the CLI's string cells, or anything else.
"""

from typing import Callable, Iterable, List, Set, Tuple

Cell = Tuple[int, int]

MIN_ENTRY_LENGTH = 3


def stranded_runs(
    size: int,
    new_blacks: Iterable[Cell],
    is_black: Callable[[int, int], bool],
    has_letter: Callable[[int, int], bool],
) -> List[Tuple[Cell, List[Cell]]]:
    """Return (black, run) for every 1-2 cell run beside a new black that holds a letter.

    `run` lists the stub's cells, walking away from `black`. The walk treats
    every cell of `new_blacks` as black. Deterministic: blacks in sorted order,
    then left, right, up, down.
    """
    blacks: Set[Cell] = set(new_blacks)

    def black_after(r: int, c: int) -> bool:
        return (r, c) in blacks or is_black(r, c)

    found: List[Tuple[Cell, List[Cell]]] = []
    for br, bc in sorted(blacks):
        for dr, dc in ((0, -1), (0, 1), (-1, 0), (1, 0)):
            run: List[Cell] = []
            r, c = br + dr, bc + dc
            while 0 <= r < size and 0 <= c < size and not black_after(r, c):
                run.append((r, c))
                r, c = r + dr, c + dc
            if 0 < len(run) < MIN_ENTRY_LENGTH and any(has_letter(r, c) for r, c in run):
                found.append(((br, bc), run))
    return found
