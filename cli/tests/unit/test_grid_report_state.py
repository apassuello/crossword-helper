"""
Tests for ``crossword grid-report --state``: the compact state of a grid, the one the web app's assistant is given
with every message.

Every test drives the command through ``CliRunner`` on files it writes in ``tmp_path``. The state is derived from the
full report, so the first class holds each shared key to the report's own value, and the others pin what only the
state says: the open entries with the fewest words left, where each theme word stands, and the finished entries that
are in no list.
"""

import json

import pytest
from click.testing import CliRunner

from cli.src.cli import cli
from cli.src.core.grid import Grid
from cli.src.domain.letter_bitset import LetterBitsetIndex
from cli.src.fill.word_list import WordList
from cli.tests.unit.test_check_fill_command import FIX_A, WORDS, write_list

# Finished entries: SEA across at 1, SEA down at 1 (they share the S), a stray word of no list at 4 across.
ROWS = ["SEA#.", "E..#.", "A....", "#....", ".#..."]
# The same grid with a word of no list in the first row.
STRAY = ["SEX#.", *ROWS[1:]]
BLANK_15 = ["." * 15 for _ in range(15)]

SHARED = (
    "success",
    "size",
    "rows",
    "counts",
    "usual_limits",
    "over_limits",
    "symmetric",
    "connected",
    "short",
    "refuted",
    "dead_entry",
)


def run(tmp_path, *extra, rows=FIX_A, words=WORDS, add=None, remove=None, state=True, exit_code=0, **document):
    path = tmp_path / "grid.json"
    path.write_text(json.dumps({"size": len(rows), "grid": [list(row) for row in rows], **document}))
    args = ["grid-report", str(path), "-w", write_list(tmp_path, "list.txt", words), "--index-dir", str(tmp_path / "index")]
    if state:
        args.append("--state")
    for option, squares in (("--add", add), ("--remove", remove)):
        if squares is not None:
            args += [option, squares if isinstance(squares, str) else json.dumps(squares)]
    result = CliRunner().invoke(cli, [*args, *extra])
    assert result.exit_code == exit_code, result.output
    return json.loads(result.stdout)


def state_of(tmp_path, **kwargs):
    return run(tmp_path, **kwargs)


def full_of(tmp_path, **kwargs):
    return run(tmp_path, state=False, **kwargs)


class TestItIsTheReportsOwnAnswer:
    def test_the_whole_state_of_an_empty_grid(self, tmp_path):
        found = state_of(tmp_path, theme={"entries": [{"text": "Sea"}, {"text": "Pea pod"}, {"text": "Spy", "aside": True}]})

        assert found == {
            "success": True,
            "size": 5,
            "rows": FIX_A,
            "counts": {"words": 10, "black_squares": 4, "three_letter_words": 5},
            "usual_limits": None,
            "limits": None,
            "over_limits": [],
            "symmetric": False,
            "connected": False,
            "short": [
                {"direction": "across", "row": 0, "col": 4, "length": 1},
                {"direction": "across", "row": 1, "col": 4, "length": 1},
                {"direction": "across", "row": 4, "col": 0, "length": 1},
                {"direction": "down", "row": 4, "col": 0, "length": 1},
            ],
            "refuted": False,
            "dead_entry": None,
            "tightest": [
                {"number": 2, "direction": "down", "row": 0, "col": 1, "length": 4, "left": 1},
                {"number": 3, "direction": "down", "row": 0, "col": 2, "length": 5, "left": 1},
                {"number": 4, "direction": "down", "row": 0, "col": 4, "length": 5, "left": 1},
            ],
            "theme": {
                "on_grid": [],
                "off_grid": [{"text": "Sea", "length": 3}, {"text": "Pea pod", "length": 6}],
                "aside": [{"text": "Spy", "length": 3}],
            },
            "off_list": [],
            "next": {"step": "partner", "text": "Next: a partner for SEA, 3 letters."},
            "steps": {
                "current": {"step": "place", "title": "Place the theme", "progress": "0 of 1 on the grid"},
                "following": {"step": "squares", "title": "Place the black squares"},
                "pool": None,
            },
            "pattern_in": False,
        }

    def test_each_shared_key_is_the_full_reports_value(self, tmp_path):
        # Grids that tell the keys apart: one is symmetric and not connected, one connected and not symmetric, one over
        # the limits, one a dead end with a named entry.
        grids = (
            (FIX_A, {}),
            (ROWS, {}),
            (BLANK_15, {"words": [("ABC", 50)]}),
            (ROWS, {"add": [[3, 2]]}),
            (["....A", "....#", "....#", "....#", "....#"], {}),
            (["###" + "." * 12] * 14 + ["." * 15], {"words": [("ABC", 50)]}),
        )
        for rows, kwargs in grids:
            state = state_of(tmp_path, rows=rows, **kwargs)
            full = full_of(tmp_path, rows=rows, **kwargs)
            for key in SHARED:
                assert state[key] == full[key], key

    def test_a_state_is_a_fraction_of_the_report(self, tmp_path):
        state = json.dumps(state_of(tmp_path, rows=BLANK_15, words=[("ABC", 50), ("ABCD", 40)]))
        full = json.dumps(full_of(tmp_path, rows=BLANK_15, words=[("ABC", 50), ("ABCD", 40)]))
        assert len(state) * 2 < len(full)

    def test_it_is_off_without_the_flag(self, tmp_path):
        assert "entries" in full_of(tmp_path)
        assert "theme" not in full_of(tmp_path)
        assert {"entries", "pattern"}.isdisjoint(state_of(tmp_path))


