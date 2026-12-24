"""
Grid-file routes: import check, JSON export (#114) and the printable pages.

The CLI owns the web app's grid file (``cli/src/core/grid_file.py``) and the printable
pages (``cli/src/export/html_exporter.py``); these routes only relay ``import-grid`` and
``export`` over HTTP, so the browser holds no validator or serializer for either.
"""

import subprocess

from flask import Blueprint, jsonify, request

from backend.api.errors import handle_error
from backend.api.validators import validate_grid_request
from backend.core.cli_adapter import GridFileOutputError, get_adapter

grid_file_api = Blueprint("grid_file", __name__)

cli_adapter = get_adapter()

# Request-size guard for /grid/import: a 25x25 grid with 200-character clues on every
# entry is well under this. The CLI is the validator; this only refuses absurd bodies.
MAX_IMPORT_TEXT = 2 * 1024 * 1024


def _json_body():
    """The request's JSON body, or an error reply (tuple) for a missing or unreadable one."""
    if not request.is_json:
        return handle_error("INVALID_CONTENT_TYPE", "Content-Type must be application/json", 400)
    try:
        data = request.get_json()
    except Exception as e:
        return handle_error("INVALID_JSON", f"Failed to parse JSON: {str(e)}", 400)
    if data is None:
        return handle_error("EMPTY_BODY", "Request body cannot be empty", 400)
    if not isinstance(data, dict):
        return handle_error("INVALID_JSON", "Request body must be a JSON object", 400)
    return data


@grid_file_api.route("/grid/import", methods=["POST"])
def import_grid():
    """POST /api/grid/import - check an imported grid file via the CLI.

    Request ``{"text": "<the file's contents>"}``. 200 carries ``size`` and ``grid``, plus
    ``clues`` unchecked when the file has that key (clue-authoring spec 0.1.4, section
    3.5: the clue check follows the replacement confirm), plus ``theme`` whenever the
    CLI's result has that key, whatever its value: the CLI is the validator (Decision 5,
    milestone-1 spec, section 3), and ``theme_cells``, the theme marks, in the same way
    (novice-readiness spec 0.2.35, section 3.10). A file the CLI refuses is a
    400 ``INVALID_GRID`` with the CLI's message.
    """
    try:
        data = _json_body()
        if isinstance(data, tuple):
            return data
        text = data.get("text")
        if not isinstance(text, str):
            return handle_error("MISSING_PARAMETER", "Field 'text' must be a string", 400)
        if len(text) > MAX_IMPORT_TEXT:
            return handle_error("INVALID_GRID", "The grid file is too large to import", 400)

        result = cli_adapter.import_grid(text)

        if result.get("success") is True:
            body = {"size": result.get("size"), "grid": result.get("grid")}
            if "clues" in result:
                body["clues"] = result["clues"]
            if "theme" in result:
                body["theme"] = result["theme"]
            if "theme_cells" in result:
                body["theme_cells"] = result["theme_cells"]
            return jsonify(body), 200
        return handle_error("INVALID_GRID", str(result.get("error", "")), 400)

    except GridFileOutputError:
        return handle_error("INTERNAL_ERROR", "Grid import returned unreadable output", 500)
    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "Grid import timed out", 504)
    except Exception:
        return handle_error("INTERNAL_ERROR", "Grid import failed", 500)


@grid_file_api.route("/grid/export", methods=["POST"])
def export_grid():
    """POST /api/grid/export - the web app's grid file or a printable page, written by the CLI.

    Request ``{"size", "grid", "clues", "theme", "theme_cells", "format", "solution"}``; all
    but ``size`` and ``grid`` are optional. ``format`` is ``"json"`` (the default) or ``"html"``;
    ``solution``, read for html only, picks the solution page over the puzzle page.
    ``theme`` is passed to the CLI whenever the request has the key, whatever its value
    (``null`` and ``[]`` included): the CLI is the validator (Decision 5, milestone-1
    spec, section 3). ``theme_cells`` is passed in the same way (novice-readiness spec
    0.2.35, section 3.10). 200 carries ``{"content": "<file text>"}``, which the browser
    downloads as it is, and for html ``"warnings"``, the CLI's sentences on entries whose
    clue is missing, outdated or contains its answer and on clues whose entry is gone. A
    grid, clue map, theme or theme mark the CLI refuses is a 400 ``INVALID_GRID`` with the CLI's message.
    """
    try:
        data = _json_body()
        if isinstance(data, tuple):
            return data
        export_format = data.get("format", "json")
        if export_format not in ("json", "html"):
            return handle_error("INVALID_REQUEST", "Field 'format' must be 'json' or 'html'", 400)
        solution = data.get("solution", False)
        if not isinstance(solution, bool):
            return handle_error("INVALID_REQUEST", "Field 'solution' must be true or false", 400)
        try:
            data = validate_grid_request(data)
        except ValueError as e:
            return handle_error("INVALID_GRID", str(e), 400)

        allow_nonstandard = data["size"] not in [11, 15, 21]
        grid_data = {"size": data["size"], "grid": data["grid"]}
        if "clues" in data:
            grid_data["clues"] = data["clues"]
        if "theme" in data:
            grid_data["theme"] = data["theme"]
        if "theme_cells" in data:
            grid_data["theme_cells"] = data["theme_cells"]

        if export_format == "html":
            result = cli_adapter.export_grid_html(grid_data, solution=solution, allow_nonstandard=allow_nonstandard)
        else:
            result = cli_adapter.export_grid_json(grid_data, allow_nonstandard=allow_nonstandard)

        if result.get("success") is True:
            return jsonify({key: value for key, value in result.items() if key != "success"}), 200
        return handle_error("INVALID_GRID", str(result.get("error", "")), 400)

    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "Grid export timed out", 504)
    except Exception:
        return handle_error("INTERNAL_ERROR", "Grid export failed", 500)
