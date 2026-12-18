"""
Tests for ``src.core.fill_area``, the logic behind ``crossword fill-area``.

The fills themselves are a stand-in here (``solver``): a function from the grid it is handed to the
complete grid it "found", so each test says which starting words lead somewhere. What the real engines do
with the same grids is ``test_fill_area_command.py``'s.

The words make an open 3x3 fill four ways: ABC/DEF/GHI, JKL/MNO/PQR, each also read downwards (ADG/BEH/CFI,
JMP/KNQ/LOR). Row 0 then takes ABC, JKL, ADG and JMP, ranked in that order by their scores.
"""

import pytest

from cli.src.core.fill_area import area_fills, open_cells, read_cells, seed_entry
from cli.src.core.fill_check import FillCheckError
from cli.src.core.grid import Grid
from cli.src.domain.letter_bitset import LetterBitsetIndex
from cli.src.domain.slot_model import SlotModel
from cli.src.fill.word_list import WordList

OPEN_3 = ["...", "...", "..."]
FIX_A = ["...#.", "...#.", ".....", "#....", ".#..."]
WORDS = [("ABC", 90), ("JKL", 80), ("ADG", 70), ("JMP", 60)] + [
    (word, 50) for word in "DEF GHI BEH CFI MNO PQR KNQ LOR".split()
]
FILLS = {
    "ABC": ["ABC", "DEF", "GHI"],
    "JKL": ["JKL", "MNO", "PQR"],
    "ADG": ["ADG", "BEH", "CFI"],
    "JMP": ["JMP", "KNQ", "LOR"],
}
ALL_9 = [(row, col) for row in range(3) for col in range(3)]


def grid_of(rows, letters=None):
    cells = [list(row) for row in rows]
    for (row, col), letter in (letters or {}).items():
        cells[row][col] = letter
    return Grid.from_dict({"size": len(cells), "grid": cells}, strict_size=False)


def index_of(words=WORDS):
    return LetterBitsetIndex.from_word_list(WordList(list(words)))


def solver(fills=FILLS, seen=None):
    """A fill that knows ``fills`` by their row 0, and notes each grid it is handed in ``seen``."""

    def fill(grid):
        if seen is not None:
            seen.append(grid.clone())
        rows = fills.get("".join(grid.get_cell(0, col) for col in range(3)))
        return None if rows is None else grid_of(rows)

    return fill


def letters_of(alternative):
    return {(cell["row"], cell["col"]): cell["letter"] for cell in alternative["letters"]}


# --- read_cells -----------------------------------------------------------------------------------


def test_cells_are_read_from_a_json_list_of_pairs():
    assert read_cells("[[2, 0], [0, 1]]") == [(2, 0), (0, 1)]


@pytest.mark.parametrize("text", ["", "nope", "{}", "[]", "[[0]]", "[[0, 1, 2]]", '[["0", 1]]', "[[0.5, 1]]", "[[true, 1]]"])
def test_cells_that_are_not_a_list_of_whole_number_pairs_are_refused(text):
    with pytest.raises(FillCheckError) as refusal:
        read_cells(text)
    assert refusal.value.code == "INVALID_AREA"


# --- open_cells -----------------------------------------------------------------------------------


def test_the_area_is_its_empty_cells_once_each_in_reading_order():
    grid = grid_of(FIX_A, {(0, 1): "E"})
    assert open_cells(grid, [(2, 0), (0, 3), (0, 1), (0, 0), (2, 0)]) == [(0, 0), (2, 0)]


@pytest.mark.parametrize("cell", [(-1, 0), (0, 5), (5, 0)])
def test_a_cell_outside_the_grid_is_refused(cell):
    with pytest.raises(FillCheckError) as refusal:
        open_cells(grid_of(FIX_A), [(0, 0), cell])
    assert refusal.value.code == "INVALID_AREA"


def test_an_area_with_no_empty_cell_is_refused():
    with pytest.raises(FillCheckError) as refusal:
        open_cells(grid_of(FIX_A, {(0, 0): "A"}), [(0, 0), (0, 3)])
    assert refusal.value.code == "INVALID_AREA"


# --- seed_entry -----------------------------------------------------------------------------------


def key_of(rows, cells):
    model = SlotModel.from_grid(grid_of(rows))
    slot_id = seed_entry(model, cells)
    return None if slot_id is None else model.slot_key(slot_id)