class TestTheUsualMaximums:
    """``limits`` gives the maximums of ``usual_limits`` as numbers, under the keys of ``counts``: a reader compares
    them without parsing the sentence."""

    @pytest.mark.parametrize(
        "size, limits",
        [
            (15, {"words": 78, "black_squares": 38, "three_letter_words": 20}),
            (11, {"words": None, "black_squares": 20, "three_letter_words": None}),
            (5, None),
        ],
        ids=["a size with all three", "a size with one", "a size with none"],
    )
    def test_the_maximums_of_the_size_as_numbers(self, tmp_path, size, limits):
        found = state_of(tmp_path, rows=["." * size] * size, words=[("ABC", 50)])
        assert found["limits"] == limits

    def test_they_are_the_report_sentences_numbers(self, tmp_path):
        found = state_of(tmp_path, rows=BLANK_15, words=[("ABC", 50)])
        assert found["usual_limits"] == "Usual maximums for 15x15: 78 words, 38 black squares, 20 three-letter words"
        assert found["limits"].keys() == found["counts"].keys()


class TestPatternIn:
    """``pattern_in``: no open entry runs from edge to edge, or the black squares are at the size's usual maximum
    or above it (plan of 2026-12-22, section A, point 3, and section C, point 15)."""

    WORDS = [("ABC", 50)]
    # 11x11, whose maximum is 20: six rows run from edge to edge above a block of black squares.
    ROWS_19 = ["." * 11] * 6 + ["###" + "." * 8] + ["####" + "." * 7] * 4
    ROWS_20 = ["." * 11] * 6 + ["####" + "." * 7] * 5
    ROWS_21 = ["." * 11] * 6 + ["#####" + "." * 6] + ["####" + "." * 7] * 4

    @pytest.mark.parametrize(
        "rows, pattern_in",
        [
            (BLANK_15, False),
            (["...##", "...##", "...##", "#####", "#####"], True),
            (["...##", "...##", "...##", ".####", ".####"], False),
            (["...##", "...##", "...##", "#####", "....."], False),
            (["SEA", "EAR", "ARE"], True),
            (["SEA", "...", "###"], False),
            (ROWS_19, False),
            (ROWS_20, True),
            (ROWS_21, True),
        ],
        ids=[
            "a blank grid",
            "no entry of the full side",
            "one open column of the full side",
            "one open row of the full side",
            "entries of the full side, all finished",
            "one of them open",
            "one below the usual maximum",
            "at the usual maximum",
            "above it",
        ],
    )
    def test_the_rule(self, tmp_path, rows, pattern_in):
        assert state_of(tmp_path, rows=rows, words=self.WORDS)["pattern_in"] is pattern_in

    def test_it_is_that_of_the_grid_after_a_try(self, tmp_path):
        # With their mirror squares these black the middle row and the middle column: no entry is five long then.
        rows = ["." * 5] * 5
        cut = [[0, 2], [1, 2], [2, 0], [2, 1], [2, 2]]
        assert state_of(tmp_path, rows=rows, words=self.WORDS)["pattern_in"] is False
        assert state_of(tmp_path, rows=rows, words=self.WORDS, add=cut)["pattern_in"] is True


