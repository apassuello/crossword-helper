"""
The grid's state as the assistant is given it with every message (theme-assistant spec, sections 4.3 and 4.5;
Decision 51), with the CLI adapter replaced. ``backend/tests/integration/test_grid_state_e2e.py`` runs it
on the real command.
"""

import subprocess

import pytest

from backend.assistant.state import read_state

LISTS = {
    "/srv/lists/comprehensive.txt": "comprehensive",
    "/srv/lists/mine.txt": "mine",
    "/srv/lists/external/broda.owl": "broda",
}
FILL_LISTS = ["/srv/lists/comprehensive.txt", "/srv/lists/mine.txt"]
ROWS = ["SEA#.", "E..#.", "A....", "#....", ".#..."]
THEME = {"entries": [{"text": "Sea"}, {"text": "Moon pie"}, {"text": "Old one", "aside": True}]}
GRID = [list(row) for row in ROWS]

# What ``grid-report --state`` prints for that grid: rows and columns counted from 0.
STATE = {
    "success": True,
    "size": 5,
    "rows": ROWS,
    "counts": {"words": 6, "black_squares": 3, "three_letter_words": 4},
    "usual_limits": "Usual maximums for 5x5: 8 words, 5 black squares, 6 three-letter words",
    "limits": {"words": 8, "black_squares": 5, "three_letter_words": 6},
    "over_limits": [],
    "symmetric": False,
    "connected": True,
    "short": [],
    "refuted": False,
    "dead_entry": None,
    "tightest": [
        {"number": 6, "direction": "across", "row": 1, "col": 1, "length": 2, "left": 4},
        {"number": 7, "direction": "down", "row": 2, "col": 1, "length": 3, "left": 9},
    ],
    "theme": {
        "on_grid": [
            {"text": "Sea", "number": 1, "direction": "across", "row": 0, "col": 0, "length": 3, "locked": True},
            {"text": "Sea", "number": 1, "direction": "down", "row": 0, "col": 0, "length": 3, "locked": False},
        ],
        "off_grid": [{"text": "Moon pie", "length": 7}],
        "aside": [{"text": "Old one", "length": 6}],
    },
    "off_list": [{"number": 9, "direction": "across", "row": 2, "col": 0, "length": 5}],
    "pattern_in": True,
}


class Adapter:
    def __init__(self, answer):
        self.answer = answer
        self.asked = []

    def grid_state(self, document, wordlist_paths, min_score=None, any_score_up_to=None):
        self.asked.append((document, list(wordlist_paths)))
        self.counted_with = (min_score, any_score_up_to)
        if isinstance(self.answer, Exception):
            raise self.answer
        return self.answer


@pytest.fixture
def adapter(monkeypatch):
    adapter = Adapter(STATE)
    monkeypatch.setattr("backend.assistant.state.get_adapter", lambda: adapter)
    return adapter


def _read(locked=(), selected=None, theme=THEME, **score):
    return read_state(5, theme, LISTS, GRID, FILL_LISTS, [list(pair) for pair in locked], selected, **score)


def _lines(state):
    return state.text.splitlines()


def _line(state, start):
    (line,) = [line for line in _lines(state) if line.startswith(start)]
    return line


def test_the_command_is_asked_once_with_the_grid_the_set_the_marks_and_the_lists_a_fill_uses(adapter):
    _read(locked=[(0, 0), (0, 1)])
    ((document, paths),) = adapter.asked
    assert document == {"size": 5, "grid": GRID, "theme": THEME, "locked": [[0, 0], [0, 1]]}
    assert paths == FILL_LISTS


def test_the_seven_things_come_in_the_order_of_the_plan(adapter):
    text = _read(selected="1 Down").text
    order = [
        "Size 5x5",  # 1: size, counts, symmetry, connection, short entries
        "The check",  # 2: the verdict, then the tightest entries
        "Open entries with the fewest words left",
        "Theme words on the grid",  # 3
        "Theme words not on the grid",  # 4
        "Theme words set aside",
        "Finished entries in no ticked list",  # 5
        "Selected entry",  # 6
        "Word lists ticked",
        "Rows:",  # 7
    ]
    assert [text.index(start) for start in order] == sorted(text.index(start) for start in order)


def test_the_size_the_counts_and_the_usual_maximums(adapter):
    state = _read()
    assert _line(state, "Size 5x5") == (
        "Size 5x5. 3 black squares, 6 words, 4 three-letter words. "
        "Usual maximums for 5x5: 8 words, 5 black squares, 6 three-letter words."
    )
    assert _line(state, "Symmetric") == "Symmetric: no. In one piece: yes. Entries under three letters: none."


def test_a_size_with_no_usual_maximums_says_nothing_of_them(adapter):
    adapter.answer = {**STATE, "usual_limits": None}
    assert "Usual" not in _read().text


