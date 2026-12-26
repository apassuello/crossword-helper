"""
Theme word API routes.

Placement suggestions, applying one, the theme report, the theme search, the list of the entries not yet on
the grid or of the places for one word, and the theme list file: each asks a command of the CLI.
"""

import logging
import re
import subprocess
from datetime import datetime

from flask import Blueprint, jsonify, request

from backend.api.errors import handle_error
from backend.api.fill_check_routes import _is_int, _named_lists, _reply, _with_list_names, score_problem
from backend.api.grid_file_routes import _json_body
from backend.api.validators import normalize_grid_to_cli
from backend.api.wordlist_routes import wordlist_manager
from backend.core.cli_adapter import (
    FillCheckOutputError,
    SearchReplaced,
    ThemeFindOutputError,
    ThemeReportOutputError,
    get_adapter,
)
from backend.core.wordlist_resolver import name_lists, theme_search_lists

logger = logging.getLogger(__name__)

theme_api = Blueprint("theme", __name__)

cli_adapter = get_adapter()

_LIST_PREFIX = "custom/theme_"
_LIST_STEM_LENGTH = 60
_LIST_NAME = re.compile(rf"{_LIST_PREFIX}[a-z0-9_]{{1,{_LIST_STEM_LENGTH}}}")


@theme_api.route("/theme/suggest-placements", methods=["POST"])
def suggest_placements():
    """POST /api/theme/suggest-placements - places for the entries of a theme set.

    Reads ``grid``, ``size`` and ``theme`` as ``theme/fit`` does, and ``max_suggestions``, the most places to
    give each entry (absent: 3). 200 carries the answer of ``crossword theme suggest`` unchanged. The grid and
    the set are not checked here: the command judges them, and its refusal is a 400 with its own code.
    """
    try:
        data = _json_body()
        if isinstance(data, tuple):
            return data

        most = data.get("max_suggestions", 3)
        if not isinstance(most, int) or isinstance(most, bool) or most < 1:
            return handle_error("INVALID_REQUEST", "'max_suggestions' must be a whole number from 1", 400)

        document = {key: data[key] for key in ("size", "grid", "theme") if key in data}
        return _reply(cli_adapter.theme_suggest(document, most), (), ())

    except FillCheckOutputError:
        return handle_error("INTERNAL_ERROR", "Theme suggest returned unreadable output", 500)
    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "Finding placements timed out", 504)
    except Exception:
        logger.exception("Theme suggest failed")
        return handle_error("INTERNAL_ERROR", "Finding placements failed", 500)


