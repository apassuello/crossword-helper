"""
Route tests for POST /api/theme/report (milestone-1 theme-set spec, section 4, Decision 14).

The subprocess layer is mocked at class level (CLIAdapter._run_command), so the real
adapter's JSON handling runs. The mock reads the file the CLI would be handed while it
exists: the adapter deletes it afterwards. Every row asserts the status code first.
"""

import json
import subprocess
from pathlib import Path
from unittest.mock import patch

import pytest

from backend.core.cli_adapter import CLIAdapter

URL = "/api/theme/report"
MARKER = "NOT-JSON-MARKER-3b7d"

# Task 4's example, transcribed from the spec's worked example. Not computed.
THEME = {
    "title": "Thirty Rock",
    "entries": [
        {"text": "Tina Fey"},
        {"text": "AMYPOEHLER"},
        {"text": "café au lait"},
        {"text": "Kenneth", "centre": True},
        {"text": "tinafey"},
        {"text": "Hi"},
        {"text": "It's a Wonderful Life", "revealer": True},
    ],
}

EXPECTED = {
    "success": True,
    "size": 15,
    "title": "Thirty Rock",
    "entries": [
        {
            "index": 0,
            "text": "Tina Fey",
            "normalized": "TINAFEY",
            "length": 7,
            "centre": False,
            "revealer": False,
            "status": "orphan",
        },
        {
            "index": 1,
            "text": "AMYPOEHLER",
            "normalized": "AMYPOEHLER",
            "length": 10,
            "centre": False,
            "revealer": False,
            "status": "paired",
        },
        {
            "index": 2,
            "text": "café au lait",
            "normalized": "CAFEAULAIT",
            "length": 10,
            "centre": False,
            "revealer": False,
            "status": "paired",
        },
        {
            "index": 3,
            "text": "Kenneth",
            "normalized": "KENNETH",
            "length": 7,
            "centre": True,
            "revealer": False,
            "status": "centre",
        },
        {
            "index": 4,
            "text": "tinafey",
            "normalized": "TINAFEY",
            "length": 7,
            "centre": False,
            "revealer": False,
            "status": "duplicate",
        },
        {
            "index": 5,
            "text": "Hi",
            "normalized": "HI",
            "length": 2,
            "centre": False,
            "revealer": False,
            "status": "too_short",
        },
        {
            "index": 6,
            "text": "It's a Wonderful Life",
            "normalized": "ITSAWONDERFULLIFE",
            "length": 17,
            "centre": False,
            "revealer": True,
            "status": "too_long",
        },
    ],
    "lengths": [{"length": 7, "indexes": [0]}, {"length": 10, "indexes": [1, 2]}],
    "orphans": [0],
    "centre": {"index": 3, "fits": True},
}

# Decision 10 and the paragraph under Decision 13: a report on an empty set.
EMPTY_REPORT = {"success": True, "size": 15, "title": None, "entries": [], "lengths": [], "orphans": [], "centre": None}


@pytest.fixture
def client():
    from backend.app import create_app

    app = create_app(testing=True)
    with app.test_client() as c:
        yield c


def _post(client, body):
    return client.post(URL, data=json.dumps(body), content_type="application/json")


def _error(resp):
    err = resp.get_json()["error"]
    return err["code"], err["message"]


def _file_arg(args):
    """The one argument that names an existing file, found by what it is and not by position."""
    found = [a for a in args if isinstance(a, str) and Path(a).is_file()]
    return found[0] if found else None


def _recording(seen, stdout, returncode=0):
    """A _run_command replacement that records the argv and the file's content while it exists."""

    def fake(args, timeout=None, check_success=True):
        seen["args"] = list(args)
        path = _file_arg(args)
        seen["content"] = json.loads(Path(path).read_text()) if path else None
        return stdout, "", returncode

    return patch.object(CLIAdapter, "_run_command", side_effect=fake)


def _patched(stdout, returncode=0):
    return patch.object(CLIAdapter, "_run_command", return_value=(stdout, "", returncode))


def test_size_and_theme_reply_200_with_the_report_and_the_file_holds_both(client):
    seen = {}
    with _recording(seen, json.dumps(EXPECTED)):
        resp = _post(client, {"size": 15, "theme": THEME})
    assert resp.status_code == 200
    assert resp.get_json() == EXPECTED
    assert seen["content"] == {"size": 15, "theme": THEME}


@pytest.mark.parametrize(
    "clues",
    [{}, {"0,0,across": {"text": "A clue", "answer": "?????"}}],
    ids=["no-clues", "one-clue"],
)
def test_whole_document_replies_200_and_the_file_holds_size_and_theme_only(client, clues):
    seen = {}
    body = {"size": 15, "grid": [["."] * 15 for _ in range(15)], "clues": clues, "theme": THEME}
    with _recording(seen, json.dumps(EXPECTED)):
        resp = _post(client, body)
    assert resp.status_code == 200
    assert resp.get_json() == EXPECTED
    assert seen["content"] == {"size": 15, "theme": THEME}


def test_size_alone_replies_200_with_an_empty_set_report_and_no_theme_key_in_the_file(client):
    seen = {}
    with _recording(seen, json.dumps(EMPTY_REPORT)):
        resp = _post(client, {"size": 15})
    assert resp.status_code == 200
    assert resp.get_json() == EMPTY_REPORT
    assert seen["content"] == {"size": 15}
    assert "theme" not in seen["content"]


def test_argv_names_the_theme_report_command(client):
    seen = {}
    with _recording(seen, json.dumps(EXPECTED)):
        resp = _post(client, {"size": 15, "theme": THEME})
    assert resp.status_code == 200
    assert seen["args"][:2] == ["theme", "report"]
    assert seen["args"][-1] == "--json-output"


