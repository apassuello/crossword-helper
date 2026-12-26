"""
Grid helper API routes.

Handles grid manipulation helpers like black square suggestions.
"""

import logging
from dataclasses import asdict

from flask import Blueprint, jsonify, request

from backend.api.errors import handle_error
from backend.core.black_square_suggester import (
    BlackSquareSuggester,
    validate_grid_for_black_squares,
)
from cli.src.core.profile import limits_for

logger = logging.getLogger(__name__)

grid_api = Blueprint("grid", __name__)


@grid_api.route("/grid/suggest-black-square", methods=["POST"])
def suggest_black_square():
    """
    POST /api/grid/suggest-black-square

    Suggest strategic black square placements to resolve stuck fills.

    Request:
    {
        "grid": [[...], ...],
        "grid_size": 15,
        "problematic_slot": {
            "row": 0,
            "col": 0,
            "direction": "across",
            "length": 15,
            "pattern": "???????????????",
            "candidate_count": 0
        },
        "max_suggestions": 3
    }

    Response:
    {
        "suggestions": [
            {
                "position": 7,
                "row": 0,
                "col": 7,
                "score": 850,
                "reasoning": "Balanced split (7+7 letters), Both lengths in sweet spot (3-7), ...",
                "left_length": 7,
                "right_length": 7,
                "symmetric_position": {"row": 14, "col": 7},
                "new_word_count": 77,
                "constraint_reduction": 4
            },
            ...
        ],
        "slot_info": {...}
    }
    """
    try:
        data = request.get_json()

        # Validate input
        if not data:
            return jsonify({"error": "Missing request body"}), 400

        if "grid" not in data:
            return jsonify({"error": "Missing grid"}), 400

        if "problematic_slot" not in data:
            return jsonify({"error": "Missing problematic_slot"}), 400

        grid = data["grid"]
        grid_size = data.get("grid_size", 15)
        slot = data["problematic_slot"]
        max_suggestions = data.get("max_suggestions", 3)

        # Validate slot
        required_slot_fields = ["row", "col", "direction", "length"]
        if not all(field in slot for field in required_slot_fields):
            return jsonify({"error": "Incomplete slot data"}), 400

        # Validate grid
        validation = validate_grid_for_black_squares(grid, grid_size)
        if not validation["valid"]:
            return jsonify({"error": "Invalid grid", "validation": validation}), 400

        # Create suggester and generate suggestions
        suggester = BlackSquareSuggester(grid_size)
        suggestions = suggester.suggest_placements(grid, slot, max_suggestions=max_suggestions)

        # Check if any suggestions found
        if not suggestions:
            return (
                jsonify(
                    {
                        "suggestions": [],
                        "message": "No viable black square positions found for this slot",
                        "slot_info": slot,
                    }
                ),
                200,
            )

        return (
            jsonify(
                {
                    "suggestions": suggestions,
                    "slot_info": slot,
                    "grid_size": grid_size,
                    "validation": validation,
                }
            ),
            200,
        )

    except Exception as e:
        logger.error(f"Error suggesting black square: {e}", exc_info=True)
        return handle_error("INTERNAL_ERROR", str(e), 500)


@grid_api.route("/grid/apply-black-squares", methods=["POST"])
def apply_black_squares():
    """
    POST /api/grid/apply-black-squares

    Apply black square placements (symmetric pair) to grid.

    Request:
    {
        "grid": [[...], ...],
        "primary": {"row": 0, "col": 7},
        "symmetric": {"row": 14, "col": 7}
    }

    Response:
    {
        "grid": [[...], ...],  // Updated grid
        "applied": true,
        "positions": [
            {"row": 0, "col": 7},
            {"row": 14, "col": 7}
        ]
    }
    """
    try:
        data = request.get_json()

        if not data or "grid" not in data or "primary" not in data or "symmetric" not in data:
            return jsonify({"error": "Missing grid or positions"}), 400

        grid = data["grid"]
        primary = data["primary"]
        symmetric = data["symmetric"]

        # Check both positions before changing anything: an out-of-range one
        # used to be skipped while the reply still said applied, and a
        # malformed one was a 500 (audit S4-9; openapi documents 400).
        positions = [primary, symmetric]
        if not isinstance(grid, list) or not all(isinstance(r, list) for r in grid):
            return handle_error("INVALID_REQUEST", "grid must be a list of rows", 400)
        for pos in positions:
            row = pos.get("row") if isinstance(pos, dict) else None
            col = pos.get("col") if isinstance(pos, dict) else None
            if (
                not isinstance(row, int)
                or isinstance(row, bool)
                or not isinstance(col, int)
                or isinstance(col, bool)
                or not (0 <= row < len(grid) and 0 <= col < len(grid[row]))
            ):
                return handle_error("INVALID_REQUEST", f"Position {pos!r} is not a cell of the grid", 400)

        for pos in positions:
            row = pos["row"]
            col = pos["col"]
            cell = grid[row][col]
            if isinstance(cell, dict):
                cell["isBlack"] = True
                cell["letter"] = ""
                cell["isThemeLocked"] = False
            else:
                grid[row][col] = "#"

        return jsonify({"grid": grid, "applied": True, "positions": positions}), 200

    except Exception as e:
        logger.error(f"Error applying black squares: {e}", exc_info=True)
        return handle_error("INTERNAL_ERROR", str(e), 500)