@theme_api.route("/theme/apply-placement", methods=["POST"])
def apply_placement():
    """
    POST /api/theme/apply-placement

    Apply a theme word placement to grid and return updated grid.

    Request:
    {
        "grid": [[...], ...],
        "placement": {
            "word": "EXAMPLE",
            "row": 7,
            "col": 4,
            "direction": "across"
        },
        "mirror_ends": false  // optional: the black squares that stand at the word's
                              // ends already get their symmetric twins too
    }

    Response:
    {
        "grid": [[...], ...],  // Updated grid
        "applied": true,
        "added_black_squares": [[0, 4], [10, 6]]  // [row, col] of each black square
                                                  // the apply added: the word's boundary
                                                  // squares and their symmetric twins
    }
    """
    try:
        data = request.get_json()

        if not data or "grid" not in data or "placement" not in data:
            return jsonify({"error": "Missing grid or placement"}), 400

        grid = data["grid"]
        placement = data["placement"]
        mirror_ends = data.get("mirror_ends", False)

        # Validate placement
        required_fields = ["word", "row", "col", "direction"]
        if not all(field in placement for field in required_fields):
            return jsonify({"error": "Incomplete placement data"}), 400
        # Types first, so a bad value is a 400 and not a 500 from inside the check.
        if (
            not isinstance(placement["word"], str)
            or not isinstance(placement["row"], int)
            or isinstance(placement["row"], bool)
            or not isinstance(placement["col"], int)
            or isinstance(placement["col"], bool)
            or placement["direction"] not in ("across", "down")
            or not isinstance(mirror_ends, bool)
            or not isinstance(grid, list)
            or not all(isinstance(r, list) for r in grid)
        ):
            return jsonify({"error": "Invalid placement data"}), 400

        # The command judges the placement and says which squares change (crossword theme place). The
        # suggester uses the same rule, so no place it offers is refused here.
        try:
            document = {"grid": normalize_grid_to_cli(grid)}
        except ValueError as e:
            return jsonify({"error": f"Invalid placement data: {e}"}), 400
        answer = cli_adapter.theme_place(
            document, placement["word"], placement["row"], placement["col"], placement["direction"], mirror_ends
        )
        if answer.get("success") is not True:
            if "conflicts" in answer:
                return jsonify({"error": answer["error"], "conflicts": answer["conflicts"], "applied": False}), 400
            return handle_error(str(answer.get("code", "INVALID_REQUEST")), str(answer.get("error", "")), 400)

        _write_edit(grid, answer["letters"], answer["black_squares"])
        return jsonify({"grid": grid, "applied": True, "added_black_squares": answer["black_squares"]}), 200

    except FillCheckOutputError:
        return handle_error("INTERNAL_ERROR", "Theme place returned unreadable output", 500)
    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "Applying the placement timed out", 504)
    except Exception:
        logger.exception("Error applying placement")
        return handle_error("INTERNAL_ERROR", "Applying the placement failed", 500)


def _write_edit(grid, letters, black_squares):
    """Write the command's edit into ``grid``, in the page's cells: each letter theme-locked, the rest of its cell kept."""
    for row, col, letter in letters:
        cell = grid[row][col] if isinstance(grid[row][col], dict) else {"isBlack": False}
        grid[row][col] = {**cell, "letter": letter, "isThemeLocked": True}
    for row, col in black_squares:
        grid[row][col] = {"letter": "", "isBlack": True} if isinstance(grid[row][col], dict) else "#"


@theme_api.route("/theme/partner", methods=["POST"])
def partner():
    """POST /api/theme/partner - the place that faces a word of the grid, and the entries of the set that fit there.

    Reads ``grid``, ``size`` and ``theme`` as ``theme/suggest-placements`` does, and ``row``, ``col`` and
    ``direction``, where the word starts. 200 carries the answer of ``crossword theme partner`` unchanged; its
    refusal is a 400 with its own code.
    """
    try:
        data = _json_body()
        if isinstance(data, tuple):
            return data

        if not all(_is_int(data.get(key)) for key in ("size", "row", "col")):
            return handle_error("INVALID_REQUEST", "'size', 'row' and 'col' must be whole numbers", 400)
        if data.get("direction") not in ("across", "down"):
            return handle_error("INVALID_REQUEST", "'direction' must be 'across' or 'down'", 400)
        if not isinstance(data.get("grid"), list) or not isinstance(data.get("theme"), dict):
            return handle_error("INVALID_REQUEST", "'grid' must be a list of rows and 'theme' an object", 400)

        document = {key: data[key] for key in ("size", "grid", "theme")}
        return _reply(cli_adapter.theme_partner(document, data["row"], data["col"], data["direction"]), (), ())

    except FillCheckOutputError:
        return handle_error("INTERNAL_ERROR", "Theme partner returned unreadable output", 500)
    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "Finding the partner timed out", 504)
    except Exception:
        logger.exception("Theme partner failed")
        return handle_error("INTERNAL_ERROR", "Finding the partner failed", 500)


