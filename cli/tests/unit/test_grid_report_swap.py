"""
Tests for ``crossword grid-report --swap``: two words change places on a copy, and the report is of that copy.

Every test drives the command through ``CliRunner`` on a grid file it writes in ``tmp_path``. The rules of the swap are
the page's (``swapChoices`` and ``swapThemeWords`` in ``src/lib/gridMoves.js``); ``tests/fixtures/swap_cases.json`` holds
the grids both sides are tested with. Rows and columns are counted from 0, and ``locks`` marks a locked square ``*``.
"""

import json
from pathlib import Path

import pytest
from click.testing import CliRunner

from cli.src.cli import cli
from cli.tests.unit.test_check_fill_command import WORDS, write_list
from cli.tests.unit.test_grid_report_command import entry_at

FIXTURE_PATH = Path(__file__).resolve().parents[3] / "tests" / "fixtures" / "swap_cases.json"
CASES = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))["cases"]

NO_ENTRY = "no entry of three letters or more runs there"
SAME_ENTRY = "the two are the same entry"
NOT_COMPLETE = "a word is not complete"
NOT_MARKED = "a word is not marked as a theme word"
OTHER_LENGTH = "the two words differ in length"
CROSS = "the two words cross, and the square they share would need two letters"
IN_THE_WAY = "it would change a letter in an entry that holds other letters"

START = ["START", ".#...", ".....", "...#.", "COMET"]
SWAPPED = ["COMET", ".#...", ".....", "...#.", "START"]
MARKS = ["*****", ".....", ".....", ".....", "*****"]
FIRST = [0, 0, "across"]
LAST = [4, 0, "across"]
SWAP = [FIRST, LAST]

RUM = ["START", ".#.U.", "...M.", "...#.", "COMET"]
RUM_LOCKS = ["*****", "...*.", "...*.", ".....", "*****"]

CROSSING = ["START", "..B..", "..O..", "..U..", "..T.."]
CROSSING_LOCKS = ["*****", "..*..", "..*..", "..*..", "..*.."]


def word(number, direction, row, col, pattern, complete=True, marked=True):
    return {
        "number": number,
        "direction": direction,
        "row": row,
        "col": col,
        "length": len(pattern),
        "pattern": pattern,
        "complete": complete,
        "marked": marked,
    }


def blocker(number, direction, row, col, pattern):
    return {"number": number, "direction": direction, "row": row, "col": col, "length": len(pattern), "pattern": pattern}


START_WORD = word(1, "across", 0, 0, "START")
COMET_WORD = word(9, "across", 4, 0, "COMET")


def locked_of(locks):
    return [[row, col] for row, line in enumerate(locks) for col, mark in enumerate(line) if mark == "*"]


def run(tmp_path, rows=START, locks=MARKS, swap=None, extra=(), words=WORDS, exit_code=0, **document):
    """The command's answer. ``locks=None`` leaves the file without ``locked``; the file must come out as it went in."""
    if locks is not None:
        document = {"locked": locked_of(locks), **document}
    path = tmp_path / "grid.json"
    path.write_text(json.dumps({"size": len(rows), "grid": [list(row) for row in rows], **document}))
    before = path.read_bytes()
    args = ["grid-report", str(path), "-w", write_list(tmp_path, "list.txt", words), "--index-dir", str(tmp_path / "index")]
    if swap is not None:
        args += ["--swap", swap if isinstance(swap, str) else json.dumps(swap)]
    result = CliRunner().invoke(cli, [*args, *extra])
    assert result.exit_code == exit_code, result.output
    assert path.read_bytes() == before
    return json.loads(result.stdout)


def without_swap(found):
    return {key: value for key, value in found.items() if key != "swap"}