@grid_api.route("/grid/validate", methods=["POST"])
def validate_grid():
    """
    POST /api/grid/validate

    Validate grid quality and statistics.

    Request:
    {
        "grid": [[...], ...],
        "grid_size": 15,
        "symmetry": true
    }

    ``symmetry``, optional, is the app's switch: whether a black square is put in and taken out with its mirror square,
    which is how the lines on short entries try what they suggest. Without it, or with null, the grid's shape decides.

    Response:
    {
        "valid": true,
        "word_count": 76,
        "three_letter_word_count": 18,
        "black_square_count": 38,
        "black_square_percentage": 16.8,
        "limits": {"word_ceiling": 78, "black_limit": 38, "three_letter_words": 20},
        "warnings": [],
        "suggestions": []
    }

    Decision 18 (milestone-1 spec, section 5): ``warnings`` carries the limit lines of
    ``GridValidator.limit_warnings`` (none for a grid the structural check cannot read),
    ``suggestions`` is an empty list, and ``limits`` is the grid size's set from
    ``cli.src.core.profile`` (null for a size with none).

    Plan of 2026-12-18, item A: ``word_count``, ``three_letter_word_count`` and
    ``black_square_count`` are ``GridValidator.limit_counts`` of the same grid, words being entries
    of three letters or more. For cells that reader refuses, the first and the last are counted
    here and ``three_letter_word_count`` is null.
    """
    try:
        data = request.get_json()

        if not data or "grid" not in data:
            return jsonify({"error": "Missing grid"}), 400

        grid = data["grid"]
        grid_size = data.get("grid_size", 15)

        # #66: shape errors are the client's, not ours. Without this, size 0 hit
        # ZeroDivisionError and an empty grid IndexError, both as a 500. A
        # size/grid mismatch is still reported as valid=false (200) below.
        if isinstance(grid_size, bool) or not isinstance(grid_size, int) or grid_size <= 0:
            return jsonify({"error": f"grid_size must be a positive integer, got {grid_size!r}"}), 400
        if not isinstance(grid, list) or not grid or not all(isinstance(row, list) for row in grid):
            return jsonify({"error": "grid must be a non-empty 2D array"}), 400
        symmetry = data.get("symmetry")
        if symmetry is not None and not isinstance(symmetry, bool):
            return jsonify({"error": f"symmetry must be true or false, got {symmetry!r}"}), 400

        # Validate grid structure
        validation = validate_grid_for_black_squares(grid, grid_size)

        # Structural checks (connectivity + short-word scan, D1:C) — requires CLI-string
        # cells (Grid.from_dict raises ValueError on any other cell). Guard the ENTIRE block in a broad
        # except: malformed or non-CLI-string input is not an internal error, so degrade
        # to an empty structural result instead of falling through to the 500 handler
        # below. Always preserves HTTP 200.
        structural_valid = True
        structural_errors = []
        limit_warnings = []
        counts = None
        try:
            from cli.src.core.grid import Grid
            from cli.src.core.validator import GridValidator

            structural_grid = Grid.from_dict({"grid": grid, "size": grid_size}, strict_size=False)
            structural_valid, structural_errors = GridValidator.validate_structural(structural_grid, mirrored=symmetry)
            limit_warnings = GridValidator.limit_warnings(structural_grid)
            counts = GridValidator.limit_counts(structural_grid)
        except Exception as exc:
            logger.warning(f"Structural validation skipped (grid not CLI-string format?): {exc}")

        if counts is not None:
            # One count, the CLI's: the figures the limit lines above were built from.
            word_count = counts["words"]
            black_count = counts["black_squares"]
            three_letter_count = counts["three_letter_words"]
        else:
            # Cells the CLI's reader refuses (the old dict cells): the backend's own two counts, and
            # no three-letter count.
            word_count = BlackSquareSuggester(grid_size)._count_words(grid)
            black_count = sum(
                1 for row in grid for cell in row if (isinstance(cell, dict) and cell.get("isBlack", False)) or cell == "#"
            )
            three_letter_count = None

        total_cells = grid_size * grid_size
        black_percentage = (black_count / total_cells) * 100

        limits = limits_for(grid_size)

        return (
            jsonify(
                {
                    "valid": validation["valid"] and structural_valid,
                    "word_count": word_count,
                    "three_letter_word_count": three_letter_count,
                    "black_square_count": black_count,
                    "black_square_percentage": round(black_percentage, 1),
                    "limits": asdict(limits) if limits is not None else None,
                    "warnings": validation.get("warnings", []) + structural_errors + limit_warnings,
                    "suggestions": [],
                }
            ),
            200,
        )

    except Exception as e:
        logger.error(f"Error validating grid: {e}", exc_info=True)
        return handle_error("INTERNAL_ERROR", str(e), 500)
