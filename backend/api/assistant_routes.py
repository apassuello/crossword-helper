"""Theme assistant API routes (theme-assistant spec, sections 4.2 to 4.4)."""

from flask import Blueprint, jsonify

from backend.assistant.availability import missing_items

assistant_api = Blueprint("assistant", __name__)


@assistant_api.route("/assistant/status", methods=["GET"])
def assistant_status():
    """GET /api/assistant/status - whether the assistant can run, and what stops it."""
    missing = missing_items()
    # Decision 45: the preset commands come after the first version.
    return jsonify({"available": not missing, "missing": missing, "commands": []}), 200
