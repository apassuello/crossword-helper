"""
Seam tests for ``CLIAdapter.grid_report`` and the theme assistant's tool of that name.

The argv contract test feeds the adapter's arguments to the real click parser in-process while its grid file
still exists; the others run the real command as a subprocess. Unmarked: they run in the default suite.
"""

from unittest.mock import patch

import pytest
from click.testing import CliRunner

from backend.assistant.tools import Tools
from backend.core.cli_adapter import CLIAdapter

WORDS = "ARISE;90\nEVERY;80\nTRIES;70\nEARN;60\nNEAR;50\nEAR;40\nPEA;40\nSEA;35\n"
BLANK = [["."] * 5 for _ in range(5)]


@pytest.fixture
def words(tmp_path, monkeypatch):
    monkeypatch.setenv("CROSSWORD_INDEX_DIR", str(tmp_path / "index"))
    path = tmp_path / "words.txt"
    path.write_text(WORDS)
    return str(path)


def test_argv_contract_real_click_parser_accepts_the_adapters_arguments(words):
    from cli.src.cli import cli

    seen = {}

    def fake(args, timeout=None, check_success=True):
        seen["argv"] = list(args)
        seen["result"] = CliRunner().invoke(cli, list(args))
        return seen["result"].stdout, "", seen["result"].exit_code

    document = {"size": 5, "grid": BLANK, "theme": {"entries": [{"text": "Arise"}]}}
    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        answer = CLIAdapter().grid_report(document, [words], squares=[[0, 4]])
        plain = CLIAdapter().grid_report(document, [words])

    assert seen["result"].exit_code == 0, seen["result"].output
    assert answer["added"] == [{"row": 0, "col": 4}, {"row": 4, "col": 0}]
    assert "added" not in plain
    assert "--add" not in seen["argv"]


def test_argv_contract_real_click_parser_accepts_squares_to_open(words):
    from cli.src.cli import cli

    seen = {}

    def fake(args, timeout=None, check_success=True):
        seen["argv"] = list(args)
        seen["result"] = CliRunner().invoke(cli, list(args))
        return seen["result"].stdout, "", seen["result"].exit_code

    grid = [list(row) for row in ("#....", ".....", ".....", ".....", "....#")]
    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        moved = CLIAdapter().grid_report({"size": 5, "grid": grid}, [words], squares=[[0, 4]], remove=[[0, 0]])
        assert seen["result"].exit_code == 0, seen["result"].output
        plain = CLIAdapter().grid_report({"size": 5, "grid": grid}, [words])

    assert moved["removed"] == [{"row": 0, "col": 0}, {"row": 4, "col": 4}]
    assert moved["added"] == [{"row": 0, "col": 4}, {"row": 4, "col": 0}]
    assert moved["rows"] == ["....#", ".....", ".....", ".....", "#...."]
    assert "removed" not in plain
    assert "--remove" not in seen["argv"]


def test_the_tool_on_the_real_command_opens_squares_and_blacks_none(words):
    """An opening alone: the answer still has "added", which the tool's line reads."""
    grid = [list(row) for row in ("SEA#.", ".....", "#...#", ".....", ".#...")]
    tools = Tools(5, {"entries": [{"text": "Sea"}]}, {words: "mine"}, grid, [words])

    run = tools.run("grid_report", {"squares": [], "open": [{"row": 1, "col": 4}, {"row": 3, "col": 1}], "swap": []})

    assert run["failed"] is False, run
    result = run["result"]
    assert result["rows"] == ["SEA#.", ".....", ".....", ".....", ".#..."]
    assert result["removed"] == [{"row": 3, "col": 1}, {"row": 3, "col": 5}]
    assert result["added"] == []
    assert result["refused"] == [{"row": 1, "col": 4, "why": "it ends a theme entry"}]
    assert run["summary"] == "Tried opening 2 black squares in the grid, mirror squares included"


def test_the_tool_on_the_real_command_counts_rows_and_columns_from_one(words):
    grid = [list(row) for row in BLANK]
    grid[2] = list("ARISE")
    tools = Tools(5, {"entries": [{"text": "Arise"}]}, {words: "mine"}, grid, [words])

    run = tools.run("grid_report", {"squares": [{"row": 1, "col": 5}, {"row": 3, "col": 1}], "open": [], "swap": []})

    assert run["failed"] is False, run
    result = run["result"]
    assert result["rows"] == ["....#", ".....", "ARISE", ".....", "#...."]
    assert result["added"] == [{"row": 1, "col": 5}, {"row": 5, "col": 1}]
    assert result["refused"] == [{"row": 3, "col": 1, "why": "it holds a letter"}]
    (placed,) = [e for e in result["entries"] if e["pattern"] == "ARISE"]
    assert (placed["row"], placed["col"], placed["length"], placed["theme"]) == (3, 1, 5, True)


