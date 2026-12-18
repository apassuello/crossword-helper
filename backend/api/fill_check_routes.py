"""
The editor's two questions about the grid as it stands.

``check-fill``: can it still be filled? Milestone 2 core plan
(``docs/superpowers/plans/2026-12-17-milestone-2-core.md``), asked after each edit. ``rank-words``: which
words fit this entry, best first? Milestone 3 core plan
(``docs/superpowers/plans/2026-12-17-milestone-3-core.md``), asked when an entry is selected. The CLI
decides both; this module resolves the list names, passes the grid through and hides list paths.
"""

import logging
import subprocess

from flask import Blueprint, jsonify

from backend.api.errors import handle_error
from backend.api.grid_file_routes import _json_body
from backend.core.cli_adapter import FillCheckOutputError, get_adapter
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


def _document(data):
    """The part of the body the command reads as its grid file."""
    return {key: data[key] for key in ("size", "grid") if key in data}


def _reply(answer, names, paths):
    """The command's answer unchanged, or its refusal as a 400 with the command's own code."""
    if answer.get("success") is True:
        return jsonify(answer), 200
    # A refusal can name a list by its path; the browser gets the name it sent.
    message = str(answer.get("error", ""))
    for path, name in zip(paths, names):
        message = message.replace(path, name)
    return handle_error(str(answer.get("code", "INVALID_REQUEST")), message, 400)


def _is_int(value):
    return isinstance(value, int) and not isinstance(value, bool)


@fill_check_api.route("/grid/check-fill", methods=["POST"])
def check_fill():
    """POST /api/grid/check-fill - whether the grid, as it stands, can still be filled.

    Reads ``grid``, ``size``, ``wordlists`` (absent: ``["comprehensive"]``, the default Verify
    Words uses) and ``take_back`` (absent: false). 200 carries the command's answer unchanged:
    ``{"success": true, "refuted", "entry", "counts", "tightest"}`` (``counts``: the words left for
    each open entry; ``tightest``: the one with the fewest), and with ``take_back: true`` also ``take_back`` (the
    placed words whose removal alone would free the grid) and ``take_back_timed_out``.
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

        return _reply(cli_adapter.check_fill(_document(data), paths, take_back=take_back), names, paths)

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
    leaves out those that would block the grid, which takes about a second longer). 200 carries the
    command's answer unchanged. Whether an entry runs through the cell is the command's to judge.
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

        answer = cli_adapter.rank_words(
            _document(data), paths, row, col, direction, offset=offset, drop_blocking=drop_blocking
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


def _is_cell_list(cells):
    return (
        isinstance(cells, list)
        and bool(cells)
        and all(isinstance(cell, list) and len(cell) == 2 and all(_is_int(n) for n in cell) for cell in cells)
    )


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

        names, paths, refusal = _named_lists(data)
        if refusal:
            return refusal

        cells = data.get("cells")
        if not _is_cell_list(cells):
            return handle_error("INVALID_REQUEST", "'cells' must be a list of [row, col] pairs of integers", 400)
        min_score = data.get("min_score")
        if "min_score" in data and not _is_int(min_score):
            return handle_error("INVALID_REQUEST", "'min_score' must be an integer", 400)
        algorithm = data.get("algorithm")
        if "algorithm" in data and algorithm not in FILL_ALGORITHMS:
            message = f"'algorithm' must be one of {', '.join(FILL_ALGORITHMS)}"
            return handle_error("INVALID_REQUEST", message, 400)

        answer = cli_adapter.fill_area(_document(data), paths, cells, min_score=min_score, algorithm=algorithm)
        return _reply(answer, names, paths)

    except FillCheckOutputError:
        return handle_error("INTERNAL_ERROR", "Area fill returned unreadable output", 500)
    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "Area fill timed out", 504)
    except Exception:
        logger.exception("Area fill failed")
        return handle_error("INTERNAL_ERROR", "Area fill failed", 500)
