"""
Seam tests for ``CLIAdapter.search_area``.

The argv contract test feeds the adapter's arguments to the real click parser in-process while its grid file
still exists; the others run the real command as a subprocess. Unmarked: they run in the default suite.
"""

import json
from unittest.mock import patch

import pytest
from click.testing import CliRunner

import backend.api.fill_check_routes as fill_check_routes
import backend.core.wordlist_resolver as resolver
from backend.assistant.tools import Tools
from backend.core.cli_adapter import CLIAdapter

# An open 3x3 fills four ways: ABC/DEF/GHI and JKL/MNO/PQR, each also read downwards.
WORDS = [f"{word};90" for word in "ABC DEF GHI ADG BEH CFI".split()] + [
    f"{word};50" for word in "JKL MNO PQR JMP KNQ LOR".split()
]
GRID = {"size": 3, "grid": [["."] * 3 for _ in range(3)]}
ALL_9 = [[row, col] for row in range(3) for col in range(3)]


@pytest.fixture
def words(tmp_path, monkeypatch):
    monkeypatch.setenv("CROSSWORD_INDEX_DIR", str(tmp_path / "index"))
    path = tmp_path / "words.txt"
    path.write_text("\n".join(WORDS) + "\n")
    return str(path)


def first_rows(found):
    return [fill["words"][0]["word"] for fill in found["fills"]]


def test_argv_contract_real_click_parser_accepts_the_adapters_arguments(words):
    from cli.src.cli import cli

    seen = {}

    def fake(args, timeout=None, check_success=True):
        seen["argv"] = list(args)
        seen["result"] = CliRunner().invoke(cli, list(args))
        return seen["result"].stdout, "", seen["result"].exit_code

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        steered = CLIAdapter().search_area(
            GRID, [words], ALL_9, keep=[[1, 0, "across", "MNO"]], without=["ABC"], min_score=60, any_score_up_to=3
        )
        assert seen["result"].exit_code == 0, seen["result"].output
        options = dict(zip(seen["argv"], seen["argv"][1:]))
        plain = CLIAdapter().search_area(GRID, [words], ALL_9)

    assert seen["result"].exit_code == 0, seen["result"].output
    assert (options["--min-score"], options["--any-score-up-to"]) == ("60", "3")
    assert first_rows(steered) == ["JKL"]
    assert first_rows(plain) == ["ABC", "ADG", "JKL"]
    assert not {"--keep", "--without", "--min-score", "--any-score-up-to"} & set(seen["argv"])


def test_the_real_command_finds_the_fills(words):
    found = CLIAdapter().search_area(GRID, [words], ALL_9, min_score=90)
    assert (found["success"], found["ended"], found["dropped"]) == (True, "exhausted", 0)
    assert first_rows(found) == ["ABC", "ADG"]
    assert found["fills"][0]["letters"][0] == {"row": 0, "col": 0, "letter": "A"}


def test_argv_contract_differ_in_and_count(words):
    from cli.src.cli import cli

    asked = []

    def fake(args, timeout=None, check_success=True):
        result = CliRunner().invoke(cli, list(args))
        asked.append((list(args), timeout, result))
        return result.stdout, "", result.exit_code

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        steered = CLIAdapter().search_area(GRID, [words], ALL_9, differ_in=[1, 0, "across"], count=40)
        plain = CLIAdapter().search_area(GRID, [words], ALL_9)

    (argv, timeout, result), (plain_argv, _, plain_result) = asked
    assert result.exit_code == 0, result.output
    assert plain_result.exit_code == 0, plain_result.output
    options = dict(zip(argv, argv[1:]))
    assert (json.loads(options["--differ-in"]), options["--count"], timeout) == ([1, 0, "across"], "40", 60)
    assert (steered["differ_in"]["row"], len(steered["fills"])) == (1, 4)
    assert (plain["differ_in"]["row"], len(plain["fills"])) == (0, 3)
    assert not {"--differ-in", "--count"} & set(plain_argv)


def test_the_real_command_answers_with_the_words_of_the_named_entry(words):
    found = CLIAdapter().search_area(GRID, [words], ALL_9, min_score=90, differ_in=[1, 0, "across"], count=40)
    assert found["success"] is True, found
    rows_1 = [fill["words"][1]["word"] for fill in found["fills"]]
    assert found["differ_in_words"] == [{"word": word, "score": 90, "fill": rows_1.index(word)} for word in ("BEH", "DEF")]
    assert found["differ_in_complete"] is True
    assert found["shared_letters"] == [[1, 1, "E"]]


