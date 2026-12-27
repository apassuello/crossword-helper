"""Theme assistant API routes (theme-assistant spec, sections 4.2 to 4.4 and 4.7)."""

import logging
import re
import subprocess

from flask import Blueprint, Response, jsonify

from backend.api.errors import handle_error
from backend.api.fill_check_routes import _document, _named_lists, _reply, score_problem
from backend.api.grid_file_routes import _json_body
from backend.assistant.availability import missing_items
from backend.assistant.commands import COMMANDS, NEXT_NOTES
from backend.assistant.loop import DEFAULT_EFFORT, DEFAULT_MODEL, EFFORTS, MODELS, Turn
from backend.core.cli_adapter import FillCheckOutputError, get_adapter
from backend.core.wordlist_resolver import resolve_wordlist_paths_strict, theme_search_lists

logger = logging.getLogger(__name__)

assistant_api = Blueprint("assistant", __name__)


@assistant_api.route("/assistant/status", methods=["GET"])
def assistant_status():
    """GET /api/assistant/status - whether the assistant can run, what stops it, and what a turn may choose."""
    missing = missing_items()
    commands = [{"id": name, "label": command["label"], "needs": command["needs"]} for name, command in COMMANDS.items()]
    return (
        jsonify(
            {
                "available": not missing,
                "missing": missing,
                "commands": commands,
                "models": [{"id": name, **model} for name, model in MODELS.items()],
                "efforts": EFFORTS,
                "defaults": {"model": DEFAULT_MODEL, "effort": DEFAULT_EFFORT},
            }
        ),
        200,
    )


