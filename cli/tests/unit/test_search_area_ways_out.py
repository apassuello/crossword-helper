"""
``crossword search-area --ways-out``: what would free an area that has no fill.

A way out is one more search of the same area on a changed grid. So what one must hold is derived here with
today's command (``fill_of``, one fill looked for) on the grid the test itself changed, never with the option.

Every grid below has no fill and no dead end the fill check can see. Each is small enough to see why:

- ``CROSS``: two words of a list must be told apart where four entries meet in a ring, and no choice does.
  Three finished words put one letter each into the ring: taking one back can free it.
- ``RING``: seven-letter entries whose letters at places 0, 3 and 6 pair up two ways in the outer rows and the
  opposite way in the middle row. A black square that breaks one side of that frees it.
- ``BELL``, ``FOUR``, ``TALL`` and ``OPEN`` are described where they stand.
"""

import itertools
import json
import random

import pytest
from click.testing import CliRunner

from cli.src.cli import cli
from cli.src.core.area_search import ways_out
from cli.src.core.fill_check import grid_of, squares_to_try
from cli.src.core.numbering import GridNumbering
from cli.src.domain.letter_bitset import LetterBitsetIndex
from cli.src.fill.word_list import WordList

PARTS = ("take_back", "black_squares", "minimum", "take_back_theme")


def scored(score, *words):
    return [f"{word};{score}" for word in words]


def cells_of(rows):
    return [[row, col] for row in range(len(rows)) for col in range(len(rows))]


def written(rows, squares, letter):
    changed = [list(row) for row in rows]
    for row, col in squares:
        changed[row][col] = letter
    return ["".join(row) for row in changed]


def emptied(rows, squares):
    return written(rows, squares, ".")


def blacked(rows, squares):
    return written(rows, squares, "#")


@pytest.fixture
def area(tmp_path):
    """One grid and list: call it with more arguments for the command's answer on the whole grid or on ``cells``."""
    made = itertools.count()
    index = str(tmp_path / "index")

    def make(rows, words, cells=None, theme=None):
        name = next(made)
        grid = tmp_path / f"grid{name}.json"
        document = {"size": len(rows), "grid": [list(row) for row in rows]}
        if theme is not None:
            document["theme"] = theme
        grid.write_text(json.dumps(document))
        listed = tmp_path / f"words{name}.txt"
        listed.write_text("".join(f"{word}\n" for word in words))
        args = [str(grid), "-w", str(listed), "--index-dir", index]
        asked = json.dumps(cells_of(rows) if cells is None else cells)

        def look(*extra):
            result = CliRunner().invoke(cli, ["search-area", *args, "--cells", asked, *extra])
            assert result.exit_code == 0, result.output
            return json.loads(result.stdout)

        look.args = [*args, "--cells", asked]
        return look

    return make


def no_fill_and_no_dead_end(look, *extra):
    """The fixture's premise: every word is tried and none fills, though nothing is seen to be wrong beforehand."""
    answer = look(*extra)
    assert (answer["ended"], answer["fills"], answer["dropped"]) == ("exhausted", [], 0)
    return answer


def fill_of(look, *extra):
    """What today's command finds on a grid the test changed, as a way out carries it."""
    found = look("--count", "1", *extra)
    assert found["fills"], found
    return found["fills"][0]


def part(found=(), tried=0, timed_out=False):
    return {"found": list(found), "tried": tried, "timed_out": timed_out}


# --- CROSS ------------------------------------------------------------------------------------------------------------
# The ring: 5 letters across row 2 (V???? in the grid) and down column 2 (W????), 4 across row 4, 3 down column 4.
# Its squares: top left (2,2), top right (2,4), bottom left (4,2), bottom right (4,4). The entry across has the top
# pair (M, R) or (N, S), the entry down column 2 the left pair (M, S) or (N, R): no common top left goes with a top
# right that equals the bottom left, which the three- and four-letter words ask for. Row 6 holds RAT, a finished word
# that crosses no open entry.
CROSS = ["QUW####", "I#.####", "V....##", "##.#ABE", "#....##", "#######", "RAT####"]
RING_WORDS = scored(60, "VOMOR", "VONOS", "WOMOS", "WONOR", "ORAP", "OSAT", "RAP", "SAT", "RAT")
# What frees it once one finished word is taken back: QUW (row 0), QIV (column 0) or ABE (row 3).
FREES_X = scored(60, "KOMOR", "QOK")
FREES_Y = scored(60, "JOMOS", "QEJ")
FREES_Z = scored(60, "ROT", "OBE")
X_SQUARES = [(0, 0), (0, 1), (0, 2)]
V_SQUARES = [(6, 0), (6, 1), (6, 2)]


