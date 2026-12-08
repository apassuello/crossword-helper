"""
Regression tests for audit Slice 3 (domain + grid JSON contract).

Each test failed on the code before its fix; the row ids are the
``S3-*`` rows of ``docs/dev/audit/ledger.md``.
"""

import json

import numpy as np
import pytest

from cli.src.core.cell_types import grid_to_pattern, is_filled, is_letter, validate_grid_cell
from cli.src.core.conventions import ConventionHelper
from cli.src.core.grid import Grid
from cli.src.core.numbering import GridNumbering
from cli.src.domain.slot_model import SlotModel


def _row(grid, row):
    return [grid.get_cell(row, col) for col in range(grid.size)]


# S3-1 ---------------------------------------------------------------------


def test_place_word_rejects_non_ascii_before_writing_any_cell():
    grid = Grid(3, validate_size=False)
    with pytest.raises(ValueError):
        grid.place_word("ABÉ", 0, 0, "across")
    assert _row(grid, 0) == [".", ".", "."]


# S3-2 ---------------------------------------------------------------------


def test_set_letter_rejects_a_letter_whose_uppercase_is_two_characters():
    grid = Grid(3, validate_size=False)
    with pytest.raises(ValueError):
        grid.set_letter(0, 0, "ß")
    assert grid.get_cell(0, 0) == "."


def test_place_word_does_not_turn_sharp_s_into_two_cells():
    grid = Grid(3, validate_size=False)
    with pytest.raises(ValueError):
        grid.place_word("ß", 0, 0, "across")
    assert _row(grid, 0) == [".", ".", "."]


def test_place_word_still_accepts_lowercase_ascii():
    grid = Grid(3, validate_size=False)
    grid.place_word("cat", 0, 0, "across")
    assert _row(grid, 0) == ["C", "A", "T"]


# S3-3 ---------------------------------------------------------------------


@pytest.mark.parametrize(
    "text, expected",
    [
        ("The King's Speech", "THEKINGSSPEECH"),
        ("Spider-Man's", "SPIDERMANS"),
        ("The Café", "THECAFE"),
        ("Mary-Kate & Ashley", "MARYKATEASHLEY"),
        ("A Star Is Born!", "ASTARISBORN"),
    ],
)
def test_named_rules_keep_letters_only(text, expected):
    normalized, _info = ConventionHelper().normalize(text)
    assert normalized == expected


def test_named_rule_keeps_its_type():
    _normalized, info = ConventionHelper().normalize("Spider-Man's")
    assert info["type"] == "hyphenated"


def test_without_article_alternative_keeps_letters_only():
    helper = ConventionHelper()
    normalized, _info = helper.normalize("The King's Speech")
    forms = [alt["form"] for alt in helper.get_alternatives("The King's Speech", normalized)]
    assert "KINGSSPEECH" in forms


# S3-5 ---------------------------------------------------------------------


def test_clue_positions_include_two_letter_entries():
    grid = Grid(3, validate_size=False)
    grid.set_black_square(0, 2)
    positions = GridNumbering.get_clue_positions(grid)
    first = positions[1]
    assert first["position"] == (0, 0)
    assert first["has_across"] is True
    assert first["across_length"] == 2
    assert first["has_down"] is True
    # Every number auto_number assigns has at least one clue.
    assert all(info["has_across"] or info["has_down"] for info in positions.values())


# S3-6 ---------------------------------------------------------------------


def test_from_blacks_stores_plain_ints():
    model = SlotModel.from_blacks(np.int64(5), np.array([3, 8, 15, 21]))
    data = model.to_dict()
    json.dumps(data)
    assert type(data["size"]) is int
    assert all(type(cell) is int for cell in data["blacks"])
    assert model == SlotModel.from_blacks(5, [3, 8, 15, 21])


@pytest.mark.parametrize("bad", [True, 1.0, "3"])
def test_from_blacks_rejects_a_non_integer_black_index(bad):
    with pytest.raises(ValueError):
        SlotModel.from_blacks(5, [bad])


def test_from_blacks_rejects_a_non_integer_size():
    with pytest.raises(ValueError):
        SlotModel.from_blacks(5.0, [])


# S3-7 ---------------------------------------------------------------------


@pytest.mark.parametrize("cell", ["", "AB", "XYZ"])
def test_is_letter_is_one_letter(cell):
    assert is_letter(cell) is False
    assert is_filled(cell) is False
    assert validate_grid_cell(cell) is False


def test_grid_to_pattern_rejects_an_empty_string():
    with pytest.raises(ValueError):
        grid_to_pattern("")


# S3-8 ---------------------------------------------------------------------


@pytest.mark.parametrize("size", [15.0, True])
def test_from_dict_rejects_a_non_int_size(size):
    with pytest.raises(ValueError, match="integer"):
        Grid.from_dict({"size": size, "grid": [["."] * 15] * 15})


def test_from_dict_rejects_a_non_list_grid():
    with pytest.raises(ValueError, match="list of rows"):
        Grid.from_dict({"size": 3, "grid": 5}, strict_size=False)


# S3-9 ---------------------------------------------------------------------


def test_remove_word_docstring_example():
    grid = Grid(3, validate_size=False)
    grid.place_word("CAT", 0, 0, "across")
    grid.place_word("TOE", 0, 2, "down")
    grid.remove_word(0, 0, 3, "across")
    assert _row(grid, 0) == [".", ".", "T"]
    assert [grid.get_cell(r, 2) for r in range(3)] == ["T", "O", "E"]
