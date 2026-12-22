"""
The live fill check behind ``crossword check-fill``: can the grid, as it stands, still be filled?

Milestone 2 core plan (``docs/superpowers/plans/2026-12-17-milestone-2-core.md``). The answer comes
from ``check_fill`` (``src.domain.fillability``): a proof that no fill exists, never one that a fill
does. ``min_score`` counts only the words of that score or more; 0, the default and the floor ``preflight``
uses, is every word. A word already in the grid counts whatever its score (decision 19). Plan page of
2026-12-21, part 1: the default stays 0 because a minimum means something else in each list, and the
constructor turns it on. ``score_floor`` adds the short-entry cut-off: entries of that many letters or fewer
count every word whatever the minimum.

Every letter in the grid counts, typed or autofilled, locked or not: the check is about the grid as it
stands. That differs from ``preflight``, which clears the unlocked letters first because a fill run may
replace them.
"""

import json
from typing import Any, Dict, List, Optional, Sequence, Tuple

from ..domain.fillability import check_fill, free_squares, square_letters, take_back, went_dead_at
from ..domain.letter_bitset import LetterBitsetIndex
from ..domain.propagator import MinScore
from ..domain.slot_model import SlotModel, fixed_from_grid, pattern
from .grid import Grid
from .stranding import Cell, short_runs
from .validator import GridValidator


class FillCheckError(Exception):
    """A refusal of a command that reads a grid and word lists: ``code`` is ``INVALID_GRID``, ``INVALID_WORDLIST``,
    ``NO_WORDLIST`` or one of the command's own, named in its help."""

    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code


def read_grid(grid_file: str) -> Grid:
    """The grid ``grid_file`` holds, or ``FillCheckError("INVALID_GRID")``: ``grid_of`` the file's document."""
    return grid_of(read_document(grid_file))


def read_document(grid_file: str) -> Dict[str, Any]:
    """The JSON object ``grid_file`` holds, or ``FillCheckError("INVALID_GRID")``."""
    try:
        with open(grid_file, "r", encoding="utf-8") as f:
            data = json.load(f)
    except OSError as e:
        raise FillCheckError("INVALID_GRID", f"Cannot read {grid_file}: {e.strerror or e}") from None
    except RecursionError:
        raise FillCheckError("INVALID_GRID", "Invalid JSON: arrays or objects are nested too deeply") from None
    except ValueError as e:  # json.JSONDecodeError, UnicodeDecodeError, an over-long integer
        raise FillCheckError("INVALID_GRID", f"Invalid JSON: {e}") from None
    if not isinstance(data, dict):
        raise FillCheckError("INVALID_GRID", f"Grid file must contain a JSON object, got {type(data).__name__}")
    return data


def grid_of(data: Dict[str, Any]) -> Grid:
    """
    The grid of a document, of any size ``Grid`` accepts, or ``FillCheckError("INVALID_GRID")``.

    The editor checks the grid it has, whatever its size, so the standard-size rule is off, as it is for
    ``analyze``. Only ``size`` and ``grid`` are read: the document's other keys (its locks among them) say
    nothing about what can still be filled, and are not handed to ``Grid.from_dict`` to judge.
    """
    try:
        return Grid.from_dict({key: data[key] for key in ("size", "grid") if key in data}, strict_size=False)
    except ValueError as e:
        raise FillCheckError("INVALID_GRID", str(e)) from None


def score_floor(min_score: int, any_score_up_to: int = 0) -> MinScore:
    """
    The score policy of the live checks: ``min_score`` for every entry, except that an entry of
    ``any_score_up_to`` letters or fewer counts every word. Either at 0 is the plain ``min_score``, an int.

    Words of three and four letters score low on the big lists, so a flat minimum leaves their entries
    no word at all (plan page of 2026-12-21, the short-entry cut-off).
    """
    if min_score == 0 or any_score_up_to == 0:
        return min_score
    return lambda length: 0 if length <= any_score_up_to else min_score


Written = List[Tuple[int, int, str]]


def read_written(text: str, grid: Grid) -> Written:
    """
    The squares ``--written`` names, or ``FillCheckError("INVALID_SQUARE")``: a JSON list of ``[row, col, before]``,
    ``before`` the letter the square held, or ``""``. A square outside ``grid`` or a black one is refused.
    """
    try:
        written = json.loads(text)
    except (ValueError, RecursionError):
        written = None
    if not isinstance(written, list) or not all(
        isinstance(square, list)
        and [type(value) for value in square] == [int, int, str]
        and (square[2] == "" or (len(square[2]) == 1 and square[2].isascii() and square[2].isalpha()))
        for square in written
    ):
        message = '--written must be a JSON list of [row, col, letter before], such as \'[[0, 4, ""], [0, 5, "Q"]]\''
        raise FillCheckError("INVALID_SQUARE", message)
    for row, col, _ in written:
        if not (0 <= row < grid.size and 0 <= col < grid.size):
            raise FillCheckError("INVALID_SQUARE", f"Square ({row}, {col}) is outside the {grid.size}x{grid.size} grid")
        if grid.is_black(row, col):
            raise FillCheckError("INVALID_SQUARE", f"Square ({row}, {col}) is black and holds no letter")
    return [(row, col, before.upper()) for row, col, before in written]


