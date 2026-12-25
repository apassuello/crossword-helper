"""
The list behind ``crossword theme fit``: the entries of the theme set that are not on the grid, each with
the places it could go; or, with ``--word``, one word of the caller's with its places.

Plan page of 2026-12-20, "the theme words still in the set find a place during the fill", with two changes
of 2026-12-21: a place the proof refutes is flagged and listed last, and every crossing entry gets its own
figures. A place is a whole entry of the grid as it stands, open, of the word's length, whose letters
already there agree with the word: no black square is added or moved, and nothing is cleared.

Each place is tried by writing the word in and running the proof on that grid (``placement``,
``src.domain.ranking``). The figures are not ``rank-words``' room: that one reads the grid as it stands and
is wrong for a word no list holds, which a theme entry often is.

Plan page of 2026-12-25, "the places that work for one word": for one word the corners are searched too
(``corner_states``), of the grid as it stands and of the grid with the word written in each place that
holds, since a place with no dead end can still leave a corner without a fill.
"""

import time
from typing import Any, Callable, Dict, List, Optional, Sequence

from ..domain.fillability import check_fill
from ..domain.letter_bitset import LetterBitsetIndex
from ..domain.propagator import MinScore
from ..domain.ranking import Placement, crossing_ids, placement
from ..domain.slot_model import Slot, SlotModel, fixed_from_grid, pattern
from .area_search import corner_states
from .conventions import ConventionHelper
from .fill_check import FillCheckError, entry_json
from .grid import Grid
from .theme_place import is_placeable
from .theme_report import INVALID_THEME_CODE, MIN_ENTRY_LENGTH, ThemeReportError, build_report

# About 45 ms a trial on a 15x15 with real lists (2026-12-21), so some 170 trials.
BUDGET_SECONDS = 8.0

# Plan page of 2026-12-25, "the places that work for one word": the places of a word start their corner search
# within this long of the first one's start.
CORNERS_BUDGET_SECONDS = 10.0

# Decision 10 (milestone-1 spec, section 4): the statuses of an entry that can go on the grid.
_LISTED = ("orphan", "paired", "centre")

_ORDER = {False: 0, None: 1, True: 2}


