"""
Tests for ``crossword search-area``: the command on files, and the search on a real list.

What the search answers on small grids is ``test_area_search.py``'s. The three corners are those of the plan
page of 2026-12-22 (the assistant fills an area): one pattern with three theme entries in it, and
``data/wordlists/comprehensive.txt``. They show what a list of a few words cannot: a corner whose every fill
shares one word, and a corner with no fill where the fill check sees no dead end.
"""

import json
from pathlib import Path

import pytest
from click.testing import CliRunner

from cli.src.cli import cli

ROWS = ["...", "...", "..."]
WORDS = ["ABC;90", "JKL;80", "ADG;70", "JMP;60"] + [f"{word};50" for word in "DEF GHI BEH CFI MNO PQR KNQ LOR".split()]
ROW_0 = "[[0, 0], [0, 1], [0, 2]]"
REAL_LIST = Path(__file__).resolve().parents[3] / "data" / "wordlists" / "comprehensive.txt"


@pytest.fixture
def files(tmp_path):
    def write(rows=ROWS, words=WORDS):
        grid = tmp_path / "grid.json"
        grid.write_text(json.dumps({"size": len(rows), "grid": [list(row) for row in rows]}))
        listed = tmp_path / "words.txt"
        listed.write_text("".join(f"{word}\n" for word in words))
        return [str(grid), "-w", str(listed), "--index-dir", str(tmp_path / "index")]

    return write


def run(args, code=0):
    result = CliRunner().invoke(cli, ["search-area", *args])
    assert result.exit_code == code, result.output
    return json.loads(result.stdout)


def words_of(fill):
    return [word["word"] for word in fill["words"]]


class TestTheCommand:
    def test_the_answer_whole(self, files):
        entry = {
            "number": 1,
            "row": 0,
            "col": 0,
            "direction": "across",
            "length": 3,
            "pattern": "???",
            "cells": [[0, 0], [0, 1], [0, 2]],
        }
        assert run([*files(["...", "###", "###"]), "--cells", "[[0, 1]]"]) == {
            "success": True,
            "cells": [[0, 1]],
            "entries": [entry],
            "fills": [
                {
                    "words": [{"number": 1, "row": 0, "col": 0, "direction": "across", "word": word, "score": score}],
                    "letters": [{"row": 0, "col": col, "letter": letter} for col, letter in enumerate(word)],
                }
                for word, score in (("ABC", 90), ("JKL", 80), ("ADG", 70))
            ],
            "dropped": 0,
            "ended": "found",
            "no_word": [],
            "dead_entry": None,
            "differ_in": entry,
            "tightest": {"number": 1, "row": 0, "col": 0, "direction": "across", "count": 12},
            "tried": 3,
            "differ_in_words": [
                {"word": word, "score": score, "fill": fill}
                for fill, (word, score) in enumerate((("ABC", 90), ("JKL", 80), ("ADG", 70)))
            ],
            "differ_in_complete": False,
            "shared_letters": [],
        }

    def test_count_is_the_most_fills_looked_for(self, files):
        assert len(run([*files(), "--cells", ROW_0, "--count", "1"])["fills"]) == 1

    def test_a_kept_word_and_a_word_left_out(self, files):
        found = run([*files(), "--cells", "[[0, 0], [1, 0]]", "--keep", '[[1, 0, "across", "mno"]]'])
        assert [words_of(fill)[:3] for fill in found["fills"]] == [["JKL", "MNO", "JMP"]]
        found = run([*files(), "--cells", ROW_0, "--without", '["abc"]'])
        assert [words_of(fill)[0] for fill in found["fills"]] == ["JKL", "JMP"]

    def test_the_minimum_and_the_entries_let_off_it(self, files):
        # Four words score 60 or more, and none of them starts with the second letter of another.
        args = [*files(), "--cells", ROW_0, "--min-score", "60"]
        assert run(args)["ended"] == "dead_end"
        assert run([*args, "--any-score-up-to", "3"])["ended"] == "found"

    def test_no_time_at_all_finds_nothing_and_says_it_stopped(self, files):
        found = run([*files(), "--cells", ROW_0, "--seconds", "0"])
        assert (found["fills"], found["ended"]) == ([], "timed_out")

    def test_the_grid_file_is_left_as_it_was(self, files):
        args = files()
        before = Path(args[0]).read_bytes()
        run([*args, "--cells", ROW_0])
        assert Path(args[0]).read_bytes() == before

    @pytest.mark.parametrize(
        "extra, code",
        [
            (["--cells", "nope"], "INVALID_AREA"),
            (["--cells", "[[9, 9]]"], "INVALID_AREA"),
            (["--cells", ROW_0, "--keep", "nope"], "INVALID_KEEP"),
            (["--cells", ROW_0, "--keep", '[[0, 0, "across", "TOOLONG"]]'], "INVALID_KEEP"),
            (["--cells", ROW_0, "--without", "nope"], "INVALID_WITHOUT"),
            (["--cells", ROW_0, "-w", "/no/such/list.txt"], "INVALID_WORDLIST"),
        ],
    )
    def test_a_refusal_has_its_code_and_exit_1(self, files, extra, code):
        refused = run([*files(), *extra], code=1)
        assert set(refused) == {"success", "code", "error"}
        assert (refused["success"], refused["code"]) == (False, code) and refused["error"]

    def test_no_word_list_is_refused(self, files):
        assert run([files()[0], "--cells", ROW_0], code=1)["code"] == "NO_WORDLIST"


