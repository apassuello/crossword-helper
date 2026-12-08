"""The web app's grid file (JSON): reading an imported file and writing an exported one.

#114: the browser used to hold its own validator and serializer for this format
(``ImportPanel``'s ``validateImportedData`` and ``ExportPanel``'s JSON branch), so the
browser and the CLI each defined one file format and could drift. The rules now live here
and the browser reaches them through ``import-grid`` and ``export --format json``.

The file's rules are those ``docs/user-guide/reference/file-formats.md`` states for the
Import tool. Structure and cell parsing are ``Grid.from_dict``'s; this module adds only
what the importer accepts beyond it (a required ``size`` in a range, and the exact cell
set) and the order of the exported document's keys.

Implements Decision 7 (clue-authoring spec 0.1.4, section 1) as amended by #114: clue
validation stays with ``clues check`` after the replacement confirm (spec section 3.5),
so ``read_grid_document`` carries ``clues`` through unchecked.
"""

from typing import Any, Dict

from .clues import validate_clues
from .grid import Grid
from .numbering import GridNumbering

# The square sizes the importer accepts, inclusive. src/lib/gridSizes.js keeps the same two
# values for App's saved-entry check (isAdoptableEntry), which runs with no backend.
IMPORT_MIN_SIZE = 3
IMPORT_MAX_SIZE = 25

_CELLS = frozenset("#.") | frozenset("ABCDEFGHIJKLMNOPQRSTUVWXYZ") | {""}


class GridFileError(ValueError):
    """An imported grid file that the importer refuses. The message is shown to the user."""


def read_grid_document(data: Any) -> Dict[str, Any]:
    """
    Check an imported grid file's parsed JSON and return it normalized.

    Returns ``{"size", "grid"}`` with every empty cell written ``"."``, plus ``"clues"``
    exactly as the file had it (``None`` included) when the file has that key: whether
    the key is present is what decides the clue check (spec section 3.5).

    Raises:
        GridFileError: naming the first rule the file breaks.
    """
    if not isinstance(data, dict):
        raise GridFileError(f"A grid file must hold a JSON object, got {type(data).__name__}")
    if "size" not in data or "grid" not in data:
        raise GridFileError('Invalid grid data: missing "size" or "grid" fields')

    size = data["size"]
    if not isinstance(size, int) or isinstance(size, bool) or not IMPORT_MIN_SIZE <= size <= IMPORT_MAX_SIZE:
        raise GridFileError(f"Invalid grid size: {size!r}. Must be between {IMPORT_MIN_SIZE} and {IMPORT_MAX_SIZE}.")

    # Before from_dict, which takes len() of whatever "grid" holds: an int or null there
    # raises TypeError, not the ValueError its docstring promises.
    if not isinstance(data["grid"], list):
        raise GridFileError('Invalid grid data: "grid" must be an array')

    try:
        grid = Grid.from_dict({"size": size, "grid": data["grid"]}, strict_size=False)
    except ValueError as e:
        raise GridFileError(str(e)) from None

    # from_dict reads a lowercase letter as its capital and an unknown one-character
    # string as an empty square; the importer refuses both.
    for row, cells in enumerate(data["grid"]):
        for col, cell in enumerate(cells):
            if cell not in _CELLS:
                raise GridFileError(f"Invalid cell value at ({row}, {col}): {cell!r}. Must be '#', '.', '' or A-Z.")

    document: Dict[str, Any] = {"size": size, "grid": grid.to_dict()["grid"]}
    if "clues" in data:
        document["clues"] = data["clues"]
    return document


def write_grid_document(grid: Grid, clues: Any) -> Dict[str, Any]:
    """
    The exported grid file for ``grid`` and its clue map.

    Keys in the order the browser's export wrote them: ``size``, ``grid``, ``numbering``
    (clue numbers keyed ``"row,col"``, from ``GridNumbering.auto_number``) and ``clues``,
    which is always written, ``{}`` when there are none (spec section 3.5).

    Raises:
        CluesError: if ``clues`` is not a valid clue map for the grid.
    """
    clues = {} if clues is None else clues
    validate_clues(clues, grid.size)
    numbering = GridNumbering.auto_number(grid)
    return {
        "size": int(grid.size),
        "grid": grid.to_dict()["grid"],
        "numbering": {f"{row},{col}": n for (row, col), n in sorted(numbering.items())},
        "clues": clues,
    }
