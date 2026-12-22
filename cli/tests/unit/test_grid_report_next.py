"""
Tests for ``next``, the key of ``crossword grid-report --state`` that names the next step of the construction
(``docs/superpowers/plans/2026-12-22-assistant-five-pieces.md``, section A, points 2 to 5).

The plan's table has nine rows and the first that applies gives the line. Each test first asserts, from what the
commands say without ``next``, facts its row rests on, so that a wrong grid cannot pass for a wrong line, and then
compares ``next`` whole with a text written out from the plan.
"""

import json

import pytest
from click.testing import CliRunner

from cli.src.cli import cli
from cli.tests.unit.test_check_fill_command import FIX_A
from cli.tests.unit.test_grid_report_state import BLANK_15, ROWS, full_of, run, state_of

# No word of this list is longer than three letters: every grid with a longer open entry is a dead end.
NO_FILL = [("ABC", 50)]


def blank_but(size, row, text):
    """A blank grid of this size with ``text`` written from the left of one row."""
    rows = ["." * size] * size
    rows[row] = text.ljust(size, ".")
    return rows


def framed(size, *top):
    """These rows in the top left corner of a grid that is black everywhere else."""
    return [row.ljust(size, "#") for row in top] + ["#" * size] * (size - len(top))


# Finished 3x3 blocks: CAT, ORE and WED across, COW, ARE and TED down.
FINISHED = ["CAT", "ORE", "WED"]
SIX = [(word, 50) for word in ("CAT", "ORE", "WED", "COW", "ARE", "TED")]
# The same block in a black frame: no entry runs from edge to edge, at a size with no usual maximum.
FRAMED_5 = framed(5, *FINISHED)
FRAMED_7 = framed(7, *FINISHED)

# Two crossing pairs of open entries that share no square: 1 Across with 1 Down, and 5 Across with 3 Down.
OPEN = framed(5, ".AT", "ORE", "WE.")
# 1 Across and 1 Down can take C, B or H; 3 Down and 5 Across can take D or N. Only C, D and N reach a score of 50.
SCORED = [
    ("CAT", 60),
    ("COW", 60),
    ("BAT", 10),
    ("BOW", 10),
    ("HAT", 10),
    ("HOW", 10),
    ("WED", 60),
    ("TED", 60),
    ("WEN", 60),
    ("TEN", 60),
]


def line(step, text):
    return {"step": step, "text": text}


def theme(*entries):
    """A theme set; a string is an entry that holds its text and nothing else."""
    return {"entries": [{"text": entry} if isinstance(entry, str) else entry for entry in entries]}


def aside(text):
    return {"text": text, "aside": True}


def centre(text):
    return {"text": text, "centre": True}


def statuses(tmp_path):
    """What ``theme report`` calls each entry of the set in the grid file the last run wrote."""
    result = CliRunner().invoke(cli, ["theme", "report", str(tmp_path / "grid.json")])
    assert result.exit_code == 0, result.output
    return [entry["status"] for entry in json.loads(result.stdout)["entries"]]


def on_grid(found):
    return [word["text"] for word in found["theme"]["on_grid"]]


def off_grid(found):
    return [word["text"] for word in found["theme"]["off_grid"]]


def dead_at(found):
    return found["dead_entry"] and (found["dead_entry"]["number"], found["dead_entry"]["direction"])


class TestATheme:
    TEXT = "Next: a theme. Add its entries under Theme, or start on the black squares."

    def test_a_blank_grid_with_no_set_and_the_full_report_has_no_next(self, tmp_path):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL)
        assert (found["counts"]["black_squares"], found["refuted"]) == (0, True)  # rows 4 and 6 apply too
        assert found["next"] == line("theme", self.TEXT)
        assert "next" not in full_of(tmp_path, rows=BLANK_15, words=NO_FILL)

    @pytest.mark.parametrize(
        "entries, expected",
        [
            ([], []),
            ([aside("Second wind")], ["aside"]),
            (["Hi"], ["too_short"]),
            (["It's a Wonderful Life"], ["too_long"]),
        ],
        ids=["empty", "set aside", "too short", "too long"],
    )
    def test_a_set_with_no_theme_word_is_as_no_set(self, tmp_path, entries, expected):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=theme(*entries))
        assert statuses(tmp_path) == expected
        assert found["refuted"] is True
        assert found["next"] == line("theme", self.TEXT)

    @pytest.mark.parametrize(
        "first_row, black, text",
        [
            ("S", 0, "Next: black squares. 0 in, 38 is the usual maximum."),
            ("....#", 1, "Next: black squares. 1 in, 38 is the usual maximum."),
        ],
        ids=["one letter", "one black square"],
    )
    def test_one_letter_or_one_black_square_is_past_it(self, tmp_path, first_row, black, text):
        found = state_of(tmp_path, rows=blank_but(15, 0, first_row), words=NO_FILL)
        assert (found["counts"]["black_squares"], found["refuted"]) == (black, True)
        assert found["next"] == line("squares", text)

    def test_squares_tried_with_add_move_the_line_on(self, tmp_path):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, add=[[0, 4]])
        assert found["counts"]["black_squares"] == 2  # the square and its mirror
        assert found["next"] == line("squares", "Next: black squares. 2 in, 38 is the usual maximum.")

    def test_squares_opened_with_remove_move_the_line_back(self, tmp_path):
        rows = blank_but(15, 0, "....#")
        rows[14] = "..........#...."
        found = state_of(tmp_path, rows=rows, words=NO_FILL, remove=[[0, 4]])
        assert (len(found["removed"]), found["counts"]["black_squares"]) == (2, 0)
        assert found["next"] == line("theme", self.TEXT)


