"""
Tests for ``crossword theme partner``: the word asked about, where its partner place is, which entries of the
theme set are listed there, and what the command refuses.

Rows and columns are counted from 0.
"""

import json

import pytest
from click.testing import CliRunner

from cli.src.cli import cli

SET = ["STARLIGHT", "MOONBEAMS", "COMET", "ORBIT"]


def draw(size=15, black=(), words=()):
    """A grid in text cells with these black squares, and each (text, row, col, direction) written in."""
    rows = [["."] * size for _ in range(size)]
    for row, col in black:
        rows[row][col] = "#"
    for text, row, col, direction in words:
        for i, letter in enumerate(text):
            rows[row + (i if direction == "down" else 0)][col + (i if direction == "across" else 0)] = letter
    return rows


def starlight(black=((3, 9), (11, 5)), more=()):
    """The page's first example: STARLIGHT at (3, 0) across, with whatever ``more`` writes."""
    return draw(black=black, words=[("STARLIGHT", 3, 0, "across"), *more])


def comet(more=()):
    """COMET at (2, 0) across, closed by a black square, with the mirror square black too."""
    return draw(black=[(2, 5), (12, 9)], words=[("COMET", 2, 0, "across"), *more])


@pytest.fixture
def grid_file(tmp_path):
    def write(rows, entries=None):
        document = {"size": len(rows), "grid": rows}
        if entries is not None:
            document["theme"] = {"entries": [e if isinstance(e, dict) else {"text": e} for e in entries]}
        path = tmp_path / "puzzle.json"
        path.write_text(json.dumps(document))
        return str(path)

    return write


def partner(path, row, col, direction="across"):
    args = ["theme", "partner", path, "--row", str(row), "--col", str(col), "--direction", direction]
    result = CliRunner().invoke(cli, args)
    assert result.exit_code in (0, 1), result.output
    return result.exit_code, json.loads(result.stdout)


def listed(answer):
    return [entry["word"] for entry in answer["entries"]]


FACING_STARLIGHT = {"row": 11, "col": 6, "direction": "across", "length": 9}
FACING_COMET = {"row": 12, "col": 10, "direction": "across", "length": 5}


def test_answers_the_word_the_facing_place_and_the_entries_that_fit(grid_file):
    assert partner(grid_file(starlight(), SET), 3, 0) == (
        0,
        {
            "success": True,
            "word": "STARLIGHT",
            "place": FACING_STARLIGHT,
            "entries": [{"word": "MOONBEAMS", "black_squares": []}],
        },
    )


def test_an_entry_already_in_the_facing_place_is_not_listed(grid_file):
    rows = starlight(more=[("MOONBEAMS", 11, 6, "across")])
    code, answer = partner(grid_file(rows, SET), 3, 0)
    assert (code, answer["place"], answer["entries"]) == (0, FACING_STARLIGHT, [])


def test_an_entry_on_the_grid_somewhere_else_is_not_listed(grid_file):
    rows = draw(
        black=[(2, 5), (12, 9), (3, 0), (9, 0)],
        words=[("COMET", 2, 0, "across"), ("ORBIT", 4, 0, "down")],
    )
    code, answer = partner(grid_file(rows, ["COMET", "ORBIT", "VENUS"]), 2, 0)
    assert (code, listed(answer)) == (0, ["VENUS"])


def test_a_letter_that_disagrees_leaves_the_entry_out(grid_file):
    rows = starlight()
    rows[11][8] = "X"
    code, answer = partner(grid_file(rows, SET), 3, 0)
    assert (code, answer["place"], answer["entries"]) == (0, FACING_STARLIGHT, [])


def test_a_letter_that_agrees_keeps_the_entry_listed(grid_file):
    rows = starlight()
    rows[11][6] = "M"
    code, answer = partner(grid_file(rows, SET), 3, 0)
    assert (code, listed(answer)) == (0, ["MOONBEAMS"])


def test_an_entry_that_would_run_on_into_a_letter_is_left_out(grid_file):
    rows = starlight(black=[(3, 9)])
    rows[11][5] = "A"
    code, answer = partner(grid_file(rows, SET), 3, 0)
    assert (code, answer["place"], answer["entries"]) == (0, FACING_STARLIGHT, [])


def test_an_entry_whose_black_square_would_strand_a_letter_is_left_out(grid_file):
    rows = draw(black=[(3, 1), (3, 7), (11, 5)], words=[("COMET", 3, 2, "across")])
    rows[11][6] = "A"
    code, answer = partner(grid_file(rows, ["COMET", "ORBIT"]), 3, 2)
    assert (code, answer["entries"]) == (0, [])


def test_a_black_square_inside_the_place_lists_nothing_and_still_gives_the_place(grid_file):
    rows = starlight(black=[(3, 9), (11, 5), (11, 9)])
    code, answer = partner(grid_file(rows, SET), 3, 0)
    assert (code, answer["place"], answer["entries"]) == (0, FACING_STARLIGHT, [])


