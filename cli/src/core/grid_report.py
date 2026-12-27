"""
The report behind ``crossword grid-report``: the grid as it stands, entry by entry, and squares tried in it,
black squares put in and black squares opened.

It answers "what next?" before the fill check can: at the start of a grid the check says no more than that
it is a dead end, so the report lists every entry whatever the check says. It judges nothing itself. The
counts, the limits, the symmetry and the dead end are those ``validate`` and ``check-fill`` give.

``state`` is the same report in a compact form, for a reader that is given the grid with every message: it
is derived from the report, so the two cannot disagree. It also names the next step (``next_step``), and the
step of the construction that one belongs to, with the one after it (``construction_steps``).
"""

import json
from typing import Any, Dict, List, Optional, Set, Tuple

from ..domain.letter_bitset import LetterBitsetIndex
from ..domain.propagator import MinScore
from ..domain.slot_model import SlotModel, fixed_from_grid, pattern
from .conventions import ConventionHelper
from .fill_check import FillCheckError, check
from .grid import Grid
from .numbering import GridNumbering
from .profile import limits_for, limits_summary
from .stranding import MIN_ENTRY_LENGTH
from .theme_fit import listed_entries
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


def set_entries(document: Dict[str, Any]) -> List[Dict[str, Any]]:
    """The entries of the document's theme set as ``theme report`` reads them, or ``FillCheckError("INVALID_THEME")``."""
    if "theme" not in document:
        return []
    try:
        return check_document(document)["entries"]
    except ThemeReportError as e:
        raise FillCheckError(INVALID_THEME_CODE, str(e)) from None


def theme_forms(document: Dict[str, Any]) -> Set[str]:
    """
    The letters of each entry of the document's theme set, an entry that is set aside not being in it.

    Raises ``FillCheckError("INVALID_THEME")`` for a set ``theme report`` refuses.
    """
    helper = ConventionHelper()
    return {helper.normalize(entry["text"])[0] for entry in set_entries(document) if entry.get("aside") is not True}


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


def report(grid: Grid, index: LetterBitsetIndex, theme: Set[str], min_score: MinScore = 0) -> Dict[str, Any]:
    """
    The report on ``grid``, as the object the command prints. Rows and columns are counted from 0.

    An open entry has ``fits``, the words its letters allow, and ``left``, those still possible once every
    crossing is taken into account (``entry_counts`` of ``fill_check``, so a word already in the grid is not
    counted), ``None`` when the grid is refuted. A finished entry has ``in_lists`` and ``theme`` instead:
    whether the word is in the lists, and whether it is an entry of the theme set. ``fits``, ``left`` and the
    dead end count the words of ``min_score`` or more, 0 being every word; ``in_lists`` is at any score, since
    a word already in the grid counts whatever its score.
    """
    model = SlotModel.from_grid(grid)
    fixed = fixed_from_grid(grid)
    numbers = GridNumbering.auto_number(grid)
    found = check(grid, index, min_score=min_score)
    left = {(count["row"], count["col"], count["direction"]): count["count"] for count in found["counts"]}

    entries: List[Dict[str, Any]] = []
    by_place: Dict[Tuple[int, int, str], Dict[str, Any]] = {}
    for slot in model.slots:
        place = model.slot_key(slot.id)
        letters = pattern(model, slot.id, fixed)
        entry: Dict[str, Any] = {
            "number": numbers[(slot.row, slot.col)],
            "direction": slot.direction,
            "row": slot.row,
            "col": slot.col,
            "length": slot.length,
            "pattern": letters,
        }
        if "?" in letters:
            floor = min_score(slot.length) if callable(min_score) else min_score
            entry.update(fits=index.count_matches(letters, min_score=floor), left=left.get(place))
        else:
            entry.update(in_lists=index.score_of(letters) is not None, theme=letters in theme)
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


# How many of the open entries with the fewest words left the state names.
TIGHTEST_COUNT = 3

