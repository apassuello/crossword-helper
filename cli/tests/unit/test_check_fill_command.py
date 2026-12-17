"""
Tests for ``crossword check-fill`` (milestone 2 core plan, ``docs/superpowers/plans/2026-12-17-milestone-2-core.md``).

Every test drives the command through ``CliRunner`` on a grid file and list files it writes in
``tmp_path``, and compares the parsed JSON. An answer is compared whole, so a stray or a missing key
fails. A refusal is compared on its keys (exactly ``success``, ``code`` and ``error``), its code and a
non-empty ``error``: the wording of ``error`` is not specified.

The grid is FIX-A of ``test_fillability.py`` (5x5, black squares at cells 3, 8, 15 and 21) and the list is
its fourteen words, so each expected entry is the one that file's ``TestCheckFill`` derives by hand.
"""

import json

import pytest
from click.testing import CliRunner

from cli.src.cli import cli

FIX_A = [
    "...#.",
    "...#.",
    ".....",
    "#....",
    ".#...",
]

WORDS = [
    ("ARISE", 90),
    ("EVERY", 80),
    ("TRIES", 70),
    ("EARN", 60),
    ("NEAR", 50),
    ("EAR", 40),
    ("PEA", 40),
    ("SEA", 35),
    ("SPA", 30),
    ("PAR", 30),
    ("PET", 25),
    ("SET", 25),
    ("SAP", 20),
    ("SPY", 20),
]

ROW_2_ACROSS = {
    "row": 2,
    "col": 0,
    "direction": "across",
    "length": 5,
    "pattern": "?????",
    "cells": [[2, 0], [2, 1], [2, 2], [2, 3], [2, 4]],
}


def write_grid(tmp_path, letters=None, rows=FIX_A, name="grid.json"):
    """A grid file of ``rows`` with ``letters`` (``{(row, col): letter}``) typed in."""
    cells = [list(row) for row in rows]
    for (row, col), letter in (letters or {}).items():
        cells[row][col] = letter
    path = tmp_path / name
    path.write_text(json.dumps({"size": len(cells), "grid": cells}))
    return str(path)


def write_list(tmp_path, name, words):
    """A list file of ``(word, score)`` lines in the ``WORD;SCORE`` form."""
    path = tmp_path / name
    path.write_text("".join(f"{word};{score}\n" for word, score in words))
    return str(path)


def run(*args):
    return CliRunner().invoke(cli, ["check-fill", *args])


def answer(result, exit_code=0):
    assert result.exit_code == exit_code, result.output
    return json.loads(result.stdout)


def refusal(result, code):
    found = answer(result, exit_code=1)
    assert set(found) == {"success", "code", "error"}
    assert (found["success"], found["code"]) == (False, code)
    assert isinstance(found["error"], str) and found["error"]
    return found


