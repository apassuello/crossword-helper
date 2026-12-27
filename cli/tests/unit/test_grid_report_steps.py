"""
Tests for the theme words that ``next`` reads and for ``steps``, both of ``crossword grid-report --state``
(``docs/superpowers/plans/2026-12-26-procedure-visible.md``, "What must be true in slice 1", items 2 and 4 to 7).
"""

import pytest

from cli.tests.unit.test_grid_report_next import (
    FINISHED,
    NO_FILL,
    OPEN,
    SCORED,
    SIX,
    aside,
    blank_but,
    framed,
    line,
    off_grid,
    on_grid,
    statuses,
    theme,
)
from cli.tests.unit.test_grid_report_state import BLANK_15, full_of, state_of

TITLES = {
    "theme": "Enter the theme",
    "place": "Place the theme entries that must go in",
    "squares": "Place the black squares",
    "fill": "Fill the grid",
    "review": "Review the full grid",
}
PLACE_WITH_NO_MARK = "Place the theme"

# The 3x3 block finished, in a 7x7 that is black everywhere else: the pattern is in and nothing is open.
DONE = framed(7, *FINISHED)
# One square open, in the block CAT, ORE, WE: CAT, ORE, COW and ARE are finished.
ONE_OPEN = framed(5, "CAT", "ORE", "WE.")
NINE = "Snowstorm"
FIFTEEN = "Once in a blue moon"
# A marked entry that cannot go on a 15x15 beside "Second wind" and "Silver moon", and what the report calls it.
CANNOT_GO_IN = {
    "too long": ("It's a Wonderful Life", "too_long"),
    "too short": ("Hi", "too_short"),
    "a repeat": ("SECONDWIND", "duplicate"),
}


def must(text):
    return {"text": text, "must": True}


def not_must(text):
    return {"text": text, "must": False}


def pool_of(on, total):
    return {"on_grid": on, "total": total}


def steps(current, progress, following, pool=None):
    """The whole of ``steps``. A set with a mark is one with a ``pool``, and only its place title differs."""

    def titled(step):
        title = PLACE_WITH_NO_MARK if step == "place" and pool is None else TITLES[step]
        return {"step": step, "title": title}

    return {
        "current": {**titled(current), "progress": progress},
        "following": titled(following) if following else None,
        "pool": pool,
    }


def black_in(size, count):
    """A blank grid with ``count`` black squares (even), placed in pairs half a turn apart."""
    rows = [["."] * size for _ in range(size)]
    for row in range(count // 2):
        rows[row][4] = rows[size - 1 - row][size - 5] = "#"
    return ["".join(row) for row in rows]


class TestTheLineReadsTheRequiredWordsOnly:
    def test_a_partner_is_asked_for_a_required_word_and_long_is_judged_among_them(self, tmp_path):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=theme(must("Hail"), "Silver moon"))
        assert statuses(tmp_path) == ["orphan", "orphan"]
        assert found["next"] == line("partner", "Next: a partner for HAIL, 4 letters.")

    def test_a_pool_orphan_does_not_hold_the_line_at_partner(self, tmp_path):
        entries = theme(must("Second wind"), must("Silver moon"), "Sunshine")
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=entries)
        assert statuses(tmp_path) == ["paired", "paired", "orphan"]
        assert found["next"] == line("place", "Next: place the theme. 0 of 2 on the grid.")

    def test_a_required_word_with_its_partner_in_the_pool_needs_none(self, tmp_path):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=theme(must("Second wind"), "Silver moon"))
        assert statuses(tmp_path) == ["paired", "paired"]
        assert found["next"] == line("place", "Next: place the theme. 0 of 1 on the grid.")

    def test_a_pool_word_off_the_grid_does_not_hold_the_line_at_place(self, tmp_path):
        rows = blank_but(15, 0, "SECONDWIND#")
        found = state_of(tmp_path, rows=rows, words=NO_FILL, theme=theme(must("Second wind"), "Silver moon"))
        assert (on_grid(found), off_grid(found)) == (["Second wind"], ["Silver moon"])
        assert found["next"] == line("squares", "Next: black squares. 1 in, 38 is the usual maximum.")

    def test_a_pool_word_off_the_grid_does_not_hold_the_line_at_words(self, tmp_path):
        found = state_of(tmp_path, rows=DONE, words=SIX, theme=theme(must("Cat"), "Hail", "Fog"))
        assert off_grid(found) == ["Hail", "Fog"]
        assert found["next"] == line("review", "Next: review the full grid.")

    def test_words_names_the_required_words_alone_in_the_sets_order(self, tmp_path):
        entries = theme("Moon", must("Hail"), "Fog", must("Snow"))
        found = state_of(tmp_path, rows=DONE, words=SIX, theme=entries)
        assert found["next"] == line("words", "Next: 2 theme words still to place: HAIL, SNOW.")

    def test_the_middle_one_is_judged_among_the_required_words(self, tmp_path):
        entries = theme(must(FIFTEEN), must("Silver moon"), must("Nightshade"), NINE)
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=entries)
        assert statuses(tmp_path) == ["orphan", "paired", "paired", "orphan"]
        assert found["next"] == line("place", "Next: place the theme. 0 of 3 on the grid.")

    def test_long_pool_words_do_not_make_a_lone_required_word_the_middle_one(self, tmp_path):
        entries = theme(must(NINE), "Silver moon", "Nightshade")
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=entries)
        assert statuses(tmp_path) == ["orphan", "paired", "paired"]
        assert found["next"] == line("partner", "Next: a partner for SNOWSTORM, 9 letters.")


