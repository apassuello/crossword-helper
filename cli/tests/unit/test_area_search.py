"""
Tests for ``src.core.area_search``, the search behind ``crossword search-area``.

Each expected answer is derived by hand from the grid and the words beside it, but for
``TestAgainstBruteForce``, which compares the search with a plain enumeration on small random grids.
"""

import random

import pytest

from cli.src.core.area_search import read_keep, read_without, search_area
from cli.src.core.fill_check import FillCheckError, score_floor
from cli.src.core.grid import Grid
from cli.src.domain.fillability import check_fill
from cli.src.domain.letter_bitset import LetterBitsetIndex
from cli.src.domain.slot_model import SlotModel, fixed_from_grid, pattern
from cli.src.fill.word_list import WordList

OPEN_3 = ["...", "...", "..."]
# An open 3x3 fills four ways: ABC/DEF/GHI and JKL/MNO/PQR, each also read downwards (ADG/BEH/CFI, JMP/KNQ/LOR).
SQUARES = [("ABC", 90), ("JKL", 80), ("ADG", 70), ("JMP", 60)] + [
    (word, 50) for word in "DEF GHI BEH CFI MNO PQR KNQ LOR".split()
]
ALL_9 = [(row, col) for row in range(3) for col in range(3)]

FIX_A = ["...#.", "...#.", ".....", "#....", ".#..."]
# FIX-A's one fill: ABC#D / EFG#H / IJKLM / #NOPQ / R#STU.
FIX_A_WORDS = [(word, 50) for word in "ABC EFG IJKLM NOPQ STU AEI BFJN CGKOS LPT DHMQU".split()]

# Row 0 and row 2 are joined by a three-letter entry at each end; the rest is black.
RING = [".....", ".###.", ".....", "#####", "#####"]
# Going down from row 0, A leads to P, C to Q, B to R and D to S. Row 2 can read P...S or Q...R, never P...R.
RING_WORDS = [("AIP", 50), ("CIQ", 50), ("BIR", 50), ("DIS", 50), ("PZZZS", 50), ("QZZZR", 50)]


def grid_of(rows):
    return Grid.from_dict({"size": len(rows), "grid": [list(row) for row in rows]}, strict_size=False)


def index_of(words):
    return LetterBitsetIndex.from_word_list(WordList(list(words)))


def search(rows, words, cells, **options):
    return search_area(grid_of(rows), index_of(words), cells, **{"seconds": 60, **options})


def words_of(fill):
    return {(word["row"], word["col"], word["direction"]): word["word"] for word in fill["words"]}


def letters_of(fill):
    return {(cell["row"], cell["col"]): cell["letter"] for cell in fill["letters"]}


def rows_of(fill):
    letters = letters_of(fill)
    return ["".join(letters[row, col] for col in range(3)) for row in range(3)]


def places(entries):
    return [(entry["row"], entry["col"], entry["direction"], entry["pattern"]) for entry in entries]


