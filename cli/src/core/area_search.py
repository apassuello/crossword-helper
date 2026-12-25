"""
The search behind ``crossword search-area``: whole fills of the entries that run through one area of the grid.

Plan page of 2026-12-22 (the assistant fills an area). The assistant calls it, steers it with ``keep`` and
``without``, and chooses between what it finds. It uses none of the engines of ``fill``: it looks at the
area's entries and the entries they cross, nothing further out.

The search tries every word that fits, the entry with the fewest words first, sooner still when it has been
left without a word before, and after each word drops from the crossing entries what no longer fits. No cap is
put on the words tried for an entry, so running out of words is a proof: ``ended`` is then ``exhausted``, and
``fills`` holds every fill there is at this minimum, with the words kept and without those left out. With none,
the grid as it stands cannot be filled. ``timed_out`` proves nothing.

To show fills that are not near copies, it first looks for one with each word that one entry can have: the entry
asked for, or the longest. When those run out before ``count``, it goes on with the fills that differ elsewhere.
Every word of that entry has then been tried, so those found are all it can have.

Each fill goes through the live fill check (``check_fill``) at the same minimum. One the check refutes would
leave a dead end elsewhere in the grid: it is dropped, counted in ``dropped``, and the search goes on.

``ways_out`` is for an area proved to have no fill. It makes one change at a time, a word taken back, a black
square, a lower minimum, and searches the area again: a way out is a change with the fill found after it.

``corner_states`` is for ``check-fill --corners`` and ``theme fit --word``. It asks less of a corner, one fill of
its own that is not put through the check, which is settled far sooner
(docs/superpowers/plans/2026-12-25-corner-check.md).
"""

import json
import time
from collections import Counter
from typing import Any, Callable, Container, Dict, Iterable, Iterator, List, Optional, Sequence, Set, Tuple

import numpy as np

from ..domain.fillability import check_fill, own_cells
from ..domain.letter_bitset import LetterBitsetIndex
from ..domain.propagator import MinScore
from ..domain.ranking import SCORE_STEP
from ..domain.slot_model import Slot, SlotModel, fixed_from_grid, pattern
from .conventions import ConventionHelper
from .fill_area import ALTERNATIVES, Cell, open_cells
from .fill_check import FillCheckError, entry_counts, entry_json, score_floor, squares_to_try, tightest_of
from .grid import EMPTY_CELL, Grid
from .numbering import GridNumbering

SECONDS = 10.0
WAY_SECONDS = 12.0
TRIAL_SECONDS = 5.0
CORNER_SECONDS = 2.0

# The rows and columns of a corner, in a grid that has room for them.
CORNER_SIZE = 7

# What a lower minimum is tried as: the minimum less this much at a time and 0 last, and every word in entries this short.
LOWER_BY = 5
CUT_OFFS = (3, 4)

# A word to hold: the row and column its entry starts at, counted from 0, its direction and the word.
Kept = Tuple[int, int, str, str]

# An entry: the row and column it starts at, counted from 0, and its direction.
Place = Tuple[int, int, str]

# A change to try: what the answer says of it, the grid with it made, and the words that count then.
Trial = Tuple[Dict[str, Any], Grid, MinScore]

_HELPER = ConventionHelper()


def read_words_at(text: str) -> List[Kept]:
    """
    The words a JSON list of ``[row, col, direction, word]`` names; none when it is no such list or a word is blank.

    Each is in its grid form, or as given when that form is empty (``1984``), so that a refusal can name it.
    """
    found = []
    for item in _json_list(text):
        if not (
            isinstance(item, list)
            and len(item) == 4
            and all(type(n) is int for n in item[:2])
            and item[2] in ("across", "down")
            and isinstance(item[3], str)
            and item[3].strip()
        ):
            return []
        found.append((item[0], item[1], item[2], _HELPER.normalize(item[3])[0] or item[3].strip()))
    return found