class TestWhichWordsAreRequired:
    def test_a_marked_entry_that_is_set_aside_is_no_mark(self, tmp_path):
        entries = theme({"text": "Silver moon", "aside": True, "must": True}, "Hail", "Fog")
        found = state_of(tmp_path, rows=DONE, words=SIX, theme=entries)
        assert found["next"] == line("words", "Next: 2 theme words still to place: HAIL, FOG.")
        assert found["steps"] == steps("place", "0 of 2 on the grid", "review")

    def test_a_mark_that_is_false_is_no_mark(self, tmp_path):
        found = state_of(tmp_path, rows=DONE, words=SIX, theme=theme(not_must("Hail"), not_must("Fog")))
        assert found["next"] == line("words", "Next: 2 theme words still to place: HAIL, FOG.")
        assert found["steps"] == steps("place", "0 of 2 on the grid", "review")

    def test_beside_a_marked_word_an_entry_marked_false_is_in_the_pool(self, tmp_path):
        found = state_of(tmp_path, rows=DONE, words=SIX, theme=theme(must("Hail"), not_must("Fog")))
        assert found["next"] == line("words", "Next: 1 theme word still to place: HAIL.")
        assert found["steps"] == steps("place", "0 of 1 on the grid", "review", pool_of(0, 1))

    @pytest.mark.parametrize("mark, status", CANNOT_GO_IN.values(), ids=CANNOT_GO_IN.keys())
    def test_a_mark_on_an_entry_that_cannot_go_in_is_no_mark(self, tmp_path, mark, status):
        entries = theme("Second wind", "Silver moon", must(mark))
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=entries)
        assert statuses(tmp_path) == ["paired", "paired", status]
        assert found["next"] == line("place", "Next: place the theme. 0 of 2 on the grid.")
        assert found["steps"] == steps("place", "0 of 2 on the grid", "squares")

    @pytest.mark.parametrize("mark, status", CANNOT_GO_IN.values(), ids=CANNOT_GO_IN.keys())
    def test_beside_it_a_mark_on_a_theme_word_counts(self, tmp_path, mark, status):
        entries = theme(must("Second wind"), "Silver moon", must(mark))
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=entries)
        assert statuses(tmp_path) == ["paired", "paired", status]
        assert found["next"] == line("place", "Next: place the theme. 0 of 1 on the grid.")
        assert found["steps"] == steps("place", "0 of 1 on the grid", "squares", pool_of(0, 1))


class TestThePool:
    def test_it_counts_the_theme_words_that_are_not_marked_and_those_of_them_on_the_grid(self, tmp_path):
        entries = theme(must("Cat"), "Cow", "Hail", aside("Ore"), "C.O.W.", "Hi", "It's a Wonderful Life")
        found = state_of(tmp_path, rows=DONE, words=SIX, theme=entries)
        assert statuses(tmp_path) == ["paired", "paired", "orphan", "aside", "duplicate", "too_short", "too_long"]
        assert found["steps"] == steps("review", None, None, pool_of(1, 2))

    def test_a_pool_word_that_stands_twice_is_counted_once(self, tmp_path):
        rows = framed(5, "SEA", "EAR", "ARE")
        found = state_of(tmp_path, rows=rows, words=[("EAR", 50), ("ARE", 50)], theme=theme(must("Sea"), "Ear"))
        assert found["steps"] == steps("review", None, None, pool_of(1, 1))

    def test_with_every_theme_word_marked_there_is_none_and_the_title_is_that_of_the_marked(self, tmp_path):
        found = state_of(tmp_path, rows=DONE, words=SIX, theme=theme(must("Cat"), must("Hail")))
        assert found["steps"] == {
            "current": {
                "step": "place",
                "title": "Place the theme entries that must go in",
                "progress": "1 of 2 on the grid",
            },
            "following": {"step": "review", "title": "Review the full grid"},
            "pool": None,
        }


