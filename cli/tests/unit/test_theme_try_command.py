"""
Tests for ``crossword theme try``: several words written at places of one copy of the grid, and what that leaves
(``docs/superpowers/plans/2026-12-22-assistant-five-pieces.md``, section C, points 1 to 4 and 10 to 13).

The command runs through ``CliRunner`` on files written in ``tmp_path``. ``number``, rows and columns below are
worked out from the grids drawn here.
"""

import json

import pytest
from click.testing import CliRunner

from cli.src.cli import cli


def framed(size, *top):
    """These rows in the top left corner of a grid that is black everywhere else."""
    return [row.ljust(size, "#") for row in top] + ["#" * size] * (size - len(top))


# An open 3x3 in a black frame: no entry runs from edge to edge, and every end of a word is black already.
# Entries: 1 Across (row 0), 4 Across (row 1), 5 Across (row 2); 1, 2, 3 Down (columns 0, 1, 2).
FRAMED = framed(5, "...", "...", "...")
# test_theme_fit_command.py's words: the only square of three is rows ABC, DEF and columns ADX, BEY, CFZ.
LISTED = "ABC DEF GHI ADG BEH CFI ADX BEY CFZ XST YUV ZWA SBB BUB BBW TBB BVB BBA".split()
# A second square at 20: rows GHI, DEF, XYZ and columns GDX, HEY, IFZ.
WEAK = ["GDX;20", "HEY;20", "IFZ;20"]

# A 4x4 block in the lower left, and above it column 2 open to the top, so that column 2 runs from edge to edge
# until the square (2, 2) turns black. That square is the mirror of (4, 4), the end of a four-letter word in row 4.
# As it stands the numbers are: 1 Down (0, 2), 2 (3, 0), 3 (3, 1), 4 Down (3, 3), 5 Across (4, 0), 6 (5, 0), 7 (6, 0).
# With (2, 2) and (4, 4) black, (3, 2) starts an entry and every number after (3, 1) moves up.
BLOCK = [
    "##.####",
    "##.####",
    "##.####",
    "....###",
    ".....##",
    "....###",
    "....###",
]
# Rows ABCD, EFGH, IJKL, MNOP and columns AEIM, BFJN, CGKO, DHLP; column 0 can also read AEXY, with rows XJKL, YNOP.
BLOCK_WORDS = "ABCD EFGH IJKL MNOP AEIM BFJN CGKO DHLP XJKL YNOP".split() + ["AEXY;20"]
BLOCK_ADDED = [[2, 2], [4, 4]]

# BLOCK with column 6 open from top to bottom and a three-letter entry at the right of row 0.
TWO_PARTS = [
    "##.#...",
    "##.###.",
    "##.###.",
    "....##.",
    ".....#.",
    "....##.",
    "....##.",
]

# Column 0 is five squares long, row 0 three.
FULL_COLUMN = ["...##", "B####", "C####", "D####", "E####"]
# Its mirror image in the diagonal: row 0 is five squares long, column 0 three.
FULL_ROW = [".BCDE", ".####", ".####", "#####", "#####"]


def write(tmp_path, rows, words, **document):
    grid = tmp_path / "grid.json"
    grid.write_text(json.dumps({"size": len(rows), "grid": [list(row) for row in rows], **document}))
    listed = tmp_path / "words.txt"
    listed.write_text("".join(f"{word}\n" if ";" in word else f"{word};50\n" for word in words))
    return str(grid), str(listed)


def invoke(tmp_path, grid, places, lists, *extra):
    text = places if isinstance(places, str) else json.dumps(places)
    args = ["theme", "try", grid, "--places", text, "--index-dir", str(tmp_path / "index"), "--json-output"]
    for path in lists:
        args += ["-w", path]
    return CliRunner().invoke(cli, [*args, *extra])


def run(tmp_path, places, *extra, rows=FRAMED, words=LISTED, code=0, **document):
    grid, listed = write(tmp_path, rows, words, **document)
    result = invoke(tmp_path, grid, places, [listed], *extra)
    assert result.exit_code == code, result.output
    return json.loads(result.stdout)


def order(entry):
    return entry["row"], entry["col"], entry["direction"]