def test_theme_without_size_replies_400_invalid_grid_and_the_file_holds_theme_only(client):
    seen = {}
    out = {"success": False, "error": 'Invalid grid data: missing "size"'}
    with _recording(seen, json.dumps(out), 1):
        resp = _post(client, {"theme": THEME})
    assert resp.status_code == 400
    assert _error(resp) == ("INVALID_GRID", 'Invalid grid data: missing "size"')
    assert seen["content"] == {"theme": THEME}


def test_null_theme_replies_400_invalid_theme_and_the_file_holds_the_null(client):
    seen = {}
    out = {"success": False, "code": "INVALID_THEME", "error": 'Invalid grid data: "theme" must be an object'}
    with _recording(seen, json.dumps(out), 1):
        resp = _post(client, {"size": 15, "theme": None})
    assert resp.status_code == 400
    assert _error(resp) == ("INVALID_THEME", 'Invalid grid data: "theme" must be an object')
    assert seen["content"] == {"size": 15, "theme": None}


def test_centre_that_is_not_a_boolean_replies_400_invalid_theme(client):
    theme = {"title": THEME["title"], "entries": [{"text": "Tina Fey", "centre": 1}] + THEME["entries"][1:]}
    out = {"success": False, "code": "INVALID_THEME", "error": 'Invalid theme: "centre" must be true or false'}
    with _patched(json.dumps(out), 1):
        resp = _post(client, {"size": 15, "theme": theme})
    assert resp.status_code == 400
    assert _error(resp) == ("INVALID_THEME", 'Invalid theme: "centre" must be true or false')


def test_refusal_with_another_code_replies_400_invalid_grid_with_the_cli_message(client):
    """Decision 14: INVALID_THEME only when the CLI's object carries it."""
    out = {"success": False, "code": "INVALID_CLUES", "error": "boom"}
    with _patched(json.dumps(out), 1):
        resp = _post(client, {"size": 15, "theme": THEME})
    assert resp.status_code == 400
    assert _error(resp) == ("INVALID_GRID", "boom")


def test_string_true_success_is_not_a_report_replies_400_invalid_grid(client):
    """Only the JSON boolean true is a report, as for /api/clues/check."""
    out = {"success": "true", "error": "not a report"}
    with _patched(json.dumps(out), 0):
        resp = _post(client, {"size": 15, "theme": THEME})
    assert resp.status_code == 400
    assert _error(resp) == ("INVALID_GRID", "not a report")


# The four answers of _json_body (backend/api/grid_file_routes.py).


def test_non_json_content_type_replies_400_invalid_content_type_and_runs_nothing(client):
    with patch.object(CLIAdapter, "_run_command") as run:
        resp = client.post(URL, data="x", content_type="text/plain")
        assert resp.status_code == 400
        assert _error(resp) == ("INVALID_CONTENT_TYPE", "Content-Type must be application/json")
        assert run.call_count == 0


def test_malformed_json_replies_400_invalid_json_and_runs_nothing(client):
    with patch.object(CLIAdapter, "_run_command") as run:
        resp = client.post(URL, data='{"size": 15,', content_type="application/json")
        assert resp.status_code == 400
        assert resp.get_json()["error"]["code"] == "INVALID_JSON"
        assert run.call_count == 0


def test_null_body_replies_400_empty_body_and_runs_nothing(client):
    with patch.object(CLIAdapter, "_run_command") as run:
        resp = client.post(URL, data="null", content_type="application/json")
        assert resp.status_code == 400
        assert _error(resp) == ("EMPTY_BODY", "Request body cannot be empty")
        assert run.call_count == 0


def test_array_body_replies_400_invalid_json_and_runs_nothing(client):
    with patch.object(CLIAdapter, "_run_command") as run:
        resp = client.post(URL, data="[]", content_type="application/json")
        assert resp.status_code == 400
        assert resp.get_json()["error"]["code"] == "INVALID_JSON"
        assert run.call_count == 0


def test_non_json_output_replies_500_with_a_fixed_message_and_no_leak(client):
    with _patched(MARKER, 0):
        resp = _post(client, {"size": 15, "theme": THEME})
    assert resp.status_code == 500
    assert _error(resp) == ("INTERNAL_ERROR", "Theme report returned unreadable output")
    assert (MARKER in resp.get_data(as_text=True)) is False


@pytest.mark.parametrize(
    "stdout",
    ["[]", "1", json.dumps("x"), "null"],
    ids=["array", "number", "string", "null"],
)
def test_non_object_json_replies_500_unreadable_output(client, stdout):
    with _patched(stdout, 0):
        resp = _post(client, {"size": 15, "theme": THEME})
    assert resp.status_code == 500
    assert _error(resp) == ("INTERNAL_ERROR", "Theme report returned unreadable output")


def test_timeout_replies_504(client):
    exc = subprocess.TimeoutExpired(cmd="crossword", timeout=1)
    with patch.object(CLIAdapter, "_run_command", side_effect=exc):
        resp = _post(client, {"size": 15, "theme": THEME})
    assert resp.status_code == 504
    assert _error(resp) == ("TIMEOUT", "Theme report timed out")


def test_unexpected_failure_replies_500_fixed_message_and_no_leak(client):
    with patch.object(CLIAdapter, "_run_command", side_effect=RuntimeError(MARKER)):
        resp = _post(client, {"size": 15, "theme": THEME})
    assert resp.status_code == 500
    assert _error(resp) == ("INTERNAL_ERROR", "Theme report failed")
    assert (MARKER in resp.get_data(as_text=True)) is False
