"""
Tests for ``cli/src/core/profile.py`` (milestone-1 spec, section 5, Decisions 15 and 16).

Decision 15 is the table of limits per size; Decision 16 is the three lines a count over a limit
produces. The three lines are written out here exactly as the spec words them. A line appears when a
count is above the number and not at it; a size with no set, and a limit that is "none", give no line.
"""

import dataclasses

import pytest

from cli.src.core.profile import SizeLimits, limit_lines, limits_for

# --- Decision 15: the sets ---------------------------------------------------


@pytest.mark.parametrize(
    "size, word_ceiling, black_limit, three_letter_words",
    [
        (11, None, 20, None),
        (15, 78, 38, 20),
        (21, 140, 74, None),
    ],
)
def test_limits_for_returns_the_table_row(size, word_ceiling, black_limit, three_letter_words):
    limits = limits_for(size)
    assert limits == SizeLimits(
        word_ceiling=word_ceiling,
        black_limit=black_limit,
        three_letter_words=three_letter_words,
    )
    # Each cell by name, so a "none" is shown to be None and not a zero or a missing field.
    assert limits.word_ceiling == word_ceiling
    assert limits.black_limit == black_limit
    assert limits.three_letter_words == three_letter_words


@pytest.mark.parametrize("size", [13, 25])
def test_limits_for_a_size_with_no_set_is_none(size):
    assert limits_for(size) is None


def test_size_limits_is_frozen():
    limits = limits_for(15)
    with pytest.raises(dataclasses.FrozenInstanceError):
        limits.black_limit = 99


# --- Decision 16: the lines, each at the number and one above it -------------


def test_black_squares_line_is_exact_one_above_the_limit():
    assert limit_lines(15, 70, 39, 10) == ["39 black squares: the usual maximum for 15x15 is 38."]


def test_black_squares_no_line_at_the_limit():
    assert limit_lines(15, 70, 38, 10) == []


def test_words_line_is_exact_one_above_the_ceiling():
    assert limit_lines(15, 79, 30, 10) == ["79 words: the usual maximum for 15x15 is 78."]


def test_words_no_line_at_the_ceiling():
    assert limit_lines(15, 78, 30, 10) == []


def test_three_letter_line_is_exact_one_above_the_limit():
    assert limit_lines(15, 70, 30, 21) == ["21 three-letter words: more than 20 is a lot for 15x15."]


def test_three_letter_no_line_at_the_limit():
    assert limit_lines(15, 70, 30, 20) == []


def test_words_at_21x21_one_above_and_at_the_ceiling():
    assert limit_lines(21, 141, 60, 30) == ["141 words: the usual maximum for 21x21 is 140."]
    assert limit_lines(21, 140, 60, 30) == []


def test_black_squares_at_21x21_one_above_and_at_the_limit():
    assert limit_lines(21, 100, 75, 30) == ["75 black squares: the usual maximum for 21x21 is 74."]
    assert limit_lines(21, 100, 74, 30) == []


def test_black_squares_at_11x11_one_above_and_at_the_limit():
    assert limit_lines(11, 40, 21, 5) == ["21 black squares: the usual maximum for 11x11 is 20."]
    assert limit_lines(11, 40, 20, 5) == []


def test_11x11_has_no_word_ceiling_so_500_words_give_no_words_line():
    assert limit_lines(11, 500, 10, 5) == []


def test_11x11_has_no_three_letter_limit():
    assert limit_lines(11, 40, 10, 500) == []


def test_21x21_has_no_three_letter_limit_so_100_give_no_line():
    assert limit_lines(21, 100, 60, 100) == []


@pytest.mark.parametrize("size", [13, 25])
def test_a_size_with_no_set_gives_no_line_whatever_the_counts(size):
    assert limit_lines(size, 10**6, 10**6, 10**6) == []


def test_all_three_over_at_15x15_in_the_order_words_black_squares_three_letter():
    assert limit_lines(15, 80, 40, 25) == [
        "80 words: the usual maximum for 15x15 is 78.",
        "40 black squares: the usual maximum for 15x15 is 38.",
        "25 three-letter words: more than 20 is a lot for 15x15.",
    ]


def test_two_over_keep_the_same_relative_order():
    assert limit_lines(15, 80, 30, 25) == [
        "80 words: the usual maximum for 15x15 is 78.",
        "25 three-letter words: more than 20 is a lot for 15x15.",
    ]


def test_zero_counts_give_no_line():
    assert limit_lines(15, 0, 0, 0) == []