def fit(
    document: Dict[str, Any],
    grid: Grid,
    index: LetterBitsetIndex,
    *,
    word: Optional[str] = None,
    min_score: MinScore = 0,
    budget_seconds: float = BUDGET_SECONDS,
    corners_budget_seconds: float = CORNERS_BUDGET_SECONDS,
    clock: Callable[[], float] = time.monotonic,
) -> Dict[str, Any]:
    """
    The list for ``document``'s theme set on ``grid`` against ``index``, or for ``word``, as the object the
    command prints.

    An entry counts when ``theme report`` gives it the status ``orphan``, ``paired`` or ``centre``: one that
    is set aside, repeated, under three letters or longer than the grid is neither listed nor counted.
    ``on_grid`` has the entries a whole entry of the grid reads, marked or not, each with where;
    ``counts`` is how many those are (``words``), out of how many that count (``of``), and the squares
    they cover (``squares``, a shared square once). ``entries`` has the others, in the set's order, each
    with its ``places``.

    A place has ``dead_end``: ``True`` when the proof refutes the grid with the word written in, ``False``
    when it finds no dead end, which is no promise that the grid fills, and ``None`` when it was not tried.
    ``crossings`` has every crossing entry that was open before the word, with ``count``, the words it would
    still have, and ``room`` is the lowest ``count``. An entry the word finishes has ``finished`` true and
    counts 1 when its letters are a word of the lists and 0 when they are not; the proof does not flag
    that, the 0 says it. ``edge_to_edge`` is ``count_edge_to_edge`` with the word written in: above 0, a dead end and the
    figures say little of the place, since few words are as long as the grid is wide.

    With ``min_score`` above 0, ``dead_end``, ``count`` and ``room`` are about the words of that score or
    more, and each place is tried a second time with words of any score: ``dead_end_any`` and each
    crossing's ``count_any``. At 0 they repeat ``dead_end`` and ``count``. A finished entry that reads a
    word of the lists under ``min_score`` counts 0 and has ``count_any`` 1, which tells it from letters in
    no list. ``min_score`` may be a function of the entry's length, as ``score_floor`` gives for the
    short-entry cut-off; the any-score figures are then tried as for a minimum above 0. A proof that refutes
    gives no figures: ``count`` or ``count_any`` is then ``None``, and ``crossings`` is empty when neither
    proof gave any.

    Places are ordered: those with no dead end first, the most ``room`` first; then those not tried; the
    dead ends last. Nothing is left out. With ``word``, those with a corner that has no fill come between
    those not tried and the dead ends.

    With ``word`` (plan page of 2026-12-25, "the places that work for one word") the list is of that word
    alone, in the grid form an entry of a theme set has, and ``document``'s theme set is not read: ``entries``
    or ``on_grid`` has it, with ``index`` 0, and ``counts`` counts it alone. The answer then has ``pattern_in``,
    whether the black squares of the grid as it stands are in (``grid_pattern_in``); ``corners``, what
    ``corner_states`` gives for that grid, or ``None`` when ``refuted`` or not ``pattern_in``; and
    ``corners_timed_out``. Each place has ``corners`` too: those of the grid with the word written in, or
    ``None`` when it was not searched. A place is searched when ``pattern_in`` and its ``dead_end`` is
    ``False``, in the order the places have before any corner is known, until ``corners_budget_seconds`` have
    passed since the first search of a place began; one that has begun is finished.
    ``corners_timed_out`` is true when a place was left out for that time alone.

    ``clock`` is read once at the start and once before each trial, and with ``word`` once before each corner
    search of a place. When ``budget_seconds`` have passed
    the trials stop and ``timed_out`` is true. Every place is tried at ``min_score`` before any is tried
    at any score, and that second round goes through each entry's places best first.

    ``refuted`` and ``dead_entry`` are ``check-fill``'s answer on the grid as it stands, before any word, with
    the words of ``min_score`` or more, and ``refuted_any`` the same with words of any score. On a refuted grid
    nearly every place is a dead end for that one reason; a place can still hold there, when the word
    finishes the entry the proof ran out of words for.

    Raises ``FillCheckError("INVALID_THEME")`` for a set ``theme report`` refuses, when there is no ``word``,
    and ``FillCheckError("INVALID_WORD")`` for a ``word`` whose grid form is under three letters, or else longer
    than the grid is wide, or else holds a character outside A to Z (``is_placeable``: ``theme place`` would
    refuse it, though a theme set may hold such an entry).
    """
    model = SlotModel.from_grid(grid)
    fixed = fixed_from_grid(grid)
    patterns = [pattern(model, slot.id, fixed) for slot in model.slots]
    full = {letters: slot for slot, letters in reversed(list(zip(model.slots, patterns))) if "?" not in letters}

    on_grid: List[Dict[str, Any]] = []
    entries: List[Dict[str, Any]] = []
    covered = set()
    trials: List[Dict[str, Any]] = []
    wanted = listed_entries(document, grid.size) if word is None else [_word_entry(word, grid.size)]
    for entry in wanted:
        named = {key: entry[key] for key in ("index", "text", "normalized", "length")}
        form = entry["normalized"]
        if form in full:
            slot = full[form]
            covered.update(slot.cells)
            on_grid.append({**named, "row": int(slot.row), "col": int(slot.col), "direction": slot.direction})
            continue
        places = [
            {"slot": slot.id, "form": form, "at": None, "any": None}
            for slot, letters in zip(model.slots, patterns)
            # A full entry that agrees with the word reads it, and that case is on_grid above.
            if slot.length == len(form) and all(have in ("?", want) for have, want in zip(letters, form))
        ]
        trials.extend(places)
        entries.append({**named, "places": places})

    every_word = min_score == 0  # a function is never 0: score_floor gives one only for a minimum above 0
    as_it_stands = check_fill(model, index, fixed, min_score=min_score)
    refuted_any = as_it_stands.refuted if every_word else check_fill(model, index, fixed, min_score=0).refuted
    dead_entry = None if as_it_stands.first_emptied is None else entry_json(model, as_it_stands.first_emptied, fixed)

    start = clock()
    timed_out = False

    def tried(place: Dict[str, Any], score: MinScore) -> Optional[Placement]:
        nonlocal timed_out
        if timed_out or clock() - start >= budget_seconds:
            timed_out = True
            return None
        return placement(model, index, fixed, place["slot"], place["form"], min_score=score)

    for place in trials:
        place["at"] = tried(place, min_score)
    if every_word:
        for place in trials:
            place["any"] = place["at"]
    for entry in entries:
        entry["places"].sort(key=lambda place: _rank(model, place))
        if not every_word:
            for place in entry["places"]:
                place["any"] = tried(place, 0)

    for_word: Dict[str, Any] = {}
    if word is not None:
        # Imported here: grid_report imports this module.
        from .grid_report import grid_pattern_in

        pattern_in = grid_pattern_in(grid)
        searched = pattern_in and not as_it_stands.refuted
        corners = corner_states(grid, index, min_score=min_score) if searched else None
        timed_out_on_corners = False
        # One entry at most: the word, and none when it is on the grid.
        for entry in entries:
            for place in entry["places"]:
                place["corners"] = None
            if pattern_in:
                timed_out_on_corners = _search_corners(
                    grid, index, model, entry["places"], min_score, corners_budget_seconds, clock
                )
            entry["places"].sort(key=_tier)  # stable: within a tier the order above stays
        for_word = {"pattern_in": pattern_in, "corners": corners, "corners_timed_out": timed_out_on_corners}

    for entry in entries:
        entry["places"] = [_place_json(model, fixed, place) for place in entry["places"]]

    return {
        "success": True,
        "refuted": as_it_stands.refuted,
        "refuted_any": refuted_any,
        "dead_entry": dead_entry,
        "on_grid": on_grid,
        "counts": {"words": len(on_grid), "of": len(on_grid) + len(entries), "squares": len(covered)},
        "entries": entries,
        "timed_out": timed_out,
        **for_word,
    }


