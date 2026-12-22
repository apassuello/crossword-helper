"""
Route tests for POST /api/grid/review (``docs/specs/CLI_SPEC.md``, ``review``).

The subprocess layer is mocked at class level (CLIAdapter._run_command), so the real adapter's JSON
handling and the real list resolver run. Every row asserts the status code first.
"""

import json
import subprocess
from pathlib import Path
from unittest.mock import patch

import pytest

from backend.core.cli_adapter import CLIAdapter

URL = "/api/grid/review"
MARKER = "NOT-JSON-MARKER-4c2e"
GRID = [["S", "E", "A"], ["#", "#", "#"], [".", ".", "."]]
THEME = {"entries": [{"text": "SEA"}]}
ANSWER = {"success": True, "open": 1, "entries": [], "repeats": []}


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


def _answering(answer, returncode=0):
    """A _run_command replacement that records what it was handed and prints ``answer``."""
    seen = {}

    def fake(args, timeout=None, check_success=True):
        seen["argv"] = list(args)
        seen["document"] = json.loads(Path(args[1]).read_text(encoding="utf-8"))
        return (answer if isinstance(answer, str) else json.dumps(answer)), "", returncode

    return patch.object(CLIAdapter, "_run_command", side_effect=fake), seen


def _lists(argv):
    return [argv[i + 1] for i, a in enumerate(argv) if a == "-w"]


def test_the_commands_answer_reaches_the_browser_unchanged(client):
    patched, seen = _answering(ANSWER)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3})
    assert resp.status_code == 200
    assert resp.get_json() == ANSWER
    assert seen["argv"][0] == "review"


def test_obscure_flags_and_crossings_reach_the_browser_unchanged(client):
    """Plan 6 of milestone 3, points 3, 4 and 11."""
    place = {"number": 1, "row": 0, "col": 0, "scored_by": None, "score": None, "in_lists": False, "theme": False}
    across = {**place, "direction": "across", "word": "SEA", "obscure": True}
    down = {**place, "direction": "down", "word": "SAT", "obscure": True}
    crossing = {"row": 0, "col": 0, "letter": "S", "across": across, "down": down}
    answer = {**ANSWER, "open": 0, "entries": [down, across], "obscure_crossings": [crossing]}
    patched, _ = _answering(answer)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3})
    assert resp.status_code == 200
    assert resp.get_json() == answer


def test_the_command_reads_the_grid_size_and_theme_sent_and_nothing_else(client):
    patched, seen = _answering(ANSWER)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "theme": THEME, "clues": {"1A": "x"}, "extra": 1})
    assert resp.status_code == 200
    assert seen["document"] == {"size": 3, "grid": GRID, "theme": THEME}


def test_without_a_theme_the_file_has_none(client):
    patched, seen = _answering(ANSWER)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3})
    assert resp.status_code == 200
    assert seen["document"] == {"size": 3, "grid": GRID}


def test_named_lists_reach_the_command_as_paths_in_the_order_given(client):
    patched, seen = _answering(ANSWER)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "wordlists": ["core/crosswordese", "comprehensive"]})
    assert resp.status_code == 200
    paths = _lists(seen["argv"])
    assert [Path(p).stem for p in paths] == ["crosswordese", "comprehensive"]


def test_no_wordlists_field_means_the_default_list(client):
    patched, seen = _answering(ANSWER)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3})
    assert resp.status_code == 200
    assert [Path(p).stem for p in _lists(seen["argv"])] == ["comprehensive"]


def test_an_empty_wordlists_array_is_refused(client):
    resp = _post(client, {"grid": GRID, "size": 3, "wordlists": []})
    assert resp.status_code == 400
    assert _error(resp)[0] == "NO_WORDLIST"


def test_an_unknown_list_is_refused_and_named(client):
    resp = _post(client, {"grid": GRID, "size": 3, "wordlists": ["no-such-list"]})
    assert resp.status_code == 400
    code, message = _error(resp)
    assert code == "UNKNOWN_WORDLIST" and "no-such-list" in message


def test_a_refusal_of_the_command_is_a_400_with_its_code_and_message(client):
    patched, _ = _answering({"success": False, "code": "INVALID_THEME", "error": "Invalid theme: no entries"}, 1)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3, "theme": {"entries": "SEA"}})
    assert resp.status_code == 400
    assert _error(resp) == ("INVALID_THEME", "Invalid theme: no entries")


@pytest.mark.parametrize("stdout", [MARKER, json.dumps([MARKER])])
def test_unreadable_output_is_a_500_that_quotes_none_of_it(client, stdout):
    patched, _ = _answering(stdout)
    with patched:
        resp = _post(client, {"grid": GRID, "size": 3})
    assert resp.status_code == 500
    assert MARKER not in resp.get_data(as_text=True)


def test_a_command_that_times_out_is_a_504(client):
    with patch.object(CLIAdapter, "_run_command", side_effect=subprocess.TimeoutExpired(["review"], 60)):
        resp = _post(client, {"grid": GRID, "size": 3})
    assert resp.status_code == 504
    assert _error(resp)[0] == "TIMEOUT"


def test_any_other_failure_is_a_500_without_its_text(client):
    with patch.object(CLIAdapter, "_run_command", side_effect=RuntimeError(MARKER)):
        resp = _post(client, {"grid": GRID, "size": 3})
    assert resp.status_code == 500
    assert MARKER not in resp.get_data(as_text=True)


def test_a_body_that_is_not_a_json_object_is_refused(client):
    resp = client.post(URL, data="[1]", content_type="application/json")
    assert resp.status_code == 400
