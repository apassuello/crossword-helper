"""
Tests for ``crossword rank-words`` (milestone 3 core plan, ``docs/superpowers/plans/2026-12-17-milestone-3-core.md``).

As in ``test_check_fill_command.py``, whose grid (FIX-A) and fourteen words these are: the command runs
through ``CliRunner`` on files written in ``tmp_path`` and the parsed JSON is compared. The order and the
trials themselves are ``test_ranking.py``'s; here it is what the command reads, pages and prints.
"""

import json

import pytest
from click.testing import CliRunner

from cli.src.cli import cli

FIX_A = ["...#.", "...#.", ".....", "#....", ".#..."]
WORDS = (
    "ARISE;90\nEVERY;80\nTRIES;70\nEARN;60\nNEAR;50\nEAR;40\nPEA;40\nSEA;35\nSPA;30\nPAR;30\nPET;25\nSET;25\nSAP;20\nSPY;20\n"
)
ROW_0 = {"row": 0, "col": 0, "direction": "across", "length": 3, "pattern": "???", "cells": [[0, 0], [0, 1], [0, 2]]}
ROW_2 = {
    "row": 2,
    "col": 0,
    "direction": "across",
    "length": 5,
    "pattern": "?????",
    "cells": [[2, 0], [2, 1], [2, 2], [2, 3], [2, 4]],
}

# An open 3x3 whose best-scored word, XYZ, fits row 0 as far as each crossing can tell and blocks the grid.
BLOCKED_WORDS = (
    ["XYZ;99"]
    + [f"{w};50" for w in ("ABC DEF GHI ADG BEH CFI JKL MNO PQR JMP KNQ LOR").split()]
    + [f"{w};50" for w in ("XST YUV ZWA SBB BUB BBW TBB BVB BBA").split()]
)


@pytest.fixture
def files(tmp_path):
    def write(rows=FIX_A, letters=None, words=WORDS):
        cells = [list(row) for row in rows]
        for (row, col), letter in (letters or {}).items():
            cells[row][col] = letter
        grid = tmp_path / "grid.json"
        grid.write_text(json.dumps({"size": len(cells), "grid": cells}))
        listed = tmp_path / "words.txt"
        listed.write_text(words if isinstance(words, str) else "\n".join(words) + "\n")
        return str(grid), str(listed)

    return write


def run(grid, words, row, col, direction, *args):
    command = ["rank-words", grid, "-w", words, "--row", str(row), "--col", str(col), "--direction", direction, *args]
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


def texts(found):
    return [word["word"] for word in found["words"]]