def answered(tmp_path, places, *extra, **kwargs):
    """A success, its black squares and crossings sorted: the plan gives neither an order."""
    found = run(tmp_path, places, *extra, **kwargs)
    assert found["success"] is True
    for place in found["places"]:
        place["black_squares"] = sorted(place["black_squares"])
        place["crossings"] = sorted(place["crossings"], key=order)
    return found


def refused(tmp_path, places, *extra, code="PLACEMENT_CONFLICT", **kwargs):
    found = run(tmp_path, places, *extra, code=1, **kwargs)
    assert set(found) == {"success", "code", "error", *(["refused"] if code == "PLACEMENT_CONFLICT" else [])}
    assert (found["success"], found["code"]) == (False, code), found
    assert found["error"]
    return found


def across(row, col, word):
    return [row, col, "across", word]


def down(row, col, word):
    return [row, col, "down", word]


def entry(number, row, col, direction, pattern):
    return {"number": number, "row": row, "col": col, "direction": direction, "length": len(pattern), "pattern": pattern}


def crossing(number, row, col, direction, length, count, count_any=None, finished=False):
    return {
        "number": number,
        "row": row,
        "col": col,
        "direction": direction,
        "length": length,
        "count": count,
        "count_any": count if count_any is None else count_any,
        "finished": finished,
    }


def columns(*counts, count_any=None, finished=False):
    """The three down entries of the framed 3x3 with these counts."""
    any_score = count_any or counts
    return [crossing(col + 1, 0, col, "down", 3, counts[col], any_score[col], finished) for col in range(3)]


def figures(place):
    return [(c["row"], c["col"], c["direction"], c["count"], c["count_any"]) for c in place["crossings"]]


def numbered(found):
    return [
        (place["word"], place["number"], place["row"], place["col"], place["direction"], place["length"])
        for place in found["places"]
    ]


def before(dead_end, dead_end_any, dead_entry=None):
    """The proof on the grid as it stands, at the minimum, then whether it is a dead end with words of any score too."""
    return {"dead_end": dead_end, "dead_end_any": dead_end_any, "dead_entry": dead_entry}


def verdict(found):
    return found["dead_end"], found["dead_end_any"], found["dead_entry"]


class TestOneWord:
    def test_the_answer_whole(self, tmp_path):
        # Row 4 is five squares long as the grid stands and the lists hold no such word: a dead end without the word.
        found = answered(tmp_path, [across(4, 0, "EFGH")], rows=BLOCK, words=BLOCK_WORDS)
        assert found == {
            "success": True,
            "places": [
                {
                    "word": "EFGH",
                    "number": 6,
                    "row": 4,
                    "col": 0,
                    "direction": "across",
                    "length": 4,
                    "black_squares": BLOCK_ADDED,
                    "edge_to_edge": 0,
                    "crossings": [
                        # Column 0 reads AEIM or AEXY; the others one word each.
                        crossing(2, 3, 0, "down", 4, 2),
                        crossing(3, 3, 1, "down", 4, 1),
                        # Column 2 ran from edge to edge, from (0, 2) as 1 Down, before (2, 2) turned black.
                        crossing(4, 3, 2, "down", 4, 1),
                        crossing(5, 3, 3, "down", 4, 1),
                    ],
                }
            ],
            "dead_end": False,
            "dead_end_any": False,
            "dead_entry": None,
            "before": before(True, True, entry(5, 4, 0, "across", "?????")),
        }

    def test_a_crossing_counts_the_words_of_the_minimum_then_those_of_any_score(self, tmp_path):
        found = answered(tmp_path, [across(4, 0, "EFGH")], "--min-score", "50", rows=BLOCK, words=BLOCK_WORDS)
        counts = [(c["col"], c["count"], c["count_any"]) for c in found["places"][0]["crossings"]]
        assert counts == [(0, 1, 2), (1, 1, 1), (2, 1, 1), (3, 1, 1)]

    def test_the_word_need_not_be_in_the_theme_set_or_in_a_list(self, tmp_path):
        found = answered(tmp_path, [across(2, 0, "XYZ")], theme={"entries": [{"text": "Moon"}]})
        assert numbered(found) == [("XYZ", 5, 2, 0, "across", 3)]
        assert found["places"][0]["black_squares"] == []
        assert found["places"][0]["crossings"] == columns(1, 1, 1)
        assert verdict(found) == (False, False, None)
        assert found["before"] == before(False, False)

    def test_the_word_is_read_as_its_letters(self, tmp_path):
        found = answered(tmp_path, [across(2, 0, "x-y z")])
        assert numbered(found) == [("XYZ", 5, 2, 0, "across", 3)]
        assert found["places"][0]["crossings"] == columns(1, 1, 1)

    def test_a_word_down_is_crossed_by_the_rows(self, tmp_path):
        found = answered(tmp_path, [down(0, 2, "XYZ")])
        assert numbered(found) == [("XYZ", 3, 0, 2, "down", 3)]
        assert found["places"][0]["crossings"] == [
            crossing(1, 0, 0, "across", 3, 1),
            crossing(4, 1, 0, "across", 3, 1),
            crossing(5, 2, 0, "across", 3, 1),
        ]

    def test_the_grid_file_is_not_changed(self, tmp_path):
        grid, listed = write(tmp_path, BLOCK, BLOCK_WORDS, theme={"entries": [{"text": "EFGH"}]})
        before = open(grid, "rb").read()
        result = invoke(tmp_path, grid, [across(4, 0, "EFGH")], [listed])
        assert result.exit_code == 0, result.output
        assert open(grid, "rb").read() == before