def read_empty_square(text: str, grid: Grid) -> Cell:
    """The square ``--letters-at`` names, or ``FillCheckError("INVALID_SQUARE")``: a JSON ``[row, col]`` that is an
    empty square of ``grid``."""
    try:
        square = json.loads(text)
    except (ValueError, RecursionError):
        square = None
    if not isinstance(square, list) or [type(value) for value in square] != [int, int]:
        raise FillCheckError("INVALID_SQUARE", '--letters-at must be a JSON [row, col], such as "[2, 11]"')
    row, col = square
    if not (0 <= row < grid.size and 0 <= col < grid.size):
        raise FillCheckError("INVALID_SQUARE", f"Square ({row}, {col}) is outside the {grid.size}x{grid.size} grid")
    if not grid.is_empty(row, col):
        raise FillCheckError("INVALID_SQUARE", f"Square ({row}, {col}) is black or holds a letter")
    return row, col


def squares_to_try(grid: Grid, entry: Sequence[Cell]) -> List[Tuple[int, int]]:
    """
    The squares of ``entry`` a constructor could turn black, each with its mirror (180 degrees), as cell numbers.

    A square is left out when it or its mirror holds a letter, as in ``add_squares`` of ``grid_report``; when an
    entry of one or two squares would appear beside a new black square; and when the white squares would not be in
    one piece. Two squares of the entry that mirror each other are one change, and only the first is given. Those
    nearest the middle of the entry come first, because the search names three at most and one at the end of the
    entry only shortens it.
    """
    last = grid.size - 1
    middle_first = sorted(range(len(entry)), key=lambda i: (abs(2 * i - (len(entry) - 1)), i))
    trials: List[Tuple[int, int]] = []
    for row, col in (entry[i] for i in middle_first):
        mirror = (last - row, last - col)
        cells = (row * grid.size + col, mirror[0] * grid.size + mirror[1])
        if grid.has_letter(row, col) or grid.has_letter(*mirror) or cells[::-1] in trials:
            continue
        new_blacks = [square for square in ((row, col), mirror) if not grid.is_black(*square)]
        if short_runs(grid.size, new_blacks, grid.is_black):
            continue
        blacked = grid.clone()
        blacked.set_black_square(row, col)
        if GridValidator._check_connectivity(blacked):
            trials.append(cells)
    return trials


