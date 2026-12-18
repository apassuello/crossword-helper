"""
Tests for ``crossword fill-area``: the command on real files with the real fill engines.

As in ``test_rank_words_command.py``: ``CliRunner``, files in ``tmp_path``, the parsed JSON compared. Which
starting words are chosen and which fills are kept is ``test_fill_area.py``'s; here it is what the command
reads, runs and prints.

The words fill an open 3x3 four ways: ABC/DEF/GHI and JKL/MNO/PQR, each also read downwards. The first
six words score 90 and the others 50, so row 0 takes ABC, ADG, JKL, JMP in that order.
"""

import json

import pytest
from click.testing import CliRunner

from cli.src.cli import cli
from cli.src.fill.pattern_matcher import PatternMatcher
from cli.src.fill.trie_pattern_matcher import TriePatternMatcher

OPEN_3 = ["...", "...", "..."]
WORDS = [f"{w};90" for w in "ABC DEF GHI ADG BEH CFI".split()] + [f"{w};50" for w in "JKL MNO PQR JMP KNQ LOR".split()]
ALL_9 = [[row, col] for row in range(3) for col in range(3)]


@pytest.fixture
def files(tmp_path):
    def write(rows=OPEN_3, letters=None, words=WORDS):
        cells = [list(row) for row in rows]
        for (row, col), letter in (letters or {}).items():
            cells[row][col] = letter
        grid = tmp_path / "grid.json"
        grid.write_text(json.dumps({"size": len(cells), "grid": cells}))
        listed = tmp_path / "words.txt"
        listed.write_text("\n".join(words) + "\n")
        return str(grid), str(listed)

    return write


def run(grid, words, cells, *args, tmp_path=None):
    command = ["fill-area", grid, "--cells", cells if isinstance(cells, str) else json.dumps(cells), *args]
    if words:
        command += ["-w", words]
    if tmp_path is not None:
        command += ["--index-dir", str(tmp_path / "index")]
    return CliRunner().invoke(cli, command)


def answer(result, exit_code=0):
    assert result.exit_code == exit_code, result.output
    return json.loads(result.stdout)


def refusal(result, code):
    found = answer(result, exit_code=1)
    assert set(found) == {"success", "code", "error"}
    assert (found["success"], found["code"]) == (False, code)
    assert found["error"]
    return found["error"]


def rows_of(alternative, size=3):
    rows = [["."] * size for _ in range(size)]
    for cell in alternative["letters"]:
        rows[cell["row"]][cell["col"]] = cell["letter"]
    return ["".join(row) for row in rows]


def test_three_fills_of_the_area_each_from_another_word_of_its_longest_entry(files, tmp_path):
    found = answer(run(*files(), ALL_9, tmp_path=tmp_path))

    assert set(found) == {"success", "refuted", "entry", "cells", "alternatives", "tried"}
    assert found["success"] is True and found["refuted"] is False
    assert found["entry"] == {
        "row": 0,
        "col": 0,
        "direction": "across",
        "length": 3,
        "pattern": "???",
        "cells": [[0, 0], [0, 1], [0, 2]],
    }
    assert found["cells"] == ALL_9
    assert [(a["word"], rows_of(a)) for a in found["alternatives"]] == [
        ("ABC", ["ABC", "DEF", "GHI"]),
        ("ADG", ["ADG", "BEH", "CFI"]),
        ("JKL", ["JKL", "MNO", "PQR"]),
    ]
    assert all(set(a) == {"word", "letters", "seconds"} and a["seconds"] >= 0 for a in found["alternatives"])
    assert found["tried"] == 3


@pytest.mark.parametrize("algorithm", ["repair", "trie", "regex", "beam", "hybrid"])
def test_the_algorithm_named_runs_the_fills(files, tmp_path, algorithm):
    found = answer(run(*files(), ALL_9, "--algorithm", algorithm, "--count", "1", tmp_path=tmp_path))

    assert [(a["word"], rows_of(a)) for a in found["alternatives"]] == [("ABC", ["ABC", "DEF", "GHI"])]


@pytest.mark.parametrize("algorithm", ["regex", "trie", "beam", "repair", "hybrid"])
def test_the_lists_matcher_is_built_once_for_all_the_fills(files, tmp_path, monkeypatch, algorithm):
    # With a large list one build takes seconds, and each fill used to pay it under regex and trie.
    built = []
    for matcher in (PatternMatcher, TriePatternMatcher):
        original = matcher.__init__
        monkeypatch.setattr(
            matcher, "__init__", lambda self, *args, _init=original, **kw: (built.append(1), _init(self, *args, **kw))[1]
        )

    found = answer(run(*files(), ALL_9, "--algorithm", algorithm, tmp_path=tmp_path))

    assert found["tried"] == 3
    assert len(built) == 1


def test_only_the_cells_asked_for_come_back(files, tmp_path):
    found = answer(run(*files(), [[0, 0], [0, 1], [1, 0], [1, 1]], "--count", "2", tmp_path=tmp_path))

    assert found["cells"] == [[0, 0], [0, 1], [1, 0], [1, 1]]
    assert [rows_of(a) for a in found["alternatives"]] == [["AB.", "DE.", "..."], ["AD.", "BE.", "..."]]