class TestAFill:
    def test_every_entry_through_the_area_gets_a_word_with_its_score(self):
        found = search(OPEN_3, SQUARES, ALL_9, count=1)
        assert found["fills"][0]["words"] == [
            {"number": 1, "row": 0, "col": 0, "direction": "across", "word": "ABC", "score": 90},
            {"number": 4, "row": 1, "col": 0, "direction": "across", "word": "DEF", "score": 50},
            {"number": 5, "row": 2, "col": 0, "direction": "across", "word": "GHI", "score": 50},
            {"number": 1, "row": 0, "col": 0, "direction": "down", "word": "ADG", "score": 70},
            {"number": 2, "row": 0, "col": 1, "direction": "down", "word": "BEH", "score": 50},
            {"number": 3, "row": 0, "col": 2, "direction": "down", "word": "CFI", "score": 50},
        ]
        assert rows_of(found["fills"][0]) == ["ABC", "DEF", "GHI"]
        assert found["success"] is True and found["ended"] == "found" and found["dropped"] == 0

    def test_an_entry_that_starts_in_the_area_is_filled_to_its_end(self):
        found = search(FIX_A, FIX_A_WORDS, [(0, 0)], count=1)
        assert found["cells"] == [[0, 0]]
        assert places(found["entries"]) == [(0, 0, "across", "???"), (0, 0, "down", "???")]
        assert words_of(found["fills"][0]) == {(0, 0, "across"): "ABC", (0, 0, "down"): "AEI"}
        assert letters_of(found["fills"][0]) == {(0, 0): "A", (0, 1): "B", (0, 2): "C", (1, 0): "E", (2, 0): "I"}

    def test_letters_already_there_are_kept_and_are_not_among_the_letters_to_write(self):
        found = search(["..L", "...", "..."], SQUARES, ALL_9, count=1)
        assert words_of(found["fills"][0])[0, 0, "across"] == "JKL"
        assert (0, 2) not in letters_of(found["fills"][0])

    def test_an_entry_outside_the_area_that_the_letters_finish_is_a_word_too(self):
        # CAB, the better word, would finish column 2 as BYV, which is in no list.
        words = [("CAB", 90), ("CAT", 50), ("COD", 50), ("AXU", 50), ("TYV", 50), ("OXY", 50), ("DUV", 50)]
        found = search(["...", ".XY", ".UV"], words, [(0, 0)], count=3)
        assert [words_of(fill) for fill in found["fills"]] == [
            {
                (0, 0, "across"): "CAT",
                (1, 0, "across"): "OXY",
                (2, 0, "across"): "DUV",
                (0, 0, "down"): "COD",
                (0, 1, "down"): "AXU",
                (0, 2, "down"): "TYV",
            }
        ]

    def test_the_grid_handed_in_is_left_as_it_was(self):
        grid = grid_of(OPEN_3)
        search_area(grid, index_of(SQUARES), ALL_9, seconds=60)
        assert all(grid.is_empty(row, col) for row, col in ALL_9)

    def test_no_word_comes_twice(self):
        # Only ABC/BDE/CEF and GHI/HJK/IKL cross, and each reads the same across and down. The check sees no dead end.
        words = [(word, 50) for word in "ABC BDE CEF GHI HJK IKL".split()]
        found = search(OPEN_3, words, ALL_9)
        assert (found["fills"], found["dropped"], found["ended"]) == ([], 0, "exhausted")

    def test_a_word_already_in_the_grid_does_not_come_again(self):
        found = search(["...", "###", "ABC"], [("ABC", 90), ("JKL", 50)], [(0, 0)], count=2)
        assert [words_of(fill) for fill in found["fills"]] == [{(0, 0, "across"): "JKL"}]


class TestTheMinimum:
    ROW = ["...", "###", "###"]

    def test_only_words_of_the_minimum_or_more_are_used(self):
        found = search(self.ROW, [("ABC", 30), ("JKL", 29)], [(0, 0)], count=2, min_score=30)
        assert [words_of(fill) for fill in found["fills"]] == [{(0, 0, "across"): "ABC"}]

    def test_a_short_entry_let_off_the_minimum_takes_any_word(self):
        found = search(self.ROW, [("ABC", 30), ("JKL", 29)], [(0, 0)], count=2, min_score=score_floor(30, 3))
        assert [fill["words"][0]["word"] for fill in found["fills"]] == ["ABC", "JKL"]

    def test_an_entry_with_no_word_at_the_minimum_is_named_and_nothing_is_searched(self):
        found = search(["...", "###", "..."], [("ABC", 20), ("JKL", 60)], [(0, 0), (2, 0)], min_score=70)
        assert found["ended"] == "no_word"
        assert places(found["no_word"]) == [(0, 0, "across", "???"), (2, 0, "across", "???")]
        assert (found["fills"], found["tried"]) == ([], 0)

    def test_an_entry_is_named_by_its_number_in_the_grid(self):
        found = search(["Z..", "###", "Z.."], [("ABC", 50), ("JKL", 50)], [(0, 1), (2, 1)])
        assert [entry["number"] for entry in found["no_word"]] == [1, 2]
        assert [entry["number"] for entry in found["entries"]] == [1, 2]

    def test_an_entry_that_has_words_is_not_named(self):
        found = search(["Z..", "###", "..."], [("ABC", 50), ("JKL", 50)], [(0, 1), (2, 0)])
        assert places(found["no_word"]) == [(0, 0, "across", "Z??")]


