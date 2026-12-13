"""
Theme word API routes.

Handles theme word uploads, placement suggestions, validation, and the theme report.
"""

import logging
import subprocess

from flask import Blueprint, jsonify, request

from backend.api.errors import handle_error
from backend.api.grid_file_routes import _json_body
from backend.core.cli_adapter import ThemeReportOutputError, get_adapter
from backend.core.placement_validation import apply_checked_placement, short_entries_left
from backend.core.theme_placer import ThemePlacer

logger = logging.getLogger(__name__)

theme_api = Blueprint("theme", __name__)

cli_adapter = get_adapter()


def _skipped_line_warning(line):
    """Warning text for an upload line that is not purely alphabetic."""
    reasons = []
    if any(c.isspace() for c in line):
        reasons.append("a space")
    if "-" in line:
        reasons.append("a hyphen")
    has_digit = any(c.isdigit() for c in line)
    if has_digit:
        reasons.append("a digit")
    if any(not (c.isalpha() or c.isspace() or c == "-" or c.isdigit()) for c in line):
        reasons.append("other characters")

    if len(reasons) == 1:
        joined = reasons[0]
    else:
        joined = ", ".join(reasons[:-1]) + " and " + reasons[-1]

    text = f"{line}: skipped (contains {joined}"
    hint = "".join(c for c in line if c.isalpha())
    if hint and not has_digit:
        text += f"; write {hint}"
    return text + ")"


@theme_api.route("/theme/upload", methods=["POST"])
def upload_theme_words():
    """
    POST /api/theme/upload

    Upload theme words from file content.

    Request:
    {
        "content": "WORD1\\nWORD2\\nWORD3",
        "grid_size": 15
    }

    Lines that are not purely alphabetic are left out of "words" and reported
    in "validation.warnings", e.g. "ICE CREAM: skipped (contains a space;
    write ICECREAM)".

    Response:
    {
        "words": ["WORD1", "WORD2", "WORD3"],
        "count": 3,
        "validation": {
            "valid": true,
            "errors": [],
            "warnings": []
        }
    }
    """
    try:
        data = request.get_json()

        if not data or "content" not in data:
            return jsonify({"error": "Missing content"}), 400

        grid_size = data.get("grid_size", 15)

        # Parse words from content
        lines = data["content"].split("\n")
        words = [line.strip().upper() for line in lines if line.strip()]

        # Remove duplicates while preserving order
        seen = set()
        unique_words = []
        skipped = []
        for word in words:
            if word in seen:
                continue
            seen.add(word)
            if word.isalpha():
                unique_words.append(word)
            else:
                skipped.append(_skipped_line_warning(word))

        # Validate words
        placer = ThemePlacer(grid_size)
        validation = placer.validate_theme_words(unique_words)
        validation["warnings"] = skipped + list(validation["warnings"])

        return (
            jsonify(
                {
                    "words": unique_words,
                    "count": len(unique_words),
                    "validation": validation,
                }
            ),
            200,
        )

    except Exception as e:
        logger.error(f"Error uploading theme words: {e}", exc_info=True)
        return handle_error("INTERNAL_ERROR", str(e), 500)


@theme_api.route("/theme/suggest-placements", methods=["POST"])
def suggest_placements():
    """
    POST /api/theme/suggest-placements

    Suggest optimal placements for theme words.

    Request:
    {
        "theme_words": ["WORD1", "WORD2", "WORD3"],
        "grid_size": 15,
        "existing_grid": [[...], ...],  // Optional
        "max_suggestions": 3
    }

    Response:
    {
        "suggestions": [
            {
                "word": "WORD1",
                "length": 5,
                "suggestions": [
                    {
                        "row": 7,
                        "col": 5,
                        "direction": "across",
                        "score": 95,
                        "reasoning": "Centered placement (symmetric), Good horizontal position"
                    },
                    ...
                ]
            },
            ...
        ]
    }
    """
    try:
        data = request.get_json()

        if not data or "theme_words" not in data:
            return jsonify({"error": "Missing theme_words"}), 400

        theme_words = data["theme_words"]
        grid_size = data.get("grid_size", 15)
        existing_grid = data.get("existing_grid")
        max_suggestions = data.get("max_suggestions", 3)

        # Validate input
        if not isinstance(theme_words, list):
            return jsonify({"error": "theme_words must be a list"}), 400

        if not theme_words:
            return jsonify({"error": "theme_words cannot be empty"}), 400

        # Create placer and generate suggestions
        placer = ThemePlacer(grid_size)

        # Validate words first
        validation = placer.validate_theme_words(theme_words)
        if not validation["valid"]:
            return (
                jsonify({"error": "Invalid theme words", "validation": validation}),
                400,
            )

        # Generate suggestions
        suggestions = placer.suggest_placements(
            theme_words,
            existing_grid=existing_grid,
            max_suggestions_per_word=max_suggestions,
        )

        return jsonify({"suggestions": suggestions, "grid_size": grid_size}), 200

    except Exception as e:
        logger.error(f"Error suggesting placements: {e}", exc_info=True)
        return handle_error("INTERNAL_ERROR", str(e), 500)


@theme_api.route("/theme/validate", methods=["POST"])
def validate_theme_words():
    """
    POST /api/theme/validate

    Validate theme words without generating placements.

    Request:
    {
        "theme_words": ["WORD1", "WORD2"],
        "grid_size": 15
    }

    Response:
    {
        "valid": true,
        "errors": [],
        "warnings": ["WORD1: Very long (11 letters), may be hard to place"]
    }
    """
    try:
        data = request.get_json()

        if not data or "theme_words" not in data:
            return jsonify({"error": "Missing theme_words"}), 400

        theme_words = data["theme_words"]
        grid_size = data.get("grid_size", 15)

        # Validate
        placer = ThemePlacer(grid_size)
        validation = placer.validate_theme_words(theme_words)

        return jsonify(validation), 200

    except Exception as e:
        logger.error(f"Error validating theme words: {e}", exc_info=True)
        return handle_error("INTERNAL_ERROR", str(e), 500)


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
        }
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
            or not isinstance(grid, list)
            or not all(isinstance(r, list) for r in grid)
        ):
            return jsonify({"error": "Invalid placement data"}), 400

        # Single source of truth for conflict detection (cell/intersection
        # conflicts and 180-degree rotational-symmetry boundary conflicts) and
        # for the write step (theme-locked letters, boundary + twin blacks) —
        # see backend/core/placement_validation.py. ThemePlacer's suggestions
        # and joint plan use the same function, so no candidate reaches this
        # endpoint that this check would reject.
        conflicts, added_blacks = apply_checked_placement(grid, placement)

        # If there are conflicts, return error with details
        if conflicts:
            return (
                jsonify(
                    {
                        "error": "Placement conflicts detected",
                        "conflicts": conflicts,
                        "applied": False,
                    }
                ),
                400,
            )

        return jsonify({"grid": grid, "applied": True, "added_black_squares": added_blacks}), 200

    except Exception as e:
        logger.error(f"Error applying placement: {e}", exc_info=True)
        return handle_error("INTERNAL_ERROR", str(e), 500)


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
        return jsonify({"short_entries": short_entries_left(data["grid"], data["black_squares"])}), 200
    except Exception as e:
        logger.error(f"Error finding short entries: {e}", exc_info=True)
        return handle_error("INTERNAL_ERROR", str(e), 500)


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
