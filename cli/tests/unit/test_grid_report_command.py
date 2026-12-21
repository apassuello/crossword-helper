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


def report(tmp_path, rows=FIX_A, words=WORDS, add=None, remove=None, exit_code=0, **document):
    path = tmp_path / "grid.json"
    path.write_text(json.dumps({"size": len(rows), "grid": [list(row) for row in rows], **document}))
    args = ["grid-report", str(path), "-w", write_list(tmp_path, "list.txt", words), "--index-dir", str(tmp_path / "index")]
    for option, squares in (("--add", add), ("--remove", remove)):
        if squares is not None:
            args += [option, squares if isinstance(squares, str) else json.dumps(squares)]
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

    def test_no_squares_asked_for_gives_none_of_the_keys(self, tmp_path):
        assert not {"added", "removed", "refused"} & set(report(tmp_path))

    def test_squares_to_add_alone_still_say_that_none_was_opened(self, tmp_path):
        assert report(tmp_path, rows=BLANK_15, add=[[0, 4]])["removed"] == []

    @pytest.mark.parametrize("add", ["[]", "0,4", "[[0]]", "[[0, 4.5]]", "[[true, 1]]", "[[0, 15]]", "[[-1, 0]]"])
    def test_squares_that_are_not_squares_of_the_grid_are_refused(self, tmp_path, add):
        found = report(tmp_path, rows=BLANK_15, add=add, exit_code=1)
        assert set(found) == {"success", "code", "error"}
        assert (found["success"], found["code"]) == (False, "INVALID_SQUARE")


def with_blacks(*squares, rows=BLANK_15):
    """``rows`` with each of ``squares`` black, and no mirror square added."""
    cells = [list(row) for row in rows]
    for row, col in squares:
        cells[row][col] = "#"
    return ["".join(row) for row in cells]