def taken(number, row, col, direction, word, cleared):
    """One entry of ``take_back`` without its fill: ``cleared`` are the squares no other finished word holds."""
    cells = [[row, col + i] if direction == "across" else [row + i, col] for i in range(len(word))]
    entry = {"number": number, "row": row, "col": col, "direction": direction, "length": len(word), "pattern": word}
    return {"entry": {**entry, "cells": cells}, "cleared": cleared}


def numbers(rows):
    return GridNumbering.auto_number(grid_of({"size": len(rows), "grid": [list(row) for row in rows]}))


X = taken(numbers(CROSS)[0, 0], 0, 0, "across", "QUW", [[0, 1], [0, 2]])
Y = taken(numbers(CROSS)[0, 0], 0, 0, "down", "QIV", [[1, 0], [2, 0]])
Z = taken(numbers(CROSS)[3, 4], 3, 4, "across", "ABE", [[3, 4], [3, 5], [3, 6]])


def theme(*texts, **marks):
    return {"entries": [{"text": text, **marks} for text in texts]}


# --- RING -------------------------------------------------------------------------------------------------------------
# Words named by their letters at places 0, 3 and 6. Columns 0 and 6 take one of two words each; rows 0 and 6 pair
# them one way (first with first), row 3 the other way. The black square in the middle splits row 3, and the pair at
# (0,3) and (6,3) splits rows 0 and 6: either frees it, with the three-letter words. The four-letter words would do
# the same beside (0,4) and (6,2), which leave a run of two letters and so are not tried.
RING = [".......", ".#####.", ".#####.", ".......", ".#####.", ".#####.", "......."]
SEVEN = "ALLBLLC DNNENNF GPPHPPI JSSKSSM AQQXQQG DRRXRRJ CTTXTTI FUUXUUM BVVXVVK EWWXWWH".split()
THREE = "BOO OOH EOO OOK AOO OOJ COO OOM DOO OOG FOO OOI".split()
FOUR_LETTERS = "AOOO OOOJ COOO OOOM DOOO OOOG FOOO OOOI".split()
RING_LIST = scored(60, *SEVEN) + scored(30, *THREE, *FOUR_LETTERS)

# --- FOUR -------------------------------------------------------------------------------------------------------------
# Four entries of four letters in a ring. A fill needs two different words that start alike; the three words of 90
# start with A, B and C. AXXD and DXXC are the second way from A to C.
FOUR = ["....", ".##.", ".##.", "...."]
ONE_WAY = scored(90, "AXXB", "BXXC", "CXXA")
TWO_WAYS_40 = ONE_WAY + scored(42, "AXXD", "DXXC")
TWO_WAYS_3 = ONE_WAY + scored(3, "AXXD", "DXXC")
TWO_WAYS_1 = ONE_WAY + scored(1, "AXXD", "DXXC")

# --- TALL -------------------------------------------------------------------------------------------------------------
# A ring three wide and five high. The five-letter word of 42 opens the second way; the rows of three score 10, so
# they count only with a cut-off of 3.
TALL = ["...##", ".#.##", ".#.##", ".#.##", "...##"]
TALL_LIST = scored(90, "PXXXQ", "QXXXP", "RXXXR", "SXXXS") + scored(42, "RXXXS") + scored(10, "PXR", "QXS")

# The same ring with rows of three of 90, and PXS, of score 1, as the second way: of the figures above 0 none lets it
# in, so a cut-off does, or a minimum of 0.
CUT_OPENS = scored(90, "PXXXQ", "QXXXP", "RXXXR", "SXXXS", "PXR", "QXS") + scored(1, "PXS")

# --- BELL -------------------------------------------------------------------------------------------------------------
# Two rings that meet in the middle square only. Row 3 and column 3 cross there and need two words with the same
# middle letter; the two of seven letters have A and B. Black in the middle would free it and cut the grid in two.
BELL = ["....###", ".##.###", ".##.###", ".......", "###.##.", "###.##.", "###...."]
BELL_LIST = scored(60, "OOOAOOO", "OOOBOOO", "OAAO", "OCCO", "ODDO", "OEEO", "OFF", "OGG", "FFO", "GGO")

# --- OPEN -------------------------------------------------------------------------------------------------------------
# Seven words of four letters for eight entries. Only the corners can be black, two trials; a script picked words
# with which today's search fills the grid with (0,3) and (3,0) black, and not with (0,0) and (3,3).
OPEN = ["....", "....", "....", "...."]
OPEN_LIST = scored(60, *"AAAA ABAA ABBA ABBB BAAA BBAA BBBB AAB ABA ABB BAA BAB BBB".split())
TOP_RIGHT = [[0, 3], [3, 0]]