def test_the_entry_with_the_most_cells_of_the_area_starts_the_fills():
    # 2 Down (col 1, rows 0-3) holds three of these cells, row 2 two.
    assert key_of(FIX_A, [(0, 1), (1, 1), (2, 1), (2, 0)]) == (0, 1, "down")


def test_of_two_entries_with_as_many_cells_the_longer_one():
    # Row 2 (five letters) and col 1 (four) hold two cells each; col 1 comes first in reading order.
    assert key_of(FIX_A, [(2, 0), (2, 1), (1, 1)]) == (2, 0, "across")


def test_of_two_entries_as_long_the_first_in_reading_order_across_before_down():
    # Row 0 and col 0 both start at (0, 0), are three long and hold two cells each.
    assert key_of(FIX_A, [(0, 0), (0, 1), (1, 0)]) == (0, 0, "across")


def test_cells_in_no_entry_of_three_letters_start_nothing():
    assert key_of(["..#", "###", "#.."], [(0, 0), (0, 1)]) is None


# --- area_fills -----------------------------------------------------------------------------------


def test_each_alternative_starts_from_one_of_the_best_words_of_that_entry():
    answer = area_fills(grid_of(OPEN_3), index_of(), ALL_9, solver())

    assert answer["success"] is True and answer["refuted"] is False
    assert (answer["entry"]["row"], answer["entry"]["col"], answer["entry"]["direction"]) == (0, 0, "across")
    assert answer["cells"] == [list(cell) for cell in ALL_9]
    assert [found["word"] for found in answer["alternatives"]] == ["ABC", "JKL", "ADG"]
    assert letters_of(answer["alternatives"][1]) == {(r, c): "JKLMNOPQR"[r * 3 + c] for r, c in ALL_9}
    assert answer["tried"] == 3


def test_only_the_letters_of_the_areas_empty_cells_are_kept():
    area = [(0, 0), (0, 1), (1, 0), (1, 1)]
    answer = area_fills(grid_of(OPEN_3, {(1, 1): "E"}), index_of(), area, solver(), count=1)

    assert answer["cells"] == [[0, 0], [0, 1], [1, 0]]
    assert letters_of(answer["alternatives"][0]) == {(0, 0): "A", (0, 1): "B", (1, 0): "D"}


def test_the_fill_gets_every_letter_of_the_grid_held_and_the_starting_word_with_them():
    seen = []
    grid = grid_of(OPEN_3, {(2, 2): "I"})
    before = grid.to_dict()

    area_fills(grid, index_of(), ALL_9, solver(seen=seen), count=1)

    handed = seen[0]
    assert ["".join(handed.get_cell(row, col) for col in range(3)) for row in range(3)] == ["ABC", "...", "..I"]
    assert handed.locked_cells == {(0, 0), (0, 1), (0, 2), (2, 2)}
    assert grid.to_dict() == before and grid.locked_cells == set()


def test_a_starting_word_whose_fill_fails_is_dropped_and_the_next_is_tried():
    fills = {word: rows for word, rows in FILLS.items() if word != "JKL"}
    answer = area_fills(grid_of(OPEN_3), index_of(), ALL_9, solver(fills))

    assert [found["word"] for found in answer["alternatives"]] == ["ABC", "ADG", "JMP"]
    assert answer["tried"] == 4


def test_a_fill_that_changed_a_held_letter_is_dropped():
    def fill(grid):
        return grid_of(FILLS["JKL"])  # whatever the grid held

    answer = area_fills(grid_of(OPEN_3, {(2, 2): "I"}), index_of(), ALL_9, fill)

    assert answer["alternatives"] == []
    assert answer["tried"] == 2  # ABC and ADG, the two words row 0 takes with that I


def test_a_fill_that_left_a_cell_of_the_area_empty_is_dropped():
    def fill(grid):
        return grid_of(["ABC", "D.F", "GHI"])

    answer = area_fills(grid_of(OPEN_3), index_of(), ALL_9, fill, tries=1)

    assert (answer["alternatives"], answer["tried"]) == ([], 1)


def test_no_more_alternatives_are_looked_for_than_asked():
    seen = []
    answer = area_fills(grid_of(OPEN_3), index_of(), ALL_9, solver(seen=seen), count=2)

    assert [found["word"] for found in answer["alternatives"]] == ["ABC", "JKL"]
    assert len(seen) == 2


