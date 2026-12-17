"""
Route tests for POST /api/theme/find (theme-assistant spec, section 3.5; Decisions 11, 43 and 44).

The subprocess layer is mocked at class level (CLIAdapter._run_command), so the real adapter's JSON
handling and the real list resolver run. Every row asserts the status code first.
"""

import json
import subprocess
from unittest.mock import patch

import pytest

from backend.core.cli_adapter import CLIAdapter

URL = "/api/theme/find"
MARKER = "NOT-JSON-MARKER-c20a"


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


def _values(argv, flag):
    """Every value that follows ``flag`` before the ``--``."""
    options = argv[: argv.index("--")]
    return [options[i + 1] for i, a in enumerate(options) if a == flag]


def _patched(stdout, returncode=0):
    return patch.object(CLIAdapter, "_run_command", return_value=(stdout, "", returncode))


def _refusing(code, error):
    return _patched(json.dumps({"success": False, "code": code, "error": error}), 1)


def _finding():
    """A _run_command replacement that answers as the command does, with one row in the first list
    it is handed whose entry is in every list."""

    def fake(args, timeout=None, check_success=True):
        paths = _values(args, "-w")
        row = {"text": "CAT", "normalized": "CAT", "length": 3, "score": None, "match": "exact"}
        found = {
            "success": True,
            "word": args[-1],
            "normalized": "CAT",
            "at": "any",
            "lengths": [],
            "total": 1,
            "truncated": False,
            "results": [{**row, "list": paths[0], "lists": paths}],
        }
        return json.dumps(found), "", 0

    return patch.object(CLIAdapter, "_run_command", side_effect=fake)


CAT_IN_BOTH = {
    "success": True,
    "word": "cat",
    "normalized": "CAT",
    "at": "any",
    "lengths": [],
    "total": 1,
    "truncated": False,
    "results": [
        {
            "text": "CAT",
            "normalized": "CAT",
            "length": 3,
            "score": None,
            "list": "comprehensive",
            "lists": ["comprehensive", "broda"],
            "match": "exact",
        }
    ],
    "searched": ["comprehensive", "broda"],
}


@pytest.mark.parametrize(
    "body",
    [{"word": "cat", "wordlists": ["comprehensive"]}, {"word": "cat"}],
    ids=["named", "default"],
)
def test_replies_200_with_the_commands_object_and_the_lists_names(client, body):
    with _finding():
        resp = _post(client, body)
    assert resp.status_code == 200
    assert resp.get_json() == CAT_IN_BOTH


def test_two_names_of_one_file_search_it_once_under_the_first(client):
    with _finding() as run:
        resp = _post(client, {"word": "cat", "wordlists": ["comprehensive.txt", "comprehensive"]})
    assert resp.status_code == 200
    assert resp.get_json()["searched"] == ["comprehensive.txt", "broda"]
    assert len(_values(run.call_args[0][0], "-w")) == 2


def test_options_reach_the_command(client):
    with _finding() as run:
        resp = _post(client, {"word": "cat", "at": "start", "lengths": [6, 7], "max_results": 5})
    assert resp.status_code == 200
    argv = run.call_args[0][0]
    assert _values(argv, "--at") == ["start"]
    assert _values(argv, "--length") == ["6", "7"]
    assert _values(argv, "--max-results") == ["5"]


def test_a_word_that_starts_with_a_hyphen_follows_the_double_hyphen(client):
    with _finding() as run:
        resp = _post(client, {"word": "-ing"})
    assert resp.status_code == 200
    assert run.call_args[0][0][-2:] == ["--", "-ing"]


@pytest.mark.parametrize(
    "option, flag, text",
    [
        ({"at": 3}, "--at", "3"),
        ({"at": None}, "--at", "None"),
        ({"lengths": [True]}, "--length", "True"),
        ({"lengths": [None]}, "--length", "None"),
        ({"max_results": True}, "--max-results", "True"),
        ({"max_results": 5.0}, "--max-results", "5.0"),
        ({"max_results": None}, "--max-results", "None"),
    ],
)
def test_an_option_of_the_wrong_type_is_the_commands_to_refuse(client, option, flag, text):
    """Decision 44: the value goes on as text, and the reply is the command's refusal."""
    with _refusing("INVALID_OPTION", "the command's message") as run:
        resp = _post(client, {"word": "cat", **option})
    assert resp.status_code == 400
    assert _error(resp) == ("INVALID_OPTION", "the command's message")
    assert _values(run.call_args[0][0], flag) == [text]


@pytest.mark.parametrize("code", ["INVALID_WORD", "INVALID_OPTION", "INVALID_WORDLIST"])
def test_a_refusal_by_the_command_replies_400_with_its_code_and_message(client, code):
    with _refusing(code, "the command's message"):
        resp = _post(client, {"word": "cat"})
    assert resp.status_code == 400
    assert _error(resp) == (code, "the command's message")