@assistant_api.route("/assistant/next-step", methods=["POST"])
def next_step():
    """POST /api/assistant/next-step - the next step of the construction, as the CLI names it.

    Reads ``grid``, ``size``, ``wordlists``, ``min_score`` and ``any_score_up_to`` as ``/api/grid/check-fill`` does, and
    ``theme``, the theme set (absent: none). 200 carries ``step`` and ``text``, the ``next`` of ``grid-report --state``,
    ``note``, the note the assistant follows for that step, null for the one step it is not asked about, and
    ``steps``, the command's own, passed on (``docs/superpowers/plans/2026-12-26-procedure-visible.md``, item 8). It
    sends nothing to Anthropic, so it answers whether or not the assistant can run.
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

        answer = get_adapter().grid_state(
            _document(data, ("size", "grid", "theme")),
            paths,
            min_score=data.get("min_score"),
            any_score_up_to=data.get("any_score_up_to"),
        )
        if answer.get("success") is not True:
            return _reply(answer, names, paths)
        found = answer["next"]
        line = {"step": found["step"], "text": found["text"], "note": NEXT_NOTES.get(found["step"])}
        return jsonify({**line, "steps": answer["steps"]}), 200

    except FillCheckOutputError:
        return handle_error("INTERNAL_ERROR", "The look for the next step returned unreadable output", 500)
    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "The look for the next step timed out", 504)
    except Exception:
        logger.exception("The look for the next step failed")
        return handle_error("INTERNAL_ERROR", "The look for the next step failed", 500)


@assistant_api.route("/assistant/turns", methods=["POST"])
def assistant_turn():
    """POST /api/assistant/turns - one turn of the chat, its events streamed as they happen.

    Section 4.3. A refusal is an ordinary JSON answer, the first that applies; once the stream has
    begun a failure is its last event.
    """
    missing = missing_items()
    if missing:
        return handle_error("ASSISTANT_UNAVAILABLE", "The theme assistant cannot run", 503, details={"missing": missing})

    data = _json_body()
    if isinstance(data, tuple):
        return data

    problem = _problem(data)
    if problem:
        return handle_error("INVALID_REQUEST", problem, 400)
    names = data.get("wordlists", ["comprehensive"])
    if not names:
        return handle_error("NO_WORDLIST", "No word list is selected: select at least one", 400)
    lists, unknown = theme_search_lists(names)
    if unknown:
        return handle_error(
            "UNKNOWN_WORDLIST",
            f"Unknown wordlist(s): {', '.join(unknown)}",
            400,
            details={"unknown_wordlists": unknown},
        )

    # The phrase list is in `lists` for the theme searches alone: no fill places its entries.
    fill_lists, _ = resolve_wordlist_paths_strict(names)

    turn = Turn(
        data.get("conversation", []),
        data.get("message") or "",
        data["size"],
        data["theme"],
        lists,
        data["grid"],
        fill_lists,
        data.get("command"),
        locked=data.get("locked", []),
        selected=data.get("selected"),
        min_score=data.get("min_score"),
        any_score_up_to=data.get("any_score_up_to"),
        area=data.get("area"),
        next_step=data.get("next"),
        model=data.get("model", DEFAULT_MODEL),
        effort=data.get("effort", DEFAULT_EFFORT),
    )
    return Response(
        turn.stream(),
        mimetype="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# The label of an entry as the app shows it: its number and its direction (section 4.3).
_ENTRY_LABEL = re.compile(r"[1-9][0-9]* (Across|Down)")


def _problem(data):
    """What in a turn's body is not as sections 4.3 and 4.6 describe it, or None. ``next`` is point 11 of section A
    of docs/superpowers/plans/2026-12-22-assistant-five-pieces.md."""
    command, message = None, data.get("message")
    if "command" in data:
        command = COMMANDS.get(data["command"]) if isinstance(data["command"], str) else None
        if command is None:
            return f"'command' names no command: {data['command']!r}"
    if "next" in data:
        if command:
            return "a turn carries 'command' or 'next', not both"
        if not _is_next_step(data["next"]):
            return "'next' must be an object: a 'step' the assistant has a note for, and its 'text'"
    if "next" in data or (command and command["needs"] != "text"):
        if message is not None and not isinstance(message, str):
            return "'message' must be a text"
    elif not isinstance(message, str) or not message.strip():
        if command:
            return f"{command['label']} needs a 'message' that is not empty: the word or the category"
        return "'message' must be a text that is not empty"
    if not isinstance(data.get("size"), int) or isinstance(data["size"], bool):
        return "'size' must be a whole number"
    if not isinstance(data.get("theme"), dict):
        return "'theme' must be an object"
    if not isinstance(data.get("grid"), list):
        return "'grid' must be an array of rows"
    if command and command["needs"] == "grid":
        if all(cell in (".", "") for row in data["grid"] if isinstance(row, list) for cell in row):
            return f"{command['label']} needs a letter or a black square in the grid"
    if command and command["needs"] == "set":
        entries = data["theme"].get("entries")
        if not isinstance(entries, list) or all(isinstance(entry, dict) and entry.get("aside") is True for entry in entries):
            return f"{command['label']} needs a theme set that is not empty"
    if "locked" in data and not _are_squares(data["locked"]):
        return "'locked' must be an array of [row, col] pairs of whole numbers"
    if "area" in data and not _is_area(data["area"], data["size"]):
        return "'area' must be a rectangle of the grid: 'top', 'left', 'bottom' and 'right', counted from 0"
    if command and command["needs"] == "area" and "area" not in data:
        return f"{command['label']} needs an area chosen on the grid"
    if "selected" in data and not (isinstance(data["selected"], str) and _ENTRY_LABEL.fullmatch(data["selected"])):
        return "'selected' must be an entry's number and direction, such as '59 Across'"
    if not isinstance(data.get("conversation", []), list):
        return "'conversation' must be an array"
    for field, offered in (("model", MODELS), ("effort", EFFORTS)):
        if field in data and not (isinstance(data[field], str) and data[field] in offered):
            return f"'{field}' must be one of {', '.join(offered)}"
    names = data.get("wordlists", [])
    if not isinstance(names, list) or not all(isinstance(name, str) for name in names):
        return "'wordlists' must be an array of list names"
    return score_problem(data)


def _is_next_step(value):
    """Whether ``value`` is a step ``/assistant/next-step`` names with a note, as ``{"step", "text"}``."""
    if not isinstance(value, dict) or not all(isinstance(value.get(key), str) for key in ("step", "text")):
        return False
    return value["step"] in NEXT_NOTES and bool(value["text"].strip())


def _is_area(value, size):
    """Whether ``value`` is a rectangle of squares of a grid of ``size``, its edges included."""
    edges = ("top", "left", "bottom", "right")
    if not isinstance(value, dict) or set(value) != set(edges) or not all(type(value[edge]) is int for edge in edges):
        return False
    return 0 <= value["top"] <= value["bottom"] < size and 0 <= value["left"] <= value["right"] < size


def _are_squares(value):
    return isinstance(value, list) and all(
        isinstance(pair, list)
        and len(pair) == 2
        and all(isinstance(number, int) and not isinstance(number, bool) for number in pair)
        for pair in value
    )
