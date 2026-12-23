"""
Several words tried together at places of one copy of a grid, and what they leave: behind ``crossword theme try``.

Plan page of 2026-12-22 (the assistant's five pieces, section C). The words go in one after the other by the rules
of ``theme place``, each on the grid that holds those before it, and the proof then runs once on the grid with all
of them: a figure holds for the words together, as the one click that writes them does. If one word is refused,
all are.
"""

from typing import Any, Dict, List, Optional

from ..domain.fillability import FillCheck, check_fill
from ..domain.letter_bitset import LetterBitsetIndex
from ..domain.propagator import MinScore
from ..domain.ranking import crossing_ids, words_left
from ..domain.slot_model import SlotModel, fixed_from_grid, pattern
from .area_search import Kept, read_words_at
from .fill_check import FillCheckError, entry_json, grid_of
from .grid import Grid
from .numbering import GridNumbering
from .stranding import MIN_ENTRY_LENGTH
from .theme_fit import count_edge_to_edge
from .theme_place import apply_checked_placement, is_placeable, validate_placement


class PlacesRefused(ValueError):
    """One or more of the places cannot be used; ``refused`` has each with its reasons, for the user to read."""

    def __init__(self, refused: List[Dict[str, Any]]):
        super().__init__(
            " ".join(
                f"{place['word']} cannot go {place['direction']} from row {place['row'] + 1}, column {place['col'] + 1}: "
                f"{'; '.join(place['conflicts'])}."
                for place in refused
            )
        )
        self.refused = refused


def read_places(text: str) -> List[Kept]:
    """The places ``--places`` names, each word in its grid form, or ``FillCheckError("INVALID_PLACES")``."""
    places = read_words_at(text)
    words = [word for *_, word in places]
    if not words:
        raise FillCheckError(
            "INVALID_PLACES",
            '--places must be a JSON list of [row, col, direction, word], such as "[[2, 5, \\"down\\", \\"HAIL\\"]]"',
        )
    for word in words:
        if not is_placeable(word):
            raise FillCheckError("INVALID_PLACES", f"{word} has a character other than A to Z.")
    for word in words:
        if len(word) < MIN_ENTRY_LENGTH:
            raise FillCheckError("INVALID_PLACES", f"{word} has fewer than three letters.")
    for word in words:
        if words.count(word) > 1:
            raise FillCheckError("INVALID_PLACES", f"{word} is given twice: a word goes in once.")
    return places