def test_an_entry_that_needs_a_black_square_is_listed_with_it(grid_file):
    code, answer = partner(grid_file(starlight(black=[(3, 9)]), SET), 3, 0)
    assert (code, answer["entries"]) == (0, [{"word": "MOONBEAMS", "black_squares": [[11, 5]]}])


def test_an_entry_that_needs_two_black_squares_is_listed_with_both(grid_file):
    rows = draw(black=[(3, 1), (3, 7)], words=[("COMET", 3, 2, "across")])
    code, answer = partner(grid_file(rows, ["COMET", "ORBIT"]), 3, 2)
    assert (code, answer["place"]) == (0, {"row": 11, "col": 8, "direction": "across", "length": 5})
    assert answer["entries"] == [{"word": "ORBIT", "black_squares": [[11, 7], [11, 13]]}]


def test_three_letters_are_a_word(grid_file):
    rows = draw(black=[(0, 3), (14, 11)], words=[("CAT", 0, 0, "across")])
    code, answer = partner(grid_file(rows, ["CAT", "DOG"]), 0, 0)
    assert (code, answer["word"], answer["place"]) == (0, "CAT", {"row": 14, "col": 12, "direction": "across", "length": 3})
    assert answer["entries"] == [{"word": "DOG", "black_squares": []}]


def test_a_word_of_the_whole_middle_row_has_no_partner_place(grid_file):
    rows = draw(words=[("ACKNOWLEDGEMENT", 7, 0, "across")])
    path = grid_file(rows, ["ACKNOWLEDGEMENT", "CHARACTERISTICS"])
    assert partner(path, 7, 0) == (0, {"success": True, "word": "ACKNOWLEDGEMENT", "place": None, "entries": []})


@pytest.mark.parametrize(
    "black, row, col, direction",
    [
        ([(7, 4), (7, 10)], 7, 5, "across"),
        ([(4, 7), (10, 7)], 5, 7, "down"),
    ],
)
def test_a_word_centred_on_the_grid_has_no_partner_place(grid_file, black, row, col, direction):
    rows = draw(black=black, words=[("COMET", row, col, direction)])
    code, answer = partner(grid_file(rows, ["COMET", "ORBIT"]), row, col, direction)
    assert (code, answer["word"], answer["place"], answer["entries"]) == (0, "COMET", None, [])


def test_an_off_centre_word_of_the_middle_row_faces_the_other_end_of_it(grid_file):
    rows = draw(black=[(7, 5)], words=[("COMET", 7, 0, "across")])
    code, answer = partner(grid_file(rows, ["COMET", "ORBIT"]), 7, 0)
    assert (code, answer["place"]) == (0, {"row": 7, "col": 10, "direction": "across", "length": 5})
    assert answer["entries"] == [{"word": "ORBIT", "black_squares": [[7, 9]]}]


def test_a_word_running_down_faces_a_place_running_down(grid_file):
    rows = draw(black=[(5, 2), (9, 12)], words=[("COMET", 0, 2, "down")])
    assert partner(grid_file(rows, ["COMET", "ORBIT"]), 0, 2, "down") == (
        0,
        {
            "success": True,
            "word": "COMET",
            "place": {"row": 10, "col": 12, "direction": "down", "length": 5},
            "entries": [{"word": "ORBIT", "black_squares": []}],
        },
    )


def test_an_even_grid_turns_about_the_point_between_its_middle_squares(grid_file):
    rows = draw(size=8, black=[(3, 1), (3, 6), (4, 1), (4, 6)], words=[("MOON", 3, 2, "across")])
    assert partner(grid_file(rows, ["MOON", "LAKE"]), 3, 2) == (
        0,
        {
            "success": True,
            "word": "MOON",
            "place": {"row": 4, "col": 2, "direction": "across", "length": 4},
            "entries": [{"word": "LAKE", "black_squares": []}],
        },
    )


def test_every_fitting_entry_of_the_length_is_listed(grid_file):
    code, answer = partner(grid_file(comet(), ["COMET", "ORBIT", "VENUS"]), 2, 0)
    assert (code, answer["word"], answer["place"]) == (0, "COMET", FACING_COMET)
    assert answer["entries"] == [{"word": "ORBIT", "black_squares": []}, {"word": "VENUS", "black_squares": []}]


def test_entries_keep_the_order_of_the_set(grid_file):
    code, answer = partner(grid_file(comet(), ["VENUS", "COMET", "ORBIT"]), 2, 0)
    assert (code, listed(answer)) == (0, ["VENUS", "ORBIT"])


def test_a_word_that_is_not_in_the_set_has_its_partners_listed(grid_file):
    code, answer = partner(grid_file(comet(), ["ORBIT", "VENUS"]), 2, 0)
    assert (code, answer["word"], listed(answer)) == (0, "COMET", ["ORBIT", "VENUS"])


