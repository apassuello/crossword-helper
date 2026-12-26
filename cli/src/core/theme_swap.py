"""
Two theme words change places in a grid, for ``crossword grid-report --swap``.

The rules are those of the page's own swap, ``swapChoices`` and ``swapThemeWords`` in ``src/lib/gridMoves.js``;
``tests/fixtures/swap_cases.json`` holds the grids both sides are tested on.
"""

import json
from typing import Any, Dict, List, Optional, Set, Tuple

from .fill_check import FillCheckError
from .grid import Grid
from .numbering import GridNumbering
from .stranding import MIN_ENTRY_LENGTH

Cell = Tuple[int, int]
Place = Tuple[int, int, str]

_CROSSING = {"across": "down", "down": "across"}


def read_swap(text: str) -> List[Place]:
    """The two entries ``--swap`` names, each by one of its squares, or ``FillCheckError("INVALID_SWAP")``."""
    try:
        named = json.loads(text)
    except (ValueError, RecursionError):
        named = None
    if not isinstance(named, list) or len(named) != 2 or not all(_is_place(place) for place in named):
        raise FillCheckError(
            "INVALID_SWAP",
            "--swap must be a JSON list of two [row, col, direction], such as " '[[0, 0, "across"], [4, 0, "across"]]',
        )
    return [(row, col, direction) for row, col, direction in named]


def _is_place(place: Any) -> bool:
    return (
        isinstance(place, list)
        and len(place) == 3
        and type(place[0]) is int
        and type(place[1]) is int
        and place[2] in ("across", "down")
    )


def swap_words(grid: Grid, locked: Set[Cell], named: List[Place]) -> Dict[str, Any]:
    """
    Write each of the two words ``named`` into the other's squares in ``grid``, or say why not and change nothing.

    ``locked`` is the squares marked as theme words. The answer is the ``swap`` key of ``grid-report``:
    ``done``, ``why``, ``words`` and ``blocked``.

    Raises ``FillCheckError("INVALID_SWAP")`` for a square outside the grid.
    """
    for row, col, _ in named:
        if not (0 <= row < grid.size and 0 <= col < grid.size):
            raise FillCheckError("INVALID_SWAP", f"Square ({row}, {col}) is outside the {grid.size}x{grid.size} grid")

    numbers = GridNumbering.auto_number(grid)
    runs = {
        (*cell, direction): cells for cells, length, direction in grid.enumerate_white_runs() if length >= 2 for cell in cells
    }

    def entry(cells: List[Cell], direction: str) -> Dict[str, Any]:
        row, col = cells[0]
        return {
            "number": numbers[(row, col)],
            "direction": direction,
            "row": row,
            "col": col,
            "length": len(cells),
            "pattern": "".join(grid.get_cell(*cell) if grid.has_letter(*cell) else "?" for cell in cells),
        }

    def is_finished_theme_word(cells: List[Cell]) -> bool:
        return len(cells) >= MIN_ENTRY_LENGTH and all(cell in locked and grid.has_letter(*cell) for cell in cells)

    words: List[Optional[Dict[str, Any]]] = []
    for place in named:
        cells = runs.get(place, [])
        if len(cells) < MIN_ENTRY_LENGTH:
            words.append(None)
            continue
        complete = all(grid.has_letter(*cell) for cell in cells)
        words.append({**entry(cells, place[2]), "complete": complete, "marked": all(cell in locked for cell in cells)})

    def refused(why: str, blocked: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
        in_order = sorted(blocked or [], key=lambda found: (found["row"], found["col"], found["direction"]))
        return {"done": False, "why": why, "words": words, "blocked": in_order}

    first, second = words
    if first is None or second is None:
        return refused("no entry of three letters or more runs there")
    places = [runs[place] for place in named]
    if places[0] == places[1]:
        return refused("the two are the same entry")
    if not (first["complete"] and second["complete"]):
        return refused("a word is not complete")
    if not (first["marked"] and second["marked"]):
        return refused("a word is not marked as a theme word")
    if first["length"] != second["length"]:
        return refused("the two words differ in length")

    letters: Dict[Cell, Tuple[str, str]] = {}
    for cells, word, (_, _, direction) in zip(places, (second["pattern"], first["pattern"]), named):
        for cell, letter in zip(cells, word):
            if letters.get(cell, (letter,))[0] != letter:
                two = [entry(at, place[2]) for at, place in zip(places, named)]
                return refused("the two words cross, and the square they share would need two letters", two)
            letters[cell] = (letter, _CROSSING[direction])

    changed = {cell: found for cell, found in letters.items() if grid.get_cell(*cell) != found[0]}
    in_the_way: Dict[Tuple[Cell, str], Dict[str, Any]] = {}
    for cell, (_, crossing) in changed.items():
        cells = runs.get((*cell, crossing), [])
        if not cells or cells in places:
            continue
        typed = any(grid.has_letter(*at) and at not in locked for at in cells)
        if typed or is_finished_theme_word(cells):
            in_the_way[(cells[0], crossing)] = entry(cells, crossing)
    if in_the_way:
        return refused("it would change a letter in an entry that holds other letters", list(in_the_way.values()))

    for cell, (letter, _) in changed.items():
        grid.set_letter(*cell, letter)
    return {"done": True, "why": None, "words": words, "blocked": []}
