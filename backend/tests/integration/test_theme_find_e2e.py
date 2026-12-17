"""
Real-subprocess seam tests for POST /api/theme/find (theme-assistant spec, section 3.5).

Flask test client -> real CLIAdapter -> real CLI subprocess. Nothing is mocked, except in the argv
contract test, which captures the adapter's argv and feeds it to the real click parser in-process.
Some tests point the shared list function at a folder of their own.

Deliberately UNMARKED (no `slow`): it must run in the default suite.
"""

import json
from unittest.mock import patch

import pytest
from click.testing import CliRunner

import backend.api.theme_routes as theme_routes
import backend.core.wordlist_resolver as resolver
from backend.core.cli_adapter import CLIAdapter

URL = "/api/theme/find"


@pytest.fixture
def client():
    from backend.app import create_app

    app = create_app(testing=True)
    with app.test_client() as c:
        yield c


@pytest.fixture
def own_lists(tmp_path, monkeypatch):
    """A word-list folder without the phrase list, which the route is pointed at."""
    (tmp_path / "comprehensive.txt").write_text("cat nap,80\nscatter plot,60\ndog,10\n")
    (tmp_path / "broken.txt").write_bytes(b"caf\xe9 cat,50\n")
    monkeypatch.setattr(
        theme_routes,
        "theme_search_lists",
        lambda names: resolver.theme_search_lists(names, data_dir=tmp_path),
        raising=False,
    )
    return tmp_path


def _post(client, body):
    return client.post(URL, data=json.dumps(body), content_type="application/json")


def test_argv_contract_real_click_parser_accepts_the_adapters_arguments(tmp_path):
    """Parse the actual argv, with every option given, not just --help."""
    from cli.src.cli import cli

    words = tmp_path / "words.txt"
    words.write_text("batting,70\nboating\nking,20\n")
    seen = {}

    def fake(args, timeout=None, check_success=True):
        seen["argv"] = list(args)
        return "{}", "", 0

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        CLIAdapter().theme_find("-ing", [str(words)], at="end", lengths=[4, 7], max_results=2)

    result = CliRunner().invoke(cli, seen["argv"])

    assert result.exit_code == 0, result.output
    found = json.loads(result.output)
    assert (found["word"], found["at"], found["lengths"]) == ("-ing", "end", [4, 7])
    assert (found["total"], found["truncated"], len(found["results"])) == (3, True, 2)


@pytest.mark.parametrize(
    "body",
    [{"word": "cat", "wordlists": ["comprehensive"]}, {"word": "cat"}],
    ids=["named", "default"],
)
def test_a_search_of_the_real_lists_reaches_the_browser_with_names_and_no_path(client, body):
    resp = _post(client, body)
    assert resp.status_code == 200
    found = resp.get_json()
    assert found["searched"] == ["comprehensive", "broda"]
    # CAT has no score in comprehensive.txt, and broda.owl holds the same entry.
    assert found["results"][0] == {
        "text": "CAT",
        "normalized": "CAT",
        "length": 3,
        "score": None,
        "list": "comprehensive",
        "lists": ["comprehensive", "broda"],
        "match": "exact",
    }
    assert {row["list"] for row in found["results"]} == {"comprehensive", "broda"}
    assert {name for row in found["results"] for name in row["lists"]} == {"comprehensive", "broda"}


def test_without_the_phrase_list_the_named_list_alone_is_searched(client, own_lists):
    resp = _post(client, {"word": "cat"})
    assert resp.status_code == 200
    assert resp.get_json() == {
        "success": True,
        "word": "cat",
        "normalized": "CAT",
        "at": "any",
        "lengths": [],
        "total": 2,
        "truncated": False,
        "results": [
            {
                "text": "cat nap",
                "normalized": "CATNAP",
                "length": 6,
                "score": 80,
                "list": "comprehensive",
                "lists": ["comprehensive"],
                "match": "word",
            },
            {
                "text": "scatter plot",
                "normalized": "SCATTERPLOT",
                "length": 11,
                "score": 60,
                "list": "comprehensive",
                "lists": ["comprehensive"],
                "match": "letters",
            },
        ],
        "searched": ["comprehensive"],
    }


@pytest.mark.parametrize(
    "body, code",
    [
        ({"word": "a"}, "INVALID_WORD"),
        ({"word": ""}, "INVALID_WORD"),
        ({"word": "cat", "at": "middle"}, "INVALID_OPTION"),
        ({"word": "cat", "at": "--"}, "INVALID_OPTION"),
        ({"word": "cat", "at": 3}, "INVALID_OPTION"),
        ({"word": "cat", "at": None}, "INVALID_OPTION"),
        ({"word": "cat", "lengths": [2]}, "INVALID_OPTION"),
        ({"word": "cat", "lengths": [True]}, "INVALID_OPTION"),
        ({"word": "cat", "max_results": 0}, "INVALID_OPTION"),
        ({"word": "cat", "max_results": -1}, "INVALID_OPTION"),
        ({"word": "cat", "max_results": True}, "INVALID_OPTION"),
        ({"word": "cat", "max_results": 5.0}, "INVALID_OPTION"),
        ({"word": "cat", "max_results": None}, "INVALID_OPTION"),
    ],
    ids=lambda v: json.dumps(v) if isinstance(v, dict) else v,
)
def test_a_value_the_command_refuses_is_a_400_with_its_code(client, own_lists, body, code):
    resp = _post(client, body)
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == code


def test_a_list_the_command_cannot_read_is_a_400_that_holds_no_path(client, own_lists):
    resp = _post(client, {"word": "cat", "wordlists": ["broken"]})
    assert resp.status_code == 400
    error = resp.get_json()["error"]
    assert error["code"] == "INVALID_WORDLIST"
    assert "broken" in error["message"]
    assert str(own_lists) not in error["message"]
    assert own_lists.name not in error["message"]