class TestSeveralWords:
    def test_a_shared_crossing_entry_has_its_figure_with_both_words_in(self, tmp_path):
        # XYZ alone leaves every column two words (ADX or GDX and so on); ABC above it leaves one.
        alone = answered(tmp_path, [across(2, 0, "XYZ")], words=LISTED + WEAK)
        assert alone["places"][0]["crossings"] == columns(2, 2, 2)
        both = answered(tmp_path, [across(2, 0, "XYZ"), across(0, 0, "ABC")], words=LISTED + WEAK)
        assert numbered(both) == [("XYZ", 5, 2, 0, "across", 3), ("ABC", 1, 0, 0, "across", 3)]
        assert [place["crossings"] for place in both["places"]] == [columns(1, 1, 1), columns(1, 1, 1)]

    def test_a_crossing_entry_two_words_finish_between_them_is_finished_for_both(self, tmp_path):
        found = answered(tmp_path, [across(0, 0, "ABC"), across(1, 0, "DEF")], rows=framed(5, "...", "...", "XYZ"))
        assert [place["crossings"] for place in found["places"]] == [columns(1, 1, 1, finished=True)] * 2

    def test_words_of_the_call_that_cross_are_not_among_each_others_crossings(self, tmp_path):
        found = answered(tmp_path, [across(0, 0, "ABC"), down(0, 0, "ADG")])
        row_word, column_word = found["places"]
        assert figures(row_word) == [(0, 1, "down", 1, 1), (0, 2, "down", 1, 1)]
        assert figures(column_word) == [(1, 0, "across", 1, 1), (2, 0, "across", 1, 1)]

    def test_an_entry_that_is_a_word_of_the_call_is_no_crossing_even_when_counts_would_differ(self, tmp_path):
        found = answered(tmp_path, [across(4, 0, "EFGH"), down(3, 2, "CGKO")], rows=BLOCK, words=BLOCK_WORDS)
        first, second = found["places"]
        assert figures(first) == [(3, 0, "down", 2, 2), (3, 1, "down", 1, 1), (3, 3, "down", 1, 1)]
        assert figures(second) == [(3, 0, "across", 1, 1), (5, 0, "across", 2, 2), (6, 0, "across", 2, 2)]

    @pytest.mark.parametrize(
        "places, added",
        [
            ([across(4, 0, "EFGH"), down(3, 2, "CGKO")], [BLOCK_ADDED, []]),
            ([down(3, 2, "CGKO"), across(4, 0, "EFGH")], [BLOCK_ADDED, []]),
        ],
        ids=["the row first", "the column first"],
    )
    def test_a_black_square_two_words_need_is_the_first_ones(self, tmp_path, places, added):
        found = answered(tmp_path, places, rows=BLOCK, words=BLOCK_WORDS)
        assert [place["black_squares"] for place in found["places"]] == added
        assert [place["word"] for place in found["places"]] == [word for *_, word in places]

    def test_a_word_may_stand_where_an_earlier_one_of_the_call_put_no_black_square(self, tmp_path):
        # PQRCGKO alone fills column 2 from top to bottom: the case the two refusals below are told from.
        found = answered(tmp_path, [down(0, 2, "PQRCGKO")], rows=BLOCK, words=BLOCK_WORDS)
        assert found["places"][0]["black_squares"] == []


