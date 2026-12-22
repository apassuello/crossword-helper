"""
``crossword search-area --differ-in`` and the keys ``differ_in_words``, ``differ_in_complete`` and ``shared_letters``.

Every list and grid is invented and small enough to fill by hand.
"""

import json

import pytest
from click.testing import CliRunner

from cli.src.cli import cli
from cli.src.core.area_search import search_area
from cli.src.core.grid import Grid
from cli.src.domain.letter_bitset import LetterBitsetIndex
from cli.src.fill.word_list import WordList

# A five-letter entry across row 0 and a three-letter entry down column 4: the last letter of one starts the other.
HOOK = [".....", "####.", "####.", "#####", "#####"]
ACROSS = (0, 0, "across")
DOWN = (0, 4, "down")
CORNER = "[[0, 4]]"
# Each of the three words across goes with each of the three words down: nine fills.
NINE = "ASTER;90 EMBER;80 OSIER;60 RAT;90 RIB;60 RUG;50".split()
# Four fills, which the search finds in the order ASTER, OSIER, ALPHA, ACORN.
MIXED = "ACORN;70 OSIER;70 ALPHA;81 ASTER;89 RAT;90 ANT;60 NET;40".split()
PAIR = "STARE;80 STORE;70 EEL;50 ELK;40".split()
# Row 2 can read P...S or Q...R, never P...R, which the fill check finds only after AOOOB is written in row 0.
RING = [".....", ".###.", ".....", "#####", "#####"]
RING_WORDS = "AIP;50 CIQ;50 BIR;50 DIS;50 PZZZS;50 QZZZR;50".split()
# Only ABC/BDE/CEF and GHI/HJK/IKL cross, and each reads the same across and down: no fill, and the check sees no dead end.
TWINS = [f"{word};50" for word in "ABC BDE CEF GHI HJK IKL".split()]
# An open 3x3 without BEH: ABC in row 0 leaves column 1 no way through.
NO_BEH = "ABC;90 JKL;80 ADG;70 JMP;60 DEF;50 GHI;50 CFI;50 MNO;50 PQR;50 KNQ;50 LOR;50".split()
OPEN_3 = ["...", "...", "..."]


@pytest.fixture
def files(tmp_path):
    def write(rows=HOOK, words=NINE):
        grid = tmp_path / "grid.json"
        grid.write_text(json.dumps({"size": len(rows), "grid": [list(row) for row in rows]}))
        listed = tmp_path / "words.txt"
        listed.write_text("".join(f"{word}\n" for word in words))
        return [str(grid), "-w", str(listed), "--index-dir", str(tmp_path / "index")]

    return write


def run(args, code=0):
    # Far over what any of these takes, so no clock decides an answer.
    limit = [] if "--seconds" in args else ["--seconds", "120"]
    result = CliRunner().invoke(cli, ["search-area", *args, *limit])
    assert result.exit_code == code, result.output
    return json.loads(result.stdout)


def differ(place):
    return ["--differ-in", json.dumps(list(place))]


def named(found):
    return found["differ_in"] and (found["differ_in"]["row"], found["differ_in"]["col"], found["differ_in"]["direction"])


def word_at(fill, place):
    return next(word["word"] for word in fill["words"] if (word["row"], word["col"], word["direction"]) == place)


def first_fill(found, place, word):
    return next(index for index, fill in enumerate(found["fills"]) if word_at(fill, place) == word)


def listed(found):
    return [(item["word"], item["score"]) for item in found["differ_in_words"]]


class TestTheEntryTheFillsDifferIn:
    @pytest.mark.parametrize(
        "extra, place, words",
        [
            ([], ACROSS, [("ASTER", 90), ("EMBER", 80), ("OSIER", 60)]),
            (differ(ACROSS), ACROSS, [("ASTER", 90), ("EMBER", 80), ("OSIER", 60)]),
            (differ(DOWN), DOWN, [("RAT", 90), ("RIB", 60), ("RUG", 50)]),
        ],
        ids=["without the option, the longest", "the longest named", "the shorter one"],
    )
    def test_three_fills_hold_three_words_of_it(self, files, extra, place, words):
        found = run([*files(), "--cells", CORNER, *extra])
        assert named(found) == place
        assert sorted(word_at(fill, place) for fill in found["fills"]) == [word for word, _ in words]
        assert listed(found) == words

    def test_the_answer_names_it_as_it_names_an_entry(self, files):
        assert run([*files(), "--cells", CORNER, *differ(DOWN)])["differ_in"] == {
            "number": 2,
            "row": 0,
            "col": 4,
            "direction": "down",
            "length": 3,
            "pattern": "???",
            "cells": [[0, 4], [1, 4], [2, 4]],
        }