class TestAPartner:
    def test_it_comes_before_placing_the_squares_and_the_dead_end(self, tmp_path):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=theme("Second wind"))
        assert statuses(tmp_path) == ["orphan"]
        assert off_grid(found) == ["Second wind"]
        assert (found["counts"]["black_squares"], found["refuted"]) == (0, True)
        assert found["next"] == line("partner", "Next: a partner for SECONDWIND, 10 letters.")

    def test_it_comes_before_mending(self, tmp_path):
        found = state_of(tmp_path, theme=theme("Sea"))
        assert statuses(tmp_path) == ["orphan"]
        assert (len(found["short"]), found["connected"]) == (4, False)
        assert found["next"] == line("partner", "Next: a partner for SEA, 3 letters.")

    @pytest.mark.parametrize(
        "entries, text",
        [
            (["Sunshine", "Second wind"], "Next: a partner for SUNSHINE, 8 letters."),
            (["Second wind", "Sunshine"], "Next: a partner for SECONDWIND, 10 letters."),
        ],
        ids=["the shorter first", "the longer first"],
    )
    def test_of_two_orphans_the_first_in_the_sets_order_is_named(self, tmp_path, entries, text):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=theme(*entries))
        assert statuses(tmp_path) == ["orphan", "orphan"]
        assert off_grid(found) == entries
        assert found["next"] == line("partner", text)

    def test_short_orphans_and_paired_long_words_are_passed_over(self, tmp_path):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=theme("Fog", "Silver moon", "Nightshade", "Sunshine"))
        assert statuses(tmp_path) == ["orphan", "paired", "paired", "orphan"]
        assert found["refuted"] is True
        assert found["next"] == line("partner", "Next: a partner for SUNSHINE, 8 letters.")

    def test_eight_letters_are_long_and_seven_are_not(self, tmp_path):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=theme("Rainbow", "Sunshine"))
        assert statuses(tmp_path) == ["orphan", "orphan"]
        assert found["refuted"] is True
        assert found["next"] == line("partner", "Next: a partner for SUNSHINE, 8 letters.")

    @pytest.mark.parametrize(
        "text, expected",
        [("Rainbow", "Next: a partner for RAINBOW, 7 letters."), ("Hail", "Next: a partner for HAIL, 4 letters.")],
    )
    def test_with_no_long_word_every_theme_word_is_long(self, tmp_path, text, expected):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=theme(text))
        assert statuses(tmp_path) == ["orphan"]
        assert found["refuted"] is True
        assert found["next"] == line("partner", expected)

    @pytest.mark.parametrize(
        "other, status",
        [(aside("Silver moon"), "aside"), ("It's a Wonderful Life", "too_long")],
        ids=["set aside", "too long"],
    )
    def test_a_long_entry_that_is_no_theme_word_leaves_the_short_ones_long(self, tmp_path, other, status):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=theme(other, "Hail"))
        assert statuses(tmp_path) == [status, "orphan"]
        assert found["refuted"] is True
        assert found["next"] == line("partner", "Next: a partner for HAIL, 4 letters.")

    @pytest.mark.parametrize(
        "other, status",
        [("SECONDWIND", "duplicate"), (aside("Silver moon"), "aside")],
        ids=["repeated", "set aside"],
    )
    def test_a_repeat_or_a_word_set_aside_is_no_partner(self, tmp_path, other, status):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=theme("Second wind", other))
        assert statuses(tmp_path) == ["orphan", status]
        assert found["refuted"] is True
        assert found["next"] == line("partner", "Next: a partner for SECONDWIND, 10 letters.")

    def test_an_orphan_already_on_the_grid_still_wants_one(self, tmp_path):
        rows = blank_but(15, 0, "SECONDWIND#")
        found = state_of(tmp_path, rows=rows, words=NO_FILL, theme=theme("Second wind", "Sunshine", "Daylight"))
        assert statuses(tmp_path) == ["orphan", "paired", "paired"]
        assert on_grid(found) == ["Second wind"]
        assert off_grid(found) == ["Sunshine", "Daylight"]  # row 3 applies too
        assert found["next"] == line("partner", "Next: a partner for SECONDWIND, 10 letters.")


