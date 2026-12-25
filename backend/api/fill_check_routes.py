"""
The editor's two questions about the grid as it stands.

``check-fill``: can it still be filled? Milestone 2 core plan
(``docs/superpowers/plans/2026-12-17-milestone-2-core.md``), asked after each edit. ``rank-words``: which
words fit this entry, best first? Milestone 3 core plan
(``docs/superpowers/plans/2026-12-17-milestone-3-core.md``), asked when an entry is selected. The CLI
decides both; this module resolves the list names, passes the grid through and hides list paths.

And one request: fill this area a few ways (``fill-area``, item B of
``docs/superpowers/plans/2026-12-18-counts-area-fill-placement.md``), as one reply or as a task whose
alternatives arrive on the progress stream one at a time.

And a third question, about an area marked on the grid: which words of this entry have a fill of the area behind
them (``search-area``, section 7 of the milestone 3 design)?
"""

import json
import logging
import subprocess
import tempfile
import threading

from flask import Blueprint, jsonify

from backend.api.errors import handle_error
from backend.api.grid_file_routes import _json_body
from backend.api.progress_routes import create_progress_tracker
from backend.api.routes import run_cli_with_progress
from backend.core.cli_adapter import AREA_FILL_TIMEOUT, FillCheckOutputError, SearchReplaced, get_adapter
from backend.core.wordlist_resolver import resolve_wordlist_paths_strict

logger = logging.getLogger(__name__)

fill_check_api = Blueprint("fill_check", __name__)

cli_adapter = get_adapter()


def _named_lists(data):
    """``(names, paths, None)`` for the body's ``wordlists`` (absent: ``["comprehensive"]``, the default
    Verify Words uses), or ``(None, None, reply)`` with the error reply."""
    names = data.get("wordlists", ["comprehensive"])
    if not isinstance(names, list) or not all(isinstance(name, str) for name in names):
        return None, None, handle_error("INVALID_REQUEST", "'wordlists' must be an array of list names", 400)
    if not names:
        message = "No wordlist selected: 'wordlists' must name at least one list (omit the field for the default)"
        return None, None, handle_error("NO_WORDLIST", message, 400)
    paths, missing = resolve_wordlist_paths_strict(names)
    if missing:
        message = f"Unknown wordlist(s): {', '.join(missing)}"
        return None, None, handle_error("UNKNOWN_WORDLIST", message, 400, details={"unknown_wordlists": missing})
    return names, paths, None


def _document(data, keys=("size", "grid")):
    """The part of the body the command reads as its grid file."""
    return {key: data[key] for key in keys if key in data}


def _reply(answer, names, paths):
    """The command's answer unchanged, or its refusal as a 400 with the command's own code."""
    if answer.get("success") is True:
        return jsonify(answer), 200
    message = _with_list_names(str(answer.get("error", "")), names, paths)
    return handle_error(str(answer.get("code", "INVALID_REQUEST")), message, 400)


def _with_list_names(message, names, paths):
    """A refusal can name a list by its path; the browser gets the name it sent."""
    for path, name in zip(paths, names):
        message = message.replace(path, name)
    return message


def _is_int(value):
    return isinstance(value, int) and not isinstance(value, bool)


def min_score_problem(data):
    """What is wrong with the body's ``min_score``, or None: absent, or a whole number from 0 to 100."""
    if "min_score" in data and not (_is_int(data["min_score"]) and 0 <= data["min_score"] <= 100):
        return "'min_score' must be a whole number from 0 to 100"
    return None


def any_score_up_to_problem(data):
    """What is wrong with the body's ``any_score_up_to``, or None: absent, or a whole number from 0 to 25."""
    if "any_score_up_to" in data and not (_is_int(data["any_score_up_to"]) and 0 <= data["any_score_up_to"] <= 25):
        return "'any_score_up_to' must be a whole number from 0 to 25"
    return None


