"""
Seam tests for ``CLIAdapter.search_area``.

The argv contract test feeds the adapter's arguments to the real click parser in-process while its grid file
still exists; the others run the real command as a subprocess. Unmarked: they run in the default suite.
"""

from unittest.mock import patch

import pytest
from click.testing import CliRunner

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
