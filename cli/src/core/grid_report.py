"""
The report behind ``crossword grid-report``: the grid as it stands, entry by entry, and squares tried in it,
black squares put in and black squares opened.

It answers "what next?" before the fill check can: at the start of a grid the check says no more than that
it is a dead end, so the report lists every entry whatever the check says. It judges nothing itself. The
counts, the limits, the symmetry and the dead end are those ``validate`` and ``check-fill`` give.
"""

import json
from typing import Any, Dict, List, Optional, Set, Tuple

from ..domain.letter_bitset import LetterBitsetIndex
from ..domain.slot_model import SlotModel, fixed_from_grid, pattern
from .conventions import ConventionHelper
from .fill_check import FillCheckError, check
from .grid import Grid
from .numbering import GridNumbering
from .profile import limits_summary
from .stranding import MIN_ENTRY_LENGTH
from .theme_report import INVALID_THEME_CODE, ThemeReportError, check_document
from .validator import GridValidator

Cell = Tuple[int, int]


def read_squares(text: str, option: str = "--add") -> List[Cell]:
    """The squares ``option`` names, or ``FillCheckError("INVALID_SQUARE")``: a JSON list of ``[row, col]`` pairs."""
    try:
        squares = json.loads(text)
    except (ValueError, RecursionError):
        squares = None
    if (
        not isinstance(squares, list)
        or not squares
        or not all(isinstance(square, list) and [type(n) for n in square] == [int, int] for square in squares)
    ):
        raise FillCheckError("INVALID_SQUARE", f'{option} must be a JSON list of [row, col] pairs, such as "[[0, 4], [3, 7]]"')
    return [(row, col) for row, col in squares]


def theme_forms(document: Dict[str, Any]) -> Set[str]:
    """
    The letters of each entry of the document's theme set, an entry that is set aside not being in it.

    Raises ``FillCheckError("INVALID_THEME")`` for a set ``theme report`` refuses.
    """
    if "theme" not in document:
        return set()
    try:
        entries = check_document(document)["entries"]
    except ThemeReportError as e:
        raise FillCheckError(INVALID_THEME_CODE, str(e)) from None
    helper = ConventionHelper()
    return {helper.normalize(entry["text"])[0] for entry in entries if entry.get("aside") is not True}


def _inside(grid: Grid, squares: List[Cell]) -> None:
    """Raise ``FillCheckError("INVALID_SQUARE")`` for a square outside the grid."""
    for row, col in squares:
        if not (0 <= row < grid.size and 0 <= col < grid.size):
            raise FillCheckError("INVALID_SQUARE", f"Square ({row}, {col}) is outside the {grid.size}x{grid.size} grid")


def _listed(squares: Set[Cell]) -> List[Dict[str, int]]:
    return [{"row": row, "col": col} for row, col in sorted(squares)]


def _ends_theme_entry(grid: Grid, row: int, col: int, theme: Set[str]) -> bool:
    """
    Whether a finished entry of the theme set stops at the black square (``row``, ``col``), in any of the four ways.

    Open, the square would make that entry longer, and the word placed would no longer be a whole entry.
    """
    for step_row, step_col in ((0, -1), (0, 1), (-1, 0), (1, 0)):
        letters = []
        at_row, at_col = row + step_row, col + step_col
        while 0 <= at_row < grid.size and 0 <= at_col < grid.size and not grid.is_black(at_row, at_col):
            letters.append(grid.get_cell(at_row, at_col))
            at_row, at_col = at_row + step_row, at_col + step_col
        word = "".join(letters if step_row + step_col > 0 else reversed(letters))
        if len(word) >= MIN_ENTRY_LENGTH and word in theme:
            return True
    return False


def open_squares(grid: Grid, squares: List[Cell], theme: Set[str]) -> Dict[str, Any]:
    """
    Open ``squares`` in ``grid``, black squares that become empty ones, each with its mirror square (180 degrees).

    ``removed`` has every square that was opened, in reading order; ``refused`` has each square that stays as it
    was, with ``why``. A pair is opened whole or not at all. It stays black when either square ends a finished
    entry whose letters are those of an entry of ``theme`` (``theme_forms``): the theme set is all this knows of
    theme words, a lock on a letter is not read. Opening takes no letter away, a black square holds none.

    Raises ``FillCheckError("INVALID_SQUARE")`` for a square outside the grid; nothing is changed then.
    """
    _inside(grid, squares)
    last = grid.size - 1
    seen: Set[Cell] = set()
    removed: Set[Cell] = set()
    refused: List[Dict[str, Any]] = []
    for row, col in squares:
        mirror = (last - row, last - col)
        if (row, col) in seen:
            continue
        seen.update(((row, col), mirror))
        # A set: the centre square is its own mirror.
        black = {square for square in ((row, col), mirror) if grid.is_black(*square)}
        if not black:
            why = "it is open already"
        elif grid.is_black(row, col) and _ends_theme_entry(grid, row, col, theme):
            why = "it ends a theme entry"
        elif grid.is_black(*mirror) and _ends_theme_entry(grid, *mirror, theme):
            why = "its mirror square ends a theme entry"
        else:
            for square in black:
                grid.open_square(*square)
            removed.update(black)
            continue
        refused.append({"row": row, "col": col, "why": why})
    return {"removed": _listed(removed), "refused": refused}