class TestTheMiddleOne:
    """Point 3 of the plan: the one long orphan of odd length that may stand in the centre needs no partner."""

    PAIR = ["Silver moon", "Nightshade"]  # ten letters each
    NINE = "Snowstorm"
    FIFTEEN = "Once in a blue moon"
    ASK_NINE = line("partner", "Next: a partner for SNOWSTORM, 9 letters.")

    @pytest.mark.parametrize(
        "size, entries, kinds, long_words",
        [
            (15, [FIFTEEN, *PAIR], ["orphan", "paired", "paired"], 3),
            (15, ["Fog", *PAIR, NINE], ["orphan", "paired", "paired", "orphan"], 3),
            (9, [NINE, "Sunshine", "Daylight"], ["orphan", "paired", "paired"], 3),
        ],
        ids=["fifteen letters, first in the set", "beside a short odd orphan", "a grid of side 9"],
    )
    def test_it_is_asked_for_no_partner(self, tmp_path, size, entries, kinds, long_words):
        found = state_of(tmp_path, rows=["." * size] * size, words=NO_FILL, theme=theme(*entries))
        assert statuses(tmp_path) == kinds
        assert off_grid(found) == entries
        assert (found["counts"]["black_squares"], found["refuted"]) == (0, True)
        assert found["next"] == line("place", f"Next: place the theme. 0 of {long_words} on the grid.")

    def test_on_the_grid_with_the_others_the_line_is_the_black_squares(self, tmp_path):
        rows = blank_but(15, 4, "SILVERMOON#")
        rows[7] = "ONCEINABLUEMOON"
        rows[10] = "....#NIGHTSHADE"
        entries = [self.FIFTEEN, *self.PAIR]
        found = state_of(tmp_path, rows=rows, words=NO_FILL, theme=theme(*entries))
        assert statuses(tmp_path) == ["orphan", "paired", "paired"]
        assert (on_grid(found), off_grid(found)) == (entries, [])
        assert (found["counts"]["black_squares"], found["rows"][0]) == (2, "." * 15)  # the pattern is not in
        assert found["next"] == line("squares", "Next: black squares. 2 in, 38 is the usual maximum.")

    @pytest.mark.parametrize(
        "entries", [[NINE, "Second wind"], ["Second wind", NINE]], ids=["the odd one first", "the even one first"]
    )
    def test_of_an_odd_and_an_even_orphan_the_even_one_is_asked_for(self, tmp_path, entries):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=theme(*entries))
        assert statuses(tmp_path) == ["orphan", "orphan"]
        assert off_grid(found) == entries
        assert found["next"] == line("partner", "Next: a partner for SECONDWIND, 10 letters.")

    @pytest.mark.parametrize(
        "entries, lengths, text",
        [
            ([NINE, FIFTEEN], [9, 15], "Next: a partner for SNOWSTORM, 9 letters."),
            ([FIFTEEN, NINE], [15, 9], "Next: a partner for ONCEINABLUEMOON, 15 letters."),
        ],
        ids=["the shorter first", "the longer first"],
    )
    def test_of_two_odd_orphans_neither_is_the_middle_one(self, tmp_path, entries, lengths, text):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=theme(*entries))
        assert statuses(tmp_path) == ["orphan", "orphan"]
        assert [word["length"] for word in found["theme"]["off_grid"]] == lengths
        assert found["next"] == line("partner", text)

    @pytest.mark.parametrize(
        "entries, kinds",
        [
            ([centre(FIFTEEN), *PAIR, NINE], ["centre", "paired", "paired", "orphan"]),
            ([*PAIR, NINE, centre("Fog")], ["paired", "paired", "orphan", "centre"]),
        ],
        ids=["a long centre word", "a short centre word"],
    )
    def test_with_a_theme_word_marked_centre_it_is_asked_for(self, tmp_path, entries, kinds):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=theme(*entries))
        assert statuses(tmp_path) == kinds
        assert found["refuted"] is True
        assert found["next"] == self.ASK_NINE

    def test_on_a_grid_of_even_side_it_is_asked_for(self, tmp_path):
        found = state_of(tmp_path, rows=["." * 14] * 14, words=NO_FILL, theme=theme(*self.PAIR, self.NINE))
        assert statuses(tmp_path) == ["paired", "paired", "orphan"]
        assert (found["size"], found["counts"]["black_squares"], found["refuted"]) == (14, 0, True)
        assert found["next"] == self.ASK_NINE

    @pytest.mark.parametrize(
        "entries, kinds",
        [
            ([NINE], ["orphan"]),
            (["Fog", NINE], ["orphan", "orphan"]),
            ([NINE, aside("Silver moon")], ["orphan", "aside"]),
            ([NINE, "SNOWSTORM"], ["orphan", "duplicate"]),
            ([NINE, "It's a Wonderful Life"], ["orphan", "too_long"]),
        ],
        ids=["alone", "beside a short word", "beside one set aside", "beside its repeat", "beside one too long"],
    )
    def test_a_sets_only_long_word_is_asked_for_a_partner(self, tmp_path, entries, kinds):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=theme(*entries))
        assert statuses(tmp_path) == kinds
        assert found["refuted"] is True
        assert found["next"] == self.ASK_NINE

    def test_among_short_words_only_it_is_asked_for_no_partner(self, tmp_path):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=theme("Hail", "Snow", "Fog"))
        assert statuses(tmp_path) == ["paired", "paired", "orphan"]
        assert found["refuted"] is True
        assert found["next"] == line("place", "Next: place the theme. 0 of 3 on the grid.")

    def test_among_short_words_only_the_even_orphan_is_still_asked_for(self, tmp_path):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=theme("Fog", "Hail"))
        assert statuses(tmp_path) == ["orphan", "orphan"]
        assert found["refuted"] is True
        assert found["next"] == line("partner", "Next: a partner for HAIL, 4 letters.")

    @pytest.mark.parametrize(
        "marked, status",
        [
            ({"text": FIFTEEN, "centre": True, "aside": True}, "aside"),
            (centre("It's a Wonderful Life"), "too_long"),
            (centre("SILVERMOON"), "duplicate"),
        ],
        ids=["set aside", "too long", "repeated"],
    )
    def test_a_centre_mark_on_an_entry_that_is_no_theme_word_does_not_count(self, tmp_path, marked, status):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=theme(*self.PAIR, self.NINE, marked))
        assert statuses(tmp_path) == ["paired", "paired", "orphan", status]
        assert found["refuted"] is True
        assert found["next"] == line("place", "Next: place the theme. 0 of 3 on the grid.")