class TestPatternInOfAGrid:
    """
    ``grid_pattern_in``, the rule asked of a grid with no report, which ``check-fill --corners`` goes by
    (docs/superpowers/plans/2026-12-25-corner-check.md): the answer is the report's.
    """

    # 13x13 has no usual maximum: one open row is enough, however many squares are black.
    NO_MAXIMUM = ["." * 13] + ["#" * 13] * 12
    # A partly typed entry of the full side is still open.
    PART_TYPED = ["SE.", "###", "###"]
    ONE_OPEN_COLUMN = ["...##", "...##", "...##", ".####", ".####"]

    @pytest.mark.parametrize(
        "rows, expected",
        [
            (BLANK_15, False),
            (["...##", "...##", "...##", "#####", "#####"], True),
            (ONE_OPEN_COLUMN, False),
            (["SEA", "EAR", "ARE"], True),
            (PART_TYPED, False),
            (NO_MAXIMUM, False),
            (TestPatternIn.ROWS_19, False),
            (TestPatternIn.ROWS_20, True),
            (TestPatternIn.ROWS_21, True),
        ],
        ids=[
            "a blank grid",
            "no entry of the full side",
            "one open column of the full side",
            "entries of the full side, all finished",
            "one of them partly typed",
            "a size with no usual maximum",
            "one below the usual maximum",
            "at the usual maximum",
            "above it",
        ],
    )
    def test_a_grid_is_judged_as_its_report_is(self, rows, expected):
        from cli.src.core.grid_report import grid_pattern_in, pattern_in, report

        grid = Grid.from_dict({"size": len(rows), "grid": [list(row) for row in rows]}, strict_size=False)
        index = LetterBitsetIndex.from_word_list(WordList(list(TestPatternIn.WORDS)))

        assert pattern_in(report(grid, index, set())) is expected
        assert grid_pattern_in(grid) is expected


class TestTheTightestEntries:
    def test_the_fewest_words_left_come_first_whatever_the_reading_order(self, tmp_path):
        # Three entries in reading order, with 3, 2 and 3 words left: the middle one leads.
        rows = [".....", "#####", "...##", "#####", "....."]
        words = [("ARISE", 90), ("EVERY", 80), ("TRIES", 70), ("SEA", 50), ("PEA", 50)]
        tightest = state_of(tmp_path, rows=rows, words=words)["tightest"]
        assert [(t["row"], t["col"], t["left"]) for t in tightest] == [(2, 0, 2), (0, 0, 3), (4, 0, 3)]

    def test_ties_go_to_reading_order_not_to_the_order_of_the_report(self, tmp_path):
        # FIX-A: the report lists the Across entries first, and seven entries have one word left.
        full = full_of(tmp_path)
        ones = [(e["row"], e["col"], e["direction"]) for e in full["entries"] if e.get("left") == 1]
        assert ones[0] == (2, 0, "across") and len(ones) == 7

        tightest = state_of(tmp_path)["tightest"]
        assert [(t["row"], t["col"], t["direction"]) for t in tightest] == [(0, 1, "down"), (0, 2, "down"), (0, 4, "down")]

    def test_across_comes_before_down_where_both_start_in_one_square(self, tmp_path):
        tightest = state_of(tmp_path, rows=["...", ".##", ".##"], words=[("SEA", 50), ("SET", 50)])["tightest"]
        assert [(t["row"], t["col"], t["direction"], t["left"]) for t in tightest] == [
            (0, 0, "across", 2),
            (0, 0, "down", 2),
        ]

    def test_a_finished_grid_has_no_open_entry(self, tmp_path):
        found = state_of(tmp_path, rows=["SEA", "EAR", "ARE"], words=[("SEA", 50), ("EAR", 50), ("ARE", 50)])
        assert found["tightest"] == []
        assert found["refuted"] is False

    def test_a_dead_end_has_no_tightest_and_names_its_entry(self, tmp_path):
        # A at row 0, column 4 leaves ARISE down the last column, so row 2 must end in I: no word does.
        rows = [list(row) for row in FIX_A]
        rows[0][4] = "A"
        found = state_of(tmp_path, rows=["".join(row) for row in rows])
        assert found["refuted"] is True
        assert found["tightest"] == []
        assert found["dead_entry"] == {
            "number": 6,
            "direction": "across",
            "row": 2,
            "col": 0,
            "length": 5,
            "pattern": "?????",
        }