def test_a_letter_in_the_grid_is_no_part_of_the_area_and_every_alternative_agrees_with_it(files, tmp_path):
    # That the fills get the I locked is test_fill_area.py's, where the grid handed over is seen.
    grid, words = files(letters={(2, 2): "I"})

    found = answer(run(grid, words, ALL_9, tmp_path=tmp_path))

    assert [[2, 2]] == [cell for cell in ALL_9 if cell not in found["cells"]]
    assert [(a["word"], rows_of(a)) for a in found["alternatives"]] == [
        ("ABC", ["ABC", "DEF", "GH."]),
        ("ADG", ["ADG", "BEH", "CF."]),
    ]


def test_the_minimum_score_holds_for_the_starting_words(files, tmp_path):
    found = answer(run(*files(), ALL_9, "--min-score", "60", tmp_path=tmp_path))

    assert [a["word"] for a in found["alternatives"]] == ["ABC", "ADG"]
    assert found["tried"] == 2


def test_the_minimum_score_holds_for_the_fills_too(files, tmp_path):
    # ABC alone reaches 60; the words that would finish its fill do not. The trie engine is named because
    # it ends a search with no fill at once, where repair runs out its time limit.
    words = ["ABC;90"] + [f"{w};50" for w in "DEF GHI ADG BEH CFI".split()]
    trie = ("--algorithm", "trie")

    found = answer(run(*files(words=words), ALL_9, "--min-score", "60", *trie, tmp_path=tmp_path))

    assert (found["alternatives"], found["tried"]) == ([], 1)
    assert len(answer(run(*files(words=words), ALL_9, "--min-score", "50", *trie, tmp_path=tmp_path))["alternatives"]) == 2


def run_apart(capsys, grid, words, *options, tmp_path):
    """``(stdout, stderr)`` of the command. Not through ``CliRunner``: Click 8.1's mixes the two."""
    command = ["fill-area", grid, "-w", words, "--index-dir", str(tmp_path / "index"), "--cells", *options]
    capsys.readouterr()
    cli.main(command, standalone_mode=False)
    return capsys.readouterr()


def test_with_json_output_each_alternative_is_also_reported_on_stderr_as_a_running_progress_event(files, tmp_path, capsys):
    out, err = run_apart(capsys, *files(), ALL_9, "--json-output", tmp_path=tmp_path)

    found = json.loads(out)
    reported = [json.loads(line) for line in err.splitlines()]
    assert [(event["type"], event["status"]) for event in reported] == [("progress", "running")] * 3
    assert [event["data"] for event in reported] == [{"alternative": a} for a in found["alternatives"]]
    assert [a["word"] for a in found["alternatives"]] == ["ABC", "ADG", "JKL"]
    # The backend keeps a running event's progress from going down, and ends a stream at 100.
    progress = [event["progress"] for event in reported]
    assert progress == sorted(set(progress)) and 0 < progress[0] and progress[-1] < 100


def test_without_json_output_nothing_is_written_to_stderr(files, tmp_path, capsys):
    out, err = run_apart(capsys, *files(), ALL_9, tmp_path=tmp_path)

    assert len(json.loads(out)["alternatives"]) == 3
    assert err == ""


def test_the_grid_file_is_left_as_it_was(files, tmp_path):
    grid, words = files()
    before = open(grid).read()

    answer(run(grid, words, ALL_9, "--count", "1", tmp_path=tmp_path))

    assert open(grid).read() == before


def test_a_dead_end_gets_no_alternative(files, tmp_path):
    found = answer(run(*files(letters={(1, 1): "Z"}), ALL_9, tmp_path=tmp_path))

    assert (found["refuted"], found["alternatives"], found["tried"]) == (True, [], 0)


def test_cells_that_cannot_be_read_are_refused(files, tmp_path):
    assert "--cells" in refusal(run(*files(), "nope", tmp_path=tmp_path), "INVALID_AREA")


def test_a_cell_outside_the_grid_is_refused(files, tmp_path):
    refusal(run(*files(), [[0, 0], [3, 0]], tmp_path=tmp_path), "INVALID_AREA")


def test_no_word_list_is_refused(files, tmp_path):
    grid, _ = files()
    refusal(run(grid, None, ALL_9, tmp_path=tmp_path), "NO_WORDLIST")


def test_a_word_list_that_is_not_there_is_refused(files, tmp_path):
    grid, _ = files()
    refusal(run(grid, str(tmp_path / "missing.txt"), ALL_9, tmp_path=tmp_path), "INVALID_WORDLIST")


def test_a_grid_file_that_is_not_json_is_refused(files, tmp_path):
    grid, words = files()
    open(grid, "w").write("not json")
    refusal(run(grid, words, ALL_9, tmp_path=tmp_path), "INVALID_GRID")


def test_a_time_limit_under_what_the_engines_accept_is_refused_by_the_option(files, tmp_path):
    result = run(*files(), ALL_9, "--timeout", "9", tmp_path=tmp_path)

    assert result.exit_code == 2  # click's own refusal of an option value