class TestTheCheck:
    def test_an_open_grid_has_no_dead_end(self, tmp_path):
        words = write_list(tmp_path, "words.txt", WORDS)
        assert answer(run(write_grid(tmp_path), "-w", words)) == {"success": True, "refuted": False, "entry": None}

    def test_the_entry_the_proof_empties_first_is_reported_whole(self, tmp_path):
        # A at row 0, column 4 leaves ARISE down the last column, so row 2 must end in I: no word does.
        words = write_list(tmp_path, "words.txt", WORDS)
        found = answer(run(write_grid(tmp_path, {(0, 4): "A"}), "-w", words))
        assert found == {"success": True, "refuted": True, "entry": ROW_2_ACROSS}

    def test_the_pattern_shows_the_letters_typed_in_the_entry(self, tmp_path):
        # No three-letter word starts with A: 1 Across is dead on its own pattern.
        words = write_list(tmp_path, "words.txt", WORDS)
        found = answer(run(write_grid(tmp_path, {(0, 0): "a"}), "-w", words))
        assert found["entry"] == {
            "row": 0,
            "col": 0,
            "direction": "across",
            "length": 3,
            "pattern": "A??",
            "cells": [[0, 0], [0, 1], [0, 2]],
        }

    def test_json_output_is_accepted_and_changes_nothing(self, tmp_path):
        words = write_list(tmp_path, "words.txt", WORDS)
        grid = write_grid(tmp_path, {(0, 4): "A"})
        assert answer(run(grid, "-w", words, "--json-output")) == answer(run(grid, "-w", words))

    def test_words_of_any_score_count(self, tmp_path):
        # A floor of 30, the pattern matcher's default, would leave this list empty.
        words = write_list(tmp_path, "words.txt", [(word, 1) for word, _ in WORDS])
        assert answer(run(write_grid(tmp_path), "-w", words))["refuted"] is False

    def test_the_lists_given_are_read_together(self, tmp_path):
        short = write_list(tmp_path, "short.txt", [pair for pair in WORDS if len(pair[0]) < 5])
        long = write_list(tmp_path, "long.txt", [pair for pair in WORDS if len(pair[0]) == 5])
        grid = write_grid(tmp_path)
        alone = answer(run(grid, "-w", short))
        assert (alone["refuted"], alone["entry"]) == (True, ROW_2_ACROSS)
        assert answer(run(grid, "-w", short, "-w", long))["refuted"] is False

    def test_a_finished_entry_that_is_not_in_the_lists_is_accepted(self, tmp_path):
        # SPY and SAP cross nothing here: three rows, one entry each.
        rows = ["...", "###", "..."]
        words = write_list(tmp_path, "words.txt", [("SPY", 20), ("SAP", 20)])
        grid = write_grid(tmp_path, {(0, 0): "Q", (0, 1): "Z", (0, 2): "X"}, rows=rows)
        assert answer(run(grid, "-w", words)) == {"success": True, "refuted": False, "entry": None}

    def test_only_size_and_grid_are_read_from_the_file(self, tmp_path):
        # The web route sends those two keys alone. A saved grid file can hold more: its locks say
        # nothing about what can still be filled, and a lock the fill reader would refuse (here, on a
        # cell with no letter) must not stop the check.
        words = write_list(tmp_path, "words.txt", WORDS)
        path = tmp_path / "saved.json"
        cells = [list(row) for row in FIX_A]
        cells[0][4] = "A"
        path.write_text(json.dumps({"size": 5, "grid": cells, "locked": [[0, 0]], "clues": {"x": 1}}))
        assert answer(run(str(path), "-w", words)) == {"success": True, "refuted": True, "entry": ROW_2_ACROSS}

    def test_a_half_typed_entry_that_fits_no_word_is_the_dead_end(self, tmp_path):
        rows = ["...", "###", "..."]
        words = write_list(tmp_path, "words.txt", [("SPY", 20), ("SAP", 20)])
        grid = write_grid(tmp_path, {(2, 0): "Q", (2, 1): "Z"}, rows=rows)
        assert answer(run(grid, "-w", words))["entry"]["pattern"] == "QZ?"


ARISE_DOWN = {
    "row": 0,
    "col": 4,
    "direction": "down",
    "length": 5,
    "pattern": "ARISE",
    "cells": [[0, 4], [1, 4], [2, 4], [3, 4], [4, 4]],
}


def placed(*words):
    """Letters for ``write_grid`` from ``(row, col, direction, word)`` placements."""
    letters = {}
    for row, col, direction, word in words:
        for i, letter in enumerate(word):
            letters[(row + i, col) if direction == "down" else (row, col + i)] = letter
    return letters


class TestTakeBack:
    """``--take-back``: the placed words whose removal alone frees the dead entry (``take_back`` in
    ``cli.src.domain.fillability``; its own tests are in test_fillability.py). Without the flag the
    answer has no key for them, which the whole-answer comparisons of ``TestTheCheck`` pin."""

    def test_the_word_to_take_back_is_reported_whole_beside_the_dead_entry(self, tmp_path):
        # ARISE down the last column puts I at the end of row 2, where no word ends in I.
        words = write_list(tmp_path, "words.txt", WORDS)
        found = answer(run(write_grid(tmp_path, placed((0, 4, "down", "ARISE"))), "-w", words, "--take-back"))
        assert found == {
            "success": True,
            "refuted": True,
            "entry": {**ROW_2_ACROSS, "pattern": "????I"},
            "take_back": [ARISE_DOWN],
            "take_back_timed_out": False,
        }

    def test_two_words_that_are_each_enough_are_both_named_in_the_domains_order(self, tmp_path):
        # PET over PAR starts the first column with PP, which no word does. Either may go.
        words = write_list(tmp_path, "words.txt", WORDS)
        grid = write_grid(tmp_path, placed((0, 0, "across", "PET"), (1, 0, "across", "PAR")))
        found = answer(run(grid, "-w", words, "--take-back"))
        assert found["entry"]["pattern"] == "PP?"
        assert [(word["row"], word["direction"], word["pattern"]) for word in found["take_back"]] == [
            (0, "across", "PET"),
            (1, "across", "PAR"),
        ]
        assert found["take_back_timed_out"] is False

    def test_on_a_grid_with_no_dead_end_no_word_is_named(self, tmp_path):
        # EAR is placed and nothing is refuted. take_back's contract starts at a refuted grid: asked
        # here it would name EAR, since the grid without it is not refuted either.
        words = write_list(tmp_path, "words.txt", WORDS)
        found = answer(run(write_grid(tmp_path, placed((1, 0, "across", "EAR"))), "-w", words, "--take-back"))
        assert found == {
            "success": True,
            "refuted": False,
            "entry": None,
            "take_back": [],
            "take_back_timed_out": False,
        }

    def test_a_search_the_clock_stopped_says_so(self, tmp_path, monkeypatch):
        from cli.src.domain.fillability import TakeBack

        monkeypatch.setattr("cli.src.core.fill_check.take_back", lambda *a, **k: TakeBack(slots=(9,), timed_out=True))
        words = write_list(tmp_path, "words.txt", WORDS)
        found = answer(run(write_grid(tmp_path, placed((0, 4, "down", "ARISE"))), "-w", words, "--take-back"))
        assert (found["take_back"], found["take_back_timed_out"]) == ([ARISE_DOWN], True)

    def test_a_refusal_is_the_same_with_the_flag(self, tmp_path):
        refusal(run(write_grid(tmp_path), "--take-back"), "NO_WORDLIST")