def _word_entry(word: str, size: int) -> Dict[str, Any]:
    """``word`` as the one entry of the list, or ``FillCheckError("INVALID_WORD")``."""
    form = ConventionHelper().normalize(word)[0]  # the grid form theme report gives an entry
    if len(form) < MIN_ENTRY_LENGTH:
        raise FillCheckError("INVALID_WORD", "The word needs three letters or more")
    if len(form) > size:
        raise FillCheckError("INVALID_WORD", "The word is longer than the grid is wide")
    if not is_placeable(form):
        raise FillCheckError("INVALID_WORD", "The word can only have the letters A to Z")
    return {"index": 0, "text": word, "normalized": form, "length": len(form)}


def _search_corners(
    grid: Grid,
    index: LetterBitsetIndex,
    model: SlotModel,
    places: List[Dict[str, Any]],
    min_score: MinScore,
    budget_seconds: float,
    clock: Callable[[], float],
) -> bool:
    """
    Set ``corners`` on each of ``places`` with no dead end, in their order, until ``budget_seconds`` have
    passed since the first of these searches began. True when a place was left out for that.
    """
    started = None
    for place in places:
        if place["at"] is None or place["at"].dead_end:
            continue
        now = clock()
        if started is None:
            started = now
        elif now - started >= budget_seconds:
            return True
        written = _written(grid, model.slots[place["slot"]], place["form"])
        place["corners"] = corner_states(written, index, min_score=min_score)
    return False


def _written(grid: Grid, slot: Slot, word: str) -> Grid:
    """A copy of ``grid`` with ``word`` in ``slot``."""
    written = grid.clone()
    for cell, letter in zip(slot.cells, word):
        written.set_letter(*divmod(cell, grid.size), letter)
    return written


def _tier(place: Dict[str, Any]) -> int:
    """
    The order of a word's places (plan page of 2026-12-25, "the places that work for one word"): no dead end
    and no corner without a fill; not tried; a corner without a fill; a dead end.
    """
    found = place["at"]
    if found is None:
        return 1
    if found.dead_end:
        return 3
    return 2 if any(corner["state"] == "no_fill" for corner in place["corners"] or ()) else 0


def listed_entries(document: Dict[str, Any], size: int) -> List[Dict[str, Any]]:
    """
    The entries of ``document``'s theme set that can go on the grid, as ``theme report`` gives them for a grid
    of side ``size``, in the set's order: one set aside, repeated, under three letters or longer than the grid
    is left out. ``size`` is the grid reader's, which a file without ``"size"`` still has.

    Raises ``FillCheckError("INVALID_THEME")`` for a set ``theme report`` refuses.
    """
    try:
        report = build_report({"size": size, **({"theme": document["theme"]} if "theme" in document else {})})
    except ThemeReportError as e:
        raise FillCheckError(INVALID_THEME_CODE, str(e)) from None
    return [entry for entry in report["entries"] if entry["status"] in _LISTED]


def count_edge_to_edge(model: SlotModel, slot_id: int, fixed: Sequence[Any]) -> int:
    """
    How many of the entries that cross ``slot_id`` are open and run from edge to edge.

    ``fixed`` has a truth value for each cell of the grid: whether a letter stands there.
    """
    crossing = [model.slots[other] for other in crossing_ids(model, slot_id)]
    return sum(slot.length == model.size and not all(fixed[cell] for cell in slot.cells) for slot in crossing)


def _room(found: Optional[Placement]) -> Optional[int]:
    if found is None or found.dead_end:
        return None
    return min((count for _, count in found.crossings), default=None)


def _rank(model: SlotModel, place: Dict[str, Any]) -> tuple:
    found = place["at"]
    slot = model.slots[place["slot"]]
    flag = None if found is None else found.dead_end
    return (_ORDER[flag], -(_room(found) or 0), slot.row, slot.col, slot.direction != "across")


def _place_json(model: SlotModel, fixed: tuple, place: Dict[str, Any]) -> Dict[str, Any]:
    at, any_score = place["at"], place["any"]
    slot = model.slots[place["slot"]]
    written = set(slot.cells)
    after = [bool(letter) or cell in written for cell, letter in enumerate(fixed)]
    counts = {} if at is None or at.dead_end else dict(at.crossings)
    counts_any = {} if any_score is None or any_score.dead_end else dict(any_score.crossings)
    crossings = []
    for other in counts or counts_any:
        crossing = model.slots[other]
        crossings.append(
            {
                "row": int(crossing.row),
                "col": int(crossing.col),
                "direction": crossing.direction,
                "count": counts.get(other),
                "count_any": counts_any.get(other),
                "finished": all(after[cell] for cell in crossing.cells),
            }
        )
    return {
        "row": int(slot.row),
        "col": int(slot.col),
        "direction": slot.direction,
        "dead_end": None if at is None else at.dead_end,
        "dead_end_any": None if any_score is None else any_score.dead_end,
        "room": _room(at),
        "crossings": crossings,
        "edge_to_edge": count_edge_to_edge(model, place["slot"], after),
        **({"corners": place["corners"]} if "corners" in place else {}),
    }
