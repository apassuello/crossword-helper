"""
Real-subprocess seam test for POST /api/theme/fit: Flask test client, real CLIAdapter, real command.
Only the folder the list names resolve in is the test's own. In the argv contract test the adapter's argv
goes to the real click parser in this process, while the adapter's grid file still exists.

Deliberately UNMARKED (no `slow`): it must run in the default suite.
"""

import json
from unittest.mock import patch

import pytest
from click.testing import CliRunner

import backend.api.fill_check_routes as fill_check_routes
import backend.core.wordlist_resolver as resolver
from backend.core.cli_adapter import CLIAdapter

# XYZ, in no list, has two places that hold in the open 3x3 and four the proof refutes (cli/tests/unit/test_placement.py).
WORDS = [f"{w};50" for w in "ABC DEF GHI ADG BEH CFI ADX BEY CFZ XST YUV ZWA SBB BUB BBW TBB BVB BBA".split()]
WEAK = ["GDX;20", "HEY;20", "IFZ;20"]
BODY = {"size": 3, "grid": [["."] * 3 for _ in range(3)], "theme": {"entries": [{"text": "x-y z"}]}}


@pytest.fixture
def ask(tmp_path, monkeypatch):
    from backend.app import create_app

    (tmp_path / "comprehensive.txt").write_text("\n".join(WORDS + WEAK) + "\n")
    monkeypatch.setattr(
        fill_check_routes,
        "resolve_wordlist_paths_strict",
        lambda names: resolver.resolve_wordlist_paths_strict(names, data_dir=tmp_path),
    )
    with create_app(testing=True).test_client() as client:

        def post(**change):
            return client.post("/api/theme/fit", data=json.dumps({**BODY, **change}), content_type="application/json")

        yield post


def test_the_list_with_its_places_then_the_same_at_a_minimum_score(ask):
    resp = ask()
    assert resp.status_code == 200, resp.get_json()
    found = resp.get_json()
    assert found["counts"] == {"words": 0, "of": 1, "squares": 0}
    places = found["entries"][0]["places"]
    assert [place["dead_end"] for place in places] == [False, False, True, True, True, True]
    assert [(crossing["count"], crossing["count_any"]) for crossing in places[0]["crossings"]] == [(2, 2)] * 3

    at_50 = ask(min_score=50).get_json()["entries"][0]["places"]
    assert [(crossing["count"], crossing["count_any"]) for crossing in at_50[0]["crossings"]] == [(1, 2)] * 3

    # Every entry of the 3x3 has three letters: with the cut-off at 3, every one counts every word again.
    cut_off = ask(min_score=50, any_score_up_to=3).get_json()["entries"][0]["places"]
    assert [(crossing["count"], crossing["count_any"]) for crossing in cut_off[0]["crossings"]] == [(2, 2)] * 3


def test_a_theme_set_the_command_refuses_is_a_400_with_its_code(ask):
    resp = ask(theme={"entries": [{"text": "XYZ", "aside": "yes"}]})
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVALID_THEME"


# Two rows of a 7x7, each with two entries of three letters that nothing crosses; row 0 and row 6 of the grid.
WALLED = [list(row) for row in ["...#...", *["#######"] * 5, "...#..."]]


@pytest.mark.parametrize("word", ["x-y z", ""], ids=["a word", "an empty string"])
def test_argv_contract_real_click_parser_accepts_the_adapters_word(tmp_path, word):
    from cli.src.cli import cli

    words = tmp_path / "words.txt"
    words.write_text("\n".join(WORDS) + "\n")
    seen = {}

    def fake(args, timeout=None, check_success=True, **run_options):
        seen["argv"] = list(args)
        seen["result"] = CliRunner().invoke(cli, list(args))
        return seen["result"].stdout, "", seen["result"].exit_code

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        answer = CLIAdapter().theme_fit({"size": 7, "grid": WALLED}, [str(words)], word=word)

    assert seen["argv"][seen["argv"].index("--word") + 1] == word
    if word:
        assert seen["result"].exit_code == 0, seen["result"].output
        assert [entry["normalized"] for entry in answer["entries"]] == ["XYZ"]
    else:
        assert answer == {"success": False, "code": "INVALID_WORD", "error": "The word needs three letters or more"}


def test_a_word_is_answered_alone_with_the_corners_of_each_place(ask):
    resp = ask(size=7, grid=WALLED, theme={"entries": [{"text": "ABC"}]}, word="x-y z")
    assert resp.status_code == 200, resp.get_json()
    found = resp.get_json()
    assert [entry["normalized"] for entry in found["entries"]] == ["XYZ"]
    assert found["pattern_in"] is True
    assert found["corners_timed_out"] is False
    assert [corner["state"] for corner in found["corners"]] == ["fill"] * 4
    places = found["entries"][0]["places"]
    assert [(place["row"], place["col"]) for place in places] == [(0, 0), (0, 4), (6, 0), (6, 4)]
    # The word fills the corner it is written in.
    assert [[corner["state"] for corner in place["corners"]] for place in places] == [
        ["full", "fill", "fill", "fill"],
        ["fill", "full", "fill", "fill"],
        ["fill", "fill", "full", "fill"],
        ["fill", "fill", "fill", "full"],
    ]


def test_a_word_of_two_letters_is_a_400_with_the_command_s_code_and_message(ask):
    resp = ask(word="AB")
    assert resp.status_code == 400
    assert resp.get_json() == {"error": {"code": "INVALID_WORD", "message": "The word needs three letters or more"}}