class TestTheSavedIndex:
    """The command's side of ``cli.src.core.fill_index`` (its own tests are in test_fill_index.py)."""

    def test_a_run_saves_the_index_in_the_folder_given(self, tmp_path):
        words = write_list(tmp_path, "words.txt", WORDS)
        folder = tmp_path / "index"
        found = answer(run(write_grid(tmp_path, {(0, 4): "A"}), "-w", words, "--index-dir", str(folder)))
        assert found == {"success": True, "refuted": True, "entry": ROW_2_ACROSS}
        assert [path.suffix for path in folder.iterdir()] == [".npz"]

    def test_the_next_run_answers_from_the_saved_index_without_reading_the_list(self, tmp_path, monkeypatch):
        words = write_list(tmp_path, "words.txt", WORDS)
        folder = str(tmp_path / "index")
        grid = write_grid(tmp_path, {(0, 4): "A"})
        first = answer(run(grid, "-w", words, "--index-dir", folder))

        def not_again(files):
            raise AssertionError("the list was read again")

        monkeypatch.setattr("cli.src.cli._load_wordlist_words", not_again)
        assert answer(run(grid, "-w", words, "--index-dir", folder)) == first

    def test_a_list_that_changed_is_read_again(self, tmp_path):
        folder = str(tmp_path / "index")
        grid = write_grid(tmp_path)
        words = write_list(tmp_path, "words.txt", [pair for pair in WORDS if len(pair[0]) < 5])
        assert answer(run(grid, "-w", words, "--index-dir", folder))["refuted"] is True
        write_list(tmp_path, "words.txt", WORDS)
        assert answer(run(grid, "-w", words, "--index-dir", folder))["refuted"] is False

    def test_without_the_option_the_folder_is_the_environment_variables(self, tmp_path, monkeypatch):
        folder = tmp_path / "from-env"
        monkeypatch.setenv("CROSSWORD_INDEX_DIR", str(folder))
        words = write_list(tmp_path, "words.txt", WORDS)
        answer(run(write_grid(tmp_path), "-w", words))
        assert len(list(folder.iterdir())) == 1

    def test_a_list_that_cannot_be_read_is_still_refused_and_saves_nothing(self, tmp_path):
        folder = tmp_path / "index"
        path = tmp_path / "latin.txt"
        path.write_bytes(b"caf\xe9;50\n")
        refusal(run(write_grid(tmp_path), "-w", str(path), "--index-dir", str(folder)), "INVALID_WORDLIST")
        assert not folder.exists() or list(folder.iterdir()) == []


class TestRefusals:
    def test_no_list(self, tmp_path):
        refusal(run(write_grid(tmp_path)), "NO_WORDLIST")

    def test_a_list_that_cannot_be_read(self, tmp_path):
        found = refusal(run(write_grid(tmp_path), "-w", str(tmp_path / "absent.txt")), "INVALID_WORDLIST")
        assert "absent.txt" in found["error"]

    def test_a_list_that_is_not_utf8(self, tmp_path):
        path = tmp_path / "latin.txt"
        path.write_bytes(b"caf\xe9;50\n")
        refusal(run(write_grid(tmp_path), "-w", str(path)), "INVALID_WORDLIST")

    def test_a_grid_file_that_is_absent(self, tmp_path):
        words = write_list(tmp_path, "words.txt", WORDS)
        refusal(run(str(tmp_path / "absent.json"), "-w", words), "INVALID_GRID")

    @pytest.mark.parametrize(
        "text",
        ["{not json", "[]", '{"size": 2, "grid": [[".", "."]]}', '{"size": 1, "grid": [[7]]}'],
        ids=["not-json", "not-an-object", "rows-do-not-match-size", "a-cell-that-is-no-string"],
    )
    def test_a_grid_file_that_holds_no_grid(self, tmp_path, text):
        words = write_list(tmp_path, "words.txt", WORDS)
        path = tmp_path / "grid.json"
        path.write_text(text)
        refusal(run(str(path), "-w", words), "INVALID_GRID")