class TestNotJudged:
    def test_one_word_that_cannot_be_judged_leaves_the_whole_call_unjudged(self, tmp_path):
        # XYZ in row 0 is crossed by column 6, open from top to bottom. EFGH alone would be judged.
        words = BLOCK_WORDS + ["XYZ"]
        found = answered(tmp_path, [across(4, 0, "EFGH"), across(0, 4, "XYZ")], rows=TWO_PARTS, words=words)
        assert found == {
            "success": True,
            "places": [
                {
                    "word": "EFGH",
                    "number": 8,
                    "row": 4,
                    "col": 0,
                    "direction": "across",
                    "length": 4,
                    "black_squares": BLOCK_ADDED,
                    "edge_to_edge": 0,
                    "crossings": [],
                },
                {
                    "word": "XYZ",
                    "number": 2,
                    "row": 0,
                    "col": 4,
                    "direction": "across",
                    "length": 3,
                    "black_squares": [],
                    "edge_to_edge": 1,
                    "crossings": [],
                },
            ],
            "dead_end": None,
            "dead_end_any": None,
            "dead_entry": None,
            "before": before(True, True, entry(7, 4, 0, "across", "?????")),
        }

    @pytest.mark.parametrize(
        "rows, place",
        [
            (["...##", ".####", ".####", ".####", ".####"], across(0, 0, "ABC")),
            ([".....", ".####", ".####", "#####", "#####"], down(0, 0, "ABC")),
        ],
        ids=["a column crosses a word across", "a row crosses a word down"],
    )
    def test_an_open_crossing_entry_of_the_full_side_is_counted(self, tmp_path, rows, place):
        found = answered(tmp_path, [place], rows=rows, words=["ABC", "ABCDE"])
        assert found["places"][0]["edge_to_edge"] == 1
        assert found["places"][0]["crossings"] == []
        assert verdict(found) == (None, None, None)

    @pytest.mark.parametrize(
        "rows, place, crossed",
        [
            (FULL_COLUMN, across(0, 0, "ABC"), crossing(1, 0, 0, "down", 5, 1, finished=True)),
            (FULL_ROW, down(0, 0, "ABC"), crossing(1, 0, 0, "across", 5, 1, finished=True)),
        ],
        ids=["across", "down"],
    )
    def test_an_entry_of_the_full_side_that_the_word_finishes_is_not_counted(self, tmp_path, rows, place, crossed):
        found = answered(tmp_path, [place], rows=rows, words=["ABC", "ABCDE"])
        assert found["places"][0]["edge_to_edge"] == 0
        assert found["places"][0]["crossings"] == [crossed]
        assert verdict(found) == (False, False, None)

    def test_the_word_s_own_length_is_not_an_entry_that_crosses_it(self, tmp_path):
        # Row 0 is five long, the columns three, and no three-letter word is listed.
        rows = [".....", ".....", ".....", "#####", "#####"]
        found = answered(tmp_path, [across(0, 0, "ABCDE")], rows=rows, words=["ABCDE"])
        assert found["places"][0]["edge_to_edge"] == 0
        assert found["dead_end"] is True


class TestFinishedCrossings:
    ROWS = framed(5, "ABC", "DEF", "...")

    def test_one_that_is_in_no_list_counts_0_and_0(self, tmp_path):
        found = answered(tmp_path, [across(2, 0, "XYQ")], rows=self.ROWS)
        assert found["places"][0]["crossings"] == columns(1, 1, 0, finished=True)
        assert verdict(found) == (False, False, None)

    def test_one_under_the_minimum_counts_0_and_1(self, tmp_path):
        found = answered(tmp_path, [across(2, 0, "XYQ")], "--min-score", "50", rows=self.ROWS, words=LISTED + ["CFQ;20"])
        assert found["places"][0]["crossings"] == columns(1, 1, 0, count_any=(1, 1, 1), finished=True)

    def test_an_entry_that_was_full_before_the_call_is_no_crossing(self, tmp_path):
        # Column 0 reads ADG already; ABC agrees with its A.
        found = answered(tmp_path, [across(0, 0, "ABC")], rows=framed(5, "A..", "D..", "G.."))
        assert figures(found["places"][0]) == [(0, 1, "down", 1, 1), (0, 2, "down", 1, 1)]