class TestStepTheme:
    def test_it_is_followed_by_placing_the_theme_and_has_no_progress(self, tmp_path):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL)
        assert found["next"]["step"] == "theme"
        assert found["steps"] == steps("theme", None, "place")
        assert "steps" not in full_of(tmp_path, rows=BLANK_15, words=NO_FILL)


class TestStepPlace:
    def test_partner_is_the_place_step(self, tmp_path):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=theme("Second wind"))
        assert found["next"]["step"] == "partner"
        assert found["steps"] == steps("place", "0 of 1 on the grid", "squares")

    def test_partner_with_a_mark_takes_the_title_of_the_entries_that_must_go_in(self, tmp_path):
        found = state_of(tmp_path, rows=BLANK_15, words=NO_FILL, theme=theme(must("Second wind"), "Fog"))
        assert found["next"]["step"] == "partner"
        assert found["steps"] == steps("place", "0 of 1 on the grid", "squares", pool_of(0, 1))

    def test_place_gives_the_lines_own_figure_the_long_words(self, tmp_path):
        rows = blank_but(15, 0, "SECONDWIND#TED#")
        entries = theme("Second wind", "Silver moon", "Nightshade", "Ted", "Fog")
        found = state_of(tmp_path, rows=rows, words=NO_FILL, theme=entries)
        assert found["next"] == line("place", "Next: place the theme. 1 of 3 on the grid.")
        assert found["steps"] == steps("place", "1 of 3 on the grid", "squares")

    def test_place_with_marks_gives_the_lines_own_figure_the_long_required_words(self, tmp_path):
        rows = blank_but(15, 0, "SECONDWIND#FOG#")
        entries = theme(must("Second wind"), must("Silver moon"), must("Fog"), "Nightshade")
        found = state_of(tmp_path, rows=rows, words=NO_FILL, theme=entries)
        assert found["next"] == line("place", "Next: place the theme. 1 of 2 on the grid.")
        assert found["steps"] == steps("place", "1 of 2 on the grid", "squares", pool_of(0, 1))

    def test_partner_counts_the_long_words_as_place_does(self, tmp_path):
        rows = blank_but(15, 0, "SILVERMOON#FOG#")
        found = state_of(tmp_path, rows=rows, words=NO_FILL, theme=theme("Silver moon", "Snowstorm", "Rainfall", "Fog"))
        assert found["next"]["step"] == "partner"
        assert found["steps"] == steps("place", "1 of 3 on the grid", "squares")

    def test_words_on_a_full_grid_is_the_place_step_and_is_followed_by_the_review(self, tmp_path):
        found = state_of(tmp_path, rows=DONE, words=SIX, theme=theme("Cat", "Hail", "Fog"))
        assert found["next"]["step"] == "words"
        assert found["steps"] == steps("place", "1 of 3 on the grid", "review")

    @pytest.mark.parametrize(
        "rows, words, left",
        [(OPEN, SCORED, 2), (ONE_OPEN, [("WED", 60), ("TED", 60)], 1)],
        ids=["two squares empty", "one square empty"],
    )
    @pytest.mark.parametrize("marked", [False, True], ids=["no mark", "marked"])
    def test_words_with_a_square_empty_is_followed_by_the_fill(self, tmp_path, rows, words, left, marked):
        entries = theme(must("Hail"), "Fog") if marked else theme("Hail")
        found = state_of(tmp_path, rows=rows, words=words, theme=entries)
        assert found["next"] == line("words", "Next: 1 theme word still to place: HAIL.")
        assert sum(row.count(".") for row in found["rows"]) == left
        pool = pool_of(0, 1) if marked else None
        assert found["steps"] == steps("place", "0 of 1 on the grid", "fill", pool)

    def test_words_with_marks_counts_the_required_words(self, tmp_path):
        entries = theme(must("Cat"), must("Hail"), "Cow", "Fog")
        found = state_of(tmp_path, rows=DONE, words=SIX, theme=entries)
        assert found["next"] == line("words", "Next: 1 theme word still to place: HAIL.")
        assert found["steps"] == steps("place", "1 of 2 on the grid", "review", pool_of(1, 2))