class TestTheSharedTable:
    def test_it_holds_22_cases_each_with_one_kind_of_answer(self):
        assert len(CASES) == 22
        for case in CASES:
            assert len({"after", "blocked", "offered"} & set(case)) == 1, case["name"]
            assert case.get("offered", False) is False, case["name"]

    @pytest.mark.parametrize("case", CASES, ids=[case["name"] for case in CASES])
    def test_the_command_answers_as_the_table_says(self, tmp_path, case):
        found = run(tmp_path, case["rows"], case["locks"], [case["first"], case["second"]])
        swap = found["swap"]
        blocked = [[e["row"], e["col"], e["direction"]] for e in swap["blocked"]]
        if "after" in case:
            assert (swap["done"], swap["why"], blocked) == (True, None, [])
            assert found["rows"] == case["after"]
            return
        assert swap["done"] is False
        assert found["rows"] == case["rows"]
        if "blocked" in case:
            assert blocked == case["blocked"]
            assert swap["why"] in (CROSS, IN_THE_WAY)
        else:
            assert blocked == []
            assert swap["why"] in (NO_ENTRY, SAME_ENTRY, NOT_COMPLETE, NOT_MARKED, OTHER_LENGTH)


class TestASwapThatIsDone:
    def test_the_answer_has_the_two_words_as_they_stood(self, tmp_path):
        found = run(tmp_path, swap=SWAP)
        assert found["swap"] == {"done": True, "why": None, "words": [START_WORD, COMET_WORD], "blocked": []}

    def test_the_words_are_in_the_order_given(self, tmp_path):
        found = run(tmp_path, swap=[LAST, FIRST])
        assert found["swap"]["words"] == [COMET_WORD, START_WORD]
        assert found["rows"] == SWAPPED

    def test_any_square_of_an_entry_names_it(self, tmp_path):
        rows = ["CAT#.", "....#", "....D", "....O", "....G"]
        locks = ["***..", ".....", "....*", "....*", "....*"]
        found = run(tmp_path, rows, locks, [[0, 2, "across"], [4, 4, "down"]])
        assert found["swap"]["words"] == [word(1, "across", 0, 0, "CAT"), word(7, "down", 2, 4, "DOG")]
        assert found["rows"] == ["DOG#.", "....#", "....C", "....A", "....T"]

    def test_the_report_is_that_of_the_grid_after_the_swap(self, tmp_path):
        theme = {"entries": [{"text": "Start"}, {"text": "Comet"}]}
        found = run(tmp_path, swap=SWAP, theme=theme)
        assert found["rows"] == SWAPPED
        assert (entry_at(found, 0, 0, "across")["pattern"], entry_at(found, 4, 0, "across")["pattern"]) == ("COMET", "START")
        assert entry_at(found, 0, 0, "across")["theme"] is True
        assert entry_at(found, 0, 0, "down")["pattern"] == "C???S"
        assert without_swap(found) == run(tmp_path, SWAPPED, theme=theme)

    def test_the_answer_has_one_more_key_and_none_of_the_try_of_squares(self, tmp_path):
        assert set(run(tmp_path, swap=SWAP)) == set(run(tmp_path)) | {"swap"}

    def test_there_is_no_swap_key_without_the_option(self, tmp_path):
        assert "swap" not in run(tmp_path)

    def test_a_dead_end_that_the_swap_ends(self, tmp_path):
        """The columns C?D, A?O and T?G have no word; D?C, O?A and G?T are DAC, ORA and GET, which spell ARE across."""
        rows = ["CAT##", "...##", "DOG##", "#####", "#####"]
        locks = ["***..", ".....", "***..", ".....", "....."]
        words = [(text, 50) for text in ("CAT", "DOG", "ARE", "DAC", "ORA", "GET")]
        swap = [[0, 0, "across"], [2, 0, "across"]]
        before = run(tmp_path, rows, locks, words=words)
        assert before["refuted"] is True
        assert before["dead_entry"] is not None

        found = run(tmp_path, rows, locks, swap, words=words)
        assert found["swap"]["done"] is True
        assert (found["refuted"], found["dead_entry"]) == (False, None)
        assert entry_at(found, 1, 0, "across")["left"] == 1

    def test_a_dead_end_that_the_swap_makes(self, tmp_path):
        rows = ["DOG##", "...##", "CAT##", "#####", "#####"]
        locks = ["***..", ".....", "***..", ".....", "....."]
        words = [(text, 50) for text in ("CAT", "DOG", "ARE", "DAC", "ORA", "GET")]
        swap = [[0, 0, "across"], [2, 0, "across"]]
        assert run(tmp_path, rows, locks, words=words)["refuted"] is False

        found = run(tmp_path, rows, locks, swap, words=words)
        assert found["swap"]["done"] is True
        assert found["rows"] == ["CAT##", "...##", "DOG##", "#####", "#####"]
        assert found["refuted"] is True
        assert found["dead_entry"] is not None

    def test_letters_are_compared_in_upper_case(self, tmp_path):
        """The T both words end in stands as ``t`` in the file, beside an unlocked letter of the same column."""
        rows = ["START", ".#..a", ".....", "...#.", "comet"]
        found = run(tmp_path, rows, swap=SWAP)
        assert found["swap"] == {"done": True, "why": None, "words": [START_WORD, COMET_WORD], "blocked": []}
        assert found["rows"] == ["COMET", ".#..A", ".....", "...#.", "START"]