class TestTheWordsOfTheEntry:
    @pytest.mark.parametrize(
        "place, words",
        [
            # By score, then by the alphabet: not the order the search finds them in.
            (ACROSS, [("ASTER", 89), ("ALPHA", 81), ("ACORN", 70), ("OSIER", 70)]),
            # RAT is in two fills and is listed once, with the first of them.
            (DOWN, [("RAT", 90), ("ANT", 60), ("NET", 40)]),
        ],
        ids=["across", "down"],
    )
    def test_each_once_best_first_with_the_first_fill_that_holds_it(self, files, place, words):
        found = run([*files(words=MIXED), "--cells", CORNER, "--count", "40", *differ(place)])
        assert len(found["fills"]) == 4
        assert found["differ_in_words"] == [
            {"word": word, "score": score, "fill": first_fill(found, place, word)} for word, score in words
        ]


class TestWhetherTheyAreAll:
    @pytest.mark.parametrize(
        "count, words, complete, ended",
        [
            (1, 1, False, "found"),
            # The third fill is the last allowed: no other word is left, and the search has not seen that.
            (3, 3, False, "found"),
            # The fourth fill differs elsewhere, so every word was tried before it.
            (4, 3, True, "found"),
            (40, 3, True, "exhausted"),
        ],
    )
    def test_it_turns_on_the_words_of_the_entry_and_not_on_how_the_search_ended(self, files, count, words, complete, ended):
        found = run([*files(), "--cells", CORNER, "--count", str(count), *differ(DOWN)])
        assert found["ended"] == ended
        assert len(found["differ_in_words"]) == words
        assert found["differ_in_complete"] is complete

    def test_the_clock_stops_it_before_any_word(self, files):
        found = run([*files(), "--cells", CORNER, "--seconds", "0", *differ(DOWN)])
        assert (found["ended"], named(found)) == ("timed_out", DOWN)
        assert (found["differ_in_words"], found["differ_in_complete"], found["shared_letters"]) == ([], False, [])

    @pytest.mark.parametrize("extra", [[], differ((1, 0, "across"))], ids=["picked", "named"])
    def test_an_area_searched_to_its_end_without_a_fill_has_all_of_none(self, files, extra):
        cells = json.dumps([[row, col] for row in range(3) for col in range(3)])
        found = run([*files(OPEN_3, TWINS), "--cells", cells, *extra])
        assert (found["fills"], found["ended"]) == ([], "exhausted")
        assert (found["differ_in_words"], found["differ_in_complete"], found["shared_letters"]) == ([], True, [])


def stopped_after(calls):
    """NINE on HOOK, the fills differing down, by a clock that gains a second each time it is read."""
    grid = Grid.from_dict({"size": 5, "grid": [list(row) for row in HOOK]}, strict_size=False)
    words = [(word, int(score)) for word, score in (line.split(";") for line in NINE)]
    index = LetterBitsetIndex.from_word_list(WordList(words))
    ticks = iter(range(10**6))
    return search_area(grid, index, [(0, 4)], count=40, seconds=calls, differ_in=DOWN, clock=lambda: next(ticks))


class TestTheClock:
    def test_it_runs_out_among_the_fills_that_differ_elsewhere(self):
        answers = (stopped_after(calls) for calls in range(1, 500))
        found = next(
            (
                found
                for found in answers
                if found["ended"] == "timed_out" and len(found["differ_in_words"]) == 3 and len(found["fills"]) > 3
            ),
            None,
        )
        assert found, "no limit stops the search after the three words and before its end"
        assert listed(found) == [("RAT", 90), ("RIB", 60), ("RUG", 50)]
        assert (found["differ_in_complete"], found["shared_letters"]) == (True, [[0, 4, "R"]])

    def test_it_runs_out_after_a_word_and_before_all_of_them(self):
        answers = [stopped_after(calls) for calls in range(1, 500)]
        partial = [found for found in answers if found["ended"] == "timed_out" and 0 < len(found["differ_in_words"]) < 3]
        assert partial, "no limit stops the search between the first word and the last"
        for found in partial:
            held = {word_at(fill, DOWN) for fill in found["fills"]}
            assert listed(found) == [pair for pair in (("RAT", 90), ("RIB", 60), ("RUG", 50)) if pair[0] in held]
            # All three start with R, which is not to be shown until it is known there is no other word.
            assert (found["differ_in_complete"], found["shared_letters"]) == (False, [])