def check(
    grid: Grid,
    index: LetterBitsetIndex,
    with_take_back: bool = False,
    min_score: MinScore = 0,
    written: Optional[Written] = None,
    with_free_squares: bool = False,
    letters_at: Optional[Cell] = None,
) -> Dict[str, Any]:
    """
    The check's answer for ``grid`` against ``index``, as the object the command prints.

    ``{"success": True, "refuted": bool, "entry": ..., "counts": [...], "tightest": ...}``. ``entry``
    is ``None`` when nothing is refuted, else the first entry the proof empties
    (``FillCheck.first_emptied``): one entry, the same one for the same grid, since freeing it can
    reveal another.

    ``counts`` has one object per open entry (``entry_counts``) and ``tightest`` is the one with the
    fewest words left (``tightest_of``), ``None`` when there is none. A refuted grid has no counts:
    what the proof leaves in the other entries says nothing about a fill (``check_fill``).

    ``with_take_back`` adds two keys. ``take_back`` lists the placed words whose removal alone frees
    the grid (``take_back`` in ``src.domain.fillability``), each an entry like ``entry``, nearest the
    dead entry first and three at most. ``take_back_timed_out`` is true when the search stopped on
    its clock before every placed word was tried, so the list may be short. ``take_back``'s contract
    starts at a refuted grid, and this is where that is kept: when nothing is refuted it is not
    called, and the list is empty.

    ``written`` (``read_written``) adds two keys more. ``went_dead_at`` is the square, as ``row`` and
    ``col``, whose letter turned the grid dead: ``went_dead_at`` in ``src.domain.fillability`` walks
    back through the squares given. It is ``None`` when nothing is refuted or the dead end was there
    before them. ``went_dead_timed_out`` is true when that walk stopped on its clock.

    ``with_free_squares`` adds two keys. ``free_squares`` lists the squares of ``entry``, three at most and in the
    entry's order, that leave no dead end once black with their mirror: ``squares_to_try`` says which are tried
    and ``free_squares`` in ``src.domain.fillability`` tries them. Only ``entry`` is searched, so an empty list
    says nothing about another entry or about two black squares. ``free_squares_timed_out`` is true when the
    search stopped on its clock.

    ``letters_at`` (``read_empty_square``) adds two keys. ``letters`` is a string of the letters that square can
    hold, each tried (``square_letters`` in ``src.domain.fillability``): ``""`` when none fits, ``None`` when the
    grid is refuted, which says nothing about its other squares, or when the square is in no entry.
    ``letters_timed_out`` is true when the search stopped on its clock, so that letters can be missing.

    ``min_score`` holds for the proof, the counts, the searches and the walk alike; it is a number or, as
    ``score_floor`` builds it, a function of the entry's length.
    """
    model = SlotModel.from_grid(grid)
    fixed = fixed_from_grid(grid)
    result = check_fill(model, index, fixed, min_score=min_score)
    entry = None if result.first_emptied is None else entry_json(model, result.first_emptied, fixed)
    counts = [] if result.refuted else entry_counts(model, index, result.word_masks)
    answer: Dict[str, Any] = {
        "success": True,
        "refuted": result.refuted,
        "entry": entry,
        "counts": counts,
        "tightest": tightest_of(counts),
    }
    if with_take_back:
        words: List[Dict[str, Any]] = []
        timed_out = False
        if result.first_emptied is not None:
            found = take_back(model, index, fixed, result.first_emptied, min_score=min_score)
            words = [entry_json(model, slot_id, fixed) for slot_id in found.slots]
            timed_out = bool(found.timed_out)
        answer["take_back"] = words
        answer["take_back_timed_out"] = timed_out
    if written is not None:
        square = None
        stopped = False
        if result.refuted:
            cells = [(row * model.size + col, before) for row, col, before in written]
            walk = went_dead_at(model, index, fixed, cells, min_score=min_score)
            square = None if walk.cell is None else {"row": walk.cell // model.size, "col": walk.cell % model.size}
            stopped = walk.timed_out
        answer["went_dead_at"] = square
        answer["went_dead_timed_out"] = stopped
    if with_free_squares:
        squares: List[Dict[str, int]] = []
        stopped = False
        if entry is not None:
            freed = free_squares(model, index, fixed, squares_to_try(grid, entry["cells"]), min_score=min_score)
            squares = [{"row": cell // model.size, "col": cell % model.size} for cell in sorted(freed.cells)]
            stopped = freed.timed_out
        answer["free_squares"] = squares
        answer["free_squares_timed_out"] = stopped
    if letters_at is not None:
        letters = None
        stopped = False
        if not result.refuted:
            cell = letters_at[0] * model.size + letters_at[1]
            held = square_letters(model, index, fixed, result.word_masks, cell, min_score=min_score)
            letters, stopped = held.letters, held.timed_out
        answer["letters"] = letters
        answer["letters_timed_out"] = stopped
    return answer


def entry_counts(model: SlotModel, index: LetterBitsetIndex, word_masks: tuple) -> List[Dict[str, Any]]:
    """
    For each open entry, where it starts, its direction and ``count``: the words still possible for it
    at the fixed point ``word_masks`` is (``FillCheck.word_masks``), in the model's entry order.

    A full entry has no mask and so no count. A word already in the grid is not in any mask (the
    propagator's not-equals rule), so it is not counted, as ``rank-words`` does not list it. A count
    is not a promise: every word it counts survives the crossings, and none is shown to lead to a fill.
    """
    counts: List[Dict[str, Any]] = []
    for slot, mask in zip(model.slots, word_masks):
        if mask is not None:
            counts.append(
                {
                    "row": int(slot.row),
                    "col": int(slot.col),
                    "direction": slot.direction,
                    "count": int(index.count(mask)),
                }
            )
    return counts


def tightest_of(counts: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """
    The entry of ``counts`` with the fewest words left, or ``None`` when ``counts`` is empty.

    Ties go to the entry that comes first in reading order: by the row, then the column, of its first
    cell, and Across before Down when both start there.
    """
    if not counts:
        return None
    return min(counts, key=lambda entry: (entry["count"], entry["row"], entry["col"], entry["direction"] != "across"))


def entry_json(model: SlotModel, slot_id: int, fixed: tuple) -> Dict[str, Any]:
    """
    One entry as plain JSON values: where it starts, its direction, length and pattern, and its cells
    as ``[row, col]`` pairs in reading order.

    ``SlotModel.from_blacks`` already stores plain ints; the ``int()`` calls here keep this object's
    own promise independent of that, since a NumPy integer fails only later, in ``json.dumps``.
    """
    slot = model.slots[slot_id]
    size = model.size
    cells: List[List[int]] = [[int(cell) // size, int(cell) % size] for cell in slot.cells]
    return {
        "row": int(slot.row),
        "col": int(slot.col),
        "direction": slot.direction,
        "length": int(slot.length),
        "pattern": pattern(model, slot_id, fixed),
        "cells": cells,
    }