class TestDeadEnds:
    def test_at_the_minimum_but_not_at_any_score(self, tmp_path):
        # CFZ at 20: at 50 nothing ends column 2 under XYZ; at any score CFZ and IFZ do.
        words = [word for word in LISTED if word != "CFZ"] + ["CFZ;20"] + WEAK
        found = answered(tmp_path, [across(2, 0, "XYZ")], "--min-score", "50", words=words)
        assert verdict(found) == (True, False, entry(3, 0, 2, "down", "??Z"))
        assert found["places"][0]["crossings"] == columns(None, None, None, count_any=(2, 2, 2))
        assert found["before"] == before(False, False)

    def test_at_both(self, tmp_path):
        found = answered(tmp_path, [across(2, 0, "XYQ")])
        assert verdict(found) == (True, True, entry(3, 0, 2, "down", "??Q"))
        assert found["places"][0]["crossings"] == []

    def test_before_the_words_and_not_after(self, tmp_path):
        # Row 2 reads XY?, which no word fits, until XYZ finishes it.
        found = answered(tmp_path, [across(2, 0, "XYZ")], rows=framed(5, "...", "...", "XY."))
        assert verdict(found) == (False, False, None)
        assert found["before"] == before(True, True, entry(5, 2, 0, "across", "XY?"))

    def test_before_and_after_each_with_its_own_entry(self, tmp_path):
        # Column 2 reads XY? as the grid stands; QQY in row 1 leaves columns 0 and 1 no word either.
        found = answered(tmp_path, [across(1, 0, "QQY")], rows=framed(5, "..X", "..Y", "..."))
        assert verdict(found) == (True, True, entry(1, 0, 0, "down", "?Q?"))
        assert found["before"] == before(True, True, entry(3, 0, 2, "down", "XY?"))

    def test_each_entry_has_the_number_of_its_own_grid(self, tmp_path):
        # Q ends row 6 and column 3. Row 6 is 8 Across once (3, 2) starts an entry; row 4 is 5 Across as it stands.
        rows = [*BLOCK[:6], "...Q###"]
        found = answered(tmp_path, [across(4, 0, "EFGH")], rows=rows, words=BLOCK_WORDS)
        assert verdict(found) == (True, True, entry(8, 6, 0, "across", "???Q"))
        assert found["before"] == before(True, True, entry(5, 4, 0, "across", "?????"))

    def test_the_grid_as_it_stands_is_judged_at_the_minimum(self, tmp_path):
        # Column 0 reads GD?: GDX, at 20, is its only word, and the fill under it is GHI, DEF, XYZ.
        rows = framed(5, "G..", "D..", "...")
        grid = {"rows": rows, "words": LISTED + WEAK + ["XYZ"]}
        found = answered(tmp_path, [across(2, 0, "XYZ")], "--min-score", "50", **grid)
        assert found["before"] == before(True, False, entry(1, 0, 0, "down", "GD?"))
        assert answered(tmp_path, [across(2, 0, "XYZ")], **grid)["before"] == before(False, False)

    def test_a_word_can_kill_at_any_score_a_grid_that_was_a_dead_end_at_the_minimum_only(self, tmp_path):
        # Column 0 reads GD?, whose only word is at 20; XYQ leaves column 2 no word at any score.
        rows = framed(5, "G..", "D..", "...")
        found = answered(tmp_path, [across(2, 0, "XYQ")], "--min-score", "50", rows=rows, words=LISTED + WEAK + ["XYZ"])
        assert found["before"] == before(True, False, entry(1, 0, 0, "down", "GD?"))
        assert (found["dead_end"], found["dead_end_any"]) == (True, True)

    @pytest.mark.parametrize(
        "rows, options, dead",
        [
            (FRAMED, [], False),
            (framed(5, "..X", "..Y", "..."), [], True),
            (framed(5, "..X", "..Y", "..."), ["--min-score", "50"], True),
        ],
        ids=["a minimum of 0, alive", "a minimum of 0, dead", "a minimum of 50, dead at any score too"],
    )
    def test_before_says_at_any_score_what_it_says_at_the_minimum(self, tmp_path, rows, options, dead):
        found = answered(tmp_path, [across(1, 0, "QQY")], *options, rows=rows)["before"]
        assert (found["dead_end"], found["dead_end_any"]) == (dead, dead)

    def test_any_score_up_to_counts_every_word_of_the_short_entries(self, tmp_path):
        rows = framed(5, "G..", "D..", "...")
        grid = {"rows": rows, "words": LISTED + WEAK + ["XYZ"]}
        places = [across(2, 0, "XYZ")]
        plain = answered(tmp_path, places, **grid)
        at_50 = answered(tmp_path, places, "--min-score", "50", **grid)
        cut_off = answered(tmp_path, places, "--min-score", "50", "--any-score-up-to", "3", **grid)
        assert at_50 != plain
        assert cut_off == plain