def test_a_refusal_that_names_a_list_file_replies_with_the_lists_name(client):
    def fake(args, timeout=None, check_success=True):
        path = _values(args, "-w")[0]
        error = f"Cannot read word list {path}: broken"
        return json.dumps({"success": False, "code": "INVALID_WORDLIST", "error": error}), "", 1

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        resp = _post(client, {"word": "cat"})
    assert resp.status_code == 400
    assert _error(resp) == ("INVALID_WORDLIST", "Cannot read word list comprehensive: broken")


@pytest.mark.parametrize(
    "body, code",
    [
        ({"wordlists": ["comprehensive"]}, "INVALID_WORD"),
        ({"word": 3}, "INVALID_WORD"),
        ({"word": None}, "INVALID_WORD"),
        ({"word": "cat", "lengths": 6}, "INVALID_OPTION"),
        ({"word": "cat", "lengths": "6"}, "INVALID_OPTION"),
        ({"word": "cat", "lengths": None}, "INVALID_OPTION"),
        ({"word": "cat", "wordlists": []}, "NO_WORDLIST"),
        ({"word": "cat", "wordlists": "comprehensive"}, "INVALID_REQUEST"),
        ({"word": "cat", "wordlists": ""}, "INVALID_REQUEST"),
        ({"word": "cat", "wordlists": None}, "INVALID_REQUEST"),
        ({"word": "cat", "wordlists": [3]}, "INVALID_REQUEST"),
        ({"word": "cat", "wordlists": ["comprehensive", None]}, "INVALID_REQUEST"),
    ],
    ids=lambda v: json.dumps(v) if isinstance(v, dict) else v,
)
def test_what_the_route_refuses_itself_runs_nothing(client, body, code):
    with patch.object(CLIAdapter, "_run_command") as run:
        resp = _post(client, body)
        assert resp.status_code == 400
        assert resp.get_json()["error"]["code"] == code
        assert run.call_count == 0


def test_an_unknown_list_name_replies_as_the_fill_routes_do_and_runs_nothing(client):
    with patch.object(CLIAdapter, "_run_command") as run:
        resp = _post(client, {"word": "cat", "wordlists": ["comprehensive", "nope"]})
        assert resp.status_code == 400
        assert resp.get_json() == {
            "error": {
                "code": "UNKNOWN_WORDLIST",
                "message": "Unknown wordlist(s): nope",
                "details": {"unknown_wordlists": ["nope"]},
            }
        }
        assert run.call_count == 0


@pytest.mark.parametrize(
    "data, content_type, code",
    [
        ("x", "text/plain", "INVALID_CONTENT_TYPE"),
        ('{"word": "cat",', "application/json", "INVALID_JSON"),
        ("null", "application/json", "EMPTY_BODY"),
        ("[]", "application/json", "INVALID_JSON"),
    ],
    ids=["content-type", "malformed", "null", "array"],
)
def test_a_body_the_report_route_refuses_is_refused_the_same_way(client, data, content_type, code):
    with patch.object(CLIAdapter, "_run_command") as run:
        resp = client.post(URL, data=data, content_type=content_type)
        assert resp.status_code == 400
        assert resp.get_json()["error"]["code"] == code
        assert run.call_count == 0


@pytest.mark.parametrize("stdout", [MARKER, "", "[]", "null"], ids=["not-json", "empty", "array", "null"])
def test_unreadable_output_replies_500_with_none_of_it(client, stdout):
    with _patched(stdout):
        resp = _post(client, {"word": "cat"})
    assert resp.status_code == 500
    assert _error(resp) == ("INTERNAL_ERROR", "Theme find returned unreadable output")
    assert MARKER not in resp.get_data(as_text=True)


def test_timeout_replies_504(client):
    exc = subprocess.TimeoutExpired(cmd="crossword", timeout=1)
    with patch.object(CLIAdapter, "_run_command", side_effect=exc):
        resp = _post(client, {"word": "cat"})
    assert resp.status_code == 504
    assert _error(resp) == ("TIMEOUT", "Theme find timed out")


@pytest.mark.parametrize(
    "run",
    [
        {"side_effect": RuntimeError(MARKER)},
        {"return_value": (json.dumps({"success": False, "error": MARKER}), "", 1)},
        {"return_value": (json.dumps({"success": True, "results": [{"list": MARKER, "lists": []}]}), "", 0)},
    ],
    ids=["raised", "refusal-without-a-code", "row-from-a-list-not-searched"],
)
def test_any_other_failure_replies_500_with_a_fixed_message(client, run):
    with patch.object(CLIAdapter, "_run_command", **run):
        resp = _post(client, {"word": "cat"})
    assert resp.status_code == 500
    assert _error(resp) == ("INTERNAL_ERROR", "Theme find failed")
    assert MARKER not in resp.get_data(as_text=True)