class TestTheThemeSet:
    def test_a_theme_word_on_the_grid_has_its_place(self, tmp_path):
        found = state_of(tmp_path, rows=ROWS, theme={"entries": [{"text": "Sea"}]})
        assert found["theme"] == {
            "on_grid": [
                {"text": "Sea", "number": 1, "direction": "across", "row": 0, "col": 0, "length": 3, "locked": False},
                {"text": "Sea", "number": 1, "direction": "down", "row": 0, "col": 0, "length": 3, "locked": False},
            ],
            "off_grid": [],
            "aside": [],
        }

    def test_the_text_is_the_set_s_and_the_match_is_by_letters(self, tmp_path):
        found = state_of(tmp_path, rows=ROWS, theme={"entries": [{"text": "S. E. A."}]})
        assert [(w["text"], w["direction"]) for w in found["theme"]["on_grid"]] == [
            ("S. E. A.", "across"),
            ("S. E. A.", "down"),
        ]
        assert found["theme"]["off_grid"] == []

    def test_a_word_that_only_starts_an_entry_is_not_on_the_grid(self, tmp_path):
        found = state_of(tmp_path, rows=ROWS, theme={"entries": [{"text": "Seat"}, {"text": "Under the weather"}]})
        assert found["theme"]["on_grid"] == []
        assert found["theme"]["off_grid"] == [{"text": "Seat", "length": 4}, {"text": "Under the weather", "length": 15}]

    def test_an_entry_still_open_holds_no_theme_word(self, tmp_path):
        # 1 Across is SE plus three open squares; SEA stands in 1 Down alone.
        found = state_of(tmp_path, rows=["SE...", *ROWS[1:]], theme={"entries": [{"text": "Sea"}]})
        assert [(w["number"], w["direction"]) for w in found["theme"]["on_grid"]] == [(1, "down")]
        assert found["theme"]["off_grid"] == []

    def test_a_word_set_aside_is_named_as_set_aside_on_the_grid_or_off_it(self, tmp_path):
        found = state_of(
            tmp_path, rows=ROWS, theme={"entries": [{"text": "Sea", "aside": True}, {"text": "Moon", "aside": True}]}
        )
        assert found["theme"] == {
            "on_grid": [],
            "off_grid": [],
            "aside": [{"text": "Sea", "length": 3}, {"text": "Moon", "length": 4}],
        }

    def test_a_word_twice_in_the_set_is_one_row(self, tmp_path):
        found = state_of(
            tmp_path, rows=ROWS, theme={"entries": [{"text": "Sea"}, {"text": "S.E.A."}, {"text": "Moon"}, {"text": "MOON"}]}
        )
        assert [w["text"] for w in found["theme"]["on_grid"]] == ["Sea", "Sea"]  # across and down, one set entry
        assert found["theme"]["off_grid"] == [{"text": "Moon", "length": 4}]

    def test_a_set_with_no_entries_and_a_document_with_no_theme_have_empty_lists(self, tmp_path):
        empty = {"on_grid": [], "off_grid": [], "aside": []}
        assert state_of(tmp_path, rows=ROWS, theme={"entries": []})["theme"] == empty
        assert state_of(tmp_path, rows=ROWS, theme={})["theme"] == empty
        assert state_of(tmp_path, rows=ROWS)["theme"] == empty

    def test_a_set_the_theme_report_refuses_is_refused(self, tmp_path):
        found = state_of(tmp_path, theme={"entries": "SEA"}, exit_code=1)
        assert (found["success"], found["code"]) == (False, "INVALID_THEME")


