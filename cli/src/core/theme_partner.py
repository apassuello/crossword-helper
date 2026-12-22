"""
The place that faces a word of the grid, and the entries of the theme set that fit there: ``crossword theme partner``.
"""

from typing import Any, Dict

from ..domain.slot_model import SlotModel, fixed_from_grid, pattern
from .fill_check import FillCheckError
from .grid import Grid
from .theme_fit import listed_entries
from .theme_place import PlacementConflict, place
from .theme_suggest import facing_place


def partner(document: Dict[str, Any], grid: Grid, row: int, col: int, direction: str) -> Dict[str, Any]:
    """
    ``word``, the whole entry that starts at (row, col); ``place``, where a half turn of the grid puts it; and
    ``entries``, those of ``document``'s theme set that ``theme place`` accepts there, each with the
    ``black_squares`` it brings.

    ``place`` is None for a word that faces itself. An entry on the grid already is not listed, nor is the
    centre entry, which has no partner.

    Raises ``FillCheckError``: ``INVALID_THEME`` for a set ``theme report`` refuses, ``NO_WORD`` when no whole
    entry of three letters or more starts there.
    """
    model, fixed = SlotModel.from_grid(grid), fixed_from_grid(grid)
    letters = {(slot.row, slot.col, slot.direction): pattern(model, slot.id, fixed) for slot in model.slots}
    on_grid = {word for word in letters.values() if "?" not in word}
    entries = [entry for entry in listed_entries(document, grid.size) if entry["status"] != "centre"]

    asked = (row, col, direction)
    word = letters.get(asked, "")
    if word not in on_grid:
        message = f"No whole word of three letters or more starts at ({row}, {col}) {direction}"
        raise FillCheckError("NO_WORD", message)

    facing = facing_place(grid.size, {"word": word, "row": row, "col": col, "direction": direction})
    if facing == asked:
        return {"word": word, "place": None, "entries": []}

    fitting = []
    for entry in entries:
        form = entry["normalized"]
        if len(form) != len(word) or form in on_grid:
            continue
        try:
            edit = place(grid, form, *facing)
        except (PlacementConflict, FillCheckError):
            continue
        fitting.append({"word": form, "black_squares": edit["black_squares"]})

    spot = dict(zip(("row", "col", "direction"), facing), length=len(word))
    return {"word": word, "place": spot, "entries": fitting}