# --- TWICE ------------------------------------------------------------------------------------------------------------
# ABA is kept in row 1 while row 3 starts with ABA and goes on: black in the middle square would finish that entry and
# have ABA twice. A script picked words with which today's search fills the grid with (0,3) and (6,3) black instead.
TWICE = [".......", "...###.", ".#####.", "ABA....", ".#####.", ".#####.", "......."]
TWICE_LIST = scored(
    60, *"AAAABBA ABABAAB ABBBAAA ABBBBAA BAABBAA BABBBAA BBAAABB BBABABB BBBABAA BBBABBB AAA ABB BAA BAB BBB".split()
)


class TestTheAnswer:
    def test_the_option_adds_ways_out_and_changes_nothing_else(self, area):
        look = area(CROSS, RING_WORDS + FREES_X)
        plain = no_fill_and_no_dead_end(look)
        assert "ways_out" not in plain
        asked = look("--ways-out")
        assert set(asked.pop("ways_out")) == set(PARTS)
        assert asked == plain

    def test_black_squares_whole(self, area):
        """No finished word and no minimum: two of the four black squares that can be tried free the area."""
        look = area(RING, RING_LIST)
        no_fill_and_no_dead_end(look)
        middle = area(blacked(RING, [(3, 3)]), RING_LIST)
        pair = area(blacked(RING, [(0, 3), (6, 3)]), RING_LIST)
        # Without the rule on short entries this would be a way out too.
        assert fill_of(area(blacked(RING, [(0, 4), (6, 2)]), RING_LIST))

        ways = look("--ways-out")["ways_out"]

        # The order is that of squares_to_try, the middle of the area first; in reading order (0,3) would be first.
        assert ways == {
            "take_back": part(),
            "black_squares": part(
                [
                    {"squares": [[3, 3]], "fill": fill_of(middle)},
                    {"squares": [[0, 3], [6, 3]], "fill": fill_of(pair)},
                ],
                tried=4,
            ),
            "minimum": part(),
            "take_back_theme": None,
        }
        # The black square in the middle gives the entry right of it a number: the entry across row 6 moves on by one.
        last_row = [w for w in ways["black_squares"]["found"][0]["fill"]["words"] if (w["row"], w["col"]) == (6, 0)]
        assert [w["number"] for w in last_row if w["direction"] == "across"] == [numbers(RING)[6, 0] + 1]

    def test_the_area_s_own_square_is_named_first_and_its_mirror_second(self, area):
        lower = [cell for cell in cells_of(RING) if cell[0] >= 4]
        look = area(RING, RING_LIST, lower)
        no_fill_and_no_dead_end(look)
        found = look("--ways-out")["ways_out"]["black_squares"]["found"]
        changed = area(blacked(RING, [(0, 3), (6, 3)]), RING_LIST, lower)
        assert found == [{"squares": [[6, 3], [0, 3]], "fill": fill_of(changed)}]


class TestTakingAWordBack:
    def test_of_three_words_that_cross_the_area_one_frees_it(self, area):
        words = RING_WORDS + FREES_X
        look = area(CROSS, words)
        no_fill_and_no_dead_end(look)
        # RAT crosses no open entry of the area, though the area would fill without it.
        assert fill_of(area(emptied(CROSS, V_SQUARES), words))

        ways = look("--ways-out")["ways_out"]

        fill = fill_of(area(emptied(CROSS, X["cleared"]), words))
        assert ways["take_back"] == part([{**X, "fill": fill}], tried=3)
        assert (ways["black_squares"], ways["take_back_theme"]) == (part(), None)

    def test_they_are_tried_in_reading_order_across_before_down(self, area):
        words = RING_WORDS + FREES_X + FREES_Y + FREES_Z
        look = area(CROSS, words)
        no_fill_and_no_dead_end(look)
        fills = [fill_of(area(emptied(CROSS, way["cleared"]), words)) for way in (X, Y, Z)]
        found = look("--ways-out")["ways_out"]["take_back"]
        assert found == part([{**way, "fill": fill} for way, fill in zip((X, Y, Z), fills)], tried=3)

    @pytest.mark.parametrize("of_the_area", ["every square", "the ring only"])
    def test_a_square_taken_back_is_filled_as_the_rest_of_the_area_is(self, area, of_the_area):
        cells = cells_of(CROSS) if of_the_area == "every square" else [c for c in cells_of(CROSS) if CROSS[c[0]][c[1]] == "."]
        words = RING_WORDS + FREES_X
        look = area(CROSS, words, cells)
        no_fill_and_no_dead_end(look)
        fill = fill_of(area(emptied(CROSS, X["cleared"]), words, cells))
        # (0,1) is filled when it is among the cells; (0,2) always, by the entry of the area down column 2.
        letters = {(letter["row"], letter["col"]) for letter in fill["letters"]}
        assert (0, 2) in letters and ((0, 1) in letters) == (of_the_area == "every square")

        assert [way["fill"] for way in look("--ways-out")["ways_out"]["take_back"]["found"]] == [fill]