class TestLockedEntries:
    THEME = {"entries": [{"text": "Sea"}]}

    def locked(self, tmp_path, cells, **kwargs):
        found = state_of(tmp_path, rows=ROWS, theme=self.THEME, locked=cells, **kwargs)
        return {w["direction"]: w["locked"] for w in found["theme"]["on_grid"]}

    def test_every_square_of_the_entry_locked_is_locked(self, tmp_path):
        assert self.locked(tmp_path, [[0, 0], [0, 1], [0, 2]]) == {"across": True, "down": False}

    def test_one_square_not_locked_is_not_locked(self, tmp_path):
        assert self.locked(tmp_path, [[0, 0], [0, 1]]) == {"across": False, "down": False}

    def test_the_crossing_squares_of_the_other_entry_are_its_own(self, tmp_path):
        assert self.locked(tmp_path, [[0, 0], [1, 0], [2, 0]]) == {"across": False, "down": True}

    def test_no_locks_in_the_document_locks_nothing(self, tmp_path):
        assert self.locked(tmp_path, []) == {"across": False, "down": False}
        found = state_of(tmp_path, rows=ROWS, theme=self.THEME)
        assert [w["locked"] for w in found["theme"]["on_grid"]] == [False, False]

    @pytest.mark.parametrize("cells", ["[[0, 0]]x", [[0, 9]], [[-1, 0]], [[0]], [[0, 0, 1]], [[0.5, 0]], [[True, 0]], "x"])
    def test_locks_of_the_wrong_shape_or_outside_the_grid_are_refused(self, tmp_path, cells):
        found = state_of(tmp_path, rows=ROWS, theme=self.THEME, locked=cells, exit_code=1)
        assert (found["success"], found["code"]) == (False, "INVALID_GRID")

    @pytest.mark.parametrize("empty", [[1, 1], [0, 3]], ids=["an empty square", "a black square"])
    def test_a_lock_on_a_square_without_a_letter_is_ignored(self, tmp_path, empty):
        # The state is sent with every message; a lock the constructor's letters have outlived must not cost it.
        assert self.locked(tmp_path, [[0, 0], [0, 1], [0, 2], empty]) == {"across": True, "down": False}

    def test_a_lock_on_an_empty_square_alone_locks_nothing(self, tmp_path):
        assert self.locked(tmp_path, [[1, 1]]) == {"across": False, "down": False}

    def test_the_full_report_still_reads_no_lock(self, tmp_path):
        found = full_of(tmp_path, rows=ROWS, locked=[[0, 9]])
        assert found["success"] is True


class TestFinishedEntriesOfNoList:
    def test_a_word_of_no_list_is_listed_by_its_place(self, tmp_path):
        found = state_of(tmp_path, rows=STRAY)
        assert found["off_list"] == [{"number": 1, "direction": "across", "row": 0, "col": 0, "length": 3}]

    def test_a_theme_word_of_no_list_is_not(self, tmp_path):
        found = state_of(tmp_path, rows=STRAY, theme={"entries": [{"text": "Sex"}]})
        assert found["off_list"] == []

    def test_a_word_of_no_list_set_aside_is_not_a_theme_word(self, tmp_path):
        found = state_of(tmp_path, rows=STRAY, theme={"entries": [{"text": "Sex", "aside": True}]})
        assert [(e["direction"], e["row"], e["col"]) for e in found["off_list"]] == [("across", 0, 0)]
        assert found["theme"]["aside"] == [{"text": "Sex", "length": 3}]

    def test_a_listed_word_is_not(self, tmp_path):
        assert state_of(tmp_path, rows=ROWS)["off_list"] == []

    def test_every_word_of_the_lists_counts_whatever_its_score(self, tmp_path):
        found = state_of(tmp_path, rows=STRAY, words=[*WORDS, ("SEX", 1)])
        assert found["off_list"] == []