class TestPlaceTheTheme:
    def test_only_the_long_words_are_counted_and_it_comes_before_squares_and_dead_end(self, tmp_path):
        # SECONDWIND and the short TED are on the grid; two long words and the short FOG are not.
        rows = blank_but(15, 0, "SECONDWIND#TED#")
        entries = theme("Second wind", "Silver moon", "Nightshade", "Ted", "Fog")
        found = state_of(tmp_path, rows=rows, words=NO_FILL, theme=entries)
        assert statuses(tmp_path) == ["paired"] * 5
        assert on_grid(found) == ["Second wind", "Ted"]
        assert (found["counts"]["black_squares"], found["refuted"]) == (2, True)
        assert found["next"] == line("place", "Next: place the theme. 1 of 3 on the grid.")

    def test_an_orphan_of_seven_letters_wants_no_partner_beside_long_words(self, tmp_path):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=theme("Rainbow", "Sunshine", "Daylight"))
        assert statuses(tmp_path) == ["orphan", "paired", "paired"]
        assert found["refuted"] is True
        assert found["next"] == line("place", "Next: place the theme. 0 of 2 on the grid.")

    def test_a_long_centre_word_is_no_orphan(self, tmp_path):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=theme(centre("Snowstorm")))
        assert statuses(tmp_path) == ["centre"]
        assert found["refuted"] is True
        assert found["next"] == line("place", "Next: place the theme. 0 of 1 on the grid.")

    def test_entries_that_are_no_theme_words_are_not_counted(self, tmp_path):
        entries = theme("Second wind", "Silver moon", aside("Nightshade"), "SECOND WIND", "It's a Wonderful Life", "Hi")
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=entries)
        assert statuses(tmp_path) == ["paired", "paired", "aside", "duplicate", "too_long", "too_short"]
        assert found["refuted"] is True
        assert found["next"] == line("place", "Next: place the theme. 0 of 2 on the grid.")

    @pytest.mark.parametrize("first_row", ["SEA#.", "SE..."], ids=["across and down", "down alone"])
    def test_a_word_on_the_grid_is_counted_once_however_often_it_stands(self, tmp_path, first_row):
        found = state_of(tmp_path, rows=[first_row, *ROWS[1:]], theme=theme("Sea", "Pea"))
        assert statuses(tmp_path) == ["paired", "paired"]
        assert set(on_grid(found)) == {"Sea"} and off_grid(found) == ["Pea"]
        assert found["short"]  # row 5 applies too
        assert found["next"] == line("place", "Next: place the theme. 1 of 2 on the grid.")

    @pytest.mark.parametrize("marked", [0, 10], ids=["not marked", "marked"])
    def test_a_finished_word_counts_marked_or_not(self, tmp_path, marked):
        found = state_of(
            tmp_path,
            rows=blank_but(15, 0, "SECONDWIND#"),
            words=NO_FILL,
            theme=theme("Second wind", "Silver moon"),
            locked=[[0, col] for col in range(marked)],
        )
        assert [word["locked"] for word in found["theme"]["on_grid"]] == [marked == 10]
        assert found["next"] == line("place", "Next: place the theme. 1 of 2 on the grid.")

    def test_a_marked_word_that_is_not_finished_does_not_count(self, tmp_path):
        found = state_of(
            tmp_path,
            rows=blank_but(15, 0, "SECONDWIN.#"),
            words=NO_FILL,
            theme=theme("Second wind", "Silver moon"),
            locked=[[0, col] for col in range(9)],
        )
        assert on_grid(found) == []
        assert found["next"] == line("place", "Next: place the theme. 0 of 2 on the grid.")