class TestHowItEnds:
    def test_a_later_fill_has_another_word_in_the_longest_entry(self):
        found = search(OPEN_3, SQUARES, ALL_9, count=3)
        assert [rows_of(fill)[0] for fill in found["fills"]] == ["ABC", "JKL", "ADG"]
        assert found["ended"] == "found"

    def test_running_out_of_words_after_some_fills_names_the_entry_they_differ_in(self):
        found = search(OPEN_3, SQUARES, ALL_9, count=9)
        assert [rows_of(fill)[0] for fill in found["fills"]] == ["ABC", "JKL", "ADG", "JMP"]
        assert found["ended"] == "exhausted"
        assert places([found["differ_in"]]) == [(0, 0, "across", "???")]

    # WXYZ is the one word for row 0, and column 0 can be WAB or WCD.
    LONG_AND_SHORT = ["....", ".###", ".###", "####"]
    ONE_LONG_WORD = [("WXYZ", 50), ("WAB", 50), ("WCD", 40)]

    def test_when_the_longest_entry_has_no_other_word_the_fills_that_differ_elsewhere_come_too(self):
        found = search(self.LONG_AND_SHORT, self.ONE_LONG_WORD, [(0, 0)], count=3)
        assert [words_of(fill)[0, 0, "down"] for fill in found["fills"]] == ["WAB", "WCD"]
        assert places([found["differ_in"]]) == [(0, 0, "across", "????")]
        assert found["ended"] == "exhausted"

    def test_they_stop_at_the_count_like_the_others(self):
        found = search(self.LONG_AND_SHORT, self.ONE_LONG_WORD, [(0, 0)], count=2)
        assert (len(found["fills"]), found["ended"]) == (2, "found")

    def test_they_come_after_the_fills_with_another_word_in_the_longest_entry_and_none_comes_twice(self):
        # Row 0 and column 0 share their first letter, so any two of the three words cross there: six fills.
        words = [("ABC", 50), ("ADG", 50), ("AHI", 50)]
        found = search(["...", ".##", ".##"], words, [(0, 0)], count=9)
        pairs = [(words_of(fill)[0, 0, "across"], words_of(fill)[0, 0, "down"]) for fill in found["fills"]]
        assert [across for across, _ in pairs[:3]] == ["ABC", "ADG", "AHI"]
        assert sorted(pairs) == [(a, b) for a in ("ABC", "ADG", "AHI") for b in ("ABC", "ADG", "AHI") if a != b]
        assert found["ended"] == "exhausted"

    def test_the_longest_entry_is_the_one_the_fills_differ_in(self):
        found = search(FIX_A, FIX_A_WORDS, [(2, 0)])
        assert places([found["differ_in"]]) == [(2, 0, "across", "?????")]
        assert (len(found["fills"]), found["ended"]) == (1, "exhausted")

    def test_of_two_entries_as_long_they_differ_in_the_one_with_more_of_the_area(self):
        found = search(OPEN_3, SQUARES, [(0, 0), (1, 0), (2, 0)], count=1)
        assert places([found["differ_in"]]) == [(0, 0, "down", "???")]

    def test_the_entry_with_the_fewest_words_is_named(self):
        words = [("ABC", 50), ("JKL", 50), ("ADG", 50), ("JMP", 50)]
        found = search(["...", "###", "J.."], words, [(0, 0), (2, 1)], count=1)
        assert found["tightest"] == {"number": 2, "row": 2, "col": 0, "direction": "across", "count": 2}

    def test_an_entry_outside_the_area_is_not_the_one_named(self):
        words = [("ABC", 50), ("JKL", 50), ("ADG", 50), ("JMP", 50)]
        found = search(["...", "###", "J.."], words, [(0, 0)], count=1)
        assert found["tightest"] == {"number": 1, "row": 0, "col": 0, "direction": "across", "count": 4}

    def test_the_clock_stops_the_search_and_the_fills_found_by_then_are_kept(self):
        def ended(seconds):
            ticks = iter(range(1000))
            found = search(OPEN_3, SQUARES, ALL_9, count=9, seconds=seconds, clock=lambda: next(ticks))
            return len(found["fills"]), found["ended"]

        ends = [ended(seconds) for seconds in range(1, 100)]
        assert ends[0] == (0, "timed_out")
        assert (1, "timed_out") in ends
        assert (4, "timed_out") in ends, "all four are found, and nothing proves yet that there is no fifth"
        assert ends[-1] == (4, "exhausted")

    def test_a_grid_that_is_a_dead_end_elsewhere_is_not_searched(self):
        found = search(["...", "###", "Z.."], [("ABC", 50), ("JKL", 50)], [(0, 0)])
        assert (found["ended"], found["fills"], found["tried"]) == ("dead_end", [], 0)
        assert places([found["dead_entry"]]) == [(2, 0, "across", "Z??")]
        assert found["dead_entry"]["number"] == 2