@pytest.mark.parametrize("entries", [None, []])
def test_without_a_set_the_place_is_given_and_nothing_is_listed(grid_file, entries):
    code, answer = partner(grid_file(comet(), entries), 2, 0)
    assert (code, answer["success"], answer["place"], answer["entries"]) == (0, True, FACING_COMET, [])


def test_the_entry_marked_centre_is_not_listed(grid_file):
    entries = ["STARLIGHT", {"text": "MOONBEAMS", "centre": True}]
    code, answer = partner(grid_file(starlight(), entries), 3, 0)
    assert (code, answer["place"], answer["entries"]) == (0, FACING_STARLIGHT, [])


def test_an_entry_set_aside_is_not_listed(grid_file):
    entries = [{"text": "ORBIT", "aside": True}, "VENUS"]
    code, answer = partner(grid_file(comet(), entries), 2, 0)
    assert (code, listed(answer)) == (0, ["VENUS"])


def test_a_repeated_entry_is_listed_once(grid_file):
    code, answer = partner(grid_file(comet(), ["VENUS", "ORBIT", "VENUS"]), 2, 0)
    assert (code, listed(answer)) == (0, ["VENUS", "ORBIT"])


def test_entries_too_short_too_long_or_of_another_length_are_not_listed(grid_file):
    entries = ["OX", "ABCDEFGHIJKLMNOP", "MOON", "PLANET", "VENUS"]
    code, answer = partner(grid_file(comet(), entries), 2, 0)
    assert (code, listed(answer)) == (0, ["VENUS"])


def test_an_entry_of_another_length_is_not_listed_even_where_theme_place_accepts_it(grid_file):
    rows = draw(black=[(3, 3), (3, 9)], words=[("HOUSE", 3, 4, "across")])
    path = grid_file(rows, ["HOUSE", "LANTERN", "COMET"])
    args = ["theme", "place", path, "--word", "LANTERN", "--row", "11", "--col", "6", "--direction", "across"]
    placed = CliRunner().invoke(cli, args)
    assert (placed.exit_code, json.loads(placed.stdout)["success"]) == (0, True), placed.output

    code, answer = partner(path, 3, 4)
    assert (code, answer["place"]) == (0, {"row": 11, "col": 6, "direction": "across", "length": 5})
    assert listed(answer) == ["COMET"]


NOT_A_WHOLE_WORD = {
    "a square in its middle": (3, 4, "across"),
    "its second square": (3, 1, "across"),
    "a black square": (3, 9, "across"),
    "an empty square": (0, 0, "across"),
    "the other direction, one letter": (3, 0, "down"),
    "two letters": (6, 0, "across"),
    "letters then an empty square": (8, 0, "across"),
    "letters after an empty square": (10, 1, "across"),
    "a row before the grid": (-12, 0, "across"),
    "a column before the grid": (3, -15, "across"),
    "a row after the grid": (15, 0, "across"),
}


@pytest.mark.parametrize("asked", NOT_A_WHOLE_WORD.values(), ids=NOT_A_WHOLE_WORD.keys())
def test_no_whole_word_at_the_place_is_no_word(grid_file, asked):
    rows = starlight(
        black=[(3, 9), (11, 5), (6, 2)],
        more=[("AB", 6, 0, "across"), ("CAT", 8, 0, "across"), ("CAT", 10, 1, "across")],
    )
    code, answer = partner(grid_file(rows, SET), *asked)
    assert (code, answer["success"], answer["code"]) == (1, False, "NO_WORD")
    assert isinstance(answer["error"], str) and answer["error"]


def test_a_file_that_does_not_exist_is_an_invalid_grid(tmp_path):
    code, answer = partner(str(tmp_path / "missing.json"), 0, 0)
    assert (code, answer["success"], answer["code"]) == (1, False, "INVALID_GRID")


@pytest.mark.parametrize("text", ["not json", "[]", json.dumps({"size": 5, "grid": [["."] * 4] * 5})])
def test_a_file_that_cannot_be_read_is_an_invalid_grid(tmp_path, text):
    path = tmp_path / "puzzle.json"
    path.write_text(text)
    code, answer = partner(str(path), 0, 0)
    assert (code, answer["success"], answer["code"]) == (1, False, "INVALID_GRID")


@pytest.mark.parametrize(
    "entries",
    [
        [{"text": "MOONBEAMS", "centre": "yes"}],
        [{"text": "COMET", "centre": True}, {"text": "ORBIT", "centre": True}],
    ],
)
def test_a_set_the_report_refuses_is_an_invalid_theme(grid_file, entries):
    code, answer = partner(grid_file(starlight(), entries), 3, 0)
    assert (code, answer["success"], answer["code"]) == (1, False, "INVALID_THEME")


def test_changes_no_file(grid_file):
    path = grid_file(starlight(black=[(3, 9)]), SET)
    with open(path, "rb") as f:
        before = f.read()
    code, _ = partner(path, 3, 0)
    with open(path, "rb") as f:
        assert (code, f.read()) == (0, before)