def score_problem(data):
    """What is wrong with the body's ``min_score`` or ``any_score_up_to``, or None."""
    return min_score_problem(data) or any_score_up_to_problem(data)


def _written_problem(data):
    """What is wrong with the body's ``written``, or None: absent, or an array of ``[row, col, letter before]``.
    Whether a square can hold a letter is the command's to judge."""
    if "written" not in data:
        return None
    written = data["written"]
    if not isinstance(written, list) or not all(
        isinstance(square, list) and [type(value) for value in square] == [int, int, str] for square in written
    ):
        return "'written' must be an array of [row, col, letter before]"
    return None


def _letters_at_problem(data):
    """What is wrong with the body's ``letters_at``, or None: absent, or ``[row, col]``. Whether the square is an
    empty one is the command's to judge."""
    if "letters_at" not in data:
        return None
    square = data["letters_at"]
    if not isinstance(square, list) or [type(value) for value in square] != [int, int]:
        return "'letters_at' must be an array of a row and a column"
    return None


@fill_check_api.route("/grid/check-fill", methods=["POST"])
def check_fill():
    """POST /api/grid/check-fill - whether the grid, as it stands, can still be filled.

    Reads ``grid``, ``size``, ``wordlists`` (absent: ``["comprehensive"]``, the default Verify
    Words uses), ``take_back`` (absent: false) and ``min_score`` (absent: every word counts; a whole number
    from 0 to 100 counts the words of that score or more) and ``any_score_up_to`` (absent or 0: none; a whole
    number from 0 to 25 makes the entries of that many letters or fewer count every word) and ``written``
    (absent: not asked; the squares written since the last answer with no dead end) and ``free_squares``
    (absent: false) and ``letters_at`` (absent: not asked; an empty square as ``[row, col]``) and ``corners``
    (absent: false). 200 carries the
    command's answer unchanged:
    ``{"success": true, "refuted", "entry", "counts", "tightest"}`` (``counts``: the words left for
    each open entry; ``tightest``: the one with the fewest), and with ``take_back: true`` also ``take_back`` (the
    placed words whose removal alone would free the grid) and ``take_back_timed_out``, and with ``written``
    also ``went_dead_at`` (the square whose letter made the dead end) and ``went_dead_timed_out``, and with
    ``free_squares: true`` also ``free_squares`` (the squares of ``entry`` that would free the grid if they were
    black, each with its mirror) and ``free_squares_timed_out``, and with ``letters_at`` also ``letters`` (the
    letters that square can hold, null while the grid is refuted) and ``letters_timed_out``, and with
    ``corners: true`` also ``corners`` (whether each corner has a fill of its own, null while the grid is refuted or
    its black squares are not in). The page has one such question at a time, so a check with ``corners`` ends the one
    before it, which answers 409.
    ``refuted: false`` means no dead end was found, never that a fill exists. The grid is not
    checked here: the command judges it, and its refusal is a 400 with the command's own code.
    """
    try:
        data = _json_body()
        if isinstance(data, tuple):
            return data

        names, paths, refusal = _named_lists(data)
        if refusal:
            return refusal

        take_back = data.get("take_back", False)
        if not isinstance(take_back, bool):
            return handle_error("INVALID_REQUEST", "'take_back' must be true or false", 400)
        free_squares = data.get("free_squares", False)
        if not isinstance(free_squares, bool):
            return handle_error("INVALID_REQUEST", "'free_squares' must be true or false", 400)
        corners = data.get("corners", False)
        if not isinstance(corners, bool):
            return handle_error("INVALID_REQUEST", "'corners' must be true or false", 400)
        problem = score_problem(data) or _written_problem(data) or _letters_at_problem(data)
        if problem:
            return handle_error("INVALID_REQUEST", problem, 400)

        answer = cli_adapter.check_fill(
            _document(data),
            paths,
            take_back=take_back,
            min_score=data.get("min_score"),
            any_score_up_to=data.get("any_score_up_to"),
            written=data.get("written"),
            free_squares=free_squares,
            letters_at=data.get("letters_at"),
            corners=corners,
        )
        return _reply(answer, names, paths)

    except SearchReplaced:
        return handle_error("SEARCH_REPLACED", "A newer check of the corners replaced this one", 409)
    except FillCheckOutputError:
        return handle_error("INTERNAL_ERROR", "Fill check returned unreadable output", 500)
    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "Fill check timed out", 504)
    except Exception:
        logger.exception("Fill check failed")
        return handle_error("INTERNAL_ERROR", "Fill check failed", 500)


