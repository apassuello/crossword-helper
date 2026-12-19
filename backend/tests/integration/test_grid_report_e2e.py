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


def test_the_tool_on_the_real_command_counts_rows_and_columns_from_one(words):
    grid = [list(row) for row in BLANK]
    grid[2] = list("ARISE")
    tools = Tools(5, {"entries": [{"text": "Arise"}]}, {words: "mine"}, grid, [words])

    run = tools.run("grid_report", {"squares": [{"row": 1, "col": 5}, {"row": 3, "col": 1}]})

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
    run = Tools(5, {"entries": []}, {str(broken): "mine"}, BLANK, [str(broken)]).run("grid_report", {"squares": []})
    assert run["failed"] is True
    assert run["summary"] == "mine is not UTF-8 text"