def test_counts_over_the_limits_are_named_and_so_are_the_short_entries_counted_from_one(adapter):
    adapter.answer = {
        **STATE,
        "over_limits": ["Too many black squares: 40 (usual maximum 38)"],
        "short": [{"direction": "down", "row": 3, "col": 4, "length": 2}],
        "connected": False,
    }
    state = _read()
    assert _line(state, "Over the usual limits") == "Over the usual limits: Too many black squares: 40 (usual maximum 38)."
    assert _line(state, "Symmetric") == (
        "Symmetric: no. In one piece: no. Entries under three letters: down at row 4, column 5, 2 letters."
    )


def test_no_dead_end_is_never_can_be_filled_and_words_of_any_score_count(adapter):
    line = _line(_read(), "The check")
    assert "words of any score" in line
    assert "no dead end found" in line
    assert 'never "can be filled"' in line.replace("\u201c", '"').replace("\u201d", '"')


@pytest.mark.parametrize(
    "score, counted",
    [
        ({"min_score": 50}, "words of 50 or more"),
        ({"min_score": 50, "any_score_up_to": 0}, "words of 50 or more"),
        ({"min_score": 50, "any_score_up_to": 4}, "words of 50 or more (any score in entries of up to 4 letters)"),
        ({"min_score": 0, "any_score_up_to": 4}, "words of any score"),
        ({"any_score_up_to": 4}, "words of any score"),
    ],
)
def test_the_check_counts_with_the_turns_minimum_score_and_says_so(adapter, score, counted):
    state = _read(**score)
    assert adapter.counted_with == (score.get("min_score"), score.get("any_score_up_to"))
    assert _line(state, "The check") == (
        f'The check, which counts {counted}: no dead end found. That is never "can be filled".'
    )


def test_the_page_line_names_the_minimum_score_the_check_counted_with(adapter):
    assert _read(min_score=50, any_score_up_to=4).summary.endswith(
        " · no dead end found with words of 50 or more (any score in entries of up to 4 letters)"
    )
    adapter.answer = {
        **STATE,
        "refuted": True,
        "dead_entry": {"number": 6, "direction": "across", "row": 1, "col": 1, "length": 2, "pattern": "E?"},
        "tightest": [],
    }
    assert _read(min_score=50).summary.endswith(" · a dead end at 6 Across with words of 50 or more")


def test_a_dead_end_names_the_first_entry_left_without_a_word(adapter):
    adapter.answer = {
        **STATE,
        "refuted": True,
        "dead_entry": {"number": 6, "direction": "across", "row": 1, "col": 1, "length": 2, "pattern": "E?"},
        "tightest": [],
    }
    state = _read()
    line = _line(state, "The check")
    assert "a dead end" in line and "no dead end found" not in line
    assert "6 Across (row 2, column 2, 2 letters)" in line
    assert (
        _line(state, "Open entries with the fewest words left")
        == "Open entries with the fewest words left: none, a dead end leaves no entry a count."
    )


def test_a_grid_with_no_open_entry_has_none_to_count(adapter):
    adapter.answer = {**STATE, "tightest": []}
    assert (
        _line(_read(), "Open entries with the fewest words left")
        == "Open entries with the fewest words left: none, no entry is open."
    )


def test_the_open_entries_with_the_fewest_words_left_come_fewest_first_counted_from_one(adapter):
    assert _line(_read(), "Open entries with the fewest words left") == (
        "Open entries with the fewest words left: 6 Across (row 2, column 2, 2 letters), 4 left; "
        "7 Down (row 3, column 2, 3 letters), 9 left."
    )


def test_each_theme_word_on_the_grid_says_where_and_whether_it_is_marked(adapter):
    lines = _lines(_read())
    at = lines.index("Theme words on the grid:")
    assert lines[at + 1 : at + 3] == [
        "  Sea: 1 Across, row 1, columns 1 to 3, marked.",
        "  Sea: 1 Down, column 1, rows 1 to 3, not marked.",
    ]


def test_no_theme_word_on_the_grid_is_said(adapter):
    adapter.answer = {**STATE, "theme": {**STATE["theme"], "on_grid": []}}
    assert _line(_read(), "Theme words on the grid") == "Theme words on the grid: none."


def test_theme_words_off_the_grid_have_their_length_and_those_set_aside_are_named_as_so(adapter):
    state = _read()
    assert _line(state, "Theme words not on the grid") == "Theme words not on the grid: Moon pie (7 letters)."
    assert _line(state, "Theme words set aside") == "Theme words set aside, which the set does not count: Old one (6 letters)."


def test_nothing_is_said_of_words_set_aside_when_there_are_none(adapter):
    adapter.answer = {**STATE, "theme": {**STATE["theme"], "aside": [], "off_grid": []}}
    text = _read().text
    assert "set aside" not in text
    assert "not on the grid" not in text


def test_finished_entries_of_no_ticked_list_are_named_by_their_place(adapter):
    assert _line(_read(), "Finished entries in no ticked list") == (
        "Finished entries in no ticked list that are not theme words: 9 Across (row 3, column 1, 5 letters)."
    )
    adapter.answer = {**STATE, "off_list": []}
    assert _line(_read(), "Finished entries in no ticked list").endswith("theme words: none.")