@fill_check_api.route("/grid/rank-words", methods=["POST"])
def rank_words():
    """POST /api/grid/rank-words - the words that fit one entry, best first, a page at a time.

    Reads ``grid``, ``size`` and ``wordlists`` as ``check-fill`` does, ``row`` and ``col`` (any cell of
    the entry, counted from 0), ``direction`` (``"across"`` or ``"down"``), ``offset`` (absent: 0; the
    ``next`` of the page before) and ``drop_blocking`` (absent: false; true also tries each word and
    leaves out those that would block the grid, for up to the four seconds of a page's trials). ``theme``, the
    theme set, goes to the command too: the set's words that fit come first, marked ``theme``. ``min_score``
    and ``any_score_up_to`` are read as ``check-fill`` reads them: only the words of that score or more are
    listed and counted, and every word counts in an entry of ``any_score_up_to`` letters or fewer. 200
    carries the command's answer unchanged. Whether an entry runs through the cell is the command's to
    judge, as is the set.
    """
    try:
        data = _json_body()
        if isinstance(data, tuple):
            return data

        names, paths, refusal = _named_lists(data)
        if refusal:
            return refusal

        row, col, offset = data.get("row"), data.get("col"), data.get("offset", 0)
        if not _is_int(row) or not _is_int(col):
            return handle_error("INVALID_REQUEST", "'row' and 'col' must be integers", 400)
        if not _is_int(offset) or offset < 0:
            return handle_error("INVALID_REQUEST", "'offset' must be an integer of 0 or more", 400)
        direction = data.get("direction")
        if direction not in ("across", "down"):
            return handle_error("INVALID_REQUEST", "'direction' must be 'across' or 'down'", 400)
        drop_blocking = data.get("drop_blocking", False)
        if not isinstance(drop_blocking, bool):
            return handle_error("INVALID_REQUEST", "'drop_blocking' must be true or false", 400)
        problem = score_problem(data)
        if problem:
            return handle_error("INVALID_REQUEST", problem, 400)

        answer = cli_adapter.rank_words(
            _document(data, ("size", "grid", "theme")),
            paths,
            row,
            col,
            direction,
            offset=offset,
            drop_blocking=drop_blocking,
            min_score=data.get("min_score"),
            any_score_up_to=data.get("any_score_up_to"),
        )
        return _reply(answer, names, paths)

    except FillCheckOutputError:
        return handle_error("INTERNAL_ERROR", "Word ranking returned unreadable output", 500)
    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "Word ranking timed out", 504)
    except Exception:
        logger.exception("Word ranking failed")
        return handle_error("INTERNAL_ERROR", "Word ranking failed", 500)


FILL_ALGORITHMS = ("regex", "trie", "beam", "repair", "hybrid")


# The most fills, so the most words of one entry, that a search of a marked area looks for.
AREA_WORDS = 40


CELLS_WANTED = "'cells' must be a list of [row, col] pairs of integers"


def _is_cell_list(cells):
    return (
        isinstance(cells, list)
        and bool(cells)
        and all(isinstance(cell, list) and len(cell) == 2 and all(_is_int(n) for n in cell) for cell in cells)
    )


