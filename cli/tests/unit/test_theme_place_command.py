"""
Tests for ``crossword theme place`` and ``crossword theme short-entries``.

Both run through ``CliRunner`` on files written in ``tmp_path``. The rule itself (what conflicts, which
black squares) is ``test_theme_place.py``'s subject; here it is what the commands read, print and refuse.
"""

import json

import pytest
from click.testing import CliRunner

from cli.src.cli import cli


@pytest.fixture
def grid_file(tmp_path):
    def write(rows, **keys):
        path = tmp_path / "puzzle.json"
        path.write_text(json.dumps({"size": len(rows), "grid": [list(row) for row in rows], **keys}))
        return str(path)

    return write


def ask(*args):
    result = CliRunner().invoke(cli, ["theme", *args])
    return result.exit_code, json.loads(result.stdout)


def place(path, word, row, col, direction, *more):
    return ask("place", path, "--word", word, "--row", str(row), "--col", str(col), "--direction", direction, *more)


def test_place_prints_the_letters_and_the_black_squares_with_their_mirrors(grid_file):
    code, answer = place(grid_file(["......"] * 6), "cat", 0, 0, "across")
    assert (code, answer) == (
        0,
        {
            "success": True,
            "letters": [[0, 0, "C"], [0, 1, "A"], [0, 2, "T"]],
            "black_squares": [[0, 3], [5, 2]],
        },
    )


def test_place_down_beside_the_edge_and_a_black_square_adds_nothing(grid_file):
    rows = ["....", "....", "....", "#..#"]
    rows[0] = "#..#"
    code, answer = place(grid_file(rows), "CATS", 0, 1, "down")
    assert (code, answer["black_squares"]) == (0, [])
    assert answer["letters"] == [[0, 1, "C"], [1, 1, "A"], [2, 1, "T"], [3, 1, "S"]]


def test_place_of_a_word_already_there_answers_its_missing_black_squares(grid_file):
    """What an entry typed by hand needs: its letters agree, and only the squares at its ends are missing."""
    code, answer = place(grid_file(["CAT...", *["......"] * 5]), "CAT", 0, 0, "across")
    assert (code, answer["black_squares"]) == (0, [[0, 3], [5, 2]])


def test_place_refuses_a_conflict_with_every_reason_and_exit_1(grid_file):
    code, answer = place(grid_file(["CO#...", *["......"] * 5]), "CAT", 0, 0, "across")
    assert code == 1
    assert (answer["success"], answer["code"]) == (False, "PLACEMENT_CONFLICT")
    assert answer["conflicts"] == [
        "Letter conflict at (1, 2): trying to place 'A' but cell already contains 'O'",
        "Cannot place 'T' at (1, 3): cell is black",
    ]


def test_place_reads_a_negative_row_as_out_of_bounds_not_as_an_option(grid_file):
    code, answer = place(grid_file(["....."] * 5), "CAT", -1, 0, "across")
    assert (code, answer["code"]) == (1, "PLACEMENT_CONFLICT")
    assert answer["conflicts"][0] == "Position (0, 1) out of bounds"


@pytest.mark.parametrize("word", ["", "C4T", "CAFÉ", "A CAT"])
def test_place_refuses_a_word_that_is_not_letters_a_to_z(grid_file, word):
    code, answer = place(grid_file(["....."] * 5), word, 0, 0, "across")
    assert (code, answer["code"]) == (1, "INVALID_WORD")


def test_place_refuses_a_malformed_grid(tmp_path):
    path = tmp_path / "puzzle.json"
    path.write_text(json.dumps({"size": 5, "grid": [["."] * 4] * 5}))
    code, answer = place(str(path), "CAT", 0, 0, "across")
    assert (code, answer["code"]) == (1, "INVALID_GRID")


def test_place_changes_no_file(grid_file):
    path = grid_file(["....."] * 5)
    before = open(path).read()
    place(path, "CAT", 0, 0, "across", "--json-output")
    assert open(path).read() == before


# EASTERN across at (6, 4) on an empty 15x15 leaves (7, 3) and (7, 11) between black squares (#111).
EASTERN = [list("." * 15) for _ in range(15)]
for _r, _c in [(6, 3), (6, 11), (8, 11), (8, 3)]:
    EASTERN[_r][_c] = "#"