class TestBlackSquares:
    @pytest.mark.parametrize("rows", [FIX_A, [FIX_A[0], FIX_A[1], "....A", FIX_A[3], FIX_A[4]]], ids=["open", "letter"])
    def test_a_size_with_no_maximum_and_it_comes_before_mending(self, tmp_path, rows):
        found = state_of(tmp_path, rows=rows)
        assert found["limits"] is None
        assert (len(found["short"]), found["connected"]) == (4, False)
        assert found["next"] == line("squares", "Next: black squares. 4 in.")

    def test_it_comes_before_the_dead_end(self, tmp_path):
        rows = ["...#A", *FIX_A[1:]]
        found = state_of(tmp_path, rows=rows)
        assert found["refuted"] is True
        assert found["next"] == line("squares", "Next: black squares. 4 in.")

    def test_it_comes_before_placing_the_words_left_when_the_long_ones_are_in(self, tmp_path):
        # FOG is short beside SNOWSTORM, so neither a partner for it nor its place comes first.
        found = state_of(tmp_path, rows=blank_but(9, 4, "SNOWSTORM"), words=NO_FILL, theme=theme(centre("Snowstorm"), "Fog"))
        assert statuses(tmp_path) == ["centre", "orphan"]
        assert (on_grid(found), off_grid(found)) == (["Snowstorm"], ["Fog"])
        assert found["next"] == line("squares", "Next: black squares. 0 in.")

    @pytest.mark.parametrize(
        "rows",
        [
            ["...##", "...##", "...##", ".####", ".####"],
            ["...##", "...##", "...##", "#####", "....."],
        ],
        ids=["a column alone", "a row alone"],
    )
    def test_one_open_entry_from_edge_to_edge_either_way_keeps_the_pattern_out(self, tmp_path, rows):
        found = state_of(tmp_path, rows=rows, words=NO_FILL)
        black = sum(row.count("#") for row in rows)
        assert found["counts"]["black_squares"] == black
        assert found["short"] or not found["connected"]  # row 5 applies to a pattern that is in
        assert found["next"] == line("squares", f"Next: black squares. {black} in.")

    # 11x11, maximum 20: six rows run from edge to edge, above a block of black squares on the left.
    ROWS_19 = ["." * 11] * 6 + ["###" + "." * 8] + ["####" + "." * 7] * 4
    ROWS_20 = ["." * 11] * 6 + ["####" + "." * 7] * 5

    def test_one_below_the_usual_maximum_is_not_in(self, tmp_path):
        found = state_of(tmp_path, rows=self.ROWS_19, words=NO_FILL)
        assert (found["counts"]["black_squares"], found["limits"]["black_squares"]) == (19, 20)
        assert found["refuted"] is True
        assert found["next"] == line("squares", "Next: black squares. 19 in, 20 is the usual maximum.")

    def test_at_the_usual_maximum_the_pattern_is_in(self, tmp_path):
        found = state_of(tmp_path, rows=self.ROWS_20, words=NO_FILL)
        assert (found["counts"]["black_squares"], found["limits"]["black_squares"]) == (20, 20)
        assert (found["short"], found["connected"], dead_at(found)) == ([], True, (1, "across"))
        assert found["next"] == line("dead_end", "Next: a way out of the dead end at 1 Across.")

    def test_above_the_usual_maximum_the_pattern_is_in(self, tmp_path):
        rows = ["." * 11] * 6 + ["#####" + "." * 6] + ["####" + "." * 7] * 4
        found = state_of(tmp_path, rows=rows, words=NO_FILL)
        assert (found["counts"]["black_squares"], found["limits"]["black_squares"]) == (21, 20)
        assert found["rows"][0] == "." * 11  # an open entry from edge to edge
        assert (found["short"], found["connected"], dead_at(found)) == ([], True, (1, "across"))
        assert found["next"] == line("dead_end", "Next: a way out of the dead end at 1 Across.")