def _area_asked(data):
    """``((names, paths, options), None)`` for an area fill's body, ``options`` being the adapter's
    ``cells``, ``min_score`` and ``algorithm``; or ``(None, reply)`` with the error reply."""
    names, paths, refusal = _named_lists(data)
    if refusal:
        return None, refusal

    cells = data.get("cells")
    if not _is_cell_list(cells):
        return None, handle_error("INVALID_REQUEST", CELLS_WANTED, 400)
    min_score = data.get("min_score")
    if "min_score" in data and not _is_int(min_score):
        return None, handle_error("INVALID_REQUEST", "'min_score' must be an integer", 400)
    algorithm = data.get("algorithm")
    if "algorithm" in data and algorithm not in FILL_ALGORITHMS:
        message = f"'algorithm' must be one of {', '.join(FILL_ALGORITHMS)}"
        return None, handle_error("INVALID_REQUEST", message, 400)

    return (names, paths, {"cells": cells, "min_score": min_score, "algorithm": algorithm}), None


@fill_check_api.route("/grid/fill-area", methods=["POST"])
def fill_area():
    """POST /api/grid/fill-area - one area of the grid filled a few ways, to choose from.

    Reads ``grid``, ``size`` and ``wordlists`` as ``check-fill`` does, ``cells`` (the area, as
    ``[row, col]`` pairs counted from 0) and, when given, the Autofill panel's ``min_score`` and
    ``algorithm``. 200 carries the command's answer unchanged. Which cells lie in the grid, and
    every letter in it being held, are the command's to judge and to do.
    """
    try:
        data = _json_body()
        if isinstance(data, tuple):
            return data

        asked, refusal = _area_asked(data)
        if refusal:
            return refusal
        names, paths, options = asked

        return _reply(cli_adapter.fill_area(_document(data), paths, **options), names, paths)

    except FillCheckOutputError:
        return handle_error("INTERNAL_ERROR", "Area fill returned unreadable output", 500)
    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "Area fill timed out", 504)
    except Exception:
        logger.exception("Area fill failed")
        return handle_error("INTERNAL_ERROR", "Area fill failed", 500)


@fill_check_api.route("/grid/fill-area/with-progress", methods=["POST"])
def fill_area_with_progress():
    """POST /api/grid/fill-area/with-progress - the same area fill, each alternative as soon as it is found.

    The owner's ruling of 2026-12-18 15:01 (the plan page's last section): the alternatives reach the
    screen one at a time. Reads what ``fill-area`` reads and refuses the same bodies with a 400 before
    anything starts. 202 carries ``task_id``, ``progress_url`` (the stream of ``GET /api/progress/<task_id>``)
    and ``ceiling_seconds``, the longest the command may run.

    On the stream each alternative is a ``running`` event whose ``data`` is ``{"alternative": ...}``; the
    last event is ``complete`` with the command's answer as ``data``, or ``error`` with the command's own
    sentence as ``message`` when it refuses (a list named as the browser named it). The stream's
    ``progress`` figure says nothing about time left. ``POST /api/fill/cancel/<task_id>`` ends the command;
    the alternatives already sent are the browser's to keep.
    """
    try:
        data = _json_body()
        if isinstance(data, tuple):
            return data

        asked, refusal = _area_asked(data)
        if refusal:
            return refusal
        names, paths, options = asked

        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False, encoding="utf-8") as f:
            json.dump(_document(data), f)
        argv = cli_adapter.fill_area_argv(f.name, paths, **options)

        task_id = create_progress_tracker()
        threading.Thread(
            target=run_cli_with_progress,
            args=(task_id, argv, AREA_FILL_TIMEOUT, [f.name]),
            kwargs={"reword": lambda message: _with_list_names(message, names, paths)},
            daemon=True,
        ).start()
        reply = {"task_id": task_id, "progress_url": f"/api/progress/{task_id}", "ceiling_seconds": AREA_FILL_TIMEOUT}
        return jsonify(reply), 202

    except Exception:
        logger.exception("Area fill could not be started")
        return handle_error("INTERNAL_ERROR", "Area fill could not be started", 500)