class TestSquaresToOpen:
    """``--remove``: a black square becomes an empty one, with its mirror, before any square of ``--add`` goes in."""

    PAIR = with_blacks((0, 4), (14, 10))
    # SEA ends at the black square of row 1, column 4; its mirror square is row 15, column 12.
    AFTER_SEA = with_blacks((0, 3), (14, 11), rows=["SEA" + "." * 12, *BLANK_15[1:]])
    SEA = {"entries": [{"text": "Sea"}]}

    def test_a_square_is_opened_with_its_mirror_and_the_report_is_of_that_grid(self, tmp_path):
        found = report(tmp_path, rows=self.PAIR, remove=[[0, 4]])
        assert found["removed"] == [{"row": 0, "col": 4}, {"row": 14, "col": 10}]
        assert (found["added"], found["refused"]) == ([], [])
        assert found["rows"] == BLANK_15
        assert found["counts"]["black_squares"] == 0
        assert entry_at(found, 0, 0, "across")["length"] == 15

    def test_both_halves_of_a_pair_are_one_request(self, tmp_path):
        found = report(tmp_path, rows=self.PAIR, remove=[[0, 4], [14, 10], [0, 4]])
        assert found["removed"] == [{"row": 0, "col": 4}, {"row": 14, "col": 10}]
        assert found["refused"] == []

    def test_a_move_opens_first_and_is_one_try(self, tmp_path):
        found = report(tmp_path, rows=self.PAIR, remove=[[0, 4]], add=[[0, 5]])
        assert found["removed"] == [{"row": 0, "col": 4}, {"row": 14, "col": 10}]
        assert found["added"] == [{"row": 0, "col": 5}, {"row": 14, "col": 9}]
        assert found["refused"] == []
        assert found["rows"][0] == ".....#........."
        assert found["rows"][14] == ".........#....."
        assert found["symmetric"] is True

    def test_the_guard_reads_the_grid_before_any_square_of_the_try_is_blacked(self, tmp_path):
        """Blacked first, row 1, column 1 would make SEA a whole entry, and the square after it would stay black."""
        rows = with_blacks((0, 4), (14, 10), rows=[".SEA" + "." * 11, *BLANK_15[1:]])
        found = report(tmp_path, rows=rows, remove=[[0, 4]], add=[[0, 0]], theme=self.SEA)
        assert found["removed"] == [{"row": 0, "col": 4}, {"row": 14, "col": 10}]
        assert found["added"] == [{"row": 0, "col": 0}, {"row": 14, "col": 14}]
        assert found["refused"] == []

    def test_opening_a_square_can_end_a_dead_end(self, tmp_path):
        """What a move is tried for: the check is run on the grid with the square open."""
        rows = ["#....", "#####", ".....", "#####", "....#"]
        words = [("ARISE", 90), ("EVERY", 80), ("TRIES", 70)]
        before = report(tmp_path, rows=rows, words=words)
        assert (before["refuted"], before["dead_entry"]["pattern"]) == (True, "????")
        opened = report(tmp_path, rows=rows, words=words, remove=[[0, 0]])
        assert (opened["refuted"], opened["dead_entry"]) == (False, None)
        assert opened["rows"][0] == opened["rows"][4] == "....."

    def test_a_black_square_without_its_mirror_is_opened_alone(self, tmp_path):
        rows = with_blacks((0, 0))
        for square in ([0, 0], [14, 14]):
            found = report(tmp_path, rows=rows, remove=[square])
            assert found["removed"] == [{"row": 0, "col": 0}]
            assert found["symmetric"] is True

    def test_the_centre_square_is_its_own_mirror_and_is_opened_once(self, tmp_path):
        found = report(tmp_path, rows=with_blacks((7, 7)), remove=[[7, 7]])
        assert found["removed"] == [{"row": 7, "col": 7}]
        assert found["refused"] == []
        assert found["rows"] == BLANK_15

    def test_a_square_that_is_open_already_is_refused(self, tmp_path):
        found = report(tmp_path, rows=self.PAIR, remove=[[3, 3], [0, 4]])
        assert found["refused"] == [{"row": 3, "col": 3, "why": "it is open already"}]
        assert found["removed"] == [{"row": 0, "col": 4}, {"row": 14, "col": 10}]

    @pytest.mark.parametrize(
        "square, why",
        [([0, 3], "it ends a theme entry"), ([14, 11], "its mirror square ends a theme entry")],
    )
    def test_the_square_at_the_end_of_a_theme_entry_stays_black(self, tmp_path, square, why):
        found = report(tmp_path, rows=self.AFTER_SEA, remove=[square], theme=self.SEA)
        assert found["refused"] == [{"row": square[0], "col": square[1], "why": why}]
        assert found["removed"] == []
        assert found["rows"] == self.AFTER_SEA

    @pytest.mark.parametrize(
        "rows, square",
        [
            (with_blacks((0, 0), (0, 4), (14, 10), (14, 14), rows=[".SEA" + "." * 11, *BLANK_15[1:]]), [0, 0]),
            (
                with_blacks((3, 2), (11, 12), rows=["..S" + "." * 12, "..E" + "." * 12, "..A" + "." * 12, *BLANK_15[3:]]),
                [3, 2],
            ),
            (
                with_blacks((11, 12), (3, 2), rows=[*BLANK_15[:12], "." * 12 + "S..", "." * 12 + "E..", "." * 12 + "A.."]),
                [11, 12],
            ),
        ],
        ids=["before it", "under it", "above it"],
    )
    def test_a_theme_entry_is_guarded_at_both_ends_and_both_ways(self, tmp_path, rows, square):
        found = report(tmp_path, rows=rows, remove=[square], theme=self.SEA)
        assert found["refused"] == [{"row": square[0], "col": square[1], "why": "it ends a theme entry"}]
        assert found["rows"] == rows

    @pytest.mark.parametrize(
        "first_row, theme",
        [
            ("SEA", None),
            ("SEA", {"entries": [{"text": "Sea", "aside": True}]}),
            ("PEA", SEA),
            ("SE.", SEA),
        ],
        ids=["no theme set", "set aside", "another word", "not finished"],
    )
    def test_only_a_finished_entry_of_the_theme_set_is_guarded(self, tmp_path, first_row, theme):
        rows = with_blacks((0, 3), (14, 11), rows=[first_row + "." * 12, *BLANK_15[1:]])
        document = {} if theme is None else {"theme": theme}
        found = report(tmp_path, rows=rows, remove=[[0, 3]], **document)
        assert found["removed"] == [{"row": 0, "col": 3}, {"row": 14, "col": 11}]
        assert found["refused"] == []

    @pytest.mark.parametrize("add", [[0, 4], [14, 10]], ids=["the square itself", "its mirror square"])
    def test_a_pair_asked_to_open_and_to_black_is_refused_both_times(self, tmp_path, add):
        why = "it is asked to be opened and to be black"
        found = report(tmp_path, rows=self.PAIR, remove=[[0, 4]], add=[add, [7, 7]])
        assert found["refused"] == [{"row": 0, "col": 4, "why": why}, {"row": add[0], "col": add[1], "why": why}]
        assert (found["removed"], found["added"]) == ([], [{"row": 7, "col": 7}])
        assert found["rows"][0] == self.PAIR[0]

    def test_refusals_of_both_lists_are_in_one_list_the_opened_first(self, tmp_path):
        rows = with_blacks((0, 4), (14, 10), rows=["A" + "." * 14, *BLANK_15[1:]])
        found = report(tmp_path, rows=rows, add=[[0, 0]], remove=[[5, 5]])
        assert found["refused"] == [
            {"row": 5, "col": 5, "why": "it is open already"},
            {"row": 0, "col": 0, "why": "it holds a letter"},
        ]

    @pytest.mark.parametrize("remove", ["[]", "0,4", "[[0]]", "[[0, 4.5]]", "[[true, 1]]", "[[0, 15]]", "[[-1, 0]]"])
    def test_squares_that_are_not_squares_of_the_grid_are_refused(self, tmp_path, remove):
        found = report(tmp_path, rows=self.PAIR, remove=remove, add=[[7, 7]], exit_code=1)
        assert set(found) == {"success", "code", "error"}
        assert (found["success"], found["code"]) == (False, "INVALID_SQUARE")

    def test_the_refusal_names_the_option_it_is_about(self, tmp_path):
        assert report(tmp_path, rows=self.PAIR, remove="[]", exit_code=1)["error"].startswith("--remove must be")
        assert report(tmp_path, rows=self.PAIR, add="[]", exit_code=1)["error"].startswith("--add must be")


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