# The keys of the report the state carries over, value for value.
SHARED_KEYS = (
    "success",
    "size",
    "rows",
    "counts",
    "usual_limits",
    "over_limits",
    "symmetric",
    "connected",
    "short",
    "refuted",
    "dead_entry",
)


def usual_maximums(size: int) -> Optional[Dict[str, Optional[int]]]:
    """The maximums ``usual_limits`` names for ``size``, under the keys of ``counts``; ``None`` for a size with none."""
    limits = limits_for(size)
    if limits is None:
        return None
    return {
        "words": limits.word_ceiling,
        "black_squares": limits.black_limit,
        "three_letter_words": limits.three_letter_words,
    }


def locked_cells(document: Dict[str, Any]) -> Set[Cell]:
    """
    The squares the document's ``"locked"`` key names, none when it has none, as ``Grid.from_dict`` reads them.

    ``grid_of`` leaves the key out, so ``report`` never reads a lock; ``state`` reads it to say whether a theme
    word is marked, and ``--swap`` to know which words may change places (``swap_words``). A lock on a square that
    holds no letter, empty or black, is left out: the state goes with every message, and a mark the constructor's
    letters have outlived must not cost it. Raises
    ``FillCheckError("INVALID_GRID")`` for a key ``Grid.from_dict`` refuses by its shape, or a square outside the grid.
    """
    if "locked" not in document:
        return set()
    try:
        grid = Grid.from_dict({key: document[key] for key in ("size", "grid") if key in document}, strict_size=False)
        return grid._parse_locked(document["locked"], ignore_letterless=True)
    except ValueError as e:
        raise FillCheckError("INVALID_GRID", str(e)) from None


# A theme word of this many letters or more goes in before the black squares.
LONG_WORD_LETTERS = 8

# How many of the theme words still to place the next step names.
NAMED_WORDS = 3


def _count(number: int, one: str, more: str) -> str:
    return f"{number} {one if number == 1 else more}"


def _label(entry: Dict[str, Any]) -> str:
    return f"{entry['number']} {entry['direction'].capitalize()}"


def _theme_words(document: Dict[str, Any], size: int) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], bool]:
    """
    Every theme word of ``document``'s set, those of them that are required, and whether an entry is marked ``must``.

    ``docs/superpowers/plans/2026-12-26-procedure-visible.md``, item 2: a theme word is an entry ``listed_entries``
    gives, and it is required when it is marked, or when no theme word is marked. The mark of any other entry, one
    set aside, repeated, too short or too long, does not count.
    """
    # Without a theme ``listed_entries`` would still refuse a size the grid reader takes.
    if "theme" not in document:
        return [], [], False
    words = listed_entries(document, size)
    musts = [word for word in words if word["must"]]
    return words, musts or words, bool(musts)