class TestTheThemeSet:
    def test_a_theme_word_is_taken_back_only_in_its_own_part(self, area):
        """The set's text is read as ``rank-words`` reads it: "q-u w" is QUW."""
        words = RING_WORDS + FREES_X
        look = area(CROSS, words, theme=theme("q-u w"))
        no_fill_and_no_dead_end(look)
        ways = look("--ways-out")["ways_out"]
        fill = fill_of(area(emptied(CROSS, X["cleared"]), words))
        assert ways == {
            "take_back": part(tried=2),
            "black_squares": part(),
            "minimum": part(),
            "take_back_theme": part([{**X, "fill": fill}], tried=1),
        }

    def test_each_theme_word_that_crosses_the_area_is_tried(self, area):
        words = RING_WORDS + FREES_X + FREES_Y
        look = area(CROSS, words, theme=theme("QIV", "QUW"))
        no_fill_and_no_dead_end(look)
        ways = look("--ways-out")["ways_out"]
        fills = [fill_of(area(emptied(CROSS, way["cleared"]), words)) for way in (X, Y)]
        assert ways["take_back"] == part(tried=1)
        assert ways["take_back_theme"] == part([{**way, "fill": fill} for way, fill in zip((X, Y), fills)], tried=2)

    def test_no_theme_word_is_tried_when_another_word_frees_the_area(self, area):
        look = area(CROSS, RING_WORDS + FREES_X + FREES_Y, theme=theme("QUW"))
        no_fill_and_no_dead_end(look)
        ways = look("--ways-out")["ways_out"]
        assert [way["entry"]["pattern"] for way in ways["take_back"]["found"]] == ["QIV"]
        assert (ways["take_back"]["tried"], ways["take_back_theme"]) == (2, None)

    def test_a_theme_word_that_does_not_cross_the_area_is_not_tried(self, area):
        look = area(CROSS, RING_WORDS, theme=theme("RAT"))
        no_fill_and_no_dead_end(look)
        assert fill_of(area(emptied(CROSS, V_SQUARES), RING_WORDS))  # it would free the area
        ways = look("--ways-out")["ways_out"]
        assert (ways["take_back"], ways["take_back_theme"]) == (part(tried=3), part())

    @pytest.mark.parametrize(
        "document",
        [theme("QUW", aside=True), theme("QUW", "ZZZ", centre=True)],
        ids=["an entry set aside", "a set theme report refuses"],
    )
    def test_what_rank_words_would_not_read_is_no_theme_word(self, area, document):
        look = area(CROSS, RING_WORDS + FREES_X, theme=document)
        plain = no_fill_and_no_dead_end(look)
        answer = look("--ways-out")
        assert set(answer) == {*plain, "ways_out"}
        assert [way["entry"]["pattern"] for way in answer["ways_out"]["take_back"]["found"]] == ["QUW"]
        assert (answer["ways_out"]["take_back"]["tried"], answer["ways_out"]["take_back_theme"]) == (3, None)


