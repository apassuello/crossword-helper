"""
The live fill check's API route.

Milestone 2 core plan (``docs/superpowers/plans/2026-12-17-milestone-2-core.md``): the editor asks,
after each edit, whether the grid as it stands can still be filled. The CLI decides; this module
resolves the list names, passes the grid through and hides list paths.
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


@fill_check_api.route("/grid/check-fill", methods=["POST"])
def check_fill():
    """POST /api/grid/check-fill - whether the grid, as it stands, can still be filled.

    Reads ``grid``, ``size``, ``wordlists`` (absent: ``["comprehensive"]``, the default Verify
    Words uses) and ``take_back`` (absent: false). 200 carries the command's answer unchanged:
    ``{"success": true, "refuted", "entry"}``, and with ``take_back: true`` also ``take_back`` (the
    placed words whose removal alone would free the grid) and ``take_back_timed_out``.
    ``refuted: false`` means no dead end was found, never that a fill exists. The grid is not
    checked here: the command judges it, and its refusal is a 400 with the command's own code.
    """
    try:
        data = _json_body()
        if isinstance(data, tuple):
            return data

        names = data.get("wordlists", ["comprehensive"])
        if not isinstance(names, list) or not all(isinstance(name, str) for name in names):
            return handle_error("INVALID_REQUEST", "'wordlists' must be an array of list names", 400)
        if not names:
            return handle_error(
                "NO_WORDLIST",
                "No wordlist selected: 'wordlists' must name at least one list (omit the field for the default)",
                400,
            )
        paths, missing = resolve_wordlist_paths_strict(names)
        if missing:
            return handle_error(
                "UNKNOWN_WORDLIST",
                f"Unknown wordlist(s): {', '.join(missing)}",
                400,
                details={"unknown_wordlists": missing},
            )

        take_back = data.get("take_back", False)
        if not isinstance(take_back, bool):
            return handle_error("INVALID_REQUEST", "'take_back' must be true or false", 400)

        document = {key: data[key] for key in ("size", "grid") if key in data}
        answer = cli_adapter.check_fill(document, paths, take_back=take_back)
        if answer.get("success") is True:
            return jsonify(answer), 200

        # A refusal can name a list by its path; the browser gets the name it sent.
        message = str(answer.get("error", ""))
        for path, name in zip(paths, names):
            message = message.replace(path, name)
        return handle_error(str(answer.get("code", "INVALID_REQUEST")), message, 400)

    except FillCheckOutputError:
        return handle_error("INTERNAL_ERROR", "Fill check returned unreadable output", 500)
    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "Fill check timed out", 504)
    except Exception:
        logger.exception("Fill check failed")
        return handle_error("INTERNAL_ERROR", "Fill check failed", 500)