class TestTheShortEntryCutOff:
    """XHL down column 3 finishes row 0, four letters, as ABCX, a word at 20. Column 3 has three letters."""

    ROWS = framed(5, "ABC.", "EFGH", "IJKL", "MNO#")
    WORDS = ["ABCD;50", "ABCX;20", "DHL;20", "XHL;50"]

    def found(self, tmp_path, cut_off):
        options = ["--min-score", "50", "--any-score-up-to", str(cut_off)]
        return answered(tmp_path, [down(0, 3, "XHL")], *options, rows=self.ROWS, words=self.WORDS)

    @pytest.mark.parametrize("cut_off, count", [(3, 0), (4, 1)], ids=["row 0 is longer", "row 0 is not"])
    def test_an_entry_longer_than_it_still_counts_only_words_of_the_minimum(self, tmp_path, cut_off, count):
        place = self.found(tmp_path, cut_off)["places"][0]
        assert place["crossings"] == [crossing(1, 0, 0, "across", 4, count, 1, finished=True)]

    def test_the_grid_as_it_stands_is_judged_with_it_too(self, tmp_path):
        assert self.found(tmp_path, 0)["before"]["dead_end"] is True
        assert self.found(tmp_path, 3)["before"]["dead_end"] is False


class TestRefusals:
    # Z and Y stand against CAT in row 0, Q against DOG in row 4.
    LETTERED = [".ZY....", ".......", ".......", ".......", ".Q.....", ".......", "......."]
    A_AT = "Letter conflict at (1, 2): trying to place 'A' but cell already contains 'Z'"
    T_AT = "Letter conflict at (1, 3): trying to place 'T' but cell already contains 'Y'"
    O_AT = "Letter conflict at (5, 2): trying to place 'O' but cell already contains 'Q'"
    CAT = {"word": "CAT", "row": 0, "col": 0, "direction": "across", "conflicts": [A_AT, T_AT]}
    DOG = {"word": "DOG", "row": 4, "col": 0, "direction": "across", "conflicts": [O_AT]}

    def test_every_reason_of_one_refused_place(self, tmp_path):
        found = refused(tmp_path, [across(0, 0, "CAT")], rows=self.LETTERED)
        assert found["refused"] == [self.CAT]
        assert found["error"] == f"CAT cannot go across from row 1, column 1: {self.A_AT}; {self.T_AT}."

    def test_every_refused_place_is_in_one_answer(self, tmp_path):
        found = refused(tmp_path, [across(0, 0, "CAT"), across(4, 0, "DOG")], rows=self.LETTERED)
        assert found["refused"] == [self.CAT, self.DOG]
        assert found["error"] == (
            f"CAT cannot go across from row 1, column 1: {self.A_AT}; {self.T_AT}. "
            f"DOG cannot go across from row 5, column 1: {self.O_AT}."
        )

    def test_the_places_after_a_refused_one_are_tried_without_it(self, tmp_path):
        # PIG starts where CAT would have put its C.
        found = refused(tmp_path, [across(0, 0, "CAT"), down(0, 0, "PIG")], rows=self.LETTERED)
        assert found["refused"] == [self.CAT]

    def test_a_word_is_refused_for_the_black_square_an_earlier_one_brought(self, tmp_path):
        places = [across(4, 0, "EFGH"), down(0, 2, "PQRCGKO")]
        found = refused(tmp_path, places, rows=BLOCK, words=BLOCK_WORDS)
        reason = "Cannot place 'R' at (3, 3): cell is black"
        assert found["refused"] == [{"word": "PQRCGKO", "row": 0, "col": 2, "direction": "down", "conflicts": [reason]}]
        assert found["error"] == f"PQRCGKO cannot go down from row 1, column 3: {reason}."

    def test_the_other_order_refuses_the_other_word(self, tmp_path):
        places = [down(0, 2, "PQRCGKO"), across(4, 0, "EFGH")]
        found = refused(tmp_path, places, rows=BLOCK, words=BLOCK_WORDS)
        assert [(row["word"], row["row"], row["col"], row["direction"]) for row in found["refused"]] == [
            ("EFGH", 4, 0, "across")
        ]
        assert found["refused"][0]["conflicts"] == [
            "Boundary black square at (5, 5) requires a symmetric black square at (3, 3), but that cell contains 'R'"
        ]

    def test_an_accepted_place_stays_in_for_those_after_a_refused_one(self, tmp_path):
        places = [across(4, 0, "EFGH"), across(3, 4, "ZZZ"), down(0, 2, "PQRCGKO")]
        found = refused(tmp_path, places, rows=BLOCK, words=BLOCK_WORDS)
        assert [row["word"] for row in found["refused"]] == ["ZZZ", "PQRCGKO"]

    @pytest.mark.parametrize(
        "rows, place, reason",
        [
            (
                framed(5, "...", "...", "XYZ"),
                across(0, 0, "XYZ"),
                "XYZ is in the grid already, at row 3, column 1, across",
            ),
            (
                framed(5, "A..", "B..", "C.."),
                across(0, 0, "ABC"),
                "ABC is in the grid already, at row 1, column 1, down",
            ),
        ],
        ids=["across elsewhere", "down, crossing the place"],
    )
    def test_a_word_a_finished_entry_reads_at_another_place(self, tmp_path, rows, place, reason):
        found = refused(tmp_path, [place], rows=rows)
        row, col, direction, word = place
        assert found["refused"] == [{"word": word, "row": row, "col": col, "direction": direction, "conflicts": [reason]}]
        assert found["error"].startswith(f"{word} cannot go {direction} from row {row + 1}, column {col + 1}: {reason}")

    def test_the_rules_reasons_come_first_and_in_the_grid_already_last(self, tmp_path):
        # Q and J stand where XYZ would put Y and Z, and row 2 reads XYZ.
        found = refused(tmp_path, [across(0, 0, "XYZ")], rows=framed(5, ".QJ", "...", "XYZ"))
        reasons = [
            "Letter conflict at (1, 2): trying to place 'Y' but cell already contains 'Q'",
            "Letter conflict at (1, 3): trying to place 'Z' but cell already contains 'J'",
            "XYZ is in the grid already, at row 3, column 1, across",
        ]
        assert found["refused"] == [{"word": "XYZ", "row": 0, "col": 0, "direction": "across", "conflicts": reasons}]
        assert found["error"] == f"XYZ cannot go across from row 1, column 1: {'; '.join(reasons)}."

    @pytest.mark.parametrize("asked, other", [(0, 3), (2, 1)], ids=["the other below", "the other above"])
    def test_a_word_at_the_place_asked_for_and_at_another_is_refused_for_the_other(self, tmp_path, asked, other):
        found = refused(tmp_path, [across(asked, 0, "XYZ")], rows=framed(5, "XYZ", "...", "XYZ"))
        reason = f"XYZ is in the grid already, at row {other}, column 1, across"
        assert found["refused"] == [{"word": "XYZ", "row": asked, "col": 0, "direction": "across", "conflicts": [reason]}]
        assert found["error"] == f"XYZ cannot go across from row {asked + 1}, column 1: {reason}."

    def test_a_word_that_is_in_the_grid_at_that_very_place_is_tried(self, tmp_path):
        found = answered(tmp_path, [across(0, 0, "ABC")], rows=framed(5, "ABC", "...", "..."))
        assert numbered(found) == [("ABC", 1, 0, 0, "across", 3)]
        assert found["places"][0]["black_squares"] == []

    @pytest.mark.parametrize(
        "places",
        [
            "",
            "not json",
            "{}",
            "[]",
            '["XYZ"]',
            '[0, 0, "across", "XYZ"]',
            '[[0, 0, "across"]]',
            '[[0, 0, "across", "XYZ", 1]]',
            '[[0, 0, "up", "XYZ"]]',
            '[["0", 0, "across", "XYZ"]]',
            '[[0, true, "across", "XYZ"]]',
            '[[0, 0, "across", 7]]',
            '[[0, 0, "across", ""]]',
            '[[0, 0, "across", "   "]]',
        ],
    )
    def test_places_that_are_no_list_of_places(self, tmp_path, places):
        found = refused(tmp_path, places, code="INVALID_PLACES")
        assert found["error"].startswith("--places must be a JSON list of [row, col, direction, word]")

    @pytest.mark.parametrize(
        "words, said",
        [
            (["AB"], "AB has fewer than three letters."),
            (["a-x"], "AX has fewer than three letters."),
            (["XYZ", "AB"], "AB has fewer than three letters."),
            (["CD", "AB"], "CD has fewer than three letters."),
            (["AB", "AB"], "AB has fewer than three letters."),
            (["XYZ", "XYZ", "AB"], "AB has fewer than three letters."),
            (["XYZ", "XYZ"], "XYZ is given twice: a word goes in once."),
            (["XYZ", "x y z"], "XYZ is given twice: a word goes in once."),
            (["ABC", "x-yz", "XYZ"], "XYZ is given twice: a word goes in once."),
            (["XYZ", "XYZ", "ABC", "ABC"], "XYZ is given twice: a word goes in once."),
            (["ØRE"], "ØRE has a character other than A to Z."),
            (["1984"], "1984 has a character other than A to Z."),
            (["ø r-e"], "ØRE has a character other than A to Z."),
            (["XYZ", "ØRE"], "ØRE has a character other than A to Z."),
            (["XYZ", "1984"], "1984 has a character other than A to Z."),
            (["ØRE", "1984"], "ØRE has a character other than A to Z."),
            (["1984", "ØRE"], "1984 has a character other than A to Z."),
            (["AB", "ØRE"], "ØRE has a character other than A to Z."),
            (["XYZ", "XYZ", "ØRE"], "ØRE has a character other than A to Z."),
            (["Ø"], "Ø has a character other than A to Z."),
            (["ØRE", "ØRE"], "ØRE has a character other than A to Z."),
        ],
        ids=[
            "short",
            "short, in its grid form",
            "short, after a good one",
            "the first of two short",
            "short and twice",
            "short before twice",
            "twice",
            "twice, in its grid form",
            "twice, after a good one",
            "the first of two given twice",
            "not A to Z",
            "no letters, as given",
            "not A to Z, in its grid form",
            "not A to Z, after a good one",
            "no letters, after a good one",
            "the first of two not A to Z",
            "the first of two not A to Z, without letters",
            "not A to Z before short",
            "not A to Z before twice",
            "not A to Z and short",
            "not A to Z and twice",
        ],
    )
    def test_a_word_that_cannot_be_tried_is_named(self, tmp_path, words, said):
        places = [across(row, 0, word) for row, word in enumerate(words)]
        assert refused(tmp_path, places, code="INVALID_PLACES")["error"] == said

    def test_a_grid_that_cannot_be_read(self, tmp_path):
        _, listed = write(tmp_path, FRAMED, LISTED)
        result = invoke(tmp_path, str(tmp_path / "absent.json"), [across(2, 0, "XYZ")], [listed])
        assert result.exit_code == 1, result.output
        assert json.loads(result.stdout)["code"] == "INVALID_GRID"

    def test_no_word_list(self, tmp_path):
        grid, _ = write(tmp_path, FRAMED, LISTED)
        result = invoke(tmp_path, grid, [across(2, 0, "XYZ")], [])
        assert result.exit_code == 1, result.output
        assert json.loads(result.stdout)["code"] == "NO_WORDLIST"

    def test_a_word_list_that_cannot_be_read(self, tmp_path):
        grid, _ = write(tmp_path, FRAMED, LISTED)
        result = invoke(tmp_path, grid, [across(2, 0, "XYZ")], [str(tmp_path / "absent.txt")])
        assert result.exit_code == 1, result.output
        assert json.loads(result.stdout)["code"] == "INVALID_WORDLIST"