class TestStepSquares:
    def test_squares_gives_the_count_and_the_usual_maximum(self, tmp_path):
        found = state_of(tmp_path, rows=black_in(15, 12), words=NO_FILL)
        assert found["next"]["step"] == "squares"
        assert found["steps"] == steps("squares", "12 in, 38 is the usual maximum", "fill")

    def test_for_a_size_with_no_maximum_the_count_stands_alone(self, tmp_path):
        found = state_of(tmp_path, rows=black_in(17, 12), words=NO_FILL)
        assert (found["limits"], found["next"]["step"]) == (None, "squares")
        assert found["steps"] == steps("squares", "12 in", "fill")

    def test_squares_with_a_mark_carries_the_pool(self, tmp_path):
        rows = blank_but(15, 0, "SECONDWIND#")
        found = state_of(tmp_path, rows=rows, words=NO_FILL, theme=theme(must("Second wind"), "Silver moon"))
        assert found["steps"] == steps("squares", "1 in, 38 is the usual maximum", "fill", pool_of(0, 1))

    @pytest.mark.parametrize(
        "rows, black",
        [
            (framed(5, "....", "...", "..."), 15),
            (["...#..."] * 3 + ["#######"] + ["...#..."] * 3, 13),
        ],
        ids=["a short entry", "two pieces"],
    )
    def test_mend_is_the_squares_step(self, tmp_path, rows, black):
        found = state_of(tmp_path, rows=rows, words=NO_FILL)
        assert (found["next"]["step"], found["counts"]["black_squares"]) == ("mend", black)
        assert found["steps"] == steps("squares", f"{black} in", "fill")

    def test_a_dead_end_with_no_finished_entry_is_the_squares_step(self, tmp_path):
        found = state_of(tmp_path, rows=framed(5, "...", "...", "..."), words=NO_FILL)
        assert found["next"]["step"] == "dead_end"
        assert found["steps"] == steps("squares", "16 in", "fill")

    @pytest.mark.parametrize(
        "entries, pool",
        [
            (["Cat", "Ore", "Cow", "Are"], None),
            ([must("Cat"), "Ore", "Cow", "Are"], pool_of(3, 3)),
        ],
        ids=["no mark", "pool words among them"],
    )
    def test_a_dead_end_where_only_theme_entries_are_finished_is_the_squares_step(self, tmp_path, entries, pool):
        found = state_of(tmp_path, rows=ONE_OPEN, words=[("WEZ", 60)], theme=theme(*entries))
        assert found["next"]["step"] == "dead_end"
        assert found["steps"] == steps("squares", "16 in", "fill", pool)


class TestStepFill:
    @pytest.mark.parametrize(
        "entries",
        [[], ["Cat", "Ore", "Cow"], ["Cat", "Ore", "Cow", aside("Are")]],
        ids=["no set", "one finished entry not in the set", "one finished entry set aside"],
    )
    def test_a_dead_end_once_a_finished_entry_is_no_theme_entry_is_the_fill_step(self, tmp_path, entries):
        found = state_of(tmp_path, rows=ONE_OPEN, words=[("WEZ", 60)], theme=theme(*entries))
        assert found["next"]["step"] == "dead_end"
        assert found["steps"] == steps("fill", "1 square left", "review")

    def test_fill_counts_the_squares_left(self, tmp_path):
        found = state_of(tmp_path, rows=OPEN, words=SCORED)
        assert found["next"]["step"] == "fill"
        assert found["steps"] == steps("fill", "2 squares left", "review")

    def test_one_square_is_said_in_the_singular(self, tmp_path):
        found = state_of(tmp_path, rows=ONE_OPEN, words=[("WED", 60), ("TED", 60)])
        assert found["next"]["step"] == "fill"
        assert found["steps"] == steps("fill", "1 square left", "review")

    def test_in_the_middle_of_the_fill_a_pool_off_the_grid_leaves_the_line_at_the_fill(self, tmp_path):
        """Item 7 in small: three marked entries in, five more in the set, squares still open."""
        rows = framed(5, "CAT", "ORE", "W..")
        words = [("WED", 60), ("ARE", 60), ("TED", 60)]
        five = ["Hail", "Fog", "Rain", "Snow", "Sleet"]

        unmarked = state_of(tmp_path, rows=rows, words=words, theme=theme("Cat", "Ore", "Cow", *five))
        assert unmarked["next"] == line("words", "Next: 5 theme words still to place: HAIL, FOG, RAIN and 2 more.")

        found = state_of(tmp_path, rows=rows, words=words, theme=theme(must("Cat"), must("Ore"), must("Cow"), *five))
        assert found["next"] == line("fill", "Next: fill. The tightest entry is 2 Down, 1 word left.")
        assert found["steps"] == steps("fill", "2 squares left", "review", pool_of(0, 5))


class TestStepReview:
    def test_review_has_no_progress_and_nothing_follows(self, tmp_path):
        found = state_of(tmp_path, rows=DONE, words=SIX)
        assert found["next"]["step"] == "review"
        assert found["steps"] == steps("review", None, None)