class TestTheList:
    def test_the_answer_whole(self, files):
        found = answer(run(*files(), 2, 0, "across"))
        words = found.pop("words")
        assert found == {
            "success": True,
            "entry": ROW_2,
            "refuted": False,
            "dead_entry": None,
            "total": len(words),
            "next": None,
        }
        assert all(set(word) == {"word", "score", "room"} for word in words)
        assert words == sorted(words, key=lambda w: (-(w["score"] // 10), -w["room"], -w["score"], w["word"]))

    def test_any_cell_of_the_entry_names_it(self, files):
        grid, words = files()
        assert answer(run(grid, words, 2, 3, "across")) == answer(run(grid, words, 2, 0, "across"))

    def test_the_direction_chooses_between_the_two_entries_of_a_cell(self, files):
        found = answer(run(*files(), 0, 0, "down"))
        assert (found["entry"]["direction"], found["entry"]["row"], found["entry"]["col"]) == ("down", 0, 0)

    def test_a_grid_with_a_dead_end_gets_no_list_and_names_the_dead_entry(self, files):
        found = answer(run(*files(letters={(0, 4): "A"}), 0, 0, "across"))
        assert found == {
            "success": True,
            "entry": ROW_0,
            "refuted": True,
            "dead_entry": ROW_2,
            "words": [],
            "total": 0,
            "next": None,
        }

    def test_a_finished_entry_gets_no_words_and_its_pattern_says_why(self, files):
        found = answer(run(*files(letters={(0, 0): "S", (0, 1): "P", (0, 2): "A"}), 0, 0, "across"))
        assert (found["entry"]["pattern"], found["words"], found["total"]) == ("SPA", [], 0)

    def test_json_output_is_accepted_and_changes_nothing(self, files):
        grid, words = files()
        assert answer(run(grid, words, 0, 0, "across", "--json-output")) == answer(run(grid, words, 0, 0, "across"))


class TestPages:
    def test_limit_and_offset_walk_the_whole_list_once(self, files):
        grid, words = files(rows=["...", "...", "..."], words=BLOCKED_WORDS)
        whole = answer(run(grid, words, 0, 0, "across"))
        assert whole["total"] > 4
        walked, offset = [], 0
        while offset is not None:
            page = answer(run(grid, words, 0, 0, "across", "--limit", "2", "--offset", str(offset)))
            assert page["total"] == whole["total"]
            walked += page["words"]
            offset = page["next"]
        assert walked == whole["words"]

    def test_forty_words_unless_told_otherwise(self, files):
        many = [f"{a}{b}A;50" for a in "BCDFGHJ" for b in "AEIOUYR"]
        found = answer(run(*files(rows=["...", "###", "###"], words=many), 0, 0, "across"))
        assert (len(found["words"]), found["total"], found["next"]) == (40, 49, 40)


class TestDropBlocking:
    def test_a_word_that_blocks_the_grid_leaves_the_list_and_is_counted(self, files):
        paths = files(rows=["...", "...", "..."], words=BLOCKED_WORDS)
        plain = answer(run(*paths, 0, 0, "across"))
        assert texts(plain)[0] == "XYZ" and "left_out" not in plain and "timed_out" not in plain
        checked = answer(run(*paths, 0, 0, "across", "--drop-blocking"))
        assert "XYZ" not in texts(checked)
        assert checked["left_out"] + len(checked["words"]) == checked["total"] == plain["total"]
        assert (checked["next"], checked["timed_out"]) == (None, False)

    def test_the_next_page_starts_after_the_last_word_tried(self, files):
        paths = files(rows=["...", "...", "..."], words=BLOCKED_WORDS)
        whole = texts(answer(run(*paths, 0, 0, "across", "--drop-blocking")))
        first = answer(run(*paths, 0, 0, "across", "--drop-blocking", "--limit", "1"))
        assert (texts(first), first["left_out"], first["next"]) == (whole[:1], 1, 2)  # XYZ came first
        second = answer(run(*paths, 0, 0, "across", "--drop-blocking", "--limit", "1", "--offset", "2"))
        assert texts(second) == whole[1:2]

    def test_on_a_dead_grid_nothing_is_tried(self, files):
        found = answer(run(*files(letters={(0, 4): "A"}), 0, 0, "across", "--drop-blocking"))
        assert (found["refuted"], found["words"], found["left_out"], found["timed_out"]) == (True, [], 0, False)


class TestRefusals:
    @pytest.mark.parametrize(
        "cell",
        [(0, 3, "across"), (0, 4, "across"), (9, 0, "across"), (0, 9, "down"), (-1, 0, "across"), (4, 0, "down")],
        ids=["black", "run of one", "row outside", "column outside", "negative", "too short"],
    )
    def test_a_cell_with_no_entry_that_way(self, files, cell):
        refusal(run(*files(), *cell), "INVALID_ENTRY")

    def test_no_list(self, files):
        grid, _ = files()
        result = CliRunner().invoke(cli, ["rank-words", grid, "--row", "0", "--col", "0", "--direction", "across"])
        refusal(result, "NO_WORDLIST")

    def test_a_list_that_is_not_there(self, files, tmp_path):
        grid, _ = files()
        refusal(run(grid, str(tmp_path / "absent.txt"), 0, 0, "across"), "INVALID_WORDLIST")

    def test_a_grid_that_cannot_be_read(self, files, tmp_path):
        _, words = files()
        refusal(run(str(tmp_path / "absent.json"), words, 0, 0, "across"), "INVALID_GRID")
