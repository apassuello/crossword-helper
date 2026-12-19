"""
Tests for ``crossword grid-report``: the grid as it stands, entry by entry, and squares tried in it.

Every test drives the command through ``CliRunner`` on files it writes in ``tmp_path``. The grid is FIX-A of
``test_check_fill_command.py`` with its fourteen words, whose counts after the crossings are derived there:
letters alone allow more words than the crossings leave, so ``fits`` and ``left`` cannot stand in for each other.
"""

import json

import pytest
from click.testing import CliRunner

from cli.src.cli import cli
from cli.tests.unit.test_check_fill_command import FIX_A, FIX_A_COUNTS, WORDS, write_list

NUMBERS = {
    (0, 0, "across"): 1,
    (1, 0, "across"): 5,
    (2, 0, "across"): 6,
    (3, 1, "across"): 8,
    (4, 2, "across"): 9,
    (0, 0, "down"): 1,
    (0, 1, "down"): 2,
    (0, 2, "down"): 3,
    (2, 3, "down"): 7,
    (0, 4, "down"): 4,
}
LENGTHS = [3, 3, 5, 4, 3, 3, 4, 5, 3, 5]
FITS_BY_LENGTH = {3: 9, 4: 2, 5: 3}

BLANK_15 = ["." * 15 for _ in range(15)]


def report(tmp_path, rows=FIX_A, words=WORDS, add=None, exit_code=0, **document):
    path = tmp_path / "grid.json"
    path.write_text(json.dumps({"size": len(rows), "grid": [list(row) for row in rows], **document}))
    args = ["grid-report", str(path), "-w", write_list(tmp_path, "list.txt", words), "--index-dir", str(tmp_path / "index")]
    if add is not None:
        args += ["--add", add if isinstance(add, str) else json.dumps(add)]
    result = CliRunner().invoke(cli, args)
    assert result.exit_code == exit_code, result.output
    return json.loads(result.stdout)


def entry_at(found, row, col, direction):
    (entry,) = [e for e in found["entries"] if (e["row"], e["col"], e["direction"]) == (row, col, direction)]
    return entry


class TestTheGridAsItStands:
    def test_the_whole_answer_for_an_empty_grid(self, tmp_path):
        entries = [
            {
                "number": NUMBERS[(count["row"], count["col"], count["direction"])],
                "direction": count["direction"],
                "row": count["row"],
                "col": count["col"],
                "length": length,
                "pattern": "?" * length,
                "fits": FITS_BY_LENGTH[length],
                "left": count["count"],
            }
            for count, length in zip(FIX_A_COUNTS, LENGTHS)
        ]
        tightest = [e for e in entries if (e["row"], e["col"], e["direction"]) == (0, 1, "down")][0]

        assert report(tmp_path) == {
            "success": True,
            "size": 5,
            "rows": FIX_A,
            "counts": {"words": 10, "black_squares": 4, "three_letter_words": 5},
            "usual_limits": None,
            "over_limits": [],
            "symmetric": False,
            "connected": False,
            "short": [
                {"direction": "across", "row": 0, "col": 4, "length": 1},
                {"direction": "across", "row": 1, "col": 4, "length": 1},
                {"direction": "across", "row": 4, "col": 0, "length": 1},
                {"direction": "down", "row": 4, "col": 0, "length": 1},
            ],
            "entries": entries,
            "refuted": False,
            "dead_entry": None,
            "tightest": tightest,
        }

    def test_full_rows_and_no_black_square_still_list_every_entry(self, tmp_path):
        """The start of a grid: the fill check says only that it is a dead end."""
        rows = list(BLANK_15)
        rows[3], rows[7], rows[11] = "ABCDEFGHIJKLMNO", "BCDEFGHIJKLMNOP", "CDEFGHIJKLMNOPQ"

        found = report(tmp_path, rows=rows, words=[("ABCDEFGHIJKLMNO", 50), ("ZZZZZZZZZZZZZZZ", 50)])

        assert found["refuted"] is True
        assert found["dead_entry"] == {
            "number": 1,
            "direction": "down",
            "row": 0,
            "col": 0,
            "length": 15,
            "pattern": "???A???B???C???",
        }
        assert len(found["entries"]) == 30
        assert entry_at(found, 0, 0, "down")["fits"] == 0
        assert entry_at(found, 0, 0, "across")["fits"] == 2
        assert {e["left"] for e in found["entries"] if "left" in e} == {None}
        assert found["tightest"] is None

    def test_a_word_of_any_score_is_counted(self, tmp_path):
        found = report(tmp_path, words=[(word, 1) for word, _ in WORDS])
        assert entry_at(found, 0, 0, "across")["fits"] == 9

    def test_the_limits_of_the_size(self, tmp_path):
        found = report(tmp_path, rows=["###" + "." * 12] * 14 + ["." * 15])
        assert found["usual_limits"] == "Usual maximums for 15x15: 78 words, 38 black squares, 20 three-letter words"
        assert found["over_limits"] == ["42 black squares: the usual maximum for 15x15 is 38."]