def test_no_more_starting_words_are_tried_than_allowed():
    seen = []
    answer = area_fills(grid_of(OPEN_3), index_of(), ALL_9, solver({}, seen), tries=2)

    assert (answer["alternatives"], answer["tried"], len(seen)) == ([], 2, 2)


def test_a_word_under_the_minimum_score_starts_nothing():
    # JMP's 60 is in the same step of ten as 65, where the ranked order alone does not stop the search.
    answer = area_fills(grid_of(OPEN_3), index_of(), ALL_9, solver(), count=4, min_score=65)

    assert [found["word"] for found in answer["alternatives"]] == ["ABC", "JKL", "ADG"]
    answer = area_fills(grid_of(OPEN_3), index_of(), ALL_9, solver(), min_score=75)
    assert [found["word"] for found in answer["alternatives"]] == ["ABC", "JKL"]
    assert answer["tried"] == 2


def test_two_alternatives_never_share_the_entrys_letters_inside_the_area():
    # ABX fits row 0 like ABC (ABX/DEY/GHZ, with XYZ downwards); in an area that stops before
    # column 2 both would show the same A and B, so the second is not tried.
    words = WORDS + [("ABX", 85), ("DEY", 50), ("GHZ", 50), ("XYZ", 50)]
    fills = dict(FILLS, ABX=["ABX", "DEY", "GHZ"])
    seen = []
    area = [(0, 0), (0, 1), (1, 0), (1, 1)]

    answer = area_fills(grid_of(OPEN_3), index_of(words), area, solver(fills, seen), count=2)

    assert [found["word"] for found in answer["alternatives"]] == ["ABC", "JKL"]
    assert len(seen) == 2 and answer["tried"] == 2


def test_starting_words_are_read_past_the_first_page_of_the_ranked_list():
    # The ranked list is read `tries` words at a time. With two tries the first page is ABC and ABX;
    # ABX is passed over for showing ABC's letters, so JKL has to come from the second page.
    words = WORDS + [("ABX", 85), ("DEY", 50), ("GHZ", 50), ("XYZ", 50)]
    area = [(0, 0), (0, 1), (1, 0), (1, 1)]

    answer = area_fills(grid_of(OPEN_3), index_of(words), area, solver(), count=2, tries=2)

    assert [found["word"] for found in answer["alternatives"]] == ["ABC", "JKL"]
    assert answer["tried"] == 2


def test_a_grid_that_is_already_a_dead_end_gets_no_alternative_and_no_fill_is_run():
    seen = []
    answer = area_fills(grid_of(OPEN_3, {(1, 1): "Z"}), index_of(), ALL_9, solver(seen=seen))

    assert (answer["success"], answer["refuted"], answer["alternatives"], answer["tried"]) == (True, True, [], 0)
    assert seen == []


def test_an_area_in_no_entry_gets_no_alternative():
    answer = area_fills(grid_of(["..#", "###", "#.."]), index_of(), [(0, 0), (0, 1)], solver())

    assert (answer["entry"], answer["alternatives"], answer["tried"]) == (None, [], 0)
    assert answer["cells"] == [[0, 0], [0, 1]]


def test_each_alternative_says_how_long_after_the_start_it_came():
    ticks = iter([12.0, 15.25, 99.0])
    answer = area_fills(grid_of(OPEN_3), index_of(), ALL_9, solver(), count=2, started=10.0, clock=lambda: next(ticks))

    assert [found["seconds"] for found in answer["alternatives"]] == [2.0, 5.25]


def test_each_alternative_is_handed_over_before_the_next_fill_is_run():
    seen, handed = [], []

    answer = area_fills(
        grid_of(OPEN_3),
        index_of(),
        ALL_9,
        solver(seen=seen),
        on_found=lambda found: handed.append((found, len(seen))),
    )

    # The number is the fills run by the time it was handed over: handed over at the end, each would read 3.
    assert [(found["word"], fills_run) for found, fills_run in handed] == [("ABC", 1), ("JKL", 2), ("ADG", 3)]
    assert [found for found, _ in handed] == answer["alternatives"]


def test_a_starting_word_whose_fill_fails_is_not_handed_over():
    handed = []
    without_abc = {word: rows for word, rows in FILLS.items() if word != "ABC"}

    area_fills(grid_of(OPEN_3), index_of(), ALL_9, solver(without_abc), on_found=handed.append)

    assert [found["word"] for found in handed] == ["JKL", "ADG", "JMP"]