def test_short_entries_names_the_empty_entries_beside_the_squares(grid_file):
    code, answer = ask("short-entries", grid_file(EASTERN), "--squares", "[[6, 3], [6, 11], [8, 11], [8, 3]]")
    assert (code, answer) == (0, {"success": True, "short_entries": [[[7, 3]], [[7, 11]]]})


def test_short_entries_ignores_a_square_that_is_not_black_or_not_in_the_grid(grid_file):
    code, answer = ask("short-entries", grid_file(EASTERN), "--squares", "[[14, 14], [99, 0], [-1, 0]]")
    assert (code, answer["short_entries"]) == (0, [])


@pytest.mark.parametrize("squares", ["", "[]", "[[1]]", '[["a", 1]]', "{}"])
def test_short_entries_refuses_squares_it_cannot_read(grid_file, squares):
    code, answer = ask("short-entries", grid_file(EASTERN), "--squares", squares)
    assert (code, answer["code"]) == (1, "INVALID_SQUARE")
    assert "--squares" in answer["error"]


# --mirror-ends: a black square that stands at an end of the word already asks for its mirror too.


def fifteen(word, row, col, direction, black=(), letters=None, written=True):
    """An empty 15x15 with the word on it (unless ``written`` is False), black squares and single letters."""
    rows = [list("." * 15) for _ in range(15)]
    if written:
        for i, letter in enumerate(word):
            rows[row + i * (direction == "down")][col + i * (direction == "across")] = letter
    for r, c in black:
        rows[r][c] = "#"
    for (r, c), letter in (letters or {}).items():
        rows[r][c] = letter
    return rows


def mirrored(path, word, row, col, direction):
    args = ["theme", "place", path, "--word", word, "--row", str(row), "--col", str(col)]
    result = CliRunner().invoke(cli, [*args, "--direction", direction, "--mirror-ends"])
    assert result.exit_code in (0, 1), result.output
    return result.exit_code, json.loads(result.stdout)


HOUSE = ("HOUSE", 0, 0, "across")
BETWEEN = ("HOUSE", 1, 1, "across")
BETWEEN_ENDS = [(1, 0), (1, 6)]
MIDDLE = ("HOUSE", 7, 5, "across")

# (the word, what else is on the grid, black squares with --mirror-ends, black squares without it)
ACCEPTED = {
    "the mirror of the black square after the word": (HOUSE, {"black": [(0, 5)]}, [[14, 9]], []),
    "the mirrors of the black squares at both ends": (BETWEEN, {"black": BETWEEN_ENDS}, [[13, 8], [13, 14]], []),
    "a word going down from the edge": (("HOUSE", 0, 0, "down"), {"black": [(5, 0)]}, [[9, 14]], []),
    "a word going down between black squares": (
        ("COMET", 2, 3, "down"),
        {"black": [(1, 3), (7, 3)]},
        [[7, 11], [13, 11]],
        [],
    ),
    "a word not written yet": (HOUSE, {"black": [(0, 5)], "written": False}, [[14, 9]], []),
    "one mirror black already, the other not": (
        BETWEEN,
        {"black": [*BETWEEN_ENDS, (13, 14)]},
        [[13, 8]],
        [],
    ),
    "both mirrors black already": (HOUSE, {"black": [(0, 5), (14, 9)]}, [], []),
    "an end at the right edge": (("HOUSE", 0, 10, "across"), {"black": [(0, 9)]}, [[14, 5]], []),
    "a word from edge to edge": (("CROSSWORDPUZZLE", 3, 0, "across"), {}, [], []),
    "ends that are each other's mirror": (MIDDLE, {"black": [(7, 4), (7, 10)]}, [], []),
    "a black end whose mirror is the open end, added once": (MIDDLE, {"black": [(7, 4)]}, [[7, 10]], [[7, 10]]),
    "an end that is its own mirror": (("HOUSE", 7, 2, "across"), {"black": [(7, 1), (7, 7)]}, [[7, 13]], []),
    "an open end after the word and a black end before it": (
        BETWEEN,
        {"black": [(1, 0)]},
        [[1, 6], [13, 8], [13, 14]],
        [[1, 6], [13, 8]],
    ),
    "an open end before the word and a black end after it": (
        BETWEEN,
        {"black": [(1, 6)]},
        [[1, 0], [13, 8], [13, 14]],
        [[1, 0], [13, 14]],
    ),
}


def _holds(at, mirror):
    return f"Boundary black square at {at} requires a symmetric black square at {mirror}, but that cell contains 'A'"