class TestMendThePattern:
    ONE_SHORT = framed(5, "....", "...", "...")
    TWO_SHORT = framed(5, "....", "...", "....")
    TWO_BLOCKS = ["...#..."] * 3 + ["#######"] + ["...#..."] * 3
    TWO_BLOCKS_DONE = ["CAT#CAT", "ORE#ORE", "WED#WED", "#######", "CAT#CAT", "ORE#ORE", "WED#WED"]
    PIECES = "Next: mend the pattern. The grid is not in one piece."

    @pytest.mark.parametrize(
        "rows, short, text",
        [
            (ONE_SHORT, 1, "Next: mend the pattern. 1 entry under three letters."),
            (TWO_SHORT, 2, "Next: mend the pattern. 2 entries under three letters."),
        ],
        ids=["one", "two"],
    )
    def test_short_entries_come_before_the_dead_end_and_the_words(self, tmp_path, rows, short, text):
        found = state_of(tmp_path, rows=rows, words=NO_FILL, theme=theme("Fog"))
        assert (len(found["short"]), found["connected"]) == (short, True)
        assert (found["refuted"], off_grid(found)) == (True, ["Fog"])
        assert found["next"] == line("mend", text)

    def test_a_grid_in_two_pieces_comes_before_the_dead_end_and_the_words(self, tmp_path):
        found = state_of(tmp_path, rows=self.TWO_BLOCKS, words=NO_FILL, theme=theme("Fog"))
        assert (found["short"], found["connected"]) == ([], False)
        assert (found["refuted"], off_grid(found)) == (True, ["Fog"])
        assert found["next"] == line("mend", self.PIECES)

    def test_it_comes_before_the_fill(self, tmp_path):
        # Two blocks: the left one has open entries with words left, the right one is finished.
        rows = framed(7, ".AT#CAT", "ORE#ORE", "WE.#WED")
        found = state_of(tmp_path, rows=rows, words=[*SCORED, *SIX])
        assert (found["short"], found["connected"]) == ([], False)
        assert (found["refuted"], len(found["tightest"])) == (False, 3)
        assert found["next"] == line("mend", self.PIECES)

    def test_short_entries_are_said_before_the_two_pieces(self, tmp_path):
        rows = framed(7, "....", "...", "...")[:4] + ["...####"] * 3
        found = state_of(tmp_path, rows=rows, words=NO_FILL)
        assert (len(found["short"]), found["connected"]) == (1, False)
        assert found["next"] == line("mend", "Next: mend the pattern. 1 entry under three letters.")

    def test_a_finished_grid_with_a_short_entry_is_not_up_for_review(self, tmp_path):
        found = state_of(tmp_path, rows=framed(5, "CATS", "ORE", "WED"), words=SIX)
        assert (len(found["short"]), found["tightest"], len(found["off_list"])) == (1, [], 1)
        assert found["next"] == line("mend", "Next: mend the pattern. 1 entry under three letters.")

    def test_a_finished_grid_in_two_pieces_is_not_up_for_review(self, tmp_path):
        found = state_of(tmp_path, rows=self.TWO_BLOCKS_DONE, words=SIX)
        assert (found["short"], found["connected"], found["tightest"]) == ([], False, [])
        assert found["next"] == line("mend", self.PIECES)


