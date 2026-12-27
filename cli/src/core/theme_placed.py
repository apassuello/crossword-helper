"""
Which entries of the theme set are on the grid: ``crossword theme placed``.

``theme report`` cannot say it, as it knows no positions (Decision 8, milestone-1 spec, section 4).
"""

from typing import Any, Dict, List

from ..domain.slot_model import SlotModel, fixed_from_grid, whole_entries
from .conventions import ConventionHelper
from .grid import Grid
from .grid_report import set_entries


def places(document: Dict[str, Any], grid: Grid) -> List[Dict[str, Any]]:
    """
    Where the entries of ``document``'s theme set stand: ``{"index", "row", "col", "direction", "length"}`` for
    each one that a whole entry of ``grid`` reads, locked or not, in the set's order. A word that stands twice is
    given once, the first in slot order. One set aside, repeated or marked as the centre is reported like any other.

    Raises ``FillCheckError("INVALID_THEME")`` for a set ``theme report`` refuses.
    """
    entries = set_entries(document)
    on_grid = whole_entries(SlotModel.from_grid(grid), fixed_from_grid(grid))
    helper = ConventionHelper()
    found = []
    for index, entry in enumerate(entries):
        slot = on_grid.get(helper.normalize(entry["text"])[0])
        if slot is not None:
            found.append(
                {"index": index, "row": slot.row, "col": slot.col, "direction": slot.direction, "length": slot.length}
            )
    return found


def placed(document: Dict[str, Any], grid: Grid) -> List[int]:
    """The indexes of :func:`places`."""
    return [place["index"] for place in places(document, grid)]