class TestBlackSquares:
    def test_a_square_whose_mirror_holds_a_letter_is_not_tried(self, area):
        lettered = written(RING, [(0, 3)], "X")
        look = area(lettered, RING_LIST)
        no_fill_and_no_dead_end(look)
        assert fill_of(area(blacked(lettered, [(0, 3), (6, 3)]), RING_LIST))  # (6,3) would be a way out
        black = look("--ways-out")["ways_out"]["black_squares"]
        assert [way["squares"] for way in black["found"]] == [[[3, 3]]]
        assert black["tried"] == 3

    def test_a_square_that_would_cut_the_grid_in_two_is_not_tried(self, area):
        look = area(BELL, BELL_LIST)
        no_fill_and_no_dead_end(look)
        assert fill_of(area(blacked(BELL, [(3, 3)]), BELL_LIST))
        assert look("--ways-out")["ways_out"]["black_squares"] == part(tried=3)

    @pytest.mark.parametrize(
        "kept, cells",
        [
            pytest.param([0, 0, "across", "AAAA"], cells_of(OPEN), id="it covers the square"),
            # Rows 0 and 1, and one square of row 3 so that its entry is of the area: the kept word covers the mirrors.
            pytest.param([3, 0, "across", "AAAA"], [*cells_of(OPEN)[:8], [3, 1]], id="it covers the mirror"),
        ],
    )
    def test_a_kept_word_counts_as_written_when_the_squares_are_chosen(self, area, kept, cells):
        look = area(OPEN, OPEN_LIST, cells)
        keep = ["--keep", json.dumps([kept])]
        no_fill_and_no_dead_end(look)
        no_fill_and_no_dead_end(look, *keep)
        without_it = look("--ways-out")["ways_out"]["black_squares"]
        assert ([way["squares"] for way in without_it["found"]], without_it["tried"]) == ([TOP_RIGHT], 2)
        assert look(*keep, "--ways-out")["ways_out"]["black_squares"] == part()

    def test_a_square_that_would_have_a_kept_word_twice_is_tried_and_finds_nothing(self, area):
        look = area(TWICE, TWICE_LIST)
        keep = ["--keep", '[[1, 0, "across", "ABA"]]']
        no_fill_and_no_dead_end(look, *keep)
        middle = area(blacked(TWICE, [(3, 3)]), TWICE_LIST)
        refused = CliRunner().invoke(cli, ["search-area", *middle.args, *keep])
        assert (refused.exit_code, json.loads(refused.stdout)["code"]) == (1, "INVALID_KEEP"), refused.output
        fill = fill_of(area(blacked(TWICE, [(0, 3), (6, 3)]), TWICE_LIST), *keep)

        black = look(*keep, "--ways-out")["ways_out"]["black_squares"]

        # The middle square is one of the four tried.
        assert black == part([{"squares": [[0, 3], [6, 3]], "fill": fill}], tried=4)

    def test_a_square_that_leaves_the_area_no_entry_is_not_tried(self, area):
        """The area is one square: rows of AAAA and BBBB alone, and it starts two entries that must differ."""
        look = area(OPEN, scored(60, "AAAA", "BBBB"), [[0, 0]])
        no_fill_and_no_dead_end(look)
        assert look("--ways-out")["ways_out"]["black_squares"] == part()


class TestEveryTrialHoldsTheRequest:
    @pytest.mark.parametrize(
        "extra",
        [["--keep", '[[1, 0, "across", "ABBB"]]'], ["--without", '["ABAA"]']],
        ids=["a word kept", "a word left out"],
    )
    def test_a_black_square(self, area, extra):
        look = area(OPEN, OPEN_LIST)
        changed = area(blacked(OPEN, TOP_RIGHT), OPEN_LIST)
        no_fill_and_no_dead_end(look, *extra)
        assert changed("--count", "1")["fills"] and not changed("--count", "1", *extra)["fills"]
        assert look(*extra, "--ways-out")["ways_out"]["black_squares"] == part(tried=2)

    def test_a_word_taken_back(self, area):
        words = RING_WORDS + FREES_X
        look = area(CROSS, words)
        extra = ["--without", '["KOMOR"]']
        no_fill_and_no_dead_end(look, *extra)
        assert not area(emptied(CROSS, X["cleared"]), words)(*extra)["fills"]
        assert look(*extra, "--ways-out")["ways_out"]["take_back"] == part(tried=3)

    @pytest.mark.parametrize(
        "extra, frees",
        [
            (["--min-score", "50"], False),
            (["--min-score", "50", "--any-score-up-to", "3"], True),
            (["--min-score", "30"], True),
        ],
    )
    def test_black_squares_are_searched_at_the_request_s_minimum_and_cut_off(self, area, extra, frees):
        look = area(RING, RING_LIST)
        no_fill_and_no_dead_end(look, *extra)
        black = look(*extra, "--ways-out")["ways_out"]["black_squares"]
        assert ([way["squares"] for way in black["found"]], black["tried"]) == (
            [[[3, 3]], [[0, 3], [6, 3]]] if frees else [],
            4,
        )

    def test_a_word_is_taken_back_at_the_request_s_minimum(self, area):
        look = area(CROSS, RING_WORDS + scored(30, "KOMOR") + scored(60, "QOK"))
        no_fill_and_no_dead_end(look, "--min-score", "50")
        assert look("--min-score", "50", "--ways-out")["ways_out"]["take_back"] == part(tried=3)
        found = look("--min-score", "30", "--ways-out")["ways_out"]["take_back"]["found"]
        assert [way["entry"]["pattern"] for way in found] == ["QUW"]