def read_keep(text: str) -> List[Kept]:
    """The words ``--keep`` names, in their grid form, or ``FillCheckError("INVALID_KEEP")``."""
    found = read_words_at(text)
    if not found or not all(_HELPER.normalize(word)[0] for *_, word in found):
        raise FillCheckError(
            "INVALID_KEEP",
            '--keep must be a JSON list of [row, col, direction, word], such as "[[8, 8, \\"across\\", \\"SKEWERS\\"]]"',
        )
    return found


def read_without(text: str) -> List[str]:
    """The words ``--without`` names, in their grid form, or ``FillCheckError("INVALID_WITHOUT")``."""
    items = _json_list(text)
    words = [_HELPER.normalize(item)[0] for item in items if isinstance(item, str)]
    if not items or len(words) < len(items) or not all(words):
        raise FillCheckError("INVALID_WITHOUT", '--without must be a JSON list of words, such as "[\\"ARONI\\", \\"SELES\\"]"')
    return words


def read_differ_in(text: str) -> Place:
    """The entry ``--differ-in`` names, or ``FillCheckError("INVALID_DIFFER_IN")``."""
    place = _json_list(text)
    if [type(value) for value in place] != [int, int, str] or place[2] not in ("across", "down"):
        raise FillCheckError(
            "INVALID_DIFFER_IN",
            '--differ-in must be a JSON list of a row, a column and a direction, such as "[5, 0, \\"across\\"]"',
        )
    return tuple(place)


def _json_list(text: str) -> list:
    try:
        found = json.loads(text)
    except (ValueError, RecursionError):
        return []
    return found if isinstance(found, list) else []