class TestWordsTheCheckDrops:
    @pytest.mark.parametrize(
        "more, words, shared, dropped",
        [
            (
                "AOOOB;90 AOOOD;80 COOOB;70",
                [("AOOOD", 80), ("COOOB", 70)],
                [[0, 1, "O"], [0, 2, "O"], [0, 3, "O"]],
                1,
            ),
            (
                "AOOOB;90 COOOD;80 AOOOD;70",
                [("AOOOD", 70)],
                [[0, 0, "A"], [0, 1, "O"], [0, 2, "O"], [0, 3, "O"], [0, 4, "D"]],
                2,
            ),
            ("AOOOB;90 COOOD;80", [], [], 2),
        ],
        ids=["two words left", "one word left", "none left"],
    )
    def test_a_word_whose_every_fill_is_dropped_is_not_listed(self, files, more, words, shared, dropped):
        found = run([*files(RING, RING_WORDS + more.split()), "--cells", "[[0, 1]]", "--count", "40"])
        assert (found["ended"], found["dropped"]) == ("exhausted", dropped)
        assert listed(found) == words
        assert found["differ_in_complete"] is True
        assert found["shared_letters"] == shared


class TestSharedLetters:
    def test_the_squares_where_every_word_has_the_same_letter(self, files):
        found = run([*files(words=PAIR), "--cells", "[[0, 0]]", "--count", "40"])
        assert listed(found) == [("STARE", 80), ("STORE", 70)]
        assert found["differ_in_complete"] is True
        assert found["shared_letters"] == [[0, 0, "S"], [0, 1, "T"], [0, 3, "R"], [0, 4, "E"]]

    def test_they_are_those_of_the_named_entry(self, files):
        found = run([*files(words=PAIR), "--cells", CORNER, "--count", "40", *differ(DOWN)])
        assert listed(found) == [("EEL", 50), ("ELK", 40)]
        assert found["shared_letters"] == [[0, 4, "E"]]

    def test_a_square_that_holds_a_letter_is_not_among_them(self, files):
        found = run([*files(["S....", *HOOK[1:]], PAIR), "--cells", "[[0, 1]]", "--count", "40"])
        assert found["shared_letters"] == [[0, 1, "T"], [0, 3, "R"], [0, 4, "E"]]

    def test_a_square_a_kept_word_covers_is_empty_in_the_grid_and_is_among_them(self, files):
        keep = ["--keep", '[[0, 4, "down", "EEL"]]']
        found = run([*files(words=PAIR), "--cells", "[[0, 0], [1, 4]]", "--count", "40", *keep])
        assert found["shared_letters"] == [[0, 0, "S"], [0, 1, "T"], [0, 3, "R"], [0, 4, "E"]]

    def test_none_while_there_may_be_other_words(self, files):
        found = run([*files(words=[*PAIR, "STIRE;60"]), "--cells", "[[0, 0]]", "--count", "2"])
        assert listed(found) == [("STARE", 80), ("STORE", 70)]
        assert (found["differ_in_complete"], found["shared_letters"]) == (False, [])


KDEAD = (OPEN_3, NO_BEH, ["--cells", "[[0, 0]]", "--keep", '[[0, 0, "across", "ABC"]]'], (0, 0, "down"))
NOTHING_SEARCHED = [
    pytest.param(HOOK, ["RAT;90"], ["--cells", CORNER], DOWN, "no_word", id="no_word"),
    pytest.param(HOOK, ["ASTER;90", "OWL;50"], ["--cells", CORNER], DOWN, "dead_end", id="dead_end"),
    pytest.param(*KDEAD, "kept_dead_end", id="kept_dead_end"),
]


class TestNothingSearched:
    @pytest.mark.parametrize("rows, words, args, place, ended", NOTHING_SEARCHED)
    @pytest.mark.parametrize("name_it", [False, True], ids=["picked", "named"])
    def test_the_three_keys_are_there_and_empty(self, files, rows, words, args, place, ended, name_it):
        found = run([*files(rows, words), *args, *(differ(place) if name_it else [])])
        assert (found["ended"], found["differ_in"]) == (ended, None)
        assert (found["differ_in_words"], found["differ_in_complete"], found["shared_letters"]) == ([], False, [])

    @pytest.mark.parametrize("rows, words, args, place, ended", NOTHING_SEARCHED)
    @pytest.mark.parametrize("text", ["nope", '[0, 1, "across"]'], ids=["no list", "no start"])
    def test_a_place_that_is_no_entry_is_refused_all_the_same(self, files, rows, words, args, place, ended, text):
        assert run([*files(rows, words), *args, "--differ-in", text], code=1)["code"] == "INVALID_DIFFER_IN"