class TestTheCheck:
    def test_a_fill_the_check_refutes_is_dropped_and_counted_and_the_search_goes_on(self):
        # AOOOB asks for P...R in row 2, and no word reads so; the grid as it stands shows no dead end.
        words = RING_WORDS + [("AOOOB", 90), ("AOOOD", 80), ("COOOB", 70)]
        found = search(RING, words, [(0, 1)], count=1)
        assert [words_of(fill) for fill in found["fills"]] == [{(0, 0, "across"): "AOOOD"}]
        assert (found["dropped"], found["ended"]) == (1, "found")

    def test_when_it_refutes_every_fill_none_is_left_and_all_are_counted(self):
        words = RING_WORDS + [("AOOOB", 90), ("COOOD", 80)]
        found = search(RING, words, [(0, 1)])
        assert (found["fills"], found["dropped"], found["ended"]) == ([], 2, "exhausted")

    def test_a_fill_left_out_is_counted_once(self):
        # AOOOD needs PZZZS in row 2 and COOOB needs QZZZR, so row 4 cannot have it. The word comes before the ones that
        # do for AOOOD, and the search goes through them again for the fills that differ in row 4 only.
        words = RING_WORDS + [("AOOOD", 30), ("COOOB", 20), ("KLMNO", 10)]
        found = search([*RING[:4], "....."], words, [(0, 1), (4, 0)], count=9)
        pairs = [(words_of(fill)[0, 0, "across"], words_of(fill)[4, 0, "across"]) for fill in found["fills"]]
        assert pairs[:2] == [("AOOOD", "QZZZR"), ("COOOB", "PZZZS")]
        assert sorted(pairs[2:]) == [("AOOOD", "COOOB"), ("AOOOD", "KLMNO"), ("COOOB", "AOOOD"), ("COOOB", "KLMNO")]
        assert (found["dropped"], found["ended"]) == (2, "exhausted")

    def test_the_check_counts_only_words_of_the_minimum(self):
        # PXXXR lets AOOOB through at any score, and not at 30.
        words = RING_WORDS + [("AOOOB", 90), ("AOOOD", 80), ("COOOB", 70), ("PXXXR", 10)]
        first = [search(RING, words, [(0, 1)], count=1, min_score=floor)["fills"][0] for floor in (0, 30)]
        assert [words_of(fill)[0, 0, "across"] for fill in first] == ["AOOOB", "AOOOD"]