@theme_api.route("/theme/placed", methods=["POST"])
def placed():
    """POST /api/theme/placed - which entries of the theme set are on the grid.

    Reads ``grid``, ``size`` and ``theme``. 200 carries the answer of ``crossword theme placed`` unchanged; its
    refusal is a 400 with its own code.
    """
    try:
        data = _json_body()
        if isinstance(data, tuple):
            return data

        if not _is_int(data.get("size")):
            return handle_error("INVALID_REQUEST", "'size' must be a whole number", 400)
        if not isinstance(data.get("grid"), list) or not isinstance(data.get("theme"), dict):
            return handle_error("INVALID_REQUEST", "'grid' must be a list of rows and 'theme' an object", 400)

        document = {key: data[key] for key in ("size", "grid", "theme")}
        return _reply(cli_adapter.theme_placed(document), (), ())

    except FillCheckOutputError:
        return handle_error("INTERNAL_ERROR", "Theme placed returned unreadable output", 500)
    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "Looking for the theme words on the grid timed out", 504)
    except Exception:
        logger.exception("Theme placed failed")
        return handle_error("INTERNAL_ERROR", "Looking for the theme words on the grid failed", 500)


@theme_api.route("/theme/short-entries", methods=["POST"])
def short_entries():
    """
    POST /api/theme/short-entries

    The empty 1-2 cell entries beside the given black squares (#111). The
    panel calls it after an apply, or once after Apply All, with the grid it
    kept and the black squares the apply(s) added, so the warning describes
    the grid the user has, edits made while a request was out included.

    Request:
    {
        "grid": [[...], ...],
        "black_squares": [[6, 3], [8, 11]]
    }

    Response:
    {
        "short_entries": [[[7, 3]], [[7, 11]]]  // each entry's [row, col] cells
    }
    """
    try:
        data = request.get_json()
        if not data or not isinstance(data.get("grid"), list) or not isinstance(data.get("black_squares"), list):
            return jsonify({"error": "Missing grid or black_squares"}), 400
        try:
            document = {"grid": normalize_grid_to_cli(data["grid"])}
        except ValueError as e:
            return handle_error("INVALID_GRID", str(e), 400)
        answer = cli_adapter.theme_short_entries(document, data["black_squares"])
        if answer.get("success") is not True:
            return handle_error(str(answer.get("code", "INVALID_REQUEST")), str(answer.get("error", "")), 400)
        return jsonify({"short_entries": answer["short_entries"]}), 200
    except FillCheckOutputError:
        return handle_error("INTERNAL_ERROR", "Theme short-entries returned unreadable output", 500)
    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "Finding the short entries timed out", 504)
    except Exception:
        logger.exception("Error finding short entries")
        return handle_error("INTERNAL_ERROR", "Finding the short entries failed", 500)


@theme_api.route("/theme/report", methods=["POST"])
def theme_report():
    """POST /api/theme/report - the CLI's report on a theme set.

    Decision 14 (milestone-1 spec, section 4). Only the body's ``size`` and
    ``theme`` are handed to ``crossword theme report``, each when the body holds
    it; neither is inspected here: the CLI is the validator. A refusal is a 400
    ``INVALID_THEME`` when the CLI's object carries that code, ``INVALID_GRID``
    otherwise.
    """
    try:
        data = _json_body()
        if isinstance(data, tuple):
            return data

        document = {key: data[key] for key in ("size", "theme") if key in data}
        result = cli_adapter.theme_report(document)

        if result.get("success") is True:
            return jsonify(result), 200

        code = "INVALID_THEME" if result.get("code") == "INVALID_THEME" else "INVALID_GRID"
        return handle_error(code, str(result.get("error", "")), 400)

    except ThemeReportOutputError:
        return handle_error("INTERNAL_ERROR", "Theme report returned unreadable output", 500)
    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "Theme report timed out", 504)
    except Exception:
        return handle_error("INTERNAL_ERROR", "Theme report failed", 500)


