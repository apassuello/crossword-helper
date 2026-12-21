"""
Seam tests for ``CLIAdapter.grid_state``: the compact state of a grid, the one the assistant is given with every message.

The argv contract test feeds the adapter's arguments to the real click parser in-process while its grid file still
exists; the other runs the real command as a subprocess. Unmarked: they run in the default suite.
"""

from unittest.mock import patch

import pytest
from click.testing import CliRunner

from backend.core.cli_adapter import CLIAdapter

WORDS = "ARISE;90\nEVERY;80\nTRIES;70\nEARN;60\nNEAR;50\nEAR;40\nPEA;40\nSEA;35\n"
ROWS = ["SEA#.", "E..#.", "A....", "#....", ".#..."]
DOCUMENT = {
    "size": 5,
    "grid": [list(row) for row in ROWS],
    "theme": {"entries": [{"text": "Sea"}, {"text": "Moon pie"}]},
    "locked": [[0, 0], [0, 1], [0, 2]],
}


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

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        answer = CLIAdapter().grid_state(DOCUMENT, [words])

    assert seen["result"].exit_code == 0, seen["result"].output
    assert seen["argv"][0] == "grid-report"
    assert "--state" in seen["argv"]
    assert {"--add", "--remove"}.isdisjoint(seen["argv"])
    assert answer["success"] is True
    assert "entries" not in answer
    assert [(w["text"], w["direction"], w["locked"]) for w in answer["theme"]["on_grid"]] == [
        ("Sea", "across", True),
        ("Sea", "down", False),
    ]


def test_the_state_on_the_real_command_carries_the_marks_and_the_theme_set(words):
    answer = CLIAdapter().grid_state(DOCUMENT, [words])

    assert answer["success"] is True
    assert answer["rows"] == ROWS
    assert answer["theme"] == {
        "on_grid": [
            {"text": "Sea", "number": 1, "direction": "across", "row": 0, "col": 0, "length": 3, "locked": True},
            {"text": "Sea", "number": 1, "direction": "down", "row": 0, "col": 0, "length": 3, "locked": False},
        ],
        "off_grid": [{"text": "Moon pie", "length": 7}],
        "aside": [],
    }
    assert answer["off_list"] == []
    # The proof empties 6 Across first: a dead end, which leaves no count to rank.
    assert answer["refuted"] is True
    assert (answer["dead_entry"]["number"], answer["dead_entry"]["direction"]) == (6, "across")
    assert answer["tightest"] == []
    assert "entries" not in answer


def test_the_words_the_assistant_is_given_come_from_the_real_command(words):
    from backend.assistant.state import read_state

    blank = [["."] * 15 for _ in range(15)]
    state = read_state(15, DOCUMENT["theme"], {words: "words"}, blank, [words], [], "1 Across")

    assert state.read is True
    assert "black squares 0 of 38 · words 30 of 78" in state.summary
    assert "Usual maximums for 15x15: 78 words, 38 black squares, 20 three-letter words." in state.text
    assert "Word lists ticked: 1 (words)." in state.text
