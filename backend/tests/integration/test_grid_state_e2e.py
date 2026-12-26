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


# The blank 5x5 of ``words``: 75 or more leaves ARISE and EVERY, which cannot cross in every square.
BLANK = [["."] * 5 for _ in range(5)]


def test_argv_contract_a_minimum_score_and_the_short_entry_cut_off(words):
    from cli.src.cli import cli

    seen = {}

    def fake(args, timeout=None, check_success=True):
        seen["argv"] = list(args)
        result = CliRunner().invoke(cli, list(args))
        return result.stdout, "", result.exit_code

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        answer = CLIAdapter().grid_state({"size": 5, "grid": BLANK}, [words], min_score=75, any_score_up_to=3)

    argv = seen["argv"]
    assert "--state" in argv
    assert argv[argv.index("--min-score") + 1] == "75"
    assert argv[argv.index("--any-score-up-to") + 1] == "3"
    assert answer["success"] is True


def test_the_state_and_the_look_agree_at_the_turns_minimum_score_on_the_real_command(words):
    """Both are given with the same settings, so the verdict of the message is the verdict of a look that tries nothing."""
    from backend.assistant.state import read_state
    from backend.assistant.tools import Tools

    # Two rows of black squares between three open rows: every entry is an across one, so no crossing hides the counts.
    rows = [list(row) for row in (".....", "#####", ".....", "#####", ".....")]
    lists = {words: "mine"}

    def both(**score):
        state = read_state(5, {"entries": []}, lists, rows, [words], [], None, **score)
        look = Tools(5, {"entries": []}, lists, rows, [words], **score).run(
            "grid_report", {"squares": [], "open": [], "swap": []}
        )
        return state, look["result"]

    any_state, any_look = both()
    assert "1 Across (row 1, column 1, 5 letters), 3 left" in any_state.text
    assert (any_look["tightest"]["left"], any_look["counted"]) == (3, "words of any score")

    state, look = both(min_score=75)
    assert "1 Across (row 1, column 1, 5 letters), 2 left" in state.text
    assert "The check, which counts words of 75 or more:" in state.text
    assert (look["tightest"]["left"], look["counted"]) == (2, "words of 75 or more")

    cut_state, cut_look = both(min_score=75, any_score_up_to=5)
    assert "1 Across (row 1, column 1, 5 letters), 3 left" in cut_state.text
    assert cut_look["tightest"]["left"] == 3
    assert f"The check, which counts {cut_look['counted']}:" in cut_state.text


def test_the_words_the_assistant_is_given_come_from_the_real_command(words):
    from backend.assistant.state import read_state

    blank = [["."] * 15 for _ in range(15)]
    state = read_state(15, DOCUMENT["theme"], {words: "words"}, blank, [words], [], "1 Across")

    assert state.read is True
    assert "black squares 0 of 38 · words 30 of 78" in state.summary
    assert "Usual maximums for 15x15: 78 words, 38 black squares, 20 three-letter words." in state.text
    assert "Word lists ticked: 1 (words)." in state.text
