"""
The area fill behind ``crossword fill-area``: a few fills of one part of the grid, to choose from.

Item B of the plan page (``docs/superpowers/plans/2026-12-18-counts-area-fill-placement.md``). The area is the
empty cells among those given. The entry holding the most of them starts each alternative: its best-ranked
words (``rank-words`` with the blocking ones left out; where the time for trying them ran out, also the words
not tried) are placed one at a time, a whole-grid fill is run with every letter of the grid and that word
held, and only the area's letters are kept. So each alternative comes from a complete fill that exists, and
two alternatives differ in that entry.

The fill itself is the caller's (``fill``): this module chooses the entry and the words, checks what
comes back and keeps the area's part.
"""

import json
import time
from typing import Any, Callable, Dict, Iterable, Iterator, List, Optional, Tuple

from ..domain.letter_bitset import LetterBitsetIndex
from ..domain.ranking import SCORE_STEP
from ..domain.slot_model import Slot, SlotModel
from .fill_check import FillCheckError
from .grid import Grid
from .rank_words import ranked

Cell = Tuple[int, int]

ALTERNATIVES = 3
TRIES = 6
# Ranked words read for each try allowed, before giving up on an entry whose words keep being passed over.
READ_PER_TRY = 10


def read_cells(text: str) -> List[Cell]:
    """The cells ``--cells`` names, or ``FillCheckError("INVALID_AREA")``: a JSON list of ``[row, col]`` pairs."""
    try:
        cells = json.loads(text)
    except (ValueError, RecursionError):
        cells = None
    if (
        not isinstance(cells, list)
        or not cells
        or not all(isinstance(cell, list) and len(cell) == 2 and all(type(n) is int for n in cell) for cell in cells)
    ):
        raise FillCheckError("INVALID_AREA", '--cells must be a JSON list of [row, col] pairs, such as "[[10, 0], [10, 1]]"')
    return [(row, col) for row, col in cells]


def open_cells(grid: Grid, cells: Iterable[Cell]) -> List[Cell]:
    """
    The area: the empty cells among ``cells``, once each, in reading order.

    Raises ``FillCheckError("INVALID_AREA")`` for a cell outside the grid and for an area with no empty cell.
    """
    cells = list(cells)
    for row, col in cells:
        if not (0 <= row < grid.size and 0 <= col < grid.size):
            raise FillCheckError("INVALID_AREA", f"Cell ({row}, {col}) is outside the {grid.size}x{grid.size} grid")
    area = sorted({(row, col) for row, col in cells if not grid.is_black(row, col) and grid.is_empty(row, col)})
    if not area:
        raise FillCheckError("INVALID_AREA", "The area has no empty cell")
    return area


def seed_entry(model: SlotModel, area: Iterable[Cell]) -> Optional[int]:
    """
    The id of the entry whose words start the alternatives, ``None`` when no entry runs through the area.

    It is the entry with the most cells of ``area``; of two with as many, the longer; of two as long, the
    first in reading order, Across before Down.
    """
    inside = {row * model.size + col for row, col in area}
    best: Optional[Tuple[Tuple[int, int, int, int, bool], int]] = None
    for slot in model.slots:
        held = sum(1 for cell in slot.cells if cell in inside)
        if held:
            key = (-held, -slot.length, slot.row, slot.col, slot.direction != "across")
            if best is None or key < best[0]:
                best = (key, slot.id)
    return None if best is None else best[1]


