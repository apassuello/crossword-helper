"""Contract test: openapi.yaml is authoritative for the HTTP surface.

This exists because API_REFERENCE.md and openapi.yaml were both hand-maintained
descriptions of the same API, with no mechanism keeping either honest. They
drifted: the 2026-08 audit found openapi.yaml missing 10 live endpoints.

The fix is not "be more careful" - it is this test. If a route is added to Flask
without being added to the spec, CI fails.
"""

import re

import yaml

from backend.app import create_app

SPEC_PATH = "docs/api/openapi.yaml"

# openapi.yaml's servers[].url ends in /api, so its paths are relative to that.
API_PREFIX = "/api"


def _live_api_paths():
    """Every /api route registered on the real Flask app, normalised to spec form."""
    app = create_app()
    paths = set()
    for rule in app.url_map.iter_rules():
        if not rule.rule.startswith(API_PREFIX):
            continue
        # Flask "<task_id>" / "<int:n>" -> OpenAPI "{task_id}" / "{n}"
        p = re.sub(r"<(?:[^:<>]+:)?([^<>]+)>", r"{\1}", rule.rule)
        paths.add(p[len(API_PREFIX) :] or "/")
    return paths


def _spec_paths():
    with open(SPEC_PATH) as fh:
        spec = yaml.safe_load(fh)
    return set(spec.get("paths", {}) or {})


def test_openapi_documents_every_live_route():
    """Every live /api route must appear in openapi.yaml."""
    missing = sorted(_live_api_paths() - _spec_paths())
    assert not missing, "Routes live in Flask but absent from openapi.yaml:\n  " + "\n  ".join(missing)


def test_openapi_documents_no_dead_routes():
    """Every documented path must correspond to a real route."""
    dead = sorted(_spec_paths() - _live_api_paths())
    assert not dead, "Paths in openapi.yaml with no matching Flask route:\n  " + "\n  ".join(dead)


def _spec():
    with open(SPEC_PATH) as fh:
        return yaml.safe_load(fh)


def _schema_named(spec, ref):
    """The component schema a `$ref` such as '#/components/schemas/X' points at."""
    prefix = "#/components/schemas/"
    assert ref.startswith(prefix), ref
    return spec["components"]["schemas"][ref[len(prefix) :]]


def _export_request_ref(spec):
    body = spec["paths"]["/grid/export"]["post"]["requestBody"]
    return body["content"]["application/json"]["schema"]["$ref"]


def test_grid_import_response_documents_theme():
    """The import route answers `theme` (milestone 1, Decision 5), so the spec must say so."""
    schema = _schema_named(_spec(), "#/components/schemas/GridImportResponse")
    assert "theme" in schema["properties"]


def test_grid_export_request_schema_documents_theme():
    """/grid/export takes `theme`; whichever schema it references must document it."""
    spec = _spec()
    schema = _schema_named(spec, _export_request_ref(spec))
    assert "theme" in schema["properties"]


def test_grid_review_response_documents_obscure_crossings():
    """/grid/review answers `obscure_crossings` (milestone 3, plan 6, point 11), so the spec must name it."""
    spec = _spec()
    response = spec["paths"]["/grid/review"]["post"]["responses"]["200"]
    schema = response["content"]["application/json"]["schema"]
    if "$ref" in schema:
        schema = _schema_named(spec, schema["$ref"])
    assert "obscure_crossings" in schema["properties"]


def test_grid_review_obscure_crossing_entries_document_obscure():
    """A crossing's two entries are as in `entries`, so each says `obscure` (milestone 3, plan 6, points 3 and 4)."""
    spec = _spec()
    response = spec["paths"]["/grid/review"]["post"]["responses"]["200"]
    schema = response["content"]["application/json"]["schema"]
    if "$ref" in schema:
        schema = _schema_named(spec, schema["$ref"])
    item = schema["properties"]["obscure_crossings"]["items"]
    if "$ref" in item:
        item = _schema_named(spec, item["$ref"])
    for direction in ("across", "down"):
        entry = item["properties"][direction]
        if "$ref" in entry:
            entry = _schema_named(spec, entry["$ref"])
        assert "obscure" in entry["properties"], direction
        assert "obscure" in entry["required"], direction


def test_clue_check_request_does_not_document_theme():
    """/clues/check takes no `theme`, so /grid/export must not share its schema by adding one."""
    schema = _schema_named(_spec(), "#/components/schemas/ClueCheckRequest")
    assert "theme" not in schema["properties"]