def test_a_refusal_of_the_command_is_a_failed_run_that_names_the_list_not_its_path(tmp_path):
    broken = tmp_path / "broken.txt"
    broken.write_bytes(b"caf\xe9;50\n")
    run = Tools(5, {"entries": []}, {str(broken): "mine"}, BLANK, [str(broken)]).run(
        "grid_report", {"squares": [], "open": [], "swap": []}
    )
    assert run["failed"] is True
    assert run["summary"] == "mine is not UTF-8 text"


def test_argv_contract_real_click_parser_accepts_a_minimum_score(words):
    from cli.src.cli import cli

    seen = {}

    def fake(args, timeout=None, check_success=True):
        seen["argv"] = list(args)
        seen["result"] = CliRunner().invoke(cli, list(args))
        return seen["result"].stdout, "", seen["result"].exit_code

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        found = CLIAdapter().grid_report({"size": 5, "grid": BLANK}, [words], min_score=75)

    assert seen["argv"][seen["argv"].index("--min-score") + 1] == "75"
    assert seen["result"].exit_code == 0, seen["result"].output
    assert found["entries"][0]["fits"] == 2  # ARISE and EVERY; TRIES is at 70


def test_the_tool_on_the_real_command_counts_the_words_of_the_turn_s_minimum(words):
    look = {"squares": [], "open": [], "swap": []}
    every = Tools(5, {"entries": []}, {words: "mine"}, BLANK, [words]).run("grid_report", look)
    at_75 = Tools(5, {"entries": []}, {words: "mine"}, BLANK, [words], min_score=75).run("grid_report", look)
    assert (every["failed"], at_75["failed"]) == (False, False)
    assert (every["result"]["entries"][0]["fits"], at_75["result"]["entries"][0]["fits"]) == (3, 2)


def test_argv_contract_real_click_parser_accepts_a_short_entry_cut_off(words):
    from cli.src.cli import cli

    seen = {}

    def fake(args, timeout=None, check_success=True):
        seen["argv"] = list(args)
        seen["result"] = CliRunner().invoke(cli, list(args))
        return seen["result"].stdout, "", seen["result"].exit_code

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        found = CLIAdapter().grid_report({"size": 5, "grid": BLANK}, [words], min_score=75, any_score_up_to=5)

    assert seen["argv"][seen["argv"].index("--any-score-up-to") + 1] == "5"
    assert seen["result"].exit_code == 0, seen["result"].output
    assert found["entries"][0]["fits"] == 3  # TRIES, at 70, counts in an entry of five letters


def test_the_tool_on_the_real_command_counts_every_word_of_a_short_entry(words):
    look = {"squares": [], "open": [], "swap": []}
    at_75 = Tools(5, {"entries": []}, {words: "mine"}, BLANK, [words], min_score=75).run("grid_report", look)
    cut = Tools(5, {"entries": []}, {words: "mine"}, BLANK, [words], min_score=75, any_score_up_to=5).run("grid_report", look)
    assert (at_75["failed"], cut["failed"]) == (False, False)
    assert (at_75["result"]["entries"][0]["fits"], cut["result"]["entries"][0]["fits"]) == (2, 3)


def test_the_tool_on_the_real_command_swaps_two_marked_words(words):
    grid = [list(row) for row in ("START", ".#...", ".....", "...#.", "COMET")]
    marked = [[row, col] for row in (0, 4) for col in range(5)]
    theme = {"entries": [{"text": "Start"}, {"text": "Comet"}]}
    tools = Tools(5, theme, {words: "mine"}, grid, [words], locked=marked)
    swap = [{"row": 1, "col": 3, "direction": "across"}, {"row": 5, "col": 1, "direction": "across"}]

    run = tools.run("grid_report", {"squares": [], "open": [], "swap": swap})

    assert run["failed"] is False, run
    result = run["result"]
    assert result["rows"] == ["COMET", ".#...", ".....", "...#.", "START"]
    shape = {"direction": "across", "col": 1, "length": 5, "complete": True, "marked": True}
    assert result["swap"] == {
        "done": True,
        "why": None,
        "words": [{**shape, "number": 1, "row": 1, "pattern": "START"}, {**shape, "number": 9, "row": 5, "pattern": "COMET"}],
        "blocked": [],
    }
    assert run["summary"] == "Tried a swap of START and COMET"