def search_area(
    grid: Grid,
    index: LetterBitsetIndex,
    cells: Iterable[Cell],
    *,
    min_score: MinScore = 0,
    count: int = ALTERNATIVES,
    seconds: float = SECONDS,
    keep: Sequence[Kept] = (),
    without: Sequence[str] = (),
    differ_in: Optional[Place] = None,
    clock: Callable[[], float] = time.monotonic,
) -> Dict[str, Any]:
    """
    Up to ``count`` fills of the entries through the area, as the object the command prints.

    ``cells`` is the area (``open_cells``) and ``entries`` the open entries through it, each with its ``number``
    in the grid. Each is filled to its end, so letters can land outside the area. A fill has ``words``, every
    entry its letters finish, in the area or crossing it, and ``letters``, the cells to write. Every word is in
    the lists at ``min_score`` or more, and none comes twice or is in the grid already. A word of ``keep`` is
    held as if it were in the grid: it is accepted whatever its score, in a list or not, and is among ``words``.

    The fills have different words in ``differ_in`` as long as it has another word that leads to one; those that
    differ elsewhere only come after. It is the entry asked for, or the longest of the entries still open; of several
    as long, the one with the most cells of the area, then the first in reading order, Across before Down.

    ``differ_in_words`` are the words that entry has over ``fills``, best score first, each with the first ``fill`` that
    holds it. ``differ_in_complete`` is true when every word the entry could take was tried, so that these are all of
    them, whatever stopped the search after that. Only then can ``shared_letters`` hold anything: the letters all of
    these words have in the same empty square.

    ``ended`` says why the search is over:

    - ``found``: ``count`` fills were found.
    - ``exhausted``: every word was tried, and there is no fill but those of ``fills``.
    - ``timed_out``: ``seconds`` passed. There may be other fills.
    - ``no_word``: nothing was searched, because the entries of ``no_word`` have no word to begin with.
    - ``dead_end``: nothing was searched, because the check refutes the grid already, at ``dead_entry``.
    - ``kept_dead_end``: the same, but only once the kept words are in it.

    ``tightest`` is the entry of the area with the fewest words before the search, and ``tried`` the words
    written in.

    Raises ``FillCheckError``: ``INVALID_AREA`` as ``open_cells`` does, and for an area no entry runs through;
    ``INVALID_KEEP`` for a kept word that does not fit an entry of the area, is in the grid already or is
    in ``without`` too; ``INVALID_DIFFER_IN`` for a ``differ_in`` that is no entry of the area still to fill.
    """
    started = clock()
    area = open_cells(grid, cells)
    model = SlotModel.from_grid(grid)
    before = fixed_from_grid(grid)
    inside = _cell_ids(model, area)
    entries = _entries_through(model, inside)
    if not entries:
        raise FillCheckError("INVALID_AREA", "No entry of three letters or more runs through the area")

    numbers = GridNumbering.auto_number(grid)
    fixed, kept = _with_kept(model, entries, numbers, before, keep, without)
    asked_for = None if differ_in is None else _open_entry(model, entries, fixed, differ_in)

    def named(slot_id: int, letters: tuple) -> Dict[str, Any]:
        return _numbered(model, numbers, slot_id, letters)

    answer: Dict[str, Any] = {
        "success": True,
        "cells": [list(cell) for cell in area],
        "entries": [named(slot.id, before) for slot in entries],
        "fills": [],
        "dropped": 0,
        "ended": "no_word",
        "no_word": [],
        "dead_entry": None,
        "differ_in": None,
        "differ_in_words": [],
        "differ_in_complete": False,
        "shared_letters": [],
        "tightest": None,
        "tried": 0,
    }
    stuck = _without_a_word(model, index, entries, before, fixed, kept, min_score, without)
    if stuck:
        answer["no_word"] = [named(slot_id, fixed) for slot_id in stuck]
        return answer
    check = check_fill(model, index, fixed, min_score=min_score)
    if check.first_emptied is not None:
        alone = check_fill(model, index, before, min_score=min_score) if kept else check
        if alone.first_emptied is not None:
            answer["ended"], answer["dead_entry"] = "dead_end", named(alone.first_emptied, before)
        else:
            answer["ended"], answer["dead_entry"] = "kept_dead_end", named(check.first_emptied, fixed)
        return answer

    starts = {(slot.row, slot.col, slot.direction) for slot in entries}
    counts = entry_counts(model, index, check.word_masks)
    tightest = tightest_of([c for c in counts if (c["row"], c["col"], c["direction"]) in starts])
    if tightest is not None:
        answer["tightest"] = {"number": numbers[tightest["row"], tightest["col"]], **tightest}

    still_open = [slot for slot in entries if check.word_masks[slot.id] is not None]
    differ = asked_for or min(
        still_open,
        key=lambda slot: (-slot.length, -len(inside.intersection(slot.cells)), slot.row, slot.col, slot.direction != "across"),
        default=None,
    )
    if differ is not None:
        answer["differ_in"] = named(differ.id, fixed)
    search = _Search(model, index, fixed, still_open, check.word_masks, without, differ, lambda: clock() - started >= seconds)
    seen = set()
    for words in search.fills():
        fill = tuple(sorted(words.items()))
        if fill in seen:
            continue
        seen.add(fill)
        after = list(fixed)
        for slot_id, word in words.items():
            for cell, letter in zip(model.slots[slot_id].cells, word):
                after[cell] = letter
        if check_fill(model, index, tuple(after), min_score=min_score).refuted:
            answer["dropped"] += 1
            continue
        answer["fills"].append(_fill_json(model, index, numbers, before, tuple(after)))
        if len(answer["fills"]) == count:
            break
        search.ban(words)
    answer["tried"] = search.tried
    if len(answer["fills"]) == count:
        answer["ended"] = "found"
    else:
        answer["ended"] = "timed_out" if search.timed_out else "exhausted"
    if differ is not None:
        answer["differ_in_words"] = _words_in(differ, answer["fills"])
        answer["differ_in_complete"] = search.differ_tried
        if search.differ_tried:
            answer["shared_letters"] = _shared_letters(model, differ, before, answer["differ_in_words"])
    return answer