def area_fills(
    grid: Grid,
    index: LetterBitsetIndex,
    cells: Iterable[Cell],
    fill: Callable[[Grid], Optional[Grid]],
    *,
    count: int = ALTERNATIVES,
    tries: int = TRIES,
    min_score: int = 0,
    started: Optional[float] = None,
    clock: Callable[[], float] = time.perf_counter,
    on_found: Optional[Callable[[Dict[str, Any]], None]] = None,
) -> Dict[str, Any]:
    """
    Up to ``count`` fills of the area, as the object the command prints.

    ``fill`` is handed a copy of the grid with the starting word placed and every letter locked, and
    answers with the complete grid it found or ``None``. A word whose fill fails, changes a held letter
    or leaves a cell of the area empty is dropped and the next is tried, ``tries`` fills at most. Words
    scoring under ``min_score`` start nothing, and neither does a word that would show the letters of an
    alternative already kept in the entry's cells inside the area.

    ``cells`` is the area (``open_cells``) and ``entry`` the entry the words are for, ``None`` when no
    entry runs through the area. Each of ``alternatives`` has ``word``, ``letters`` (``row``, ``col``,
    ``letter`` for each cell of the area in an entry) and ``seconds``, the time on ``clock`` since
    ``started`` when it was found. ``tried`` counts the fills run. ``refuted`` is true when the grid as
    it stands is a dead end, which leaves nothing to start from.

    ``on_found`` is called with each alternative as soon as it is kept, before the next fill is run, so a
    caller can show it while the others are looked for. They are the same objects ``alternatives`` holds.

    Raises ``FillCheckError("INVALID_AREA")`` as ``open_cells`` does.
    """
    area = open_cells(grid, cells)
    if started is None:
        started = clock()
    model = SlotModel.from_grid(grid)
    alternatives: List[Dict[str, Any]] = []
    answer: Dict[str, Any] = {
        "success": True,
        "refuted": False,
        "entry": None,
        "cells": [list(cell) for cell in area],
        "alternatives": alternatives,
        "tried": 0,
    }
    slot_id = seed_entry(model, area)
    if slot_id is None or count < 1 or tries < 1:
        return answer

    slot = model.slots[slot_id]
    size = model.size

    def page(offset: int) -> Dict[str, Any]:
        # with_untried: each word gets a whole fill here, so one the ranking had no time to try still counts.
        return ranked(
            grid, index, slot.row, slot.col, slot.direction, limit=tries, offset=offset, drop_blocking=True, with_untried=True
        )

    first = page(0)
    answer["entry"], answer["refuted"] = first["entry"], first["refuted"]

    in_area = set(area)
    inside = [position for position, cell in enumerate(slot.cells) if (cell // size, cell % size) in in_area]
    in_an_entry = [
        cell
        for cell in area
        if model.cell_across[cell[0] * size + cell[1]] != -1 or model.cell_down[cell[0] * size + cell[1]] != -1
    ]
    shown = set()
    for read, word in enumerate(_ranked_words(first, page), start=1):
        text = word["word"]
        part = "".join(text[position] for position in inside)
        if word["score"] // SCORE_STEP < min_score // SCORE_STEP:
            break  # the ranked order is by score in steps of ten: no later word reaches the minimum
        if word["score"] >= min_score and part not in shown:
            answer["tried"] += 1
            seeded = _seeded(grid, slot, text)
            held = {cell: seeded.get_cell(*cell) for cell in seeded.locked_cells}
            letters = _kept(fill(seeded), held, in_an_entry)
            if letters is not None:
                shown.add(part)
                alternatives.append({"word": text, "letters": letters, "seconds": round(clock() - started, 2)})
                if on_found is not None:
                    on_found(alternatives[-1])
        if len(alternatives) == count or answer["tried"] == tries or read == READ_PER_TRY * tries:
            break
    return answer


def _ranked_words(first: Dict[str, Any], page: Callable[[int], Dict[str, Any]]) -> Iterator[Dict[str, Any]]:
    """The ranked words page after page; a page is asked for only when its first word is."""
    current = first
    while True:
        yield from current["words"]
        if current["next"] is None:
            return
        current = page(current["next"])


def _seeded(grid: Grid, slot: Slot, word: str) -> Grid:
    """A copy of ``grid`` with ``word`` in ``slot`` and every letter locked."""
    seeded = grid.clone()
    seeded.locked_cells = set()
    seeded.place_word(word, slot.row, slot.col, slot.direction)
    seeded.locked_cells = {
        (row, col)
        for row in range(seeded.size)
        for col in range(seeded.size)
        if not seeded.is_black(row, col) and not seeded.is_empty(row, col)
    }
    return seeded


def _kept(filled: Optional[Grid], held: Dict[Cell, str], area: List[Cell]) -> Optional[List[Dict[str, Any]]]:
    """The area's letters in ``filled``, or ``None`` for no fill, a held letter changed or an area cell left empty."""
    if filled is None:
        return None
    if any(filled.is_black(row, col) or filled.get_cell(row, col) != letter for (row, col), letter in held.items()):
        return None
    if any(filled.is_empty(row, col) for row, col in area):
        return None
    return [{"row": row, "col": col, "letter": filled.get_cell(row, col)} for row, col in area]