class TestADeadEnd:
    @pytest.mark.parametrize(
        "rows, words, entry, text",
        [
            (framed(5, "...", "...", "..."), NO_FILL, (1, "across"), "Next: a way out of the dead end at 1 Across."),
            (framed(5, "CAT", "ORE", "WE."), [("WEZ", 60)], (3, "down"), "Next: a way out of the dead end at 3 Down."),
        ],
        ids=["across", "down"],
    )
    def test_it_names_the_entry_and_comes_before_the_words(self, tmp_path, rows, words, entry, text):
        found = state_of(tmp_path, rows=rows, words=words, theme=theme("Fog"))
        assert (found["short"], found["connected"]) == ([], True)
        assert (found["refuted"], dead_at(found), off_grid(found)) == (True, entry, ["Fog"])
        assert found["next"] == line("dead_end", text)

    # CAT and COW are below a score of 50, the words of the other two entries above it.
    WEAK = [("CAT", 10), ("COW", 10), ("WED", 60), ("TED", 60)]
    OPEN_STILL = line("fill", "Next: fill. The tightest entry is 1 Across, 1 word left.")

    @pytest.mark.parametrize(
        "options, refuted, expected",
        [
            ((), False, OPEN_STILL),
            (("--min-score", "50"), True, line("dead_end", "Next: a way out of the dead end at 1 Across.")),
            (("--min-score", "50", "--any-score-up-to", "3"), False, OPEN_STILL),
        ],
        ids=["every score", "a minimum", "short entries at any score"],
    )
    def test_it_follows_the_minimum_score_and_the_short_entries(self, tmp_path, options, refuted, expected):
        found = run(tmp_path, *options, rows=OPEN, words=self.WEAK)
        assert found["refuted"] is refuted
        assert found["next"] == expected


class TestStillToPlace:
    @pytest.mark.parametrize(
        "entries, text",
        [
            (["Hail"], "Next: 1 theme word still to place: HAIL."),
            (["Hail", "Fog"], "Next: 2 theme words still to place: HAIL, FOG."),
            (["Hail", "Fog", "Snow"], "Next: 3 theme words still to place: HAIL, FOG, SNOW."),
            (["Hail", "Fog", "Snow", "Rain"], "Next: 4 theme words still to place: HAIL, FOG, SNOW and 1 more."),
            (
                ["Hail", "Fog", "Snow", "Rain", "Pea pod"],
                "Next: 5 theme words still to place: HAIL, FOG, SNOW and 2 more.",
            ),
            (["Pea pod"], "Next: 1 theme word still to place: PEAPOD."),
        ],
        ids=["one", "two", "three", "four", "five", "by its letters"],
    )
    def test_the_words_are_named_in_the_sets_order_before_the_review(self, tmp_path, entries, text):
        found = state_of(tmp_path, rows=FRAMED_7, words=SIX, theme=theme(*entries))
        assert off_grid(found) == entries
        assert (found["short"], found["connected"], found["refuted"], found["tightest"]) == ([], True, False, [])
        assert found["next"] == line("words", text)

    def test_words_on_the_grid_and_entries_that_are_no_theme_words_are_left_out(self, tmp_path):
        entries = theme("Cat", "Hail", "Cow", "Fog", aside("Moon"), "H.A.I.L", "Hi", "Wonderful life")
        found = state_of(tmp_path, rows=FRAMED_7, words=SIX, theme=entries)
        assert statuses(tmp_path) == ["paired", "orphan", "paired", "paired", "aside", "duplicate", "too_short", "too_long"]
        assert on_grid(found) == ["Cat", "Cow"]
        assert found["next"] == line("words", "Next: 2 theme words still to place: HAIL, FOG.")

    def test_it_comes_before_the_fill(self, tmp_path):
        found = state_of(tmp_path, rows=OPEN, words=SCORED, theme=theme("Hail"))
        assert (found["refuted"], len(found["tightest"]), off_grid(found)) == (False, 3, ["Hail"])
        assert found["next"] == line("words", "Next: 1 theme word still to place: HAIL.")

    @pytest.mark.parametrize("marked", [[], [[0, 0], [0, 1]]], ids=["not marked", "marked"])
    def test_an_unfinished_word_is_still_to_place(self, tmp_path, marked):
        found = state_of(tmp_path, rows=framed(5, "CA.", "ORE", "WED"), words=SIX, theme=theme("Cat"), locked=marked)
        assert (found["refuted"], on_grid(found), off_grid(found)) == (False, [], ["Cat"])
        assert found["next"] == line("words", "Next: 1 theme word still to place: CAT.")

    @pytest.mark.parametrize(
        "entries, kinds, text",
        [
            (["Snowstorm"], ["orphan"], "Next: 1 theme word still to place: SNOWSTORM."),
            (["Sunshine", "Daylight"], ["paired"] * 2, "Next: 2 theme words still to place: SUNSHINE, DAYLIGHT."),
        ],
        ids=["a long orphan", "long words off the grid"],
    )
    def test_with_the_pattern_in_long_words_ask_no_partner_and_no_theme_step(self, tmp_path, entries, kinds, text):
        found = state_of(tmp_path, rows=framed(9, *FINISHED), words=SIX, theme=theme(*entries))
        assert statuses(tmp_path) == kinds
        assert (found["short"], found["connected"], found["tightest"]) == ([], True, [])
        assert found["next"] == line("words", text)


