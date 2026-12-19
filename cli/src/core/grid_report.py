"""
The report behind ``crossword grid-report``: the grid as it stands, entry by entry, and squares tried in it.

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


def read_squares(text: str) -> List[Cell]:
    """The squares ``--add`` names, or ``FillCheckError("INVALID_SQUARE")``: a JSON list of ``[row, col]`` pairs."""
    try:
        squares = json.loads(text)
    except (ValueError, RecursionError):
        squares = None
    if (
        not isinstance(squares, list)
        or not squares
        or not all(isinstance(square, list) and [type(n) for n in square] == [int, int] for square in squares)
    ):
        raise FillCheckError("INVALID_SQUARE", '--add must be a JSON list of [row, col] pairs, such as "[[0, 4], [3, 7]]"')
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


def add_squares(grid: Grid, squares: List[Cell]) -> Dict[str, Any]:
    """
    Black out ``squares`` in ``grid``, each with its mirror square (180 degrees), and say what went in.

    ``added`` has every square that turned black, in reading order; ``refused`` has each square that did not
    go in, with ``why``. A pair goes in whole or not at all, and never over a letter, locked or not: a letter
    would be lost without a word. ``Grid.set_black_square`` protects locked cells only.

    Raises ``FillCheckError("INVALID_SQUARE")`` for a square outside the grid; nothing is changed then.
    """
    last = grid.size - 1
    for row, col in squares:
        if not (0 <= row <= last and 0 <= col <= last):
            raise FillCheckError("INVALID_SQUARE", f"Square ({row}, {col}) is outside the {grid.size}x{grid.size} grid")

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
    return {"added": [{"row": row, "col": col} for row, col in sorted(added)], "refused": refused}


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