PATTERN = [
    "....####.......",
    ".....#.........",
    ".....#.........",
    "ONCEINABLUEMOON",
    "......#.....###",
    ".......##......",
    "####.....##....",
    "CAUGHTREDHANDED",
    "....##.....####",
    "......##.......",
    "###.....#......",
    "GOLDENRETRIEVER",
    ".........#.....",
    ".........#.....",
    ".......####....",
]
THEME = {"ONCEINABLUEMOON", "CAUGHTREDHANDED", "GOLDENRETRIEVER"}
TOP_LEFT = [(row, col) for row in range(6) for col in range(7) if PATTERN[row][col] == "." and (col < 5 or row > 3)]
BOTTOM_RIGHT = [(14 - row, 14 - col) for row, col in TOP_LEFT]
TOP_RIGHT = [(row, col) for row in range(3) for col in range(6, 15) if PATTERN[row][col] == "."]


class TestThreeRealCorners:
    @pytest.fixture(scope="class")
    def corner(self, tmp_path_factory):
        folder = tmp_path_factory.mktemp("corners")
        grid = folder / "grid.json"
        grid.write_text(json.dumps({"size": 15, "grid": [list(row) for row in PATTERN]}))
        base = [str(grid), "-w", str(REAL_LIST), "--index-dir", str(folder / "index")]

        def look(cells, *extra):
            # The time limit is far over what these take, so a slow machine does not change the answer.
            return run([*base, "--cells", json.dumps(cells), "--seconds", "120", *extra])

        look.base = base
        return look

    @staticmethod
    def starts(entries):
        return [(entry["row"], entry["col"], entry["direction"]) for entry in entries]

    def test_the_top_left_has_fills_and_they_differ_in_one_short_word_only(self, corner):
        found = corner(TOP_LEFT, "--min-score", "30", "--count", "9")
        assert len(found["entries"]) == 12
        assert found["ended"] == "exhausted"
        assert self.starts([found["differ_in"]]) == [(5, 0, "across")]
        fills = [set(words_of(fill)) for fill in found["fills"]]
        assert "ONSTAGE" in set.intersection(*fills)
        others = sorted(word for fill in fills for word in fill - set.intersection(*fills))
        assert others == ["EARL", "EARN", "EARP", "EARS", "EIRE", "EURO"]

    def test_the_top_right_has_no_fill_and_the_check_sees_no_dead_end(self, corner):
        found = corner(TOP_RIGHT, "--min-score", "30")
        assert (found["fills"], found["dropped"], found["ended"]) == ([], 0, "exhausted")
        checked = CliRunner().invoke(cli, ["check-fill", *corner.base, "--min-score", "30"])
        assert json.loads(checked.stdout)["refuted"] is False

    def test_the_bottom_right_without_four_words_has_a_fill(self, corner):
        # The prototype stopped on its clock here, with nothing.
        left_out = ["ALLPROS", "ARONI", "SELES", "YEPS"]
        found = corner(BOTTOM_RIGHT, "--min-score", "30", "--without", json.dumps(left_out))
        assert found["fills"] and not any(word in words_of(fill) for fill in found["fills"] for word in left_out)

    def test_a_corner_with_no_fill_is_proved_inside_a_far_larger_area(self, corner):
        # Trying the entry with the fewest words first, whatever failed before, ran out of time here.
        half = [(row, col) for row in range(7) for col in range(15) if PATTERN[row][col] == "."]
        found = corner(half, "--min-score", "30", "--seconds", "10")
        assert (len(found["entries"]), found["fills"], found["ended"]) == (33, [], "exhausted")

    def test_at_50_the_entries_without_a_word_are_named_unless_short_ones_are_let_off(self, corner):
        found = corner(TOP_LEFT, "--min-score", "50")
        assert self.starts(found["no_word"]) == [(0, 0, "across"), (5, 6, "down")]
        assert corner(TOP_LEFT, "--min-score", "50", "--any-score-up-to", "4")["fills"]

    def test_every_entry_a_fill_finishes_is_in_the_list_and_none_comes_twice(self, corner):
        listed = {line.split(";")[0].strip().upper() for line in REAL_LIST.read_text(encoding="utf-8").splitlines()}
        fills = [fill for cells in (TOP_LEFT, BOTTOM_RIGHT) for fill in corner(cells, "--count", "30")["fills"]]
        assert fills
        for fill in fills:
            rows = [list(row) for row in PATTERN]
            for cell in fill["letters"]:
                assert rows[cell["row"]][cell["col"]] == "."
                rows[cell["row"]][cell["col"]] = cell["letter"]
            lines = ["".join(row) for row in rows] + ["".join(column) for column in zip(*rows)]
            whole = [word for line in lines for word in line.split("#") if len(word) > 2 and "." not in word]
            assert len(set(whole)) == len(whole)
            assert set(whole) - THEME <= listed
            assert set(words_of(fill)) == set(whole) - THEME