class TestSteering:
    def test_a_kept_word_is_in_every_fill(self):
        found = search(OPEN_3, SQUARES, ALL_9, count=9, keep=[(1, 0, "across", "MNO")])
        assert [rows_of(fill) for fill in found["fills"]] == [["JKL", "MNO", "PQR"]]
        assert (1, 0, "across") in words_of(found["fills"][0])

    def test_a_kept_word_may_be_in_no_list(self):
        words = [("AXD", 50), ("BYE", 50), ("CZF", 50), ("DEF", 50)]
        found = search(["...", "XYZ", "..."], words, ALL_9, count=1, keep=[(0, 0, "across", "ABC")])
        assert {"number": 1, "row": 0, "col": 0, "direction": "across", "word": "ABC", "score": None} in found["fills"][0][
            "words"
        ]

    def test_a_kept_word_that_leaves_an_entry_without_a_word_names_the_entry(self):
        found = search(OPEN_3, SQUARES, ALL_9, keep=[(0, 0, "across", "ABZ")])
        assert found["ended"] == "no_word"
        assert places(found["no_word"]) == [(0, 2, "down", "Z??")]

    def test_a_kept_word_that_finishes_a_crossing_entry_as_no_word_names_that_entry(self):
        found = search(["...", ".XY", ".UV"], SQUARES, [(0, 0)], keep=[(0, 0, "across", "ABC")])
        assert found["ended"] == "no_word"
        assert (0, 1, "down", "BXU") in places(found["no_word"])

    def test_a_kept_word_that_finishes_a_crossing_entry_as_a_word_already_there_names_that_entry(self):
        rows = ["...##", "D####", "G####", "#####", "ADG##"]
        found = search(rows, SQUARES, [(0, 0)], keep=[(0, 0, "across", "ABC")])
        assert found["ended"] == "no_word"
        assert places(found["no_word"]) == [(0, 0, "down", "ADG")]

    @pytest.mark.parametrize(
        "keep",
        [
            (0, 0, "across", "ABCD"),  # too long
            (0, 1, "across", "ABC"),  # no entry starts there
            (4, 2, "across", "STU"),  # an entry, but none of the area's
            (2, 0, "across", "XXXXX"),  # not the letter already there
        ],
    )
    def test_a_kept_word_that_does_not_fit_an_entry_of_the_area_is_refused(self, keep):
        rows = ["...#.", "...#.", "..K..", "#....", ".#..."]
        with pytest.raises(FillCheckError) as refusal:
            search(rows, FIX_A_WORDS, [(0, 0), (2, 0)], keep=[keep])
        assert refusal.value.code == "INVALID_KEEP"

    def test_a_kept_word_that_is_already_in_the_grid_is_refused(self):
        with pytest.raises(FillCheckError) as refusal:
            search(["...", "###", "ABC"], SQUARES, [(0, 0)], keep=[(0, 0, "across", "ABC")])
        assert refusal.value.code == "INVALID_KEEP"

    def test_a_word_both_kept_and_left_out_is_refused(self):
        with pytest.raises(FillCheckError) as refusal:
            search(OPEN_3, SQUARES, ALL_9, keep=[(0, 0, "across", "ABC")], without=["MNO", "ABC"])
        assert (refusal.value.code, str(refusal.value)) == ("INVALID_KEEP", "ABC is both kept and left out")

    # Without BEH, ABC in row 0 leaves column 1 no word.
    NO_BEH = [(word, score) for word, score in SQUARES if word != "BEH"]

    def test_a_kept_word_that_makes_the_dead_end_is_told_apart_from_a_dead_end_of_the_grid(self):
        assert search(OPEN_3, self.NO_BEH, [(0, 0)])["fills"]
        kept = search(OPEN_3, self.NO_BEH, [(0, 0)], keep=[(0, 0, "across", "ABC")])
        assert (kept["ended"], kept["fills"], kept["tried"]) == ("kept_dead_end", [], 0)
        assert places([kept["dead_entry"]]) == [(0, 1, "down", "B??")]

    def test_a_dead_end_of_the_grid_is_one_whatever_is_kept(self):
        found = search(["...", "###", "Z.."], [("ABC", 50), ("JKL", 50)], [(0, 0)], keep=[(0, 0, "across", "ABC")])
        assert (found["ended"], places([found["dead_entry"]])) == ("dead_end", [(2, 0, "across", "Z??")])

    def test_a_word_left_out_may_be_the_one_an_entry_the_fill_does_not_finish_needs(self):
        # ABC with ADG, and JKL with JMP, leave column 1 to BEH and to KNQ; neither is in the fill.
        found = search(OPEN_3, SQUARES, [(0, 0)], count=9, without=["BEH", "KNQ"])
        whole = search(OPEN_3, SQUARES, [(0, 0)], count=9)
        assert found["fills"] == whole["fills"] and found["ended"] == "exhausted"
        assert found["fills"]

    def test_a_word_left_out_is_in_no_fill(self):
        found = search(OPEN_3, SQUARES, ALL_9, count=9, without=["CFI", "MNO"])
        assert found["fills"] == []
        assert found["ended"] == "exhausted"

    def test_leaving_out_every_word_of_an_entry_names_it(self):
        found = search(["...", "###", "###"], [("ABC", 50), ("JKL", 50)], [(0, 0)], without=["ABC", "JKL"])
        assert found["ended"] == "no_word"