class TestTheStateAfterASwap:
    THEME = {"entries": [{"text": "Start"}, {"text": "Comet"}]}

    def test_the_state_is_that_of_the_grid_after_the_swap_with_the_same_squares_locked(self, tmp_path):
        found = run(tmp_path, swap=SWAP, extra=("--state",), theme=self.THEME)
        assert found["swap"] == {"done": True, "why": None, "words": [START_WORD, COMET_WORD], "blocked": []}
        assert found["rows"] == SWAPPED
        assert "entries" not in found
        assert found["theme"]["on_grid"] == [
            {"text": "Start", "number": 9, "direction": "across", "row": 4, "col": 0, "length": 5, "locked": True},
            {"text": "Comet", "number": 1, "direction": "across", "row": 0, "col": 0, "length": 5, "locked": True},
        ]
        assert without_swap(found) == run(tmp_path, SWAPPED, extra=("--state",), theme=self.THEME)

    def test_the_state_of_a_refused_swap_is_that_of_the_grid_as_it_stands(self, tmp_path):
        rows = ["START", "A#...", ".....", "...#.", "COMET"]
        found = run(tmp_path, rows, swap=SWAP, extra=("--state",), theme=self.THEME)
        assert (found["swap"]["done"], found["swap"]["why"]) == (False, IN_THE_WAY)
        assert without_swap(found) == run(tmp_path, rows, extra=("--state",), theme=self.THEME)


def refusal(name, rows, locks, first, second, why, blocked=()):
    return pytest.param(rows, locks, [first, second], why, list(blocked), id=name)


HALF = ["*****", ".....", ".....", ".....", "***.*"]
UNFINISHED = ["START", ".#...", ".....", "...#.", "COM.T"]
ONLY_FIRST = ["*****", ".....", ".....", ".....", "....."]
TWOS = ["AB#CD", ".....", ".....", ".....", "....."]
TWO_MARKS = ["**.**", ".....", ".....", ".....", "....."]
CROSSING_WORDS = (blocker(1, "across", 0, 0, "START"), blocker(3, "down", 0, 2, "ABOUT"))


