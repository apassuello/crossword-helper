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