@theme_api.route("/theme/find", methods=["POST"])
def theme_find():
    """POST /api/theme/find - entries of the word lists that hold a word, as theme candidates.

    Theme-assistant spec, section 3.5 (Decisions 11 and 43). Reads ``word`` and ``wordlists``
    (absent: ``["comprehensive"]``), and ``at``, ``lengths`` and ``max_results`` when they are
    given. Decision 44: of those three only ``lengths`` being an array is checked here; the
    command judges the values, and its refusal is a 400 with the command's own code.
    """
    try:
        data = _json_body()
        if isinstance(data, tuple):
            return data

        word = data.get("word")
        if not isinstance(word, str):
            return handle_error("INVALID_WORD", "'word' must be a string", 400)

        options = {}
        if "at" in data:
            options["at"] = data["at"]
        if "lengths" in data:
            if not isinstance(data["lengths"], list):
                return handle_error("INVALID_OPTION", "'lengths' must be an array of whole numbers", 400)
            options["lengths"] = data["lengths"]
        if "max_results" in data:
            # Text already here: the adapter reads None as "not given", and null is a given value.
            options["max_results"] = str(data["max_results"])

        names = data.get("wordlists", ["comprehensive"])
        if not isinstance(names, list) or not all(isinstance(name, str) for name in names):
            return handle_error("INVALID_REQUEST", "'wordlists' must be an array of list names", 400)
        if not names:
            return handle_error(
                "NO_WORDLIST",
                "No wordlist selected: 'wordlists' must name at least one list (omit the field for the default)",
                400,
            )
        lists, missing = theme_search_lists(names)
        if missing:
            return handle_error(
                "UNKNOWN_WORDLIST",
                f"Unknown wordlist(s): {', '.join(missing)}",
                400,
                details={"unknown_wordlists": missing},
            )

        answer = name_lists(cli_adapter.theme_find(word, list(lists), **options), lists)
        if answer.get("success") is True:
            return jsonify(answer), 200
        return handle_error(answer["code"], answer["error"], 400)

    except ThemeFindOutputError:
        return handle_error("INTERNAL_ERROR", "Theme find returned unreadable output", 500)
    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "Theme find timed out", 504)
    except Exception:
        return handle_error("INTERNAL_ERROR", "Theme find failed", 500)


@theme_api.route("/theme/fit", methods=["POST"])
def theme_fit():
    """POST /api/theme/fit - the theme entries that are not on the grid, each with the places it could go; or,
    with ``word``, the places of that one word.

    Reads ``grid``, ``size`` and ``theme``, ``wordlists`` as ``check-fill`` does (absent:
    ``["comprehensive"]``), ``min_score`` (absent: every word counts; a whole number from 0 to 100
    counts and flags with the words of that score or more, the any-score figures beside them) and
    ``any_score_up_to`` (absent or 0: none; a whole number from 0 to 25 makes the entries of that many
    letters or fewer count every word), both read as ``check-fill`` reads them, and ``word`` (absent: the
    entries of the set; a string: that word alone, in the set or not, with the corners searched for each place;
    anything else is refused here). 200
    carries the answer of ``crossword theme fit`` unchanged. The grid, the set and the word are not checked
    further here: the command judges them, and its refusal is a 400 with the command's own code.

    Plan page of 2026-12-25, "the places that work for one word": the page has one search for a word at a
    time, so a request with ``word`` ends the search of the one before it, which answers 409. A request
    without ``word`` ends nothing and is ended by nothing.
    """
    try:
        data = _json_body()
        if isinstance(data, tuple):
            return data

        names, paths, refusal = _named_lists(data)
        if refusal:
            return refusal

        problem = score_problem(data)
        if problem:
            return handle_error("INVALID_REQUEST", problem, 400)

        word = {}
        if "word" in data:
            if not isinstance(data["word"], str):
                return handle_error("INVALID_REQUEST", "'word' must be a string", 400)
            word = {"word": data["word"]}

        document = {key: data[key] for key in ("size", "grid", "theme") if key in data}
        answer = cli_adapter.theme_fit(
            document, paths, min_score=data.get("min_score"), any_score_up_to=data.get("any_score_up_to"), **word
        )
        return _reply(answer, names, paths)

    except SearchReplaced:
        return handle_error("SEARCH_REPLACED", "A newer search for a word replaced this one", 409)
    except FillCheckOutputError:
        return handle_error("INTERNAL_ERROR", "Theme fit returned unreadable output", 500)
    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "Theme fit timed out", 504)
    except Exception:
        logger.exception("Theme fit failed")
        return handle_error("INTERNAL_ERROR", "Theme fit failed", 500)