class TestRefusals:
    @pytest.mark.parametrize(
        "rows, locks, swap, why, blocked",
        [
            refusal("a black square", START, MARKS, FIRST, [1, 1, "across"], NO_ENTRY),
            refusal("one square alone", START, MARKS, [1, 0, "across"], LAST, NO_ENTRY),
            refusal("two marked words of two squares", TWOS, TWO_MARKS, FIRST, [0, 3, "across"], NO_ENTRY),
            refusal("one entry by two squares", START, MARKS, FIRST, [0, 3, "across"], SAME_ENTRY),
            refusal("not complete", START[:4] + ["COM.T"], MARKS[:4] + ["***.*"], FIRST, LAST, NOT_COMPLETE),
            refusal("not marked", START, ONLY_FIRST, FIRST, LAST, NOT_MARKED),
            refusal("another length", RUM, RUM_LOCKS, FIRST, [0, 3, "down"], OTHER_LENGTH),
            refusal("cross", CROSSING, CROSSING_LOCKS, FIRST, [0, 2, "down"], CROSS, CROSSING_WORDS),
            refusal(
                "a letter in the way",
                ["START", "A#...", ".....", "...#.", "COMET"],
                MARKS,
                FIRST,
                LAST,
                IN_THE_WAY,
                [blocker(1, "down", 0, 0, "SA??C")],
            ),
            # Two apply: the first of the list is said.
            refusal("no entry, named twice", START, MARKS, [1, 1, "across"], [1, 1, "across"], NO_ENTRY),
            refusal("no entry, the other word unfinished", UNFINISHED, HALF, LAST, [1, 1, "across"], NO_ENTRY),
            refusal("the same entry, unfinished", UNFINISHED, HALF, LAST, LAST, SAME_ENTRY),
            refusal("unfinished and not marked", UNFINISHED, HALF, FIRST, LAST, NOT_COMPLETE),
            refusal("not marked and another length", RUM, ONLY_FIRST, FIRST, [0, 3, "down"], NOT_MARKED),
            refusal(
                "another length, crossing",
                ["START", "..B..", "..O..", "..#..", "....."],
                ["*****", "..*..", "..*..", ".....", "....."],
                FIRST,
                [0, 2, "down"],
                OTHER_LENGTH,
            ),
            refusal(
                "cross, a letter in the way besides",
                ["START", "X.B..", "..O..", "..U..", "..T.."],
                CROSSING_LOCKS,
                FIRST,
                [0, 2, "down"],
                CROSS,
                CROSSING_WORDS,
            ),
            refusal(
                "not marked, a letter in the way besides",
                ["START", "A#...", ".....", "...#.", "COMET"],
                ONLY_FIRST,
                FIRST,
                LAST,
                NOT_MARKED,
            ),
        ],
    )
    def test_the_first_reason_that_applies_and_the_grid_as_it_stands(self, tmp_path, rows, locks, swap, why, blocked):
        found = run(tmp_path, rows, locks, swap)
        assert (found["swap"]["done"], found["swap"]["why"], found["swap"]["blocked"]) == (False, why, blocked)
        assert set(found["swap"]) == {"done", "why", "words", "blocked"}
        assert found["rows"] == rows
        assert without_swap(found) == run(tmp_path, rows, locks)

    def test_the_two_that_cross_are_in_reading_order_whichever_is_given_first(self, tmp_path):
        found = run(tmp_path, CROSSING, CROSSING_LOCKS, [[2, 2, "down"], [0, 4, "across"]])
        assert found["swap"]["words"] == [word(3, "down", 0, 2, "ABOUT"), START_WORD]
        assert found["swap"]["blocked"] == list(CROSSING_WORDS)

    def test_every_entry_in_the_way_once_in_reading_order(self, tmp_path):
        rows = ["START", "A#AAA", ".....", ".A.#.", "COMIC"]
        found = run(tmp_path, rows, swap=[LAST, FIRST])
        assert found["swap"]["why"] == IN_THE_WAY
        assert found["swap"]["blocked"] == [
            blocker(1, "down", 0, 0, "SA??C"),
            blocker(2, "down", 0, 2, "AA??M"),
            blocker(3, "down", 0, 3, "RA?"),
            blocker(4, "down", 0, 4, "TA??C"),
            blocker(7, "down", 2, 1, "?AO"),
        ]

    def test_an_across_entry_comes_before_the_down_entry_of_the_same_square(self, tmp_path):
        rows = ["K...P", "....E", "....A", "CUB##", "....."]
        locks = ["....*", "....*", "....*", "***..", "....."]
        found = run(tmp_path, rows, locks, [[3, 0, "across"], [0, 4, "down"]])
        assert found["swap"]["why"] == IN_THE_WAY
        assert found["swap"]["blocked"] == [blocker(1, "across", 0, 0, "K???P"), blocker(1, "down", 0, 0, "K??C?")]

    def test_an_entry_that_does_not_exist_is_null_and_the_other_is_given(self, tmp_path):
        found = run(tmp_path, swap=[[3, 3, "down"], LAST])
        assert found["swap"]["words"] == [None, COMET_WORD]

    def test_two_entries_of_two_squares_are_both_null(self, tmp_path):
        found = run(tmp_path, TWOS, TWO_MARKS, [FIRST, [0, 3, "across"]])
        assert found["swap"]["words"] == [None, None]

    def test_a_word_with_an_empty_square(self, tmp_path):
        found = run(tmp_path, UNFINISHED, HALF, SWAP)
        assert found["swap"]["words"] == [START_WORD, word(9, "across", 4, 0, "COM?T", complete=False, marked=False)]

    def test_a_word_locked_on_four_of_its_five_squares_is_not_marked(self, tmp_path):
        found = run(tmp_path, locks=MARKS[:4] + ["****."], swap=SWAP)
        assert found["swap"]["why"] == NOT_MARKED
        assert found["swap"]["words"] == [START_WORD, word(9, "across", 4, 0, "COMET", marked=False)]