class TestUnusualGrids:
    def test_a_blank_grid_has_open_entries_and_no_theme_word_on_it(self, tmp_path):
        found = state_of(tmp_path, rows=BLANK_15, words=[("ABC", 50)], theme={"entries": [{"text": "Abc"}]})
        assert found["rows"] == BLANK_15
        assert found["theme"]["on_grid"] == []
        assert found["theme"]["off_grid"] == [{"text": "Abc", "length": 3}]
        assert found["off_list"] == []
        assert found["counts"]["words"] == 30

    def test_a_grid_of_black_squares_has_no_entry_at_all(self, tmp_path):
        found = state_of(tmp_path, rows=["#####"] * 5, theme={"entries": [{"text": "Sea"}]})
        assert found["tightest"] == []
        assert found["off_list"] == []
        assert found["counts"]["words"] == 0
        assert found["theme"]["off_grid"] == [{"text": "Sea", "length": 3}]


class TestWithSquaresToTry:
    def test_the_state_is_that_of_the_grid_after_the_try_with_the_answer_to_it(self, tmp_path):
        found = state_of(tmp_path, rows=BLANK_15, words=[("ABC", 50)], add=[[0, 4]])
        assert found["rows"][0] == "....#.........."
        assert found["added"] == [{"row": 0, "col": 4}, {"row": 14, "col": 10}]
        assert found["removed"] == []
        assert found["refused"] == []
        assert found["symmetric"] is True

    def test_squares_to_open_are_opened_in_the_state_too(self, tmp_path):
        rows = ["#...." if i == 0 else "....#" if i == 4 else "....." for i in range(5)]
        found = state_of(tmp_path, rows=rows, remove=[[0, 0]])
        assert found["removed"] == [{"row": 0, "col": 0}, {"row": 4, "col": 4}]
        assert found["rows"] == ["....."] * 5

    def test_a_theme_end_stays_black_and_the_state_says_so(self, tmp_path):
        found = state_of(tmp_path, rows=["SEA#.", *ROWS[1:]], remove=[[0, 3]], theme={"entries": [{"text": "Sea"}]})
        assert found["refused"] == [{"row": 0, "col": 3, "why": "it ends a theme entry"}]

    def test_squares_outside_the_grid_are_refused_as_ever(self, tmp_path):
        found = state_of(tmp_path, rows=BLANK_15, add=[[0, 15]], exit_code=1)
        assert (found["success"], found["code"]) == (False, "INVALID_SQUARE")


class TestRefusalsAreAsEver:
    def test_no_word_list(self, tmp_path):
        path = tmp_path / "grid.json"
        path.write_text(json.dumps({"size": 5, "grid": [list(row) for row in FIX_A]}))
        result = CliRunner().invoke(cli, ["grid-report", str(path), "--state"])
        assert result.exit_code == 1
        assert json.loads(result.stdout)["code"] == "NO_WORDLIST"

    def test_a_grid_that_cannot_be_read(self, tmp_path):
        path = tmp_path / "grid.json"
        path.write_text("{")
        result = CliRunner().invoke(cli, ["grid-report", str(path), "--state", "-w", write_list(tmp_path, "l.txt", WORDS)])
        assert result.exit_code == 1
        assert json.loads(result.stdout)["code"] == "INVALID_GRID"

    def test_the_help_says_what_the_option_prints(self):
        result = CliRunner().invoke(cli, ["grid-report", "--help"])
        assert "--state" in result.output
        assert "compact" in result.output