def try_places(grid: Grid, index: LetterBitsetIndex, places: List[Kept], min_score: MinScore = 0) -> Dict[str, Any]:
    """
    What writing ``places`` into ``grid`` leaves, as the object the command prints. ``grid`` is left as it is.

    Each place has ``black_squares``, those its word added, and ``crossings``, the entries of the tried grid that cross
    it and had an empty square before, except the other words tried. ``count``, ``count_any`` and ``finished`` are
    those of ``theme fit``, and so is ``edge_to_edge``. While that is above 0 for any place, no figure means anything
    (``docs/out-of-scope/theme-placements-left-out-by-the-fill-proof.md``): ``dead_end`` is ``None`` and every
    ``crossings`` empty. ``before`` is the proof on ``grid`` as it stands. A ``number`` is that of the entry in the
    grid it is said of: a black square that a word adds can change it.

    Raises ``PlacesRefused``. The places after a refused one are tried without it, so that every reason is told at once.
    """
    rows = grid.to_dict()["grid"]
    refused: List[Dict[str, Any]] = []
    added: List[List[List[int]]] = []
    for row, col, direction, word in places:
        asked = {"word": word, "row": row, "col": col, "direction": direction}
        conflicts = validate_placement(rows, asked) + _in_the_grid(rows, asked)
        if conflicts:
            refused.append({**asked, "conflicts": conflicts})
        else:
            added.append(apply_checked_placement(rows, asked)[1])
    if refused:
        raise PlacesRefused(refused)

    tried = _grid(rows)
    model, fixed, numbers = SlotModel.from_grid(tried), fixed_from_grid(tried), GridNumbering.auto_number(tried)
    was_open = [not letter for letter in fixed_from_grid(grid)]
    by_place = {model.slot_key(slot.id): slot.id for slot in model.slots}
    own = [by_place[(row, col, direction)] for row, col, direction, _ in places]
    edges = [count_edge_to_edge(model, slot_id, fixed) for slot_id in own]

    at: Optional[FillCheck] = None
    any_score: Optional[FillCheck] = None
    if not any(edges):
        at = check_fill(model, index, fixed, min_score=min_score)
        any_score = at if min_score == 0 else check_fill(model, index, fixed, min_score=0)

    def entry_of(slot_id: int) -> Dict[str, Any]:
        slot = model.slots[slot_id]
        return {
            "number": numbers[(slot.row, slot.col)],
            "row": slot.row,
            "col": slot.col,
            "direction": slot.direction,
            "length": slot.length,
        }

    def left(found: Optional[FillCheck], slot_id: int, score: MinScore) -> Optional[int]:
        if found is None or found.refuted:
            return None
        return words_left(model, index, fixed, found.word_masks, slot_id, score)

    def crossings(slot_id: int) -> List[Dict[str, Any]]:
        if at is None or any_score is None or (at.refuted and any_score.refuted):
            return []
        return [
            {
                **entry_of(other),
                "count": left(at, other, min_score),
                "count_any": left(any_score, other, 0),
                "finished": all(fixed[cell] for cell in model.slots[other].cells),
            }
            for other in crossing_ids(model, slot_id)
            if other not in own and any(was_open[cell] for cell in model.slots[other].cells)
        ]

    return {
        "success": True,
        "places": [
            {
                "word": word,
                **entry_of(slot_id),
                "black_squares": squares,
                "edge_to_edge": edge,
                "crossings": crossings(slot_id),
            }
            for (*_, word), slot_id, squares, edge in zip(places, own, added, edges)
        ],
        "dead_end": None if at is None else at.refuted,
        "dead_end_any": None if any_score is None else any_score.refuted,
        "dead_entry": None if at is None else _dead_entry(tried, model, fixed, at),
        "before": _before(grid, index, min_score),
    }


def _before(grid: Grid, index: LetterBitsetIndex, min_score: MinScore) -> Dict[str, Any]:
    model, fixed = SlotModel.from_grid(grid), fixed_from_grid(grid)
    found = check_fill(model, index, fixed, min_score=min_score)
    # A grid that is no dead end at the minimum is none at any score, where more words count.
    any_score = found if min_score == 0 or not found.refuted else check_fill(model, index, fixed, min_score=0)
    return {
        "dead_end": found.refuted,
        "dead_end_any": any_score.refuted,
        "dead_entry": _dead_entry(grid, model, fixed, found),
    }


def _dead_entry(grid: Grid, model: SlotModel, fixed: tuple, found: FillCheck) -> Optional[Dict[str, Any]]:
    """The entry the words run out at, with its number in ``grid``, or ``None`` when no dead end was found."""
    if found.first_emptied is None:
        return None
    entry = entry_json(model, found.first_emptied, fixed)
    del entry["cells"]
    return {"number": GridNumbering.auto_number(grid)[(entry["row"], entry["col"])], **entry}


def _in_the_grid(rows: List[List[str]], asked: Dict[str, Any]) -> List[str]:
    """A reason for each finished entry that reads the word at another place than the one asked for."""
    grid = _grid(rows)
    model, fixed = SlotModel.from_grid(grid), fixed_from_grid(grid)
    return [
        f"{asked['word']} is in the grid already, at row {slot.row + 1}, column {slot.col + 1}, {slot.direction}"
        for slot in model.slots
        if pattern(model, slot.id, fixed) == asked["word"]
        and (slot.row, slot.col, slot.direction) != (asked["row"], asked["col"], asked["direction"])
    ]


def _grid(rows: List[List[str]]) -> Grid:
    return grid_of({"size": len(rows), "grid": rows})