class TestALowerMinimum:
    @pytest.mark.parametrize(
        "words, asked, found, tried",
        [
            # 45 fails, 40 fills and ends the lowering; a cut-off of 3 lets no word of four letters in, one of 4 does.
            pytest.param(TWO_WAYS_40, (50, 0), [(40, 0), (50, 4)], 4, id="a lower minimum and a cut-off"),
            # 5 fails, 0 counts the words of score 3.
            pytest.param(TWO_WAYS_3, (10, 0), [(0, 0), (10, 4)], 4, id="down to 0"),
            # 2 fails, and the next figure is 0 although 2 is not 5 above it.
            pytest.param(TWO_WAYS_1, (7, 0), [(0, 0), (7, 4)], 4, id="0 after a figure under 5"),
            pytest.param(TWO_WAYS_3, (5, 0), [(0, 0), (5, 4)], 3, id="only 0 at 5"),
            pytest.param(TWO_WAYS_3, (4, 0), [(0, 0), (4, 4)], 3, id="only 0 under 5"),
            # 45 down to 5, 0 with the cut-off of 3 asked for, then the cut-off of 4 alone.
            pytest.param(TWO_WAYS_3, (50, 3), [(0, 3), (50, 4)], 11, id="only a cut-off above the one asked for"),
            pytest.param(ONE_WAY, (50, 4), [], 10, id="no cut-off above 4"),
            # 85 down to 5, 0 and two cut-offs: none stops on a count.
            pytest.param(ONE_WAY, (90, 0), [], 20, id="every step is tried"),
            pytest.param(ONE_WAY, (0, 0), [], 0, id="no minimum"),
        ],
    )
    def test_what_is_tried_and_kept(self, area, words, asked, found, tried):
        """``asked`` and each of ``found`` are a minimum score and a cut-off for short entries."""

        def options(minimum, cut_off):
            return ["--min-score", str(minimum), "--any-score-up-to", str(cut_off)]

        look = area(FOUR, words)
        no_fill_and_no_dead_end(look, *options(*asked))
        expected = [
            {
                **({"any_score_up_to": cut_off} if cut_off != asked[1] else {"min_score": minimum}),
                "fill": fill_of(look, *options(minimum, cut_off)),
            }
            for minimum, cut_off in found
        ]
        assert look(*options(*asked), "--ways-out")["ways_out"]["minimum"] == part(expected, tried)

    def test_lowering_the_minimum_keeps_the_cut_off_asked_for(self, area):
        look = area(TALL, TALL_LIST)
        extra = ["--min-score", "50", "--any-score-up-to", "3"]
        no_fill_and_no_dead_end(look, *extra)
        assert look("--min-score", "40")["ended"] == "no_word"  # without the cut-off the rows of three are empty
        fill = fill_of(look, "--min-score", "40", "--any-score-up-to", "3")
        # 45, 40 and the cut-off of 4.
        assert look(*extra, "--ways-out")["ways_out"]["minimum"] == part([{"min_score": 40, "fill": fill}], tried=3)

    def test_the_first_cut_off_that_fills_ends_them(self, area):
        look = area(TALL, CUT_OPENS)
        extra = ["--min-score", "50"]
        no_fill_and_no_dead_end(look, *extra)
        fill = fill_of(look, *extra, "--any-score-up-to", "3")
        assert fill_of(look, *extra, "--any-score-up-to", "4")  # 4 would fill too
        at_0 = fill_of(look, "--min-score", "0")
        # 45 down to 5, 0, and the cut-off of 3.
        assert look(*extra, "--ways-out")["ways_out"]["minimum"] == part(
            [{"min_score": 0, "fill": at_0}, {"any_score_up_to": 3, "fill": fill}], tried=11
        )


# Three by three: what the other ways of ending look like.
THREE_ROWS = ["...", "...", "..."]
THREE_WORDS = scored(90, "ABC") + scored(80, "JKL") + scored(70, "ADG") + scored(60, "JMP")
THREE_WORDS += scored(50, *"DEF GHI BEH CFI MNO PQR KNQ LOR".split())


class TestNoWayOutIsTried:
    @pytest.mark.parametrize(
        "extra, ended, fills",
        [
            ([], "found", 3),
            (["--count", "9"], "exhausted", 4),
            (["--seconds", "0"], "timed_out", 0),
            (["--min-score", "95"], "no_word", 0),
            (["--min-score", "60"], "dead_end", 0),
            (["--keep", '[[0, 0, "across", "AJG"]]'], "kept_dead_end", 0),
        ],
    )
    def test_unless_every_word_was_tried_and_none_fills(self, area, extra, ended, fills):
        look = area(THREE_ROWS, THREE_WORDS, [[0, 0], [0, 1], [0, 2]])
        answer = look(*extra, "--ways-out")
        assert (answer["ended"], len(answer["fills"])) == (ended, fills)
        assert "ways_out" in answer and answer["ways_out"] is None