INSIDE_THE_WORD = (
    "Boundary black square at (8, 5) requires a symmetric black square at (8, 11), "
    "which is occupied by this word — placement would break grid symmetry"
)

# (the word, what else is on the grid, the reasons with --mirror-ends, black squares without it)
REFUSED = {
    "a letter on the mirror of the end after the word": (
        BETWEEN,
        {"black": BETWEEN_ENDS, "letters": {(13, 8): "A"}},
        [_holds("(2, 7)", "(14, 9)")],
        [],
    ),
    "a letter on the mirror of the end before the word": (
        BETWEEN,
        {"black": BETWEEN_ENDS, "letters": {(13, 14): "A"}},
        [_holds("(2, 1)", "(14, 15)")],
        [],
    ),
    "a letter on both mirrors": (
        BETWEEN,
        {"black": BETWEEN_ENDS, "letters": {(13, 8): "A", (13, 14): "A"}},
        [_holds("(2, 1)", "(14, 15)"), _holds("(2, 7)", "(14, 9)")],
        [],
    ),
    "a letter on the mirror of a word at the edge": (
        HOUSE,
        {"black": [(0, 5)], "letters": {(14, 9): "A"}},
        [_holds("(1, 6)", "(15, 10)")],
        [],
    ),
    "a letter on the mirror of a word going down": (
        ("HOUSE", 0, 0, "down"),
        {"black": [(5, 0)], "letters": {(9, 14): "A"}},
        [_holds("(6, 1)", "(10, 15)")],
        [],
    ),
    "a letter on the mirror of the black end, the other end open": (
        BETWEEN,
        {"black": [(1, 0)], "letters": {(13, 14): "A"}},
        [_holds("(2, 1)", "(14, 15)")],
        [[1, 6], [13, 8]],
    ),
    "a mirror inside the word itself": (
        ("CROSSWORD", 7, 5, "across"),
        {"black": [(7, 4), (7, 14)]},
        [INSIDE_THE_WORD],
        [],
    ),
    "a mirror that would leave another letter in an entry of one square": (
        ("HOUSE", 0, 8, "across"),
        {"black": [(0, 7), (0, 13)], "letters": {(14, 0): "A"}},
        ["Black square at (15, 2) would leave a 1-letter entry at (15, 1)-(15, 1)"],
        [],
    ),
    "a mirror that would leave the word's own letter in an entry of two squares": (
        ("RESTLESS", 6, 4, "across"),
        {"black": [(6, 3), (6, 12), (5, 11)]},
        ["Black square at (9, 12) would leave a 2-letter entry at (7, 12)-(8, 12)"],
        [],
    ),
}


@pytest.mark.parametrize("word, on_grid, black_squares, _without", ACCEPTED.values(), ids=ACCEPTED.keys())
def test_mirror_ends_answers_the_mirrors_the_black_ends_miss(grid_file, word, on_grid, black_squares, _without):
    code, answer = mirrored(grid_file(fifteen(*word, **on_grid)), *word)
    assert (code, answer["success"]) == (0, True), answer
    assert sorted(answer["black_squares"]) == black_squares


@pytest.mark.parametrize("word, on_grid, _with, black_squares", ACCEPTED.values(), ids=ACCEPTED.keys())
def test_without_mirror_ends_a_black_end_asks_for_nothing(grid_file, word, on_grid, _with, black_squares):
    code, answer = place(grid_file(fifteen(*word, **on_grid)), *word)
    assert (code, answer["success"]) == (0, True), answer
    assert sorted(answer["black_squares"]) == black_squares


@pytest.mark.parametrize("word, on_grid, conflicts, _without", REFUSED.values(), ids=REFUSED.keys())
def test_mirror_ends_refuses_and_answers_no_black_square(grid_file, word, on_grid, conflicts, _without):
    code, answer = mirrored(grid_file(fifteen(*word, **on_grid)), *word)
    assert (code, answer["success"], answer.get("code")) == (1, False, "PLACEMENT_CONFLICT"), answer
    assert sorted(answer["conflicts"]) == conflicts
    assert "black_squares" not in answer


@pytest.mark.parametrize("word, on_grid, _with, black_squares", REFUSED.values(), ids=REFUSED.keys())
def test_without_mirror_ends_no_word_is_refused_for_a_mirror(grid_file, word, on_grid, _with, black_squares):
    code, answer = place(grid_file(fifteen(*word, **on_grid)), *word)
    assert (code, answer["success"]) == (0, True), answer
    assert sorted(answer["black_squares"]) == black_squares