def test_the_selected_entry_is_said_when_one_is_and_not_when_none_is(adapter):
    assert _line(_read(selected="59 Across"), "Selected entry") == "Selected entry: 59 Across."
    assert _line(_read(), "Selected entry") == "Selected entry: none."


def test_the_lists_are_named_and_counted_and_the_phrase_list_is_not_among_them(adapter):
    state = _read()
    assert _line(state, "Word lists ticked") == "Word lists ticked: 2 (comprehensive, mine)."
    assert "/srv" not in state.text


def test_two_names_that_lead_to_one_file_are_one_list(adapter):
    fill_lists = ["/srv/lists/comprehensive.txt", "/srv/lists/comprehensive.txt", "/srv/lists/mine.txt"]
    state = read_state(5, THEME, LISTS, GRID, fill_lists, [], None)
    assert _line(state, "Word lists ticked") == "Word lists ticked: 2 (comprehensive, mine)."


def test_the_rows_close_the_state_one_to_a_line(adapter):
    assert _lines(_read())[-6:] == ["Rows:", *ROWS]


def test_the_page_line_counts_the_theme_words_on_the_grid_and_gives_the_counts_the_verdict_and_the_selection(adapter):
    state = _read(selected="59 Across")
    assert state.read is True
    assert (
        state.summary
        == "1 of 2 theme words on the grid · black squares 3 of 5 · words 6 of 8 · no dead end found · selected 59 Across"
    )


def test_the_page_line_without_a_set_a_selection_or_maximums(adapter):
    adapter.answer = {**STATE, "usual_limits": None, "limits": None, "theme": {"on_grid": [], "off_grid": [], "aside": []}}
    assert _read().summary == "black squares 3 · words 6 · no dead end found"


def test_the_page_line_takes_the_maximums_from_the_numbers_not_from_the_sentence(adapter):
    adapter.answer = {**STATE, "usual_limits": "Some other wording of the maximums"}
    assert "black squares 3 of 5 · words 6 of 8" in _read().summary


def test_a_count_whose_size_has_no_maximum_has_no_of(adapter):
    adapter.answer = {**STATE, "limits": {"words": None, "black_squares": 5, "three_letter_words": None}}
    assert "black squares 3 of 5 · words 6 ·" in _read().summary


def test_the_page_line_of_a_dead_end(adapter):
    adapter.answer = {
        **STATE,
        "refuted": True,
        "dead_entry": {"number": 6, "direction": "across", "row": 1, "col": 1, "length": 2, "pattern": "E?"},
        "tightest": [],
    }
    assert "a dead end at 6 Across" in _read().summary


def test_a_set_aside_word_is_not_counted_as_a_theme_word_of_the_page_line(adapter):
    assert _read().summary.startswith("1 of 2 theme words")


class TestWhenTheStateCannotBeRead:
    def test_a_refusal_is_one_sentence_with_its_reason_and_no_list_path(self, adapter):
        adapter.answer = {"success": False, "code": "INVALID_WORDLIST", "error": "Cannot read /srv/lists/mine.txt: empty"}
        state = _read()
        assert state.read is False
        assert state.text == "The grid could not be read: Cannot read mine: empty."
        assert state.summary == state.text
        assert "/srv" not in state.text

    def test_a_refusal_that_ends_in_a_stop_does_not_double_it(self, adapter):
        adapter.answer = {"success": False, "code": "INVALID_GRID", "error": "'locked' cell (0, 9) is out of bounds."}
        assert _read().text == "The grid could not be read: 'locked' cell (0, 9) is out of bounds."

    def test_a_command_that_runs_out_of_time_does_not_end_the_turn(self, adapter):
        adapter.answer = subprocess.TimeoutExpired("crossword", 30)
        state = _read()
        assert (state.read, state.text) == (
            False,
            "The grid could not be read: The look at the grid took too long and was stopped.",
        )

    def test_a_command_that_breaks_names_nothing_of_the_machine(self, adapter, caplog):
        adapter.answer = RuntimeError("cannot open /Users/someone/secret.txt")
        state = _read()
        assert state.text == "The grid could not be read: The look at the grid failed."
        assert "someone" not in state.text + caplog.text


def test_the_area_chosen_on_the_grid_is_named_counted_from_one(adapter):
    state = _read(area={"top": 0, "left": 1, "bottom": 2, "right": 4})
    assert _line(state, "Area chosen") == "Area chosen on the grid: rows 1 to 3, columns 2 to 5."
    assert state.summary.endswith("area rows 1 to 3, columns 2 to 5")


def test_an_area_of_one_row_is_said_in_the_singular(adapter):
    state = _read(area={"top": 3, "left": 0, "bottom": 3, "right": 0})
    assert _line(state, "Area chosen") == "Area chosen on the grid: row 4, column 1."


def test_without_an_area_the_state_says_so_and_the_page_does_not(adapter):
    state = _read()
    assert _line(state, "Area chosen") == "Area chosen on the grid: none."
    assert "area" not in state.summary