class TestTheClocks:
    @pytest.mark.parametrize(
        "rows, words, document, expected",
        [
            pytest.param(
                RING,
                RING_LIST,
                None,
                [part(), part(timed_out=True), part(timed_out=True), part()],
                id="black squares and a minimum",
            ),
            pytest.param(
                CROSS,
                RING_WORDS + FREES_X,
                theme("QUW"),
                [part(timed_out=True), part(), part(timed_out=True), part(timed_out=True)],
                id="words to take back and a theme word",
            ),
        ],
    )
    def test_with_no_time_a_part_that_has_something_to_try_is_cut_before_it(self, area, rows, words, document, expected):
        """The theme part is tried too: both other parts found nothing, although only their clocks say why."""
        look = area(rows, words, theme=document)
        extra = ["--min-score", "50"]
        no_fill_and_no_dead_end(look, *extra)
        assert look(*extra, "--ways-out", "--way-seconds", "0")["ways_out"] == dict(zip(PARTS, expected))

    @pytest.mark.parametrize(
        "rows, words, extra, expected",
        [
            pytest.param(RING, RING_LIST, [], {"black_squares": part(tried=4, timed_out=True)}, id="black squares"),
            pytest.param(CROSS, RING_WORDS + FREES_X, [], {"take_back": part(tried=3, timed_out=True)}, id="words"),
            pytest.param(
                FOUR, ONE_WAY, ["--min-score", "50"], {"minimum": part(tried=12, timed_out=True)}, id="a lower minimum"
            ),
        ],
    )
    def test_a_trial_cut_short_counts_and_finds_nothing(self, area, rows, words, extra, expected):
        look = area(rows, words)
        no_fill_and_no_dead_end(look, *extra)
        ways = look(*extra, "--ways-out", "--trial-seconds", "0")["ways_out"]
        assert ways == {**dict.fromkeys(PARTS[:3], part()), "take_back_theme": part(), **expected}

    def test_a_part_has_12_seconds_and_a_trial_5_when_none_are_given(self):
        defaults = {name: option.default for option in cli.commands["search-area"].params for name in option.opts}
        assert (defaults["--way-seconds"], defaults["--trial-seconds"]) == (12, 5)

    @pytest.mark.parametrize("option", ["--way-seconds", "--trial-seconds"])
    def test_the_seconds_are_whole_numbers_of_0_or_more(self, area, option):
        look = area(CROSS, RING_WORDS + FREES_X)
        for value in ("-1", "1.5"):
            refused = CliRunner().invoke(cli, ["search-area", *look.args, "--ways-out", option, value])
            assert refused.exit_code == 2 and "Invalid value" in refused.output, refused.output
        assert look("--ways-out", option, "0")["ways_out"] is not None


class TestAPartsTimeCoversItsTrials:
    """
    Through the function, whose clock a test can move. Each of the three finished words of CROSS frees the area when
    taken back, so a trial left to its end always finds a fill. Where the clock is read is the code's affair: the
    time jumps past the part's once at each read it makes, one run per read.
    """

    WAY_SECONDS = 10

    def cut_at_every_read(self):
        """``take_back`` with no time passing, and then for a jump of the clock at each of that run's reads."""
        words = [line.split(";") for line in RING_WORDS + FREES_X + FREES_Y + FREES_Z]
        index = LetterBitsetIndex.from_word_list(WordList([(word, int(score)) for word, score in words]))
        cells = [(row, col) for row, col in cells_of(CROSS)]

        def take_back(past_at, nearly_used_at=float("inf")):
            """
            The part, and the reads made, with a clock that says 0, then from read ``nearly_used_at`` a second less
            than the part's time, then from read ``past_at`` a second more.
            """
            reads = itertools.count()

            def clock():
                read = next(reads)
                if read >= past_at:
                    return self.WAY_SECONDS + 1.0
                return self.WAY_SECONDS - 1.0 if read >= nearly_used_at else 0.0

            answer = ways_out(
                grid_of({"size": len(CROSS), "grid": [list(row) for row in CROSS]}),
                index,
                cells,
                way_seconds=self.WAY_SECONDS,
                trial_seconds=10**9,
                clock=clock,
            )
            return answer["take_back"], next(reads)

        uncut, reads = take_back(float("inf"))
        assert ([way["entry"]["pattern"] for way in uncut["found"]], uncut["tried"]) == (["QUW", "QIV", "ABE"], 3)
        assert uncut["timed_out"] is False
        return uncut, [take_back(at)[0] for at in range(reads)], take_back

    def test_the_trials_left_are_not_made_and_what_was_found_stays(self):
        uncut, cut, _ = self.cut_at_every_read()
        for part_ in cut:
            assert part_["found"] == uncut["found"][: len(part_["found"])]
            assert part_ == uncut or part_["timed_out"] is True
        assert any(part_["found"] and part_["tried"] < 3 for part_ in cut)

    def test_the_trial_under_way_is_cut_although_its_own_seconds_are_far_from_used(self):
        _, cut, take_back = self.cut_at_every_read()
        assert part(tried=1, timed_out=True) in cut

        # A second trial that starts with all but a second of the part's time used is cut by the same jump: the part's
        # whole time, counted from the trial's own start, would not run out.
        first_found = next(at for at, part_ in enumerate(cut) if part_["found"] and part_["timed_out"])
        inside_second = next(
            at for at, part_ in enumerate(cut) if (len(part_["found"]), part_["tried"], part_["timed_out"]) == (1, 2, True)
        )
        earlier = range(min(first_found + 1, inside_second))
        assert any(take_back(inside_second, at)[0] == cut[inside_second] for at in earlier)