def corner_states(
    grid: Grid,
    index: LetterBitsetIndex,
    *,
    min_score: MinScore = 0,
    seconds: float = CORNER_SECONDS,
    clock: Callable[[], float] = time.monotonic,
) -> List[Dict[str, Any]]:
    """
    For each corner of a grid the check does not refute, whether it has a fill of its own.

    One object a corner, top left, top right, bottom left, bottom right: ``corner``, its first square as ``row`` and
    ``col``, its ``size`` in rows and columns, and ``state``:

    - ``full``: no open entry runs through its empty squares.
    - ``fill``: a fill of those entries was found that leaves every entry crossing them a word. It is not put through
      the check, so it can clash with the rest.
    - ``no_fill``: every word was tried and there is none, so the grid as it stands cannot be filled.
    - ``not_settled``: ``seconds``, which each corner has to itself, passed.
    """
    model = SlotModel.from_grid(grid)
    fixed = fixed_from_grid(grid)
    word_masks = check_fill(model, index, fixed, min_score=min_score).word_masks
    size = min(CORNER_SIZE, model.size // 2)
    far = model.size - size

    def state(top: int, left: int) -> str:
        cells = [row * model.size + col for row in range(top, top + size) for col in range(left, left + size)]
        entries = _entries_through(model, {cell for cell in cells if not fixed[cell]})
        if not entries:
            return "full"
        started = clock()
        search = _Search(model, index, fixed, entries, word_masks, (), None, lambda: clock() - started >= seconds)
        if next(search.fills(), None) is not None:
            return "fill"
        return "not_settled" if search.timed_out else "no_fill"

    corners = (("top left", 0, 0), ("top right", 0, far), ("bottom left", far, 0), ("bottom right", far, far))
    return [{"corner": name, "row": row, "col": col, "size": size, "state": state(row, col)} for name, row, col in corners]


def ways_out(
    grid: Grid,
    index: LetterBitsetIndex,
    cells: Iterable[Cell],
    *,
    min_score: int = 0,
    any_score_up_to: int = 0,
    keep: Sequence[Kept] = (),
    without: Sequence[str] = (),
    theme_words: Container[str] = (),
    way_seconds: float = WAY_SECONDS,
    trial_seconds: float = TRIAL_SECONDS,
    clock: Callable[[], float] = time.monotonic,
) -> Dict[str, Any]:
    """
    What frees an area that ``search_area`` proved to have no fill, as the command's ``ways_out``.

    Each change is tried alone, by one more search of the same ``cells`` for one fill, with the same words kept and
    left out. Only one that leads to a fill is ``found``, and that ``fill`` is its proof. The parts, in the order tried:

    - ``take_back``: the word of a finished entry that crosses an open entry of the area, if it is not one of
      ``theme_words``. Its squares are emptied but for those another finished entry holds (``own_cells``).
    - ``black_squares``: a square of the area black with its mirror, as ``squares_to_try`` allows it. The kept words
      count as written in the grid there, since a black square in one would leave nothing to keep.
    - ``minimum``: the highest lower minimum that fills, 0 (every word) being the last one tried, then the lowest
      cut-off that does at the minimum asked for.
    - ``take_back_theme``: as ``take_back``, for ``theme_words``. ``None``, not tried, when either of the first two
      found a way: a theme word is the last thing to give up.

    A search is cut after ``trial_seconds`` and a part after ``way_seconds``, and ``timed_out`` is true when one was.
    A part that found nothing proves something only when it did not time out, and only of what it tried: never a word
    that does not cross the area, a square outside it, or a square whose mirror holds a letter.
    """
    cells = list(cells)
    area = open_cells(grid, cells)
    model = SlotModel.from_grid(grid)
    fixed = fixed_from_grid(grid)
    numbers = GridNumbering.auto_number(grid)
    entries = _entries_through(model, _cell_ids(model, area))
    asked_for = score_floor(min_score, any_score_up_to)

    def squares(ids: Iterable[int]) -> List[List[int]]:
        return [list(divmod(cell, model.size)) for cell in ids]

    def part(runs: Iterable[Iterable[Trial]]) -> Dict[str, Any]:
        """The trials of every run, on one clock. The first fill of a run ends that run."""
        started = clock()
        done: Dict[str, Any] = {"found": [], "tried": 0, "timed_out": False}
        for run in runs:
            for way, changed, counted in run:
                left = way_seconds - (clock() - started)
                if left <= 0:
                    return {**done, "timed_out": True}
                try:
                    answer = search_area(
                        changed,
                        index,
                        cells,
                        min_score=counted,
                        count=1,
                        seconds=min(trial_seconds, left),
                        keep=keep,
                        without=without,
                        clock=clock,
                    )
                except FillCheckError:
                    # The black square closed off a word that is kept elsewhere, and no fill has a word twice.
                    answer = {"fills": [], "ended": "exhausted"}
                done["tried"] += 1
                if answer["fills"]:
                    done["found"].append({**way, "fill": answer["fills"][0]})
                    break
                done["timed_out"] = done["timed_out"] or answer["ended"] == "timed_out"
        return done

    finished = {slot.id for slot in model.slots if "?" not in pattern(model, slot.id, fixed)}
    beside = {other for slot in entries for cell in slot.cells for other in (model.cell_across[cell], model.cell_down[cell])}
    crossing = sorted(
        (model.slots[slot_id] for slot_id in beside & finished),
        key=lambda slot: (slot.row, slot.col, slot.direction != "across"),
    )

    def taken_back(theme: bool) -> Iterator[Trial]:
        for slot in crossing:
            if (pattern(model, slot.id, fixed) in theme_words) != theme:
                continue
            cleared = squares(own_cells(model, slot, finished))
            changed = grid.clone()
            changed.restore_cells({(row, col): EMPTY_CELL for row, col in cleared})
            yield {"entry": _numbered(model, numbers, slot.id, fixed), "cleared": cleared}, changed, asked_for

    kept = _with_kept(model, entries, numbers, fixed, keep, without)[1]
    held = {cell for slot_id in kept for cell in model.slots[slot_id].cells}

    def blackened() -> Iterator[Trial]:
        for square, mirror in squares_to_try(grid, area):
            if square in held or mirror in held:
                continue
            changed = grid.clone()
            changed.set_black_square(*divmod(square, model.size))
            there = SlotModel.from_grid(changed)
            if _entries_through(there, _cell_ids(there, (cell for cell in area if not changed.is_black(*cell)))):
                yield {"squares": squares(dict.fromkeys((square, mirror)))}, changed, asked_for

    figures = [*range(min_score - LOWER_BY, 0, -LOWER_BY), 0] if min_score > 0 else []
    lower: List[Trial] = [({"min_score": score}, grid, score_floor(score, any_score_up_to)) for score in figures]
    let_off: List[Trial] = [
        ({"any_score_up_to": length}, grid, score_floor(min_score, length))
        for length in CUT_OFFS
        if min_score > 0 and length > any_score_up_to
    ]

    take_back = part([trial] for trial in taken_back(theme=False))
    black_squares = part([trial] for trial in blackened())
    minimum = part([lower, let_off])
    freed = take_back["found"] or black_squares["found"]
    return {
        "take_back": take_back,
        "black_squares": black_squares,
        "minimum": minimum,
        "take_back_theme": None if freed else part([trial] for trial in taken_back(theme=True)),
    }


def _cell_ids(model: SlotModel, cells: Iterable[Cell]) -> Set[int]:
    return {row * model.size + col for row, col in cells}


def _entries_through(model: SlotModel, inside: Set[int]) -> List[Slot]:
    return [slot for slot in model.slots if inside.intersection(slot.cells)]


def _numbered(model: SlotModel, numbers: Dict[Cell, int], slot_id: int, letters: tuple) -> Dict[str, Any]:
    entry = entry_json(model, slot_id, letters)
    return {"number": numbers[entry["row"], entry["col"]], **entry}


def _open_entry(model: SlotModel, entries: List[Slot], fixed: tuple, place: Place) -> Slot:
    for slot in entries:
        if (slot.row, slot.col, slot.direction) == place and "?" in pattern(model, slot.id, fixed):
            return slot
    raise FillCheckError("INVALID_DIFFER_IN", f"No open entry of the area starts there and runs {place[2]}")


def _words_in(slot: Slot, fills: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """The words ``slot`` has over the fills, once each, best score first and by the alphabet among equals."""
    found: Dict[str, Dict[str, Any]] = {}
    for at, fill in enumerate(fills):
        for word in fill["words"]:
            if (word["row"], word["col"], word["direction"]) == (slot.row, slot.col, slot.direction):
                found.setdefault(word["word"], {"word": word["word"], "score": word["score"], "fill": at})
    return sorted(found.values(), key=lambda word: (-word["score"], word["word"]))


def _shared_letters(model: SlotModel, slot: Slot, before: tuple, words: List[Dict[str, Any]]) -> List[list]:
    """``[row, col, letter]`` for each empty square of ``slot`` where all the words have the same letter."""
    shared = []
    for position, cell in enumerate(slot.cells):
        letters = {word["word"][position] for word in words}
        if not before[cell] and len(letters) == 1:
            shared.append([*divmod(cell, model.size), letters.pop()])
    return shared


def _with_kept(
    model: SlotModel,
    entries: List[Slot],
    numbers: Dict[Cell, int],
    before: tuple,
    keep: Sequence[Kept],
    without: Sequence[str],
) -> Tuple[tuple, Set[int]]:
    """The letters with the kept words written in, and the ids of their entries. A refusal names an entry by its
    number: its place counts from 0 here and from 1 in the app."""
    at = {(slot.row, slot.col, slot.direction): slot for slot in entries}
    fixed = list(before)
    held: Dict[int, str] = {}
    in_grid = {pattern(model, slot.id, before) for slot in model.slots}
    for row, col, direction, word in keep:
        slot = at.get((row, col, direction))
        if slot is None:
            raise FillCheckError(
                "INVALID_KEEP", f"{word} cannot be kept: no entry of the area starts there and runs {direction}"
            )
        if len(word) != slot.length or any(fixed[cell] not in ("", letter) for cell, letter in zip(slot.cells, word)):
            shown = pattern(model, slot.id, tuple(fixed))
            entry = f"{numbers[row, col]} {direction.capitalize()}"
            raise FillCheckError("INVALID_KEEP", f"{word} does not fit {shown}, the entry at {entry}")
        if word in in_grid or word in held.values():
            raise FillCheckError("INVALID_KEEP", f"{word} is in the grid already")
        if word in without:
            raise FillCheckError("INVALID_KEEP", f"{word} is both kept and left out")
        held[slot.id] = word
        for cell, letter in zip(slot.cells, word):
            fixed[cell] = letter
    return tuple(fixed), set(held)


def _without_a_word(
    model: SlotModel,
    index: LetterBitsetIndex,
    entries: List[Slot],
    before: tuple,
    fixed: tuple,
    kept: Set[int],
    min_score: MinScore,
    without: Sequence[str],
) -> List[int]:
    """
    The ids of the entries that have no word before any search: those of the area whose letters no word fits,
    and any entry the kept words finish as letters that are no word, or as a word that is there already.
    """
    ids = {slot.id for slot in entries}
    read = {slot.id: pattern(model, slot.id, fixed) for slot in model.slots}
    times = Counter(read.values())
    left_out = set(without)
    stuck = []
    for slot in model.slots:
        finished_now = "?" not in read[slot.id] and "?" in pattern(model, slot.id, before)
        if slot.id in kept or not (slot.id in ids or finished_now):
            continue
        floor = min_score(slot.length) if callable(min_score) else min_score
        words = [word for word, _ in index.words(slot.length, index.mask(read[slot.id], floor))]
        if all(word in left_out for word in words) or (finished_now and times[read[slot.id]] > 1):
            stuck.append(slot.id)
    return stuck


def _fill_json(
    model: SlotModel, index: LetterBitsetIndex, numbers: Dict[Cell, int], before: tuple, after: tuple
) -> Dict[str, Any]:
    words = []
    for slot in model.slots:
        word = pattern(model, slot.id, after)
        if "?" in word or word == pattern(model, slot.id, before):
            continue
        score = index.score_of(word)
        start = {"number": numbers[slot.row, slot.col], "row": slot.row, "col": slot.col, "direction": slot.direction}
        words.append({**start, "word": word, "score": score})
    letters = [
        {"row": cell // model.size, "col": cell % model.size, "letter": letter}
        for cell, letter in enumerate(after)
        if letter != before[cell]
    ]
    return {"words": words, "letters": letters}


def _as_int(mask: np.ndarray) -> int:
    """A word mask of the index as one whole number: bit ``i`` is the word whose id is ``i``."""
    return int.from_bytes(mask.astype("<u8").tobytes(), "little")


def _ids(words: int) -> List[int]:
    """The ids set in ``words``, lowest first."""
    raw = np.frombuffer(words.to_bytes((words.bit_length() + 7) // 8, "little"), dtype=np.uint8)
    return np.flatnonzero(np.unpackbits(raw, bitorder="little")).tolist()


def _count(words: int) -> int:
    return bin(words).count("1")  # int.bit_count needs Python 3.10


class _Search:
    """
    A depth-first search over ``entries``, with the entries that cross them kept in step.

    What an entry can still be is one whole number, a bit per word of its length; ``letters`` holds, for each
    open cell two of them share, the letters still possible there. Taking letters away at a cell takes words
    from both its entries, until nothing changes (``_settle``).
    """

    def __init__(self, model, index, fixed, entries, word_masks, without, differ, out_of_time):
        self._entries = [slot.id for slot in entries]
        self._differ = None if differ is None else differ.id
        self._out_of_time = out_of_time
        self._banned = 0
        self._failed: Dict[int, int] = {}  # how often each entry was the one left without a word
        self.tried = 0
        self.timed_out = False
        self.differ_tried = False  # whether every word of the entry the fills differ in was tried

        crossing = set(self._entries)
        for slot in entries:
            for cell in slot.cells:
                if not fixed[cell]:
                    crossing.update(other for other in (model.cell_across[cell], model.cell_down[cell]) if other != -1)
        self._length = {slot_id: model.slots[slot_id].length for slot_id in sorted(crossing)}
        self._words: Dict[int, List[Tuple[str, int]]] = {}
        self._at: Dict[int, List[Dict[str, int]]] = {}
        for length in set(self._length.values()):
            self._words[length] = index.words(length, index.mask("?" * length, 0))
            self._at[length] = [
                {
                    letter: _as_int(index.mask("?" * position + letter + "?" * (length - position - 1), 0))
                    for letter in index.alphabet
                }
                for position in range(length)
            ]
        left_out: Dict[int, int] = {}
        for word in without:
            left_out[len(word)] = left_out.get(len(word), 0) | _as_int(index.mask(word, 0))
        # A word left out is one no fill has: a crossing entry the fill does not finish may still need it.
        written = {cell for slot in entries for cell in slot.cells}
        finished = {s for s in self._length if all(fixed[cell] or cell in written for cell in model.slots[s].cells)}
        self._start = {
            slot_id: _as_int(word_masks[slot_id]) & ~(left_out.get(length, 0) if slot_id in finished else 0)
            for slot_id, length in self._length.items()
        }

        # For each entry, the open cells it shares with another: (cell, own position, the other, its position).
        self._crossings: Dict[int, List[Tuple[int, int, int, int]]] = {slot_id: [] for slot_id in self._length}
        self._letters: Dict[int, Tuple[str, ...]] = {}
        for crossed in model.crossings:
            across, down = crossed.across_id, crossed.down_id
            if across in self._length and down in self._length and not fixed[crossed.cell]:
                self._crossings[across].append((crossed.cell, crossed.across_pos, down, crossed.down_pos))
                self._crossings[down].append((crossed.cell, crossed.down_pos, across, crossed.across_pos))
                self._letters[crossed.cell] = index.alphabet

    def ban(self, fill: Dict[int, str]) -> None:
        """Take the word that ``fill`` has in the entry the fills differ in out of it, until no other word is left."""
        if self._differ is not None:
            word = fill[self._differ]
            self._banned |= 1 << next(i for i, (text, _) in enumerate(self._words[len(word)]) if text == word)

    def fills(self) -> Iterator[Dict[int, str]]:
        """
        Each fill, as the word of every entry searched, by the entry's id. A fill can come twice.

        When the search is over, every word left in the entry the fills differ in has been tried, so a fill not
        found yet has one of the words banned: the second search looks among those only, and bans nothing.
        """
        yield from self._from_the_start()
        self.differ_tried = not self.timed_out
        if self._banned:
            self._start[self._differ], self._banned, self._differ = self._banned, 0, None
            yield from self._from_the_start()

    def _from_the_start(self) -> Iterator[Dict[int, str]]:
        can_be, letters = dict(self._start), dict(self._letters)
        if self._settle(can_be, letters, set(can_be)):
            yield from self._go(can_be, letters)

    def _go(self, can_be: Dict[int, int], letters: Dict[int, Tuple[str, ...]]) -> Iterator[Dict[int, str]]:
        if self._out_of_time():
            self.timed_out = True
            return
        choices = [slot_id for slot_id in self._entries if can_be[slot_id] & (can_be[slot_id] - 1)]
        if not choices:
            yield {s: self._words[self._length[s]][can_be[s].bit_length() - 1][0] for s in self._entries}
            return
        slot_id = min(choices, key=lambda choice: _count(can_be[choice]) / (1 + self._failed.get(choice, 0)))
        for word in self._in_order(slot_id, can_be, letters):
            if self._differ is not None and not can_be[self._differ] & ~self._banned:
                return
            self.tried += 1
            now, left = {**can_be, slot_id: 1 << word}, dict(letters)
            changed = {slot_id}
            if self._banned:
                now[self._differ] &= ~self._banned
                if not now[self._differ]:
                    continue
                changed.add(self._differ)
            if self._settle(now, left, changed):
                yield from self._go(now, left)
            if self.timed_out:
                return

    def _in_order(self, slot_id: int, can_be: Dict[int, int], letters: Dict[int, Tuple[str, ...]]) -> List[int]:
        """The entry's words, by score in steps of ten."""
        words = self._words[self._length[slot_id]]
        return sorted(_ids(can_be[slot_id]), key=lambda i: (-(words[i][1] // SCORE_STEP), words[i][0]))

    def _settle(self, can_be: Dict[int, int], letters: Dict[int, Tuple[str, ...]], changed: Set[int]) -> bool:
        """Take away what no longer fits, from the ``changed`` entries on; ``False`` when an entry has no word left."""
        while changed:
            slot_id = changed.pop()
            words, length = can_be[slot_id], self._length[slot_id]
            if not words:
                return self._fail(slot_id)
            only = None if words & (words - 1) else self._words[length][words.bit_length() - 1][0]
            if only is not None:  # one word left: no other entry can be it
                for other, other_length in self._length.items():
                    if other_length == length and other != slot_id and can_be[other] & words:
                        can_be[other] &= ~words
                        changed.add(other)
            at = self._at[length]
            for cell, position, other, other_position in self._crossings[slot_id]:
                was = letters[cell]
                if only is not None:
                    now: Tuple[str, ...] = (only[position],)
                else:
                    now = tuple(letter for letter in was if words & at[position][letter])
                if len(now) == len(was):
                    continue
                letters[cell] = now
                there = self._at[self._length[other]][other_position]
                fits = 0
                for letter in now:
                    fits |= there[letter]
                if can_be[other] & ~fits:
                    can_be[other] &= fits
                    if not can_be[other]:
                        return self._fail(other)
                    changed.add(other)
        return True

    def _fail(self, slot_id: int) -> bool:
        self._failed[slot_id] = self._failed.get(slot_id, 0) + 1
        return False