class TestTheLockedSquares:
    def test_without_the_key_no_word_is_marked(self, tmp_path):
        found = run(tmp_path, locks=None, swap=SWAP)
        assert (found["swap"]["done"], found["swap"]["why"]) == (False, NOT_MARKED)
        assert [w["marked"] for w in found["swap"]["words"]] == [False, False]

    def test_a_lock_on_an_empty_square_or_a_black_one_is_ignored(self, tmp_path):
        found = run(tmp_path, locks=None, swap=SWAP, locked=[*locked_of(MARKS), [1, 0], [1, 1]])
        assert found["swap"]["done"] is True
        assert found["rows"] == SWAPPED

    @pytest.mark.parametrize("locked", ["x", [[0]], [[0, 0, 1]], [[0.5, 0]], [[True, 0]], [[0, 5]], [[-1, 0]]])
    def test_a_list_of_the_wrong_shape_or_outside_the_grid_is_refused(self, tmp_path, locked):
        found = run(tmp_path, locks=None, swap=SWAP, exit_code=1, locked=locked)
        assert set(found) == {"success", "code", "error"}
        assert (found["success"], found["code"]) == (False, "INVALID_GRID")


class TestInvalidSwap:
    def assert_refused(self, found):
        assert set(found) == {"success", "code", "error"}
        assert (found["success"], found["code"]) == (False, "INVALID_SWAP")
        assert found["error"]

    @pytest.mark.parametrize(
        "swap",
        [
            "",
            "0,0,across",
            "{}",
            "[]",
            json.dumps([FIRST]),
            json.dumps([FIRST, LAST, FIRST]),
            json.dumps(FIRST),
            json.dumps([FIRST, "4,0,across"]),
            json.dumps([FIRST, [4, 0]]),
            json.dumps([FIRST, [4, 0, "across", 1]]),
            json.dumps([FIRST, {"row": 4, "col": 0, "direction": "across"}]),
            json.dumps([FIRST, [4, 0, "diagonal"]]),
            json.dumps([FIRST, [4, 0, "Across"]]),
            json.dumps([FIRST, [4, 0, 1]]),
            json.dumps([FIRST, [4.0, 0, "across"]]),
            json.dumps([FIRST, [4, "0", "across"]]),
            json.dumps([FIRST, [4, False, "across"]]),
        ],
    )
    def test_what_is_not_two_entries(self, tmp_path, swap):
        self.assert_refused(run(tmp_path, swap=swap, exit_code=1))

    @pytest.mark.parametrize("square", [[5, 0], [0, 5], [-1, 0], [4, -1]])
    def test_a_square_outside_the_grid(self, tmp_path, square):
        self.assert_refused(run(tmp_path, swap=[FIRST, [*square, "across"]], exit_code=1))

    @pytest.mark.parametrize("extra", [("--add", "[[1, 2]]"), ("--remove", "[[1, 1]]")], ids=["add", "remove"])
    def test_a_try_of_squares_with_it(self, tmp_path, extra):
        self.assert_refused(run(tmp_path, swap=SWAP, extra=extra, exit_code=1))