# --- At random --------------------------------------------------------------------------------------------------------
# Seeds that give a grid and list with no fill and no dead end, found with today's command by a script: among them
# words to take back that do and do not free the area, and black squares that do, do not, and cannot be searched.
SEEDS = [8, 14, 32, 111, 122, 160, 162, 167, 182, 188, 220, 222]


def random_case(seed):
    """An open 4x4 (even seeds) or ``RING`` (odd ones) with a finished row or two, and a list of words of A and B."""
    rng = random.Random(seed)
    rows, lengths = (OPEN, {4: 9, 3: 6}) if seed % 2 == 0 else (RING, {7: 12, 3: 6})
    size = len(rows)
    finished = rng.sample(range(size) if seed % 2 == 0 else [0, size - 1], rng.choice([1, 1, 2]))
    rows = [list(row) for row in rows]
    for at in finished:
        rows[at] = [rng.choice("AB") for _ in range(size)]
    words = []
    for length, count in lengths.items():
        words += sorted(rng.sample(["".join(letters) for letters in itertools.product("AB", repeat=length)], count))
    return ["".join(row) for row in rows], scored(60, *words)


def finished_entries(rows):
    """``(row, col, direction, squares)`` of every entry of three or more that is full, in reading order."""
    found = []
    for direction in ("across", "down"):
        for line in range(len(rows)):
            run = []
            for at in range(len(rows) + 1):
                row, col = (line, at) if direction == "across" else (at, line)
                if at < len(rows) and rows[row][col] != "#":
                    run.append((row, col))
                    continue
                if len(run) >= 3 and all(rows[r][c] != "." for r, c in run):
                    found.append((*run[0], direction, run))
                run = []
    return sorted(found, key=lambda entry: (entry[0], entry[1], entry[2] != "across"))


@pytest.mark.parametrize("seed", SEEDS)
def test_at_random_each_way_is_what_todays_search_finds_on_the_changed_grid(area, seed):
    rows, words = random_case(seed)
    look = area(rows, words)
    plain = no_fill_and_no_dead_end(look)

    def one_fill(changed):
        args = area(changed, words).args
        result = CliRunner().invoke(cli, ["search-area", *args, "--count", "1"])
        answer = json.loads(result.stdout)
        if result.exit_code:
            assert answer["code"] == "INVALID_AREA", answer  # the black squares left the area no entry
            return None
        return answer["fills"]

    open_squares = {tuple(cell) for entry in plain["entries"] for cell in entry["cells"]}
    finished = finished_entries(rows)
    take_back, tried_words = [], 0
    for entry in finished:
        row, col, direction, squares = entry
        if not open_squares.intersection(squares):
            continue
        held = {square for other in finished if other is not entry for square in other[3]}
        cleared = [list(square) for square in squares if square not in held]
        tried_words += 1
        fills = one_fill(emptied(rows, cleared))
        if fills:
            word = "".join(rows[r][c] for r, c in squares)
            take_back.append({**taken(numbers(rows)[row, col], row, col, direction, word, cleared), "fill": fills[0]})

    empty = [(row, col) for row, col in (tuple(cell) for cell in cells_of(rows)) if rows[row][col] == "."]
    size = len(rows)
    black, tried_squares = [], 0
    for pair in squares_to_try(grid_of({"size": size, "grid": [list(row) for row in rows]}), empty):
        squares = [list(divmod(cell, size)) for cell in dict.fromkeys(pair)]
        fills = one_fill(blacked(rows, squares))
        if fills is None:
            continue
        tried_squares += 1
        if fills:
            black.append({"squares": squares, "fill": fills[0]})

    ways = look("--ways-out")["ways_out"]
    assert ways["take_back"] == part(take_back, tried_words)
    assert ways["black_squares"] == part(black, tried_squares)