class TestTheArea:
    def test_an_area_in_no_entry_of_three_letters_is_refused(self):
        with pytest.raises(FillCheckError) as refusal:
            search(FIX_A, FIX_A_WORDS, [(4, 0)])
        assert refusal.value.code == "INVALID_AREA"

    def test_an_area_with_no_empty_square_is_refused(self):
        with pytest.raises(FillCheckError) as refusal:
            search(["ABC", "###", "..."], SQUARES, [(0, 0)])
        assert refusal.value.code == "INVALID_AREA"


class TestReadingTheOptions:
    def test_keep_is_a_list_of_places_and_words_in_their_grid_form(self):
        assert read_keep('[[0, 1, "down", "ice cream"]]') == [(0, 1, "down", "ICECREAM")]

    @pytest.mark.parametrize(
        "text",
        [
            "nope",
            "{}",
            "[[0, 1]]",
            '[[0, 1, "up", "ABC"]]',
            '[["0", 1, "down", "ABC"]]',
            '[[0, 1, "down", 3]]',
            '[[0, 1, "down", ""]]',
            '[[0, 1, "down", "1984"]]',
            '[[0, 1, "down", "ABC"], [1, 0, "across", "1984"]]',
        ],
    )
    def test_any_other_keep_is_refused(self, text):
        with pytest.raises(FillCheckError) as refusal:
            read_keep(text)
        assert refusal.value.code == "INVALID_KEEP"

    def test_without_is_a_list_of_words_in_their_grid_form(self):
        assert read_without('["ice cream", "Aroni"]') == ["ICECREAM", "ARONI"]

    @pytest.mark.parametrize("text", ["nope", "{}", "[3]", '"ABC"', '["ABC", "..."]'])
    def test_any_other_without_is_refused(self, text):
        with pytest.raises(FillCheckError) as refusal:
            read_without(text)
        assert refusal.value.code == "INVALID_WITHOUT"