def assert_refused(args):
    refused = run(args, code=1)
    assert set(refused) == {"success", "code", "error"}
    assert (refused["success"], refused["code"]) == (False, "INVALID_DIFFER_IN") and refused["error"]


class TestRefusals:
    @pytest.mark.parametrize(
        "text",
        [
            "",
            "nope",
            '"down"',
            '{"row": 0, "col": 4, "direction": "down"}',
            "[0, 4]",
            '[0, 4, "down", "RAT"]',
            '[0, 4, "up"]',
            '["0", 4, "down"]',
        ],
    )
    def test_text_that_is_no_list_of_a_row_a_column_and_a_direction(self, files, text):
        assert_refused([*files(), "--cells", CORNER, "--differ-in", text])

    @pytest.mark.parametrize(
        "place",
        [(0, 1, "across"), (1, 4, "down"), (0, 4, "across"), (1, 4, "across"), (3, 3, "across"), (9, 9, "across")],
        ids=str,
    )
    def test_a_place_where_no_entry_starts_in_that_direction(self, files, place):
        assert_refused([*files(), "--cells", CORNER, *differ(place)])

    def test_an_open_entry_that_does_not_run_through_the_area(self, files):
        assert_refused([*files([*HOOK[:4], "...##"]), "--cells", CORNER, *differ((4, 0, "across"))])

    def test_a_full_entry(self, files):
        assert_refused([*files(["ASTER", *HOOK[1:]]), "--cells", "[[0, 4], [1, 4]]", *differ(ACROSS)])

    def test_an_entry_a_kept_word_fills(self, files):
        assert_refused([*files(), "--cells", CORNER, "--keep", '[[0, 0, "across", "ASTER"]]', *differ(ACROSS)])

    def test_an_entry_that_crossing_kept_words_fill(self, files):
        # Rows 1 and 2 are spelled by the three words kept down columns 0 to 2; no kept word names them.
        words = "ADGJK;50 BEH;50 CFI;50 ABC;50 DEF;50 GHI;50".split()
        args = [*files([".....", "...##", "...##", "#####", "#####"], words), "--cells", "[[0, 3], [1, 0], [1, 1], [1, 2]]"]
        assert named(run([*args, *differ((1, 0, "across"))])) == (1, 0, "across")
        keep = [[0, col, "down", word] for col, word in enumerate(("ABC", "DEF", "GHI"))]
        assert_refused([*args, "--keep", json.dumps(keep), *differ((1, 0, "across"))])


# The command's example in CLI_SPEC: an area with no fill and several ways out.
EXAMPLE = ["A......", "C#.#.#.", "E#.#.#.", "##.#.#.", "#######", "#######", "#######"]
EXAMPLE_WORDS = ["SWIM;45"] + [f"{word};60" for word in "ACE ASSISTS SOAP SIGN SUN SEA PLANETS ARCH EDGE PIN".split()]
EXAMPLE_CELLS = [[row, col] for row in range(4) for col in range(1, 7) if EXAMPLE[row][col] == "."]
# Two sets of four words that read the same across and down. A black corner moves the start of the entry across row 0.
FOURS = [f"{word};90" for word in "ABCD BEFG CFHI DGIJ KLMN LOPQ MPRS NQST".split()]
ALL_16 = [[row, col] for row in range(4) for col in range(4)]


class TestWaysOut:
    @pytest.mark.parametrize(
        "rows, words, cells, place",
        [
            (EXAMPLE, EXAMPLE_WORDS, EXAMPLE_CELLS, (0, 6, "down")),
            (["...."] * 4, FOURS, ALL_16, (0, 0, "across")),
        ],
        ids=["ways found", "a trial without the named entry"],
    )
    def test_the_option_changes_nothing_in_them(self, files, rows, words, cells, place):
        # The limits are far over what these take, so no clock cuts a search.
        args = [*files(rows, words), "--cells", json.dumps(cells), "--min-score", "50", "--ways-out"]
        args += ["--seconds", "120", "--way-seconds", "120", "--trial-seconds", "120"]
        plain = run(args)
        steered = run([*args, *differ(place)])
        assert plain["ways_out"]["black_squares"]["tried"] > 0
        assert steered["ways_out"] == plain["ways_out"]
        assert named(steered) == place