class TestFill:
    @pytest.mark.parametrize(
        "options, tightest, text",
        [
            ((), (3, "down", 2), "Next: fill. The tightest entry is 3 Down, 2 words left."),
            (("--min-score", "50"), (1, "across", 1), "Next: fill. The tightest entry is 1 Across, 1 word left."),
            (
                ("--min-score", "50", "--any-score-up-to", "3"),
                (3, "down", 2),
                "Next: fill. The tightest entry is 3 Down, 2 words left.",
            ),
        ],
        ids=["every score", "a minimum", "short entries at any score"],
    )
    def test_the_tightest_entry_follows_the_minimum_score_and_the_short_entries(self, tmp_path, options, tightest, text):
        found = run(tmp_path, *options, rows=OPEN, words=SCORED)
        first = found["tightest"][0]
        assert (first["number"], first["direction"], first["left"]) == tightest
        assert found["off_list"]  # ORE and ARE, which the last row would count
        assert found["next"] == line("fill", text)


class TestReview:
    CLEAN = "Next: review the full grid."
    ONE = "Next: review the full grid. 1 word is in none of your lists."

    def test_a_finished_entry_from_edge_to_edge_is_not_an_open_one(self, tmp_path):
        found = state_of(tmp_path, rows=FINISHED, words=SIX)
        assert (found["counts"]["black_squares"], found["tightest"], found["off_list"]) == (0, [], [])
        assert found["next"] == line("review", self.CLEAN)

    @pytest.mark.parametrize(
        "missing, text",
        [
            ((), CLEAN),
            (("CAT",), ONE),
            (("CAT", "COW"), "Next: review the full grid. 2 words are in none of your lists."),
        ],
        ids=["none", "one", "two"],
    )
    def test_the_words_of_no_list_are_counted(self, tmp_path, missing, text):
        words = [(word, score) for word, score in SIX if word not in missing]
        found = state_of(tmp_path, rows=FRAMED_5, words=words)
        assert len(found["off_list"]) == len(missing)
        assert found["next"] == line("review", text)

    def test_one_word_standing_twice_is_two_entries(self, tmp_path):
        found = state_of(tmp_path, rows=framed(5, "SEA", "EAR", "ARE"), words=[("EAR", 50), ("ARE", 50)])
        assert len(found["off_list"]) == 2
        assert found["next"] == line("review", "Next: review the full grid. 2 words are in none of your lists.")

    @pytest.mark.parametrize(
        "entries, off_list",
        [(["Cat"], 1), ([aside("Cat")], 2), (["Cat", "C.A.T."], 1)],
        ids=["an entry of the set", "set aside", "repeated"],
    )
    def test_a_word_of_the_set_is_not_counted_and_another_word_is(self, tmp_path, entries, off_list):
        # CAT and COW are in no list; CAT alone is in the set.
        words = [pair for pair in SIX if pair[0] not in ("CAT", "COW")]
        found = state_of(tmp_path, rows=FRAMED_5, words=words, theme=theme(*entries))
        assert (off_grid(found), len(found["off_list"])) == ([], off_list)
        assert found["next"] == line("review", self.ONE)

    def test_a_word_set_aside_alone_leaves_nothing_to_count(self, tmp_path):
        words = [pair for pair in SIX if pair[0] != "CAT"]
        found = state_of(tmp_path, rows=FRAMED_5, words=words, theme=theme(aside("Cat")))
        assert len(found["off_list"]) == 1
        assert found["next"] == line("review", self.CLEAN)

    def test_a_word_set_aside_that_stands_twice_is_counted_neither_time(self, tmp_path):
        words = [("EAR", 50), ("ARE", 50)]
        found = state_of(tmp_path, rows=framed(5, "SEA", "EAR", "ARE"), words=words, theme=theme(aside("Sea")))
        assert len(found["off_list"]) == 2
        assert found["next"] == line("review", self.CLEAN)

    @pytest.mark.parametrize("text, status", [("Hi", "too_short"), ("Pea pod", "too_long")], ids=["too short", "too long"])
    def test_an_entry_that_is_no_theme_word_is_not_still_to_place(self, tmp_path, text, status):
        found = state_of(tmp_path, rows=FRAMED_5, words=SIX, theme=theme(text))
        assert statuses(tmp_path) == [status]
        assert off_grid(found) == [text]  # the state lists it all the same
        assert found["next"] == line("review", self.CLEAN)

    def test_a_listed_word_below_the_minimum_score_is_in_a_list(self, tmp_path):
        found = run(tmp_path, "--min-score", "90", rows=FRAMED_5, words=SIX)
        assert (found["refuted"], found["off_list"]) == (False, [])
        assert found["next"] == line("review", self.CLEAN)