def _differ_in_problem(data):
    """What is wrong with the body's ``differ_in``, or None: absent, or ``[row, col, direction]``. Whether an open
    entry of the area starts there is the command's to judge."""
    if "differ_in" not in data:
        return None
    place = data["differ_in"]
    if (
        not isinstance(place, list)
        or [type(value) for value in place] != [int, int, str]
        or place[2] not in ("across", "down")
    ):
        return "'differ_in' must be an array of a row, a column and 'across' or 'down'"
    return None


@fill_check_api.route("/fill/search-area", methods=["POST"])
def search_area():
    """POST /api/fill/search-area - the words of one entry that have a fill of a marked area behind them.

    Reads ``grid``, ``size``, ``wordlists``, ``min_score`` and ``any_score_up_to`` as ``check-fill`` does, ``cells``
    (the area, as ``[row, col]`` pairs counted from 0) and ``differ_in`` (absent: the longest entry of the area; the
    entry as ``[row, col, direction]``, its first square counted from 0). It asks for ``AREA_WORDS`` fills and for no
    way out. 200 carries the command's answer unchanged: ``differ_in_words`` are the words, ``differ_in_complete`` says
    whether they are all of them, and ``shared_letters`` are the letters they have in common.

    The page has one such question at a time, so a request ends the search of the one before it, which answers 409.
    """
    try:
        data = _json_body()
        if isinstance(data, tuple):
            return data

        names, paths, refusal = _named_lists(data)
        if refusal:
            return refusal

        if not _is_cell_list(data.get("cells")):
            return handle_error("INVALID_REQUEST", CELLS_WANTED, 400)
        problem = _differ_in_problem(data) or score_problem(data)
        if problem:
            return handle_error("INVALID_REQUEST", problem, 400)

        answer = cli_adapter.search_area(
            _document(data),
            paths,
            data["cells"],
            min_score=data.get("min_score"),
            any_score_up_to=data.get("any_score_up_to"),
            differ_in=data.get("differ_in"),
            count=AREA_WORDS,
            replaces_previous=True,
        )
        return _reply(answer, names, paths)

    except SearchReplaced:
        return handle_error("SEARCH_REPLACED", "A newer area search replaced this one", 409)
    except FillCheckOutputError:
        return handle_error("INTERNAL_ERROR", "Area search returned unreadable output", 500)
    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "Area search timed out", 504)
    except Exception:
        logger.exception("Area search failed")
        return handle_error("INTERNAL_ERROR", "Area search failed", 500)


@fill_check_api.route("/grid/review", methods=["POST"])
def review():
    """POST /api/grid/review - the grid's finished entries, worst first, its repeated words and its obscure crossings.

    ``docs/specs/CLI_SPEC.md``, ``review``. Reads ``grid``, ``size``, ``theme`` (the theme set, when the
    document has one: an entry whose letters are those of an entry of the set is a theme entry, listed
    last) and ``wordlists`` (absent: ``["comprehensive"]``, as for ``check-fill``). 200 carries the
    command's answer unchanged: ``{"success": true, "open", "entries", "repeats", "obscure_crossings"}``.
    The grid and the set are the command's to judge; its refusal is a 400 with the command's own code.
    """
    try:
        data = _json_body()
        if isinstance(data, tuple):
            return data

        names, paths, refusal = _named_lists(data)
        if refusal:
            return refusal

        return _reply(cli_adapter.review(_document(data, ("size", "grid", "theme")), paths), names, paths)

    except FillCheckOutputError:
        return handle_error("INTERNAL_ERROR", "Review returned unreadable output", 500)
    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "Review timed out", 504)
    except Exception:
        logger.exception("Review failed")
        return handle_error("INTERNAL_ERROR", "Review failed", 500)