@theme_api.route("/theme/list", methods=["PUT"])
def write_theme_list():
    """PUT /api/theme/list - write the open grid's theme set as a custom word list.

    Reads ``size``, ``theme`` and, when there is one, ``save_name``. 200 carries ``list``, the name of the list
    written: ``theme.list`` when the set has it, else one made here (Decision 6, theme list file design), and
    with a number added when a file the app did not write has that name (Decision 8). The register of lists is
    not written (Decision 9).
    """
    try:
        data = _json_body()
        if isinstance(data, tuple):
            return data

        size, theme, save_name = data.get("size"), data.get("theme"), data.get("save_name")
        if not _is_int(size) or not isinstance(theme, dict):
            return handle_error("INVALID_REQUEST", "'size' must be a whole number and 'theme' an object", 400)
        if save_name is not None and not isinstance(save_name, str):
            return handle_error("INVALID_REQUEST", "'save_name' must be text", 400)
        if "list" in theme:
            wanted = theme["list"]
            if not isinstance(wanted, str) or not _LIST_NAME.fullmatch(wanted):
                return handle_error("INVALID_REQUEST", '"theme.list" must name a theme list file', 400)
        else:
            wanted = _made_list_name(size, theme.get("title"), save_name)

        for number in range(1, 10):
            name = wanted if number == 1 else _numbered(wanted, number)
            try:
                path = wordlist_manager.path_for(name).absolute()
            except ValueError as e:
                return handle_error("INVALID_REQUEST", str(e), 400)
            answer = cli_adapter.theme_list_file({"size": size, "theme": theme}, path)
            if answer.get("success") is True:
                wordlist_manager._cache.clear()
                return jsonify({"list": name}), 200
            if answer.get("code") == "CANNOT_WRITE":
                message = _with_list_names(str(answer.get("error", "")), [name], [str(path)])
                return handle_error("CANNOT_WRITE", message, 500)
            if answer.get("code") != "NOT_A_THEME_LIST":
                return _reply(answer, [name], [str(path)])
        return handle_error("THEME_LIST_NAME_TAKEN", f"Other files already have the name {wanted} and its numbers", 409)

    except FillCheckOutputError:
        return handle_error("INTERNAL_ERROR", "Theme list file returned unreadable output", 500)
    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "Writing the theme list timed out", 504)
    except Exception:
        logger.exception("Theme list file failed")
        return handle_error("INTERNAL_ERROR", "Writing the theme list failed", 500)


def _made_list_name(size, title, save_name):
    """A name from the set's title, else the save's, else the size and the local date and time."""
    # A title that is not text is the command's to refuse.
    short = _short_form(title if isinstance(title, str) else "") or _short_form(save_name or "")
    return _LIST_PREFIX + (short or f"{size}x{size}_{datetime.now():%Y%m%d_%H%M}")


def _short_form(text):
    from cli.src.fill.word_list import fold_letters

    return re.sub(r"[^a-z0-9]+", "_", fold_letters(text).lower()).strip("_")[:40].strip("_")


def _numbered(name, number):
    """``name`` with ``_<number>``, cut where it must be to stay a name ``_LIST_NAME`` takes."""
    end = f"_{number}"
    return name[: len(_LIST_PREFIX) + _LIST_STEM_LENGTH - len(end)] + end