class TestFinishedEntries:
    ROWS = ["SEA#.", "...#.", ".....", "#....", ".#..."]

    def test_a_listed_word_and_a_word_of_no_list(self, tmp_path):
        assert entry_at(report(tmp_path, rows=self.ROWS), 0, 0, "across") == {
            "number": 1,
            "direction": "across",
            "row": 0,
            "col": 0,
            "length": 3,
            "pattern": "SEA",
            "in_lists": True,
            "theme": False,
        }
        stray = report(tmp_path, rows=["SEX#.", *self.ROWS[1:]])
        assert entry_at(stray, 0, 0, "across")["in_lists"] is False

    @pytest.mark.parametrize(
        "entry, expected",
        [
            ({"text": "Sea"}, True),
            ({"text": "S. E. A."}, True),
            ({"text": "Sea", "aside": True}, False),
            ({"text": "Sean"}, False),
        ],
    )
    def test_a_theme_entry_is_known_by_its_letters(self, tmp_path, entry, expected):
        found = report(tmp_path, rows=self.ROWS, theme={"entries": [entry]})
        assert entry_at(found, 0, 0, "across")["theme"] is expected

    def test_a_theme_that_cannot_be_read_is_refused(self, tmp_path):
        found = report(tmp_path, theme={"entries": "SEA"}, exit_code=1)
        assert (found["success"], found["code"]) == (False, "INVALID_THEME")


class TestSquaresToTry:
    def test_a_square_goes_in_with_its_mirror_and_the_report_is_of_that_grid(self, tmp_path):
        found = report(tmp_path, rows=BLANK_15, add=[[0, 4]])
        assert found["added"] == [{"row": 0, "col": 4}, {"row": 14, "col": 10}]
        assert found["refused"] == []
        assert found["rows"][0] == "....#.........."
        assert found["rows"][14] == "..........#...."
        assert found["counts"]["black_squares"] == 2
        assert found["symmetric"] is True
        assert entry_at(found, 0, 5, "across")["length"] == 10

    def test_both_halves_of_a_pair_are_one_request(self, tmp_path):
        found = report(tmp_path, rows=BLANK_15, add=[[0, 4], [14, 10], [0, 4], [7, 7]])
        assert found["added"] == [{"row": 0, "col": 4}, {"row": 7, "col": 7}, {"row": 14, "col": 10}]
        assert found["refused"] == []

    @pytest.mark.parametrize(
        "square, why",
        [([0, 0], "it holds a letter"), ([14, 14], "its mirror square holds a letter"), ([5, 5], "it is black already")],
    )
    def test_a_square_that_cannot_go_in_changes_nothing(self, tmp_path, square, why):
        rows = list(BLANK_15)
        rows[0] = "A" + "." * 14
        rows[5] = "." * 5 + "#" + "." * 9
        rows[9] = "." * 9 + "#" + "." * 5
        found = report(tmp_path, rows=rows, add=[square, [3, 3]])
        assert found["refused"] == [{"row": square[0], "col": square[1], "why": why}]
        assert found["added"] == [{"row": 3, "col": 3}, {"row": 11, "col": 11}]
        assert found["rows"][0] == rows[0]
        assert found["rows"][14] == rows[14]

    def test_a_black_square_without_its_mirror_gets_it(self, tmp_path):
        rows = ["#" + "." * 14, *BLANK_15[1:]]
        found = report(tmp_path, rows=rows, add=[[0, 0]])
        assert found["added"] == [{"row": 14, "col": 14}]
        assert found["symmetric"] is True

    def test_no_squares_asked_for_gives_neither_key(self, tmp_path):
        assert not {"added", "refused"} & set(report(tmp_path))

    @pytest.mark.parametrize("add", ["[]", "0,4", "[[0]]", "[[0, 4.5]]", "[[true, 1]]", "[[0, 15]]", "[[-1, 0]]"])
    def test_squares_that_are_not_squares_of_the_grid_are_refused(self, tmp_path, add):
        found = report(tmp_path, rows=BLANK_15, add=add, exit_code=1)
        assert set(found) == {"success", "code", "error"}
        assert (found["success"], found["code"]) == (False, "INVALID_SQUARE")


class TestRefusals:
    def test_no_word_list(self, tmp_path):
        path = tmp_path / "grid.json"
        path.write_text(json.dumps({"size": 5, "grid": [list(row) for row in FIX_A]}))
        result = CliRunner().invoke(cli, ["grid-report", str(path)])
        assert result.exit_code == 1
        assert json.loads(result.stdout)["code"] == "NO_WORDLIST"

    def test_a_grid_that_cannot_be_read(self, tmp_path):
        path = tmp_path / "grid.json"
        path.write_text("{")
        result = CliRunner().invoke(cli, ["grid-report", str(path), "-w", write_list(tmp_path, "list.txt", WORDS)])
        assert result.exit_code == 1
        assert json.loads(result.stdout)["code"] == "INVALID_GRID"
