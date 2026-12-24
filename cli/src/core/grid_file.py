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

Implements Decision 3 (milestone-1 spec, section 3): ``theme``, the theme set the interface
saves with the grid, is the one optional field the importer and the exporter check. Each
accepts an object and refuses anything else (``null`` included); a file without the key gets
no key. ``fill`` carries ``theme`` and never inspects it (Decision 2); that carry is
``clues.CARRIED_KEYS``, and these two functions are not part of it.

Implements novice-readiness spec 0.2.35, section 3.10: ``theme_cells``, the squares that hold
a letter and a theme mark (the page's ``isThemeLocked``), is the other optional field both
check. ``fill`` carries it the same way and locks nothing by it.
"""

from typing import Any, Dict, List

from .clues import validate_clues
from .grid import Grid
from .numbering import GridNumbering

# The square sizes the importer accepts, inclusive. src/lib/gridSizes.js keeps the same two
# values for App's saved-entry check (isAdoptableEntry), which runs with no backend.
IMPORT_MIN_SIZE = 3
IMPORT_MAX_SIZE = 25

_CELLS = frozenset("#.") | frozenset("ABCDEFGHIJKLMNOPQRSTUVWXYZ") | {""}


# Stand for "the input has no such key" in `write_grid_document`, where None is no answer:
# a `theme` or a `theme_cells` holding null is refused, not omitted.
NO_THEME: Any = object()
NO_THEME_CELLS: Any = object()


class GridFileError(ValueError):
    """A grid file that the importer or the exporter refuses. The message is shown to the user."""


def check_document_object(data: Any) -> None:
    """A grid file's parsed JSON is an object, or the file is refused (Decision 13, row 4, milestone-1 spec, section 4)."""
    if not isinstance(data, dict):
        raise GridFileError(f"A grid file must hold a JSON object, got {type(data).__name__}")


def check_size(size: Any) -> None:
    """A grid file's ``size`` is a JSON integer from ``IMPORT_MIN_SIZE`` to ``IMPORT_MAX_SIZE``, or the file is refused.

    Decision 13, row 6 (milestone-1 spec, section 4): ``bool`` is not an integer here.
    """
    if not isinstance(size, int) or isinstance(size, bool) or not IMPORT_MIN_SIZE <= size <= IMPORT_MAX_SIZE:
        raise GridFileError(f"Invalid grid size: {size!r}. Must be between {IMPORT_MIN_SIZE} and {IMPORT_MAX_SIZE}.")


def check_theme(theme: Any) -> None:
    """Decision 3 (milestone-1 spec, section 3): a `theme` is an object, or the file is refused."""
    if not isinstance(theme, dict):
        raise GridFileError('Invalid grid data: "theme" must be an object')


def check_theme_cells(theme_cells: Any, grid: Grid) -> List[List[int]]:
    """The theme marks sorted by row and column, each square once (novice-readiness spec 0.2.35, section 3.10).

    Raises:
        GridFileError: if ``theme_cells`` is not a list of pairs of integers, or names a square
            that is outside the grid, black or empty.
    """
    if not isinstance(theme_cells, list) or not all(
        isinstance(pair, list) and len(pair) == 2 and all(type(at) is int for at in pair) for pair in theme_cells
    ):
        raise GridFileError('Invalid grid data: "theme_cells" must be a list of [row, col] pairs')
    for row, col in theme_cells:
        if not (0 <= row < grid.size and 0 <= col < grid.size):
            reason = "outside the grid"
        elif grid.is_black(row, col):
            reason = "black"
        elif grid.is_empty(row, col):
            reason = "empty"
        else:
            continue
        raise GridFileError(f"Invalid theme mark at ({row}, {col}): the square is {reason}")
    return [list(pair) for pair in sorted({(row, col) for row, col in theme_cells})]


def read_grid_document(data: Any) -> Dict[str, Any]:
    """
    Check an imported grid file's parsed JSON and return it normalized.

    Returns ``{"size", "grid"}`` with every empty cell written ``"."``, plus ``"clues"``
    exactly as the file had it (``None`` included) when the file has that key: whether
    the key is present is what decides the clue check (spec section 3.5). Also ``"theme"``,
    unchanged, when the file has that key and it is an object (Decision 3, milestone-1
    spec, section 3), and ``"theme_cells"`` as ``check_theme_cells`` returns it, when the
    file has that key.

    Raises:
        GridFileError: naming the first rule the file breaks.
    """
    check_document_object(data)
    if "size" not in data or "grid" not in data:
        raise GridFileError('Invalid grid data: missing "size" or "grid" fields')

    size = data["size"]
    check_size(size)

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
    if "theme" in data:
        check_theme(data["theme"])
        document["theme"] = data["theme"]
    if "theme_cells" in data:
        document["theme_cells"] = check_theme_cells(data["theme_cells"], grid)
    return document


def write_grid_document(grid: Grid, clues: Any, theme: Any = NO_THEME, theme_cells: Any = NO_THEME_CELLS) -> Dict[str, Any]:
    """
    The exported grid file for ``grid``, its clue map, its theme set and its theme marks.

    Keys in the order the browser's export wrote them: ``size``, ``grid``, ``numbering``
    (clue numbers keyed ``"row,col"``, from ``GridNumbering.auto_number``) and ``clues``,
    which is always written, ``{}`` when there are none (spec section 3.5). Then ``theme``,
    unchanged, only when one is given (Decision 3, milestone-1 spec, section 3): the default
    ``NO_THEME`` writes no key. Last, ``theme_cells`` as ``check_theme_cells`` returns it,
    only when it is given.

    Raises:
        CluesError: if ``clues`` is not a valid clue map for the grid.
        GridFileError: if ``theme`` is given and is not an object, or ``theme_cells`` is
            given and ``check_theme_cells`` refuses it.
    """
    clues = {} if clues is None else clues
    validate_clues(clues, grid.size)
    if theme is not NO_THEME:
        check_theme(theme)
    numbering = GridNumbering.auto_number(grid)
    document = {
        "size": int(grid.size),
        "grid": grid.to_dict()["grid"],
        "numbering": {f"{row},{col}": n for (row, col), n in sorted(numbering.items())},
        "clues": clues,
    }
    if theme is not NO_THEME:
        document["theme"] = theme
    if theme_cells is not NO_THEME_CELLS:
        document["theme_cells"] = check_theme_cells(theme_cells, grid)
    return document