def _long_words(required: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """The required words that go in before the black squares: the long ones, or all of them when none is long."""
    return [word for word in required if word["length"] >= LONG_WORD_LETTERS] or required


def _finished_letters(found: Dict[str, Any]) -> Set[str]:
    return {entry["pattern"] for entry in found["entries"] if "left" not in entry}


def _black_squares_in(found: Dict[str, Any]) -> str:
    maximum = (usual_maximums(found["size"]) or {}).get("black_squares")
    usual = "" if maximum is None else f", {maximum} is the usual maximum"
    return f"{found['counts']['black_squares']} in{usual}"


def _wants_partner(words: List[Dict[str, Any]], long_words: List[Dict[str, Any]], size: int) -> Optional[Dict[str, Any]]:
    """
    The first of ``long_words`` that needs a partner, or ``None``.

    ``words`` is every theme word of the set, ``long_words`` those of ``_long_words``.
    An ``orphan`` needs one, its status being read off the whole set, so that a required word with its partner in
    the pool needs none. One is excepted: the entry that can stand in the middle row, which is its own mirror
    image, the only ``orphan`` of odd length among ``long_words``, on a grid of odd side, beside other long words,
    when no word of the whole set is marked as the centre.
    """
    orphans = [word for word in long_words if word["status"] == "orphan"]
    odd = [word for word in orphans if word["length"] % 2 == 1]
    centre_marked = any(word["status"] == "centre" for word in words)
    if len(odd) == 1 and size % 2 == 1 and len(long_words) > 1 and not centre_marked:
        orphans.remove(odd[0])
    return orphans[0] if orphans else None


def pattern_in(found: Dict[str, Any]) -> bool:
    """
    Whether the black squares of the grid ``found`` is the ``report`` on are in.

    They are when no open entry runs from edge to edge, or when they are at the usual maximum of the size or above it.
    """
    spans_open = any("left" in entry and entry["length"] == found["size"] for entry in found["entries"])
    return _squares_are_in(found["size"], found["counts"]["black_squares"], spans_open)


def grid_pattern_in(grid: Grid) -> bool:
    """``pattern_in`` of a grid no ``report`` was made on, which costs no check."""
    model = SlotModel.from_grid(grid)
    fixed = fixed_from_grid(grid)
    spans_open = any(slot.length == model.size and not all(fixed[cell] for cell in slot.cells) for slot in model.slots)
    return _squares_are_in(model.size, len(model.blacks), spans_open)


def _squares_are_in(size: int, black_squares: int, spans_open: bool) -> bool:
    maximum = (usual_maximums(size) or {}).get("black_squares")
    return not spans_open or (maximum is not None and black_squares >= maximum)


def next_step(found: Dict[str, Any], document: Dict[str, Any]) -> Dict[str, str]:
    """
    The next step of the construction, read off ``found``, the ``report`` on the grid, and ``document``'s theme set.

    Decision 58 (theme-assistant spec, section 4.7).
    ``step`` names it and ``text`` is the whole line the app shows. The steps are tried in the order of the table
    under ``grid-report`` in ``docs/specs/CLI_SPEC.md``, which also defines its words, and the first that applies is
    the answer. ``partner``, ``place`` and ``words`` read the required theme words only
    (``docs/superpowers/plans/2026-12-26-procedure-visible.md``, item 4; ``_theme_words``).

    Raises ``FillCheckError("INVALID_THEME")`` for a set ``theme report`` refuses.
    """
    words, required, _ = _theme_words(document, found["size"])
    long_words = _long_words(required)
    finished = [entry for entry in found["entries"] if "left" not in entry]
    on_grid = _finished_letters(found)

    def step(name: str, text: str) -> Dict[str, str]:
        return {"step": name, "text": f"Next: {text}"}

    if not words and set("".join(found["rows"])) == {"."}:
        return step("theme", "a theme. Add its entries under Theme, or start on the black squares.")

    if not pattern_in(found):
        partner_for = _wants_partner(words, long_words, found["size"])
        if partner_for is not None:
            return step("partner", f"a partner for {partner_for['normalized']}, {partner_for['length']} letters.")
        placed = sum(word["normalized"] in on_grid for word in long_words)
        if placed < len(long_words):
            return step("place", f"place the theme. {placed} of {len(long_words)} on the grid.")
        return step("squares", f"black squares. {_black_squares_in(found)}.")

    if found["short"]:
        return step("mend", f"mend the pattern. {_count(len(found['short']), 'entry', 'entries')} under three letters.")
    if not found["connected"]:
        return step("mend", "mend the pattern. The grid is not in one piece.")
    if found["refuted"]:
        return step("dead_end", f"a way out of the dead end at {_label(found['dead_entry'])}.")

    missing = [word["normalized"] for word in required if word["normalized"] not in on_grid]
    if missing:
        more = f" and {len(missing) - NAMED_WORDS} more" if len(missing) > NAMED_WORDS else ""
        named = ", ".join(missing[:NAMED_WORDS])
        return step("words", f"{_count(len(missing), 'theme word', 'theme words')} still to place: {named}{more}.")

    tightest = found["tightest"]
    if tightest is not None:
        left = _count(tightest["left"], "word", "words")
        return step("fill", f"fill. The tightest entry is {_label(tightest)}, {left} left.")

    helper = ConventionHelper()
    in_set = {helper.normalize(entry["text"])[0] for entry in set_entries(document)}
    stray = sum(not entry["in_lists"] and entry["pattern"] not in in_set for entry in finished)
    listed = f" {_count(stray, 'word is', 'words are')} in none of your lists." if stray else ""
    return step("review", f"review the full grid.{listed}")


# The steps of the construction, in their order, with their titles.
STEP_TITLES = {
    "theme": "Enter the theme",
    "place": "Place the theme",
    "squares": "Place the black squares",
    "fill": "Fill the grid",
    "review": "Review the full grid",
}
# The title of ``place`` when an entry of the set is marked ``must``.
PLACE_MARKED_TITLE = "Place the theme entries that must go in"

# Which of them each step of ``next_step`` belongs to; ``dead_end`` belongs to one of two (``construction_steps``).
_STEP_OF = {
    "theme": "theme",
    "partner": "place",
    "place": "place",
    "words": "place",
    "squares": "squares",
    "mend": "squares",
    "fill": "fill",
    "review": "review",
}


def construction_steps(found: Dict[str, Any], document: Dict[str, Any], next_name: str) -> Dict[str, Any]:
    """
    The step of the construction the grid is at, the one after it, and how much of the pool is on the grid.

    ``docs/superpowers/plans/2026-12-26-procedure-visible.md``, items 5 and 6. ``next_name`` is the ``step`` that
    ``next_step`` gives for the same ``found`` and ``document``; ``current`` follows from it and is not judged a
    second time. ``dead_end`` is ``fill`` once a finished entry is not a theme entry, and ``squares`` before.
    ``following`` is ``None`` after ``review``; after ``words``, the black squares being in, it is ``fill``, or
    ``review`` when no square is empty.
    The ``progress`` of ``place`` counts the words the line counts: those of ``_long_words`` at ``partner`` and
    ``place``, every required word at ``words``.
    ``pool`` counts the theme words that are not required, ``None`` when there is none.
    """
    words, required, marked = _theme_words(document, found["size"])
    on_grid = _finished_letters(found)

    def placed(some: List[Dict[str, Any]]) -> int:
        return sum(word["normalized"] in on_grid for word in some)

    def titled(name: str) -> Dict[str, str]:
        return {"step": name, "title": PLACE_MARKED_TITLE if name == "place" and marked else STEP_TITLES[name]}

    if next_name == "dead_end":
        begun = any("left" not in entry and not entry["theme"] for entry in found["entries"])
        current = "fill" if begun else "squares"
    else:
        current = _STEP_OF[next_name]

    order = list(STEP_TITLES)
    empty = "".join(found["rows"]).count(".")
    if next_name == "words":
        following = "fill" if empty else "review"
    else:
        following = None if current == order[-1] else order[order.index(current) + 1]

    progress = None
    if current == "place":
        counted = required if next_name == "words" else _long_words(required)
        progress = f"{placed(counted)} of {len(counted)} on the grid"
    elif current == "squares":
        progress = _black_squares_in(found)
    elif current == "fill":
        progress = f"{_count(empty, 'square', 'squares')} left"

    pool = [word for word in words if word not in required]
    return {
        "current": {**titled(current), "progress": progress},
        "following": None if following is None else titled(following),
        "pool": {"on_grid": placed(pool), "total": len(pool)} if pool else None,
    }


def state(found: Dict[str, Any], document: Dict[str, Any]) -> Dict[str, Any]:
    """
    The compact state of a grid: ``found``, the ``report`` on it, boiled down, with ``document``'s theme set and locks.

    It has the keys of the report that say how the grid stands, with the same values: those of ``SHARED_KEYS``. Its own keys:

    - ``limits``: the maximums of ``usual_limits`` as numbers, under the keys of ``counts`` (``usual_maximums``), a
      limit the size does not have being ``None``; ``None`` for a size with no set.

    - ``tightest``: the open entries with the fewest words left, at most ``TIGHTEST_COUNT``, fewest first and
      in reading order among equals (the order of ``tightest_of`` in ``fill_check``); empty when the grid is
      refuted, which leaves no entry a count (``left`` is ``None``). Each has ``number``, ``direction``, ``row``,
      ``col``, ``length`` and ``left``.
    - ``theme``: ``on_grid`` has a row for each finished entry whose letters are those of an entry of the set that
      is not set aside (the match ``theme_forms`` makes), with the entry's ``text`` as the set holds it and
      ``locked``, whether every square of it is locked; ``off_grid`` the other entries of the set, with
      ``text`` and ``length`` (its letters); ``aside`` the entries that are set aside, on the grid or not. A
      second entry of the set with the same letters as an earlier one that is not set aside has no row.
    - ``off_list``: the finished entries that are in no list and are not a theme word (a word set aside is not
      one), each with ``number``, ``direction``, ``row``, ``col`` and ``length``.
    - ``next``: the next step of the construction (``next_step``).
    - ``steps``: the step of the construction that ``next`` belongs to, the one after it and the pool
      (``construction_steps``).
    - ``pattern_in``: whether the black squares are in (``pattern_in``).

    Raises ``FillCheckError`` as ``locked_cells`` and ``theme_forms`` do.
    """
    helper = ConventionHelper()
    locked = locked_cells(document)

    def reading_order(entry: Dict[str, Any]) -> Tuple[int, int, bool]:
        return entry["row"], entry["col"], entry["direction"] != "across"

    def place(entry: Dict[str, Any]) -> Dict[str, Any]:
        return {key: entry[key] for key in ("number", "direction", "row", "col", "length")}

    def squares(entry: Dict[str, Any]) -> List[Cell]:
        step_row, step_col = (0, 1) if entry["direction"] == "across" else (1, 0)
        return [(entry["row"] + step_row * i, entry["col"] + step_col * i) for i in range(entry["length"])]

    entries = sorted(found["entries"], key=reading_order)
    open_entries = [entry for entry in entries if entry.get("left") is not None]
    finished = [entry for entry in entries if "left" not in entry]
    by_letters: Dict[str, List[Dict[str, Any]]] = {}
    for entry in finished:
        by_letters.setdefault(entry["pattern"], []).append(entry)

    # ``sorted`` is stable, and ``entries`` are in reading order: equal counts stay in it.
    tightest = sorted(open_entries, key=lambda entry: entry["left"])[:TIGHTEST_COUNT]

    on_grid: List[Dict[str, Any]] = []
    off_grid: List[Dict[str, str]] = []
    aside: List[Dict[str, Any]] = []
    seen: Set[str] = set()
    for element in set_entries(document):
        letters = helper.normalize(element["text"])[0]
        named = {"text": element["text"], "length": len(letters)}
        if element.get("aside") is True:
            aside.append(named)
        elif letters not in seen:
            seen.add(letters)
            holders = by_letters.get(letters, [])
            if not holders:
                off_grid.append(named)
            for entry in holders:
                on_grid.append(
                    {"text": element["text"], **place(entry), "locked": all(square in locked for square in squares(entry))}
                )

    line = next_step(found, document)

    return {
        **{key: found[key] for key in SHARED_KEYS},
        "limits": usual_maximums(found["size"]),
        "tightest": [{**place(entry), "left": entry["left"]} for entry in tightest],
        "theme": {"on_grid": on_grid, "off_grid": off_grid, "aside": aside},
        "off_list": [place(entry) for entry in finished if not entry["in_lists"] and not entry["theme"]],
        "next": line,
        "steps": construction_steps(found, document, line["step"]),
        "pattern_in": pattern_in(found),
    }