def test_the_route_reaches_the_real_command(words, tmp_path, monkeypatch):
    # Nothing on the way is mocked; only the folder the list names resolve in is the test's own.
    from backend.app import create_app

    (tmp_path / "comprehensive.txt").write_text("\n".join(WORDS) + "\n")
    monkeypatch.setattr(
        fill_check_routes,
        "resolve_wordlist_paths_strict",
        lambda names: resolver.resolve_wordlist_paths_strict(names, data_dir=tmp_path),
    )
    body = {**GRID, "wordlists": ["comprehensive"], "cells": ALL_9, "differ_in": [1, 0, "across"], "min_score": 90}
    with create_app(testing=True).test_client() as client:
        resp = client.post("/api/fill/search-area", json=body)
        refused = client.post("/api/fill/search-area", json={**body, "differ_in": [1, 1, "across"]})

    assert resp.status_code == 200, resp.get_data(as_text=True)
    found = resp.get_json()
    assert (found["differ_in"]["row"], found["ended"]) == (1, "exhausted")
    assert [item["word"] for item in found["differ_in_words"]] == ["BEH", "DEF"]
    assert (found["differ_in_complete"], found["shared_letters"]) == (True, [[1, 1, "E"]])
    assert refused.status_code == 400, refused.get_data(as_text=True)
    assert refused.get_json()["error"]["code"] == "INVALID_DIFFER_IN"


def test_argv_contract_ways_out_goes_without_a_clock_and_with_90_seconds(words):
    from cli.src.cli import cli

    asked = []

    def fake(args, timeout=None, check_success=True):
        result = CliRunner().invoke(cli, list(args))
        asked.append((list(args), timeout, result))
        return result.stdout, "", result.exit_code

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        CLIAdapter().search_area(GRID, [words], ALL_9)
        CLIAdapter().search_area(GRID, [words], ALL_9, ways_out=True)

    (plain, plain_timeout, _), (argv, timeout, result) = asked
    assert result.exit_code == 0, result.output
    assert (plain_timeout, timeout) == (60, 90)
    assert argv.count("--ways-out") == 1 and "--ways-out" not in plain
    assert not {"--way-seconds", "--trial-seconds"} & set(argv)


def test_the_real_command_finds_a_way_out(words):
    """
    Four entries of three letters in a ring, and no two words that start alike in the lists at 60: no fill. ADD
    and DDC, of score 42, open a second way from A to C, so it fills at 40.
    """
    ring = {"size": 3, "grid": [list("..."), list(".#."), list("...")]}
    path = words.replace("words.txt", "ring.txt")
    with open(path, "w") as listed:
        listed.write("ABB;90\nBCC;90\nCAA;90\nADD;42\nDDC;42\n")
    found = CLIAdapter().search_area(ring, [path], ALL_9, min_score=50, ways_out=True)
    assert (found["success"], found["ended"], found["fills"]) == (True, "exhausted", [])
    assert [way["min_score"] for way in found["ways_out"]["minimum"]["found"] if "min_score" in way] == [40]


def test_a_refusal_of_the_real_command_comes_back_as_it_is(words):
    refused = CLIAdapter().search_area(GRID, [words], ALL_9, keep=[[0, 0, "across", "LONGER"]])
    assert (refused["success"], refused["code"]) == (False, "INVALID_KEEP")


def test_the_assistants_tool_on_the_real_command(words):
    tools = Tools(3, {"entries": []}, {words: "mine"}, GRID["grid"], [words], min_score=60)
    corner = {"top_left": {"row": 1, "col": 1}, "bottom_right": {"row": 3, "col": 3}}
    run = tools.run("search_area", {**corner, "keep": [], "without": []})
    assert run["failed"] is False, run
    assert run["summary"] == (
        "Searched rows 1 to 3, columns 1 to 3: 2 fills found, and no other exists, "
        "counting words of 60 or more: every word was tried"
    )
    assert run["result"]["fills"][0]["words"][1] == {
        "number": 4,
        "row": 2,
        "col": 1,
        "direction": "across",
        "word": "DEF",
        "score": 90,
    }
    kept = {"row": 1, "col": 1, "direction": "across", "word": "LONGER"}
    refused = tools.run("search_area", {**corner, "keep": [kept], "without": []})
    assert (refused["failed"], refused["summary"]) == (True, "LONGER does not fit ???, the entry at 1 Across")