def change_squares(grid: Grid, add: List[Cell], remove: List[Cell], theme: Set[str]) -> Dict[str, Any]:
    """
    One try in ``grid``: open the squares of ``remove``, then black out those of ``add``, so that a move is one try.

    The answer has ``removed``, ``added`` and ``refused`` whichever list is empty. A pair that both lists name,
    by either of its squares, is refused in both and left as it was: opened and blacked again it would count as
    two changes and be none. ``refused`` has the squares of such pairs first, then the other refusals of the
    opening, then those of the blacking.

    Raises ``FillCheckError("INVALID_SQUARE")`` for a square outside the grid; nothing is changed then.
    """
    _inside(grid, [*remove, *add])
    last = grid.size - 1

    def pair(square: Cell) -> Tuple[Cell, Cell]:
        mirror = (last - square[0], last - square[1])
        return min(square, mirror), max(square, mirror)

    both = {pair(square) for square in remove} & {pair(square) for square in add}
    refused = [
        {"row": row, "col": col, "why": "it is asked to be opened and to be black"}
        for row, col in [*remove, *add]
        if pair((row, col)) in both
    ]
    opened = open_squares(grid, [square for square in remove if pair(square) not in both], theme)
    blacked = add_squares(grid, [square for square in add if pair(square) not in both])
    return {
        "removed": opened["removed"],
        "added": blacked["added"],
        "refused": [*refused, *opened["refused"], *blacked["refused"]],
    }


def add_squares(grid: Grid, squares: List[Cell]) -> Dict[str, Any]:
    """
    Black out ``squares`` in ``grid``, each with its mirror square (180 degrees), and say what went in.

    ``added`` has every square that turned black, in reading order; ``refused`` has each square that did not
    go in, with ``why``. A pair goes in whole or not at all, and never over a letter, locked or not: a letter
    would be lost without a word. ``Grid.set_black_square`` protects locked cells only.

    Raises ``FillCheckError("INVALID_SQUARE")`` for a square outside the grid; nothing is changed then.
    """
    _inside(grid, squares)
    last = grid.size - 1

    added: Set[Cell] = set()
    refused: List[Dict[str, Any]] = []
    for row, col in squares:
        mirror = (last - row, last - col)
        if (row, col) in added:
            continue
        if grid.has_letter(row, col):
            why = "it holds a letter"
        elif grid.has_letter(*mirror):
            why = "its mirror square holds a letter"
        elif grid.is_black(row, col) and grid.is_black(*mirror):
            why = "it is black already"
        else:
            added.update(square for square in ((row, col), mirror) if not grid.is_black(*square))
            grid.set_black_square(row, col)
            continue
        refused.append({"row": row, "col": col, "why": why})
    return {"added": _listed(added), "refused": refused}


def report(grid: Grid, index: LetterBitsetIndex, theme: Set[str]) -> Dict[str, Any]:
    """
    The report on ``grid``, as the object the command prints. Rows and columns are counted from 0.

    An open entry has ``fits``, the words its letters allow, and ``left``, those still possible once every
    crossing is taken into account (``entry_counts`` of ``fill_check``, so a word already in the grid is not
    counted), ``None`` when the grid is refuted. A finished entry has ``in_lists`` and ``theme`` instead:
    whether the word is in the lists, and whether it is an entry of the theme set. Words of any score count.
    """
    model = SlotModel.from_grid(grid)
    fixed = fixed_from_grid(grid)
    numbers = GridNumbering.auto_number(grid)
    found = check(grid, index)
    left = {(count["row"], count["col"], count["direction"]): count["count"] for count in found["counts"]}

    entries: List[Dict[str, Any]] = []
    by_place: Dict[Tuple[int, int, str], Dict[str, Any]] = {}
    for slot in model.slots:
        place = model.slot_key(slot.id)
        letters = pattern(model, slot.id, fixed)
        fits = index.count_matches(letters, min_score=0)
        entry: Dict[str, Any] = {
            "number": numbers[(slot.row, slot.col)],
            "direction": slot.direction,
            "row": slot.row,
            "col": slot.col,
            "length": slot.length,
            "pattern": letters,
        }
        if "?" in letters:
            entry.update(fits=fits, left=left.get(place))
        else:
            entry.update(in_lists=fits > 0, theme=letters in theme)
        entries.append(entry)
        by_place[place] = entry

    def same(entry: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        return None if entry is None else by_place[(entry["row"], entry["col"], entry["direction"])]

    dead = same(found["entry"])
    counts = GridValidator.limit_counts(grid)
    return {
        "success": True,
        "size": grid.size,
        "rows": ["".join(grid.get_cell(row, col) for col in range(grid.size)) for row in range(grid.size)],
        "counts": counts,
        "usual_limits": limits_summary(grid.size),
        "over_limits": GridValidator.limit_warnings(grid),
        "symmetric": grid.check_symmetry(),
        "connected": GridValidator._check_connectivity(grid),
        "short": [
            {"direction": direction, "row": cells[0][0], "col": cells[0][1], "length": length}
            for cells, length, direction in grid.enumerate_white_runs()
            if length < MIN_ENTRY_LENGTH
        ],
        "entries": entries,
        "refuted": found["refuted"],
        "dead_entry": None if dead is None else {key: dead[key] for key in dead if key not in ("fits", "left")},
        "tightest": same(found["tightest"]),
    }