class TestAgainstBruteForce:
    """The search finds the fills that plain enumeration finds, all of them, each once."""

    @staticmethod
    def enumerated(grid, index, cells, keep=(), without=(), min_score=0):
        """Every fill of the entries through ``cells``, as its letters by cell, that the check does not refute."""
        model = SlotModel.from_grid(grid)
        size = model.size
        start = fixed_from_grid(grid)
        chosen = {row * size + col for row, col in cells}
        entries = [slot for slot in model.slots if any(cell in chosen and not start[cell] for cell in slot.cells)]
        floor = min_score if callable(min_score) else lambda length: min_score
        lists = {
            length: {word for word, _ in index.find("?" * length, min_score=floor(length))} - set(without)
            for length in {s.length for s in model.slots}
        }
        held = {(row, col, direction): word for row, col, direction, word in keep}
        held = {slot.id: held.get((slot.row, slot.col, slot.direction)) for slot in entries}
        before = {slot.id for slot in model.slots if "?" not in pattern(model, slot.id, start)}
        asked = {slot_id for slot_id, word in held.items() if word}
        found = []

        def go(fixed, left):
            if left:
                for word in [held[left[0].id]] if held[left[0].id] else sorted(lists[left[0].length]):
                    if all(fixed[cell] in ("", letter) for cell, letter in zip(left[0].cells, word)):
                        after = list(fixed)
                        for cell, letter in zip(left[0].cells, word):
                            after[cell] = letter
                        go(tuple(after), left[1:])
                return
            whole = {slot.id: pattern(model, slot.id, fixed) for slot in model.slots}
            whole = {slot_id: word for slot_id, word in whole.items() if "?" not in word}
            if len(set(whole.values())) < len(whole):
                return
            if any(word not in lists[len(word)] for slot_id, word in whole.items() if slot_id not in before | asked):
                return
            if not check_fill(model, index, fixed, min_score=min_score).refuted:
                found.append({divmod(cell, size): fixed[cell] for cell in range(size * size) if fixed[cell] != start[cell]})

        go(start, entries)
        return found

    @pytest.mark.parametrize("seed", range(150))
    def test_with_words_kept_and_left_out_a_minimum_and_letters_in_the_grid(self, seed):
        rnd = random.Random(1000 + seed)
        size = rnd.choice([3, 4, 5])
        rows = [["#" if rnd.random() < 0.15 else "." for _ in range(size)] for _ in range(size)]
        words = sorted({"".join(rnd.choice("ABC") for _ in range(length)) for length in (3, 4, 5) for _ in range(12)})
        index = index_of([(word, rnd.choice([10, 20, 30])) for word in words])
        blank = SlotModel.from_grid(grid_of(rows))
        if not blank.slots:
            return
        if rnd.random() < 0.5:
            slot = rnd.choice(blank.slots)
            cell = rnd.choice(slot.cells)
            rows[cell // size][cell % size] = rnd.choice("ABC")
        grid = grid_of(rows)
        slot = rnd.choice(blank.slots)
        cells = [cell for cell in (divmod(cell, size) for cell in slot.cells[: rnd.choice([1, 2, 3])]) if grid.is_empty(*cell)]
        if not cells:
            return
        of_length = [word for word in words if len(word) == slot.length]
        options = {
            "keep": [(slot.row, slot.col, slot.direction, rnd.choice(of_length))] if of_length and rnd.random() < 0.4 else [],
            "without": rnd.sample(words, 6) if rnd.random() < 0.6 else [],
            "min_score": rnd.choice([0, 20, score_floor(20, 3)]),
        }
        try:
            found = search_area(grid, index, cells, count=1000, seconds=120, **options)
        except FillCheckError as refusal:
            assert refusal.code == "INVALID_KEEP"
            return
        fills = [letters_of(fill) for fill in found["fills"]]
        expected = self.enumerated(grid, index, cells, **options)
        assert sorted(map(sorted, map(dict.items, fills))) == sorted(map(sorted, map(dict.items, expected)))
        assert found["ended"] in ("exhausted", "no_word", "dead_end", "kept_dead_end")

    @pytest.mark.parametrize("seed", range(60))
    def test_on_a_random_grid(self, seed):
        rnd = random.Random(seed)
        size = rnd.choice([3, 4, 5])
        rows = [["#" if rnd.random() < 0.15 else "." for _ in range(size)] for _ in range(size)]
        grid = grid_of(rows)
        letters = "ABC"
        words = {"".join(rnd.choice(letters) for _ in range(length)) for length in (3, 4, 5) for _ in range(9)}
        index = index_of([(word, rnd.choice([10, 20, 30])) for word in sorted(words)])
        model = SlotModel.from_grid(grid)
        if not model.slots:
            return
        slot = rnd.choice(model.slots)
        cells = [divmod(cell, size) for cell in slot.cells[: rnd.choice([1, 2, 3])]]
        expected = self.enumerated(grid, index, cells)
        found = search_area(grid, index, cells, count=1000, seconds=120)
        fills = [letters_of(fill) for fill in found["fills"]]
        assert sorted(map(sorted, map(dict.items, fills))) == sorted(map(sorted, map(dict.items, expected)))
        assert found["ended"] in ("exhausted", "no_word", "dead_end")
        differ = found["differ_in"]
        if differ is None:
            assert expected == []
            return
        along = [tuple(cell) for cell in differ["cells"]]
        ways = len({"".join(fill[cell] for cell in along) for fill in expected})
        assert len({"".join(fill[cell] for cell in along) for fill in fills[:ways]}) == ways
