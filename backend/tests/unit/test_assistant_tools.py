"""
The theme assistant's tools (theme-assistant spec, section 4.6), with the CLI adapter replaced.

``backend/tests/integration/test_assistant_tools_e2e.py`` runs them on the real command.
"""

import copy
import json
import subprocess
from pathlib import Path

import pytest

from backend.assistant.tools import TOOLS, InputError, Tools
from backend.core.cli_adapter import ThemeFindOutputError

LISTS = {"/srv/lists/comprehensive.txt": "comprehensive", "/srv/lists/external/broda.owl": "broda"}
THEME = {"title": "Night", "entries": [{"text": "Solar Eclipse"}, {"text": "Moon River", "aside": True}]}
REPORT = {"success": True, "size": 15, "entries": [], "lengths": [], "orphans": [], "centre": None}
FOUND = {
    "success": True,
    "word": "moon",
    "total": 30,
    "truncated": True,
    "results": [
        {"text": "Moon River", "length": 9, "list": "/srv/lists/external/broda.owl", "lists": list(LISTS), "match": "word"}
    ],
}


# ``theme fit`` for a set that counts no entry.
NO_FIT = {
    "success": True,
    "refuted": False,
    "refuted_any": False,
    "dead_entry": None,
    "on_grid": [],
    "counts": {"words": 0, "of": 0, "squares": 0},
    "entries": [],
    "timed_out": False,
}


class Adapter:
    """
    Records what the tools ask of the CLI and answers with ``answer``, raised when it is an exception. ``theme fit``
    has its own record and answer, ``fitted`` and ``fit_answer``: the report on a set asks for both commands.
    """

    def __init__(self):
        self.asked = []
        self.answer = None
        self.fitted = []
        self.fit_answer = NO_FIT

    def _answer(self, asked):
        self.asked.append(asked)
        if isinstance(self.answer, Exception):
            raise self.answer
        return self.answer

    def theme_report(self, document):
        return self._answer(document)

    def theme_find(self, word, wordlist_paths, **options):
        return self._answer((word, wordlist_paths, options))

    def grid_report(
        self, document, wordlist_paths, squares=None, remove=None, min_score=None, any_score_up_to=None, swap=None
    ):
        self.min_score = min_score
        self.any_score_up_to = any_score_up_to
        self.swap = swap
        return self._answer((document, wordlist_paths, squares, remove))

    def search_area(self, grid_data, wordlist_paths, cells, **options):
        return self._answer((grid_data, wordlist_paths, cells, options))

    def theme_try(self, document, wordlist_paths, places, min_score=None, any_score_up_to=None):
        self.min_score = min_score
        self.any_score_up_to = any_score_up_to
        return self._answer((document, wordlist_paths, places))

    def theme_fit(self, document, wordlist_paths, min_score=None, any_score_up_to=None):
        self.fitted.append((document, list(wordlist_paths), min_score, any_score_up_to))
        if isinstance(self.fit_answer, Exception):
            raise self.fit_answer
        return self.fit_answer


@pytest.fixture
def adapter(monkeypatch):
    adapter = Adapter()
    monkeypatch.setattr("backend.assistant.tools.get_adapter", lambda: adapter)
    return adapter


GRID = [["."] * 15 for _ in range(15)]
FILL_LISTS = ["/srv/lists/comprehensive.txt"]


def _tools(theme=THEME):
    return Tools(15, theme, LISTS, GRID, FILL_LISTS)


def _stand_in_script():
    import importlib.util

    path = Path(__file__).resolve().parents[3] / "scripts" / "assistant_stand_in.py"
    spec = importlib.util.spec_from_file_location("assistant_stand_in_script", path)
    script = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(script)
    return script


LOOKED_AT = {"success": True, "rows": ["..#..", ".....", "A....", ".....", "..#.."]}


def _calls_of(script, turn):
    """The tool calls of a canned turn, one that is made from a look at the grid being given ``LOOKED_AT``."""
    return [call for _, tools in turn for call in (tools(LOOKED_AT) if callable(tools) else tools)]


def test_the_stand_in_scripts_canned_calls_are_as_the_tools_define_them(adapter):
    """The script is started by hand, so a change of a tool's input would otherwise break it unseen."""
    script = _stand_in_script()
    adapter.answer = {"success": True, "entries": [], "results": [], "total": 0, "truncated": False, **GRID_ANSWER}
    adapter.answer.update(removed=[], added=[], refused=[], lengths=[], fills=[], no_word=[], dropped=0, ended="timed_out")
    adapter.answer.update(ways_out=None)
    place = {"word": "ABC", "number": 1, "row": 0, "col": 0, "direction": "across", "black_squares": [], "crossings": []}
    adapter.answer.update(places=[place])
    calls = [call for turn in script.TURNS.values() for call in _calls_of(script, turn)]
    assert {name for name, _ in calls} == {tool["name"] for tool in TOOLS}
    for name, arguments in calls:
        _tools().run(name, arguments)


def test_the_stand_ins_move_opens_the_first_black_square_and_blacks_the_square_after_it():
    script = _stand_in_script()
    calls = _calls_of(script, script.TURNS["move"])
    assert calls[-1] == ("grid_report", {"squares": [{"row": 1, "col": 4}], "open": [{"row": 1, "col": 3}], "swap": []})


def test_the_definitions_are_strict_and_leave_no_field_optional():
    assert [tool["name"] for tool in TOOLS] == [
        "theme_report",
        "theme_find",
        "theme_places",
        "try_places",
        "grid_report",
        "search_area",
        "read_note",
    ]
    for tool in TOOLS:
        schema = tool["input_schema"]
        assert tool["strict"] is True
        assert schema["additionalProperties"] is False
        assert schema["required"] == list(schema["properties"])


class TestThemeReport:
    def test_the_candidates_are_reported_on_after_the_set_which_is_sent_as_it_is(self, adapter):
        adapter.answer = REPORT
        run = _tools().run("theme_report", {"candidates": ["Moon Rocks", "Star Trek"]})
        assert adapter.asked == [
            {
                "size": 15,
                "theme": {"title": "Night", "entries": [*THEME["entries"], {"text": "Moon Rocks"}, {"text": "Star Trek"}]},
            }
        ]
        assert run == {
            "type": "tool",
            "name": "theme_report",
            "summary": "Checked 2 entries with your set",
            "result": REPORT,
            "failed": False,
        }
        assert len(THEME["entries"]) == 2

    @pytest.mark.parametrize(
        "candidates, summary", [([], "Checked your set"), (["Moon Rocks"], "Checked 1 entry with your set")]
    )
    def test_the_summary_counts_the_candidates(self, adapter, candidates, summary):
        adapter.answer = REPORT
        assert _tools().run("theme_report", {"candidates": candidates})["summary"] == summary

    @pytest.mark.parametrize("theme", [{}, {"entries": "x"}])
    def test_a_set_without_a_list_of_entries_is_left_to_the_command(self, adapter, theme):
        adapter.answer = REPORT
        _tools(theme).run("theme_report", {"candidates": ["Moon Rocks"]})
        (document,) = adapter.asked
        assert document["theme"]["entries"] == ([{"text": "Moon Rocks"}] if theme == {} else "x")

    def test_a_refused_set_is_a_failed_run_with_the_commands_message(self, adapter):
        adapter.answer = {"success": False, "code": "INVALID_THEME", "error": "Invalid theme: no"}
        run = _tools().run("theme_report", {"candidates": []})
        assert (run["failed"], run["summary"], run["result"]) == (True, "Invalid theme: no", adapter.answer)


class TestThemeFind:
    def test_it_searches_the_turns_lists_for_at_most_sixty_rows(self, adapter):
        adapter.answer = FOUND
        run = _tools().run("theme_find", {"word": "moon", "at": "start", "lengths": [9, 12]})
        assert adapter.asked == [("moon", list(LISTS), {"at": "start", "lengths": [9, 12], "max_results": 60})]
        assert run["failed"] is False
        assert run["result"]["searched"] == ["comprehensive", "broda"]
        assert run["result"]["results"][0]["lists"] == ["comprehensive", "broda"]
        assert (run["result"]["total"], run["result"]["truncated"]) == (30, True)
        assert "/srv" not in json.dumps(run)

    @pytest.mark.parametrize(
        "asked, answer, summary",
        [
            (
                {"at": "start", "lengths": [9, 12]},
                {},
                "Searched for “moon” at the start, 9 or 12 letters: 30 found, first 1 listed",
            ),
            (
                {"at": "end", "lengths": [9]},
                {"total": 1, "truncated": False},
                "Searched for “moon” at the end, 9 letters: 1 found",
            ),
            ({"at": "any", "lengths": []}, {"total": 0, "truncated": False, "results": []}, "Searched for “moon”: none found"),
        ],
    )
    def test_the_summary_says_what_was_asked_and_how_much_was_found(self, adapter, asked, answer, summary):
        adapter.answer = {**FOUND, **answer}
        assert _tools().run("theme_find", {"word": "moon", **asked})["summary"] == summary

    def test_a_refusal_names_lists_and_not_paths(self, adapter):
        adapter.answer = {"success": False, "code": "X", "error": "cannot read /srv/lists/external/broda.owl"}
        run = _tools().run("theme_find", {"word": "moon", "at": "any", "lengths": []})
        assert (run["failed"], run["summary"]) == (True, "cannot read broda")
        assert "/srv" not in json.dumps(run)

    @pytest.mark.parametrize(
        "fault, says",
        [
            (subprocess.TimeoutExpired(["/srv/cli"], 60), "took too long"),
            (ThemeFindOutputError("unreadable"), "failed"),
            (OSError("/srv/lists is gone"), "failed"),
        ],
    )
    def test_a_command_that_breaks_is_a_failed_run_that_names_nothing_of_the_machine(self, adapter, fault, says, caplog):
        adapter.answer = fault
        run = _tools().run("theme_find", {"word": "moon", "at": "any", "lengths": []})
        assert run["failed"] is True
        assert run["summary"] == run["result"]["error"]
        assert says in run["summary"]
        assert "/srv" not in json.dumps(run) + caplog.text
        assert type(fault).__name__ in caplog.text


class TestReadNote:
    def test_it_gives_the_note_without_its_header(self, adapter):
        run = _tools().run("read_note", {"name": "expand"})
        assert (run["name"], run["failed"], run["summary"]) == ("read_note", False, "Read the note: expand")
        assert run["result"]["name"] == "expand"
        assert run["result"]["text"].startswith("# Expanding from a word or a category")
        assert adapter.asked == []

    @pytest.mark.parametrize("name", ["../prompt.py", "expand.md", "", "check-nothing"])
    def test_a_name_that_is_no_note_is_not_looked_for(self, adapter, name):
        with pytest.raises(InputError):
            _tools().run("read_note", {"name": name})


class TestInputsAreCheckedFirst:
    @pytest.mark.parametrize(
        "name, arguments",
        [
            ("theme_report", {}),
            ("theme_report", {"candidates": "Moon River"}),
            ("theme_report", {"candidates": [7]}),
            ("theme_report", {"candidates": ["Moon River"], "size": 21}),
            ("theme_report", {"candidates": ["x"] * 41}),
            ("theme_report", {"candidates": ["Moon River\nMoon Rocks"]}),
            ("theme_report", ["Moon River"]),
            ("theme_find", {"word": "moon", "at": "any"}),
            ("theme_find", {"word": 5, "at": "any", "lengths": []}),
            ("theme_find", {"word": "moon", "at": "middle", "lengths": []}),
            ("theme_find", {"word": "moon", "at": "any", "lengths": ["9"]}),
            ("theme_find", {"word": "moon", "at": "any", "lengths": [True]}),
            ("theme_find", {"word": "moon", "at": "any", "lengths": [], "wordlists": ["/etc/passwd"]}),
            ("rm", {}),
        ],
    )
    def test_an_input_that_is_not_as_defined_is_not_run(self, adapter, name, arguments):
        adapter.answer = REPORT
        with pytest.raises(InputError):
            _tools().run(name, arguments)
        assert adapter.asked == []

    def test_forty_candidates_are_run(self, adapter):
        adapter.answer = REPORT
        assert _tools().run("theme_report", {"candidates": ["x"] * 40})["failed"] is False


GRID_ANSWER = {
    "success": True,
    "rows": ["." * 15] * 15,
    "entries": [{"number": 1, "direction": "down", "row": 0, "col": 14, "length": 15, "pattern": "?" * 15}],
    "short": [],
    "dead_entry": {"number": 1, "direction": "down", "row": 0, "col": 14},
    "tightest": None,
}


class TestGridReport:
    def test_the_grid_goes_to_the_command_with_the_set_and_the_lists_a_fill_uses(self, adapter):
        """The phrase list is added to a theme search only: no fill places its entries."""
        adapter.answer = GRID_ANSWER
        run = _tools().run("grid_report", {"squares": [], "open": [], "swap": []})
        assert adapter.asked == [({"size": 15, "grid": GRID, "theme": THEME}, FILL_LISTS, None, None)]
        assert (run["summary"], run["failed"]) == ("Looked at the grid", False)

    def test_the_look_counts_with_the_turns_minimum_score(self, adapter):
        adapter.answer = GRID_ANSWER
        _tools().run("grid_report", {"squares": [], "open": [], "swap": []})
        assert adapter.min_score is None
        Tools(15, THEME, LISTS, GRID, FILL_LISTS, min_score=50).run("grid_report", {"squares": [], "open": [], "swap": []})
        assert adapter.min_score == 50

    def test_the_look_counts_every_word_of_a_short_entry_with_the_turns_cut_off(self, adapter):
        adapter.answer = GRID_ANSWER
        _tools().run("grid_report", {"squares": [], "open": [], "swap": []})
        assert adapter.any_score_up_to is None
        Tools(15, THEME, LISTS, GRID, FILL_LISTS, min_score=50, any_score_up_to=3).run(
            "grid_report", {"squares": [], "open": [], "swap": []}
        )
        assert (adapter.min_score, adapter.any_score_up_to) == (50, 3)

    @pytest.mark.parametrize(
        "score, counted",
        [
            ({}, "words of any score"),
            ({"min_score": 0, "any_score_up_to": 3}, "words of any score"),
            ({"min_score": 50}, "words of 50 or more"),
            ({"min_score": 50, "any_score_up_to": 3}, "words of 50 or more (any score in entries of up to 3 letters)"),
        ],
    )
    @pytest.mark.parametrize("squares", [[], [{"row": 1, "col": 5}]])
    def test_the_result_says_which_words_it_counted(self, adapter, squares, score, counted):
        adapter.answer = {**GRID_ANSWER, "removed": [], "added": [], "refused": []}
        run = Tools(15, THEME, LISTS, GRID, FILL_LISTS, **score).run(
            "grid_report", {"squares": squares, "open": [], "swap": []}
        )
        assert run["result"]["counted"] == counted

    def test_a_refused_look_counted_nothing(self, adapter):
        adapter.answer = {"success": False, "code": "INVALID_GRID", "error": "no"}
        assert "counted" not in _tools().run("grid_report", {"squares": [], "open": [], "swap": []})["result"]

    def test_rows_and_columns_count_from_one_for_the_model_and_from_zero_for_the_command(self, adapter):
        adapter.answer = {**GRID_ANSWER, "removed": [], "added": [{"row": 0, "col": 4}, {"row": 14, "col": 10}], "refused": []}
        run = _tools().run("grid_report", {"squares": [{"row": 1, "col": 5}], "open": [], "swap": []})
        assert adapter.asked[0][2] == [[0, 4]]
        assert run["result"]["added"] == [{"row": 1, "col": 5}, {"row": 15, "col": 11}]
        assert (run["result"]["entries"][0]["row"], run["result"]["entries"][0]["col"]) == (1, 15)
        assert (run["result"]["dead_entry"]["row"], run["result"]["dead_entry"]["col"]) == (1, 15)
        assert run["summary"] == "Tried 2 black squares in the grid, mirror squares included"

    def test_squares_none_of_which_goes_in_are_said_so(self, adapter):
        adapter.answer = {
            **GRID_ANSWER,
            "removed": [],
            "added": [],
            "refused": [{"row": 0, "col": 4, "why": "it holds a letter"}],
        }
        run = _tools().run("grid_report", {"squares": [{"row": 1, "col": 5}], "open": [], "swap": []})
        assert run["summary"] == "Tried black squares in the grid: none could go in"

    def test_squares_to_open_go_to_the_command_apart_from_those_to_black(self, adapter):
        adapter.answer = {**GRID_ANSWER, "removed": [{"row": 0, "col": 4}, {"row": 14, "col": 10}], "added": [], "refused": []}
        run = _tools().run("grid_report", {"squares": [], "open": [{"row": 1, "col": 5}], "swap": []})
        assert adapter.asked[0][2:] == (None, [[0, 4]])
        assert run["result"]["removed"] == [{"row": 1, "col": 5}, {"row": 15, "col": 11}]
        assert run["summary"] == "Tried opening 2 black squares in the grid, mirror squares included"

    def test_a_move_is_one_request_and_one_line(self, adapter):
        adapter.answer = {
            **GRID_ANSWER,
            "removed": [{"row": 0, "col": 4}, {"row": 14, "col": 10}],
            "added": [{"row": 0, "col": 5}, {"row": 14, "col": 9}],
            "refused": [],
        }
        run = _tools().run("grid_report", {"squares": [{"row": 1, "col": 6}], "open": [{"row": 1, "col": 5}], "swap": []})
        assert adapter.asked[0][2:] == ([[0, 5]], [[0, 4]])
        assert run["summary"] == "Tried opening 2 black squares and blacking 2 in the grid, mirror squares included"

    def test_one_square_opened_is_said_in_the_singular(self, adapter):
        adapter.answer = {**GRID_ANSWER, "removed": [{"row": 7, "col": 7}], "added": [], "refused": []}
        run = _tools().run("grid_report", {"squares": [], "open": [{"row": 8, "col": 8}], "swap": []})
        assert run["summary"] == "Tried opening 1 black square in the grid, mirror squares included"

    def test_a_try_with_squares_to_open_that_changes_nothing_is_said_so(self, adapter):
        adapter.answer = {
            **GRID_ANSWER,
            "removed": [],
            "added": [],
            "refused": [{"row": 0, "col": 4, "why": "it is open already"}],
        }
        run = _tools().run("grid_report", {"squares": [], "open": [{"row": 1, "col": 5}], "swap": []})
        assert run["summary"] == "Tried squares in the grid: none could be changed"

    def test_the_squares_to_open_are_asked_for_in_every_call(self, adapter):
        with pytest.raises(InputError, match="squares, open"):
            _tools().run("grid_report", {"squares": []})
        assert adapter.asked == []

    @pytest.mark.parametrize("square", [{"row": 0, "col": 1}, {"row": 1, "col": 16}, {"row": -3, "col": 1}])
    def test_a_square_to_open_outside_the_grid_is_told_to_the_model_and_not_run(self, adapter, square):
        with pytest.raises(InputError, match="from 1 to 15"):
            _tools().run("grid_report", {"squares": [], "open": [square], "swap": []})
        assert adapter.asked == []

    @pytest.mark.parametrize("square", [{"row": 0, "col": 1}, {"row": 1, "col": 16}, {"row": -3, "col": 1}])
    def test_a_square_outside_the_grid_is_told_to_the_model_and_not_run(self, adapter, square):
        with pytest.raises(InputError, match="from 1 to 15"):
            _tools().run("grid_report", {"squares": [square], "open": [], "swap": []})
        assert adapter.asked == []

    @pytest.mark.parametrize("squares", [[[1, 5]], [{"row": 1}], [{"row": "1", "col": 5}], [{"row": 1, "col": 5, "why": ""}]])
    def test_a_square_not_as_defined_is_not_run(self, adapter, squares):
        with pytest.raises(InputError):
            _tools().run("grid_report", {"squares": squares, "open": [], "swap": []})
        assert adapter.asked == []


def _swap_word(number, row, col, pattern, direction="across"):
    return {
        "number": number,
        "direction": direction,
        "row": row,
        "col": col,
        "length": len(pattern),
        "pattern": pattern,
        "complete": True,
        "marked": True,
    }


def _swapped(words, done=True, why=None, blocked=()):
    """The command's answer to a swap: no ``removed``, ``added`` or ``refused``."""
    return {**GRID_ANSWER, "swap": {"done": done, "why": why, "words": list(words), "blocked": list(blocked)}}


START_WORD = _swap_word(1, 0, 0, "START")
COMET_WORD = _swap_word(9, 4, 0, "COMET")
IN_THE_WAY = "it would change a letter in an entry that holds other letters"
NO_ENTRY = "no entry of three letters or more runs there"


def _at(row, col, direction="across"):
    return {"row": row, "col": col, "direction": direction}


def _swap_input(*entries, squares=(), opened=()):
    return {"squares": list(squares), "open": list(opened), "swap": list(entries)}


TWO = _swap_input(_at(1, 3), _at(5, 3, "down"))
LOCKED = [[0, 0], [0, 1], [0, 2], [4, 0]]


class TestGridReportSwap:
    def test_the_definition_has_swap_as_a_third_required_list_of_entries(self):
        (tool,) = [tool for tool in TOOLS if tool["name"] == "grid_report"]
        schema = tool["input_schema"]
        assert list(schema["properties"]) == ["squares", "open", "swap"]
        assert schema["required"] == ["squares", "open", "swap"]
        swap = schema["properties"]["swap"]
        assert swap["type"] == "array"
        entry = swap["items"]
        assert (entry["type"], entry["additionalProperties"]) == ("object", False)
        assert entry["required"] == ["row", "col", "direction"]
        assert {name: field["type"] for name, field in entry["properties"].items()} == {
            "row": "integer",
            "col": "integer",
            "direction": "string",
        }
        assert entry["properties"]["direction"]["enum"] == ["across", "down"]

    def test_swap_is_asked_for_in_every_call(self, adapter):
        adapter.answer = GRID_ANSWER
        with pytest.raises(InputError, match="squares, open, swap"):
            _tools().run("grid_report", {"squares": [], "open": []})
        assert adapter.asked == []

    def test_the_entries_go_to_the_command_counted_from_zero(self, adapter):
        adapter.answer = _swapped([START_WORD, COMET_WORD])
        run = _tools().run("grid_report", TWO)
        assert adapter.swap == [[0, 2, "across"], [4, 2, "down"]]
        ((_, lists, squares, remove),) = adapter.asked
        assert (lists, squares, remove) == (FILL_LISTS, None, None)
        assert run["failed"] is False
        assert run["result"]["counted"] == "words of any score"

    def test_a_swap_takes_the_marked_squares_to_the_command(self, adapter):
        adapter.answer = _swapped([START_WORD, COMET_WORD])
        Tools(15, THEME, LISTS, GRID, FILL_LISTS, locked=LOCKED).run("grid_report", TWO)
        ((document, *_),) = adapter.asked
        assert document == {"size": 15, "grid": GRID, "theme": THEME, "locked": LOCKED}

    def test_with_no_marked_squares_given_a_swap_marks_none(self, adapter):
        adapter.answer = _swapped([START_WORD, COMET_WORD])
        _tools().run("grid_report", TWO)
        ((document, *_),) = adapter.asked
        assert document.get("locked", []) == []

    def test_without_a_swap_the_call_is_as_before_marked_squares_or_not(self, adapter):
        adapter.answer = GRID_ANSWER
        Tools(15, THEME, LISTS, GRID, FILL_LISTS, locked=LOCKED).run("grid_report", _swap_input())
        assert adapter.asked == [({"size": 15, "grid": GRID, "theme": THEME}, FILL_LISTS, None, None)]
        assert not adapter.swap

    def test_the_places_of_the_swap_count_from_one(self, adapter):
        across = {"number": 1, "direction": "across", "row": 0, "col": 0, "length": 5, "pattern": "K???P"}
        down = {"number": 7, "direction": "down", "row": 2, "col": 1, "length": 3, "pattern": "?AO"}
        adapter.answer = _swapped([START_WORD, COMET_WORD], False, IN_THE_WAY, [across, down])
        run = _tools().run("grid_report", TWO)
        assert run["result"]["swap"] == {
            "done": False,
            "why": IN_THE_WAY,
            "words": [{**START_WORD, "row": 1, "col": 1}, {**COMET_WORD, "row": 5, "col": 1}],
            "blocked": [{**across, "row": 1, "col": 1}, {**down, "row": 3, "col": 2}],
        }

    def test_an_entry_that_does_not_exist_stays_null(self, adapter):
        adapter.answer = _swapped([None, COMET_WORD], False, NO_ENTRY)
        run = _tools().run("grid_report", TWO)
        assert run["result"]["swap"]["words"] == [None, {**COMET_WORD, "row": 5, "col": 1}]

    @pytest.mark.parametrize(
        "answer, line",
        [
            (_swapped([START_WORD, COMET_WORD]), "Tried a swap of START and COMET"),
            (_swapped([COMET_WORD, START_WORD]), "Tried a swap of COMET and START"),
            (
                _swapped([START_WORD, COMET_WORD], False, IN_THE_WAY),
                "Tried a swap of START and COMET: the app refuses it",
            ),
            (_swapped([None, COMET_WORD], False, NO_ENTRY), "Tried a swap: the app refuses it"),
            (_swapped([START_WORD, None], False, NO_ENTRY), "Tried a swap: the app refuses it"),
            (_swapped([None, None], False, NO_ENTRY), "Tried a swap: the app refuses it"),
        ],
        ids=["done", "the order given", "refused", "no first entry", "no second entry", "no entry at all"],
    )
    def test_the_line(self, adapter, answer, line):
        adapter.answer = answer
        run = _tools().run("grid_report", TWO)
        assert (run["summary"], run["failed"]) == (line, False)

    @pytest.mark.parametrize(
        "arguments",
        [
            _swap_input(_at(1, 1)),
            _swap_input(_at(1, 1), _at(5, 1), _at(1, 1)),
            _swap_input(_at(0, 1), _at(5, 1)),
            _swap_input(_at(1, 1), _at(5, 0)),
            _swap_input(_at(16, 1), _at(5, 1)),
            _swap_input(_at(1, 1), _at(5, 16)),
            _swap_input(_at(1, 1), _at(5, 1), squares=[{"row": 8, "col": 8}]),
            _swap_input(_at(1, 1), _at(5, 1), opened=[{"row": 8, "col": 8}]),
            _swap_input(_at(1, 1), {"row": 5, "col": 1}),
            _swap_input(_at(1, 1), _at(5, 1, "diagonal")),
            _swap_input(_at(1, 1), {**_at(5, 1), "word": "COMET"}),
            _swap_input(_at(1, 1), [5, 1, "across"]),
        ],
        ids=[
            "one entry",
            "three entries",
            "row 0",
            "col 0",
            "row past the grid",
            "col past the grid",
            "with a square to black",
            "with a square to open",
            "no direction",
            "no such direction",
            "a field too many",
            "not an object",
        ],
    )
    def test_what_is_not_two_entries_alone_is_told_to_the_model_and_not_run(self, adapter, arguments):
        """A good swap first, so that the refusal is not of the field itself."""
        adapter.answer = _swapped([START_WORD, COMET_WORD])
        _tools().run("grid_report", TWO)
        with pytest.raises(InputError):
            _tools().run("grid_report", arguments)
        assert len(adapter.asked) == 1


def _entry(number, direction, row, col, pattern, **more):
    return {
        "number": number,
        "row": row,
        "col": col,
        "direction": direction,
        "length": len(pattern),
        "pattern": pattern,
        **more,
    }


SEARCHED = {
    "success": True,
    "cells": [[0, 0], [0, 1]],
    "entries": [_entry(1, "across", 0, 0, "???", cells=[[0, 0], [0, 1], [0, 2]])],
    "fills": [
        {
            "words": [{"number": 1, "row": 0, "col": 0, "direction": "across", "word": "ABC", "score": 50}],
            "letters": [{"row": 0, "col": 0, "letter": "A"}],
        }
    ],
    "dropped": 0,
    "ended": "exhausted",
    "no_word": [],
    "dead_entry": None,
    "differ_in": _entry(1, "across", 0, 0, "???", cells=[[0, 0], [0, 1], [0, 2]]),
    "tightest": {"number": 1, "row": 0, "col": 0, "direction": "across", "count": 7},
    "tried": 12,
    "ways_out": None,
}


def _part(found=(), tried=0, timed_out=False):
    return {"found": list(found), "tried": tried, "timed_out": timed_out}


def _ways(take_back=None, black_squares=None, minimum=None, take_back_theme=None):
    """The command's ``ways_out``, its places counted from 0; a part left out had nothing to try."""
    return {
        "take_back": take_back or _part(),
        "black_squares": black_squares or _part(),
        "minimum": minimum or _part(),
        "take_back_theme": take_back_theme,
    }


WAY_FILL = {
    "words": [{"number": 1, "row": 0, "col": 0, "direction": "across", "word": "ABC", "score": 50}],
    "letters": [{"row": 0, "col": 0, "letter": "A"}],
}


def _taken(word):
    cells = [[5, col] for col in range(len(word))]
    return {"entry": _entry(20, "across", 5, 0, word, cells=cells), "cleared": [[5, 3], [5, 4]], "fill": WAY_FILL}


def _black(*squares):
    return {"squares": [list(square) for square in squares], "fill": WAY_FILL}


AT_45 = {"min_score": 45, "fill": WAY_FILL}
AT_0 = {"min_score": 0, "fill": WAY_FILL}
UP_TO_4 = {"any_score_up_to": 4, "fill": WAY_FILL}


class TestSearchArea:
    ASKED = {"top_left": {"row": 1, "col": 1}, "bottom_right": {"row": 2, "col": 2}, "keep": [], "without": []}

    def _run(self, adapter, answer=None, tools=None, **asked):
        adapter.answer = {**SEARCHED, **(answer or {})}
        return (tools or _tools()).run("search_area", {**self.ASKED, **asked})

    def test_the_rectangle_goes_to_the_command_as_its_squares_counted_from_zero(self, adapter):
        run = self._run(adapter)
        ((document, lists, cells, options),) = adapter.asked
        assert (document, lists) == ({"size": 15, "grid": GRID, "theme": THEME}, FILL_LISTS)
        assert cells == [[0, 0], [0, 1], [1, 0], [1, 1]]
        assert options == {"keep": [], "without": [], "min_score": None, "any_score_up_to": None, "ways_out": True}
        assert run["failed"] is False

    def test_the_words_to_keep_and_to_leave_out_and_the_turns_minimum_go_with_it(self, adapter):
        tools = Tools(15, THEME, LISTS, GRID, FILL_LISTS, min_score=50, any_score_up_to=3)
        kept = {"row": 2, "col": 1, "direction": "down", "word": "SKEWERS"}
        self._run(adapter, tools=tools, keep=[kept], without=["ARONI"])
        assert adapter.asked[0][3] == {
            "keep": [[1, 0, "down", "SKEWERS"]],
            "without": ["ARONI"],
            "min_score": 50,
            "any_score_up_to": 3,
            "ways_out": True,
        }

    def test_the_model_gets_the_words_from_one_and_neither_cells_nor_letters(self, adapter):
        """The letters are in the words already, and every token of a result is sent again with each later message."""
        result = self._run(adapter)["result"]
        assert result["fills"] == [
            {"words": [{"number": 1, "row": 1, "col": 1, "direction": "across", "word": "ABC", "score": 50}]}
        ]
        assert result["entries"] == [_entry(1, "across", 1, 1, "???")]
        assert result["differ_in"] == _entry(1, "across", 1, 1, "???")
        assert "cells" not in result
        assert result["counted"] == "words of any score"

    def test_the_model_gets_none_of_the_three_keys_of_the_words_of_an_entry(self, adapter):
        keys = {
            "differ_in_words": [{"word": "ABC", "score": 50, "fill": 0}],
            "differ_in_complete": True,
            "shared_letters": [[0, 0, "A"]],
        }
        with_them = self._run(adapter, keys)
        assert not set(keys) & set(with_them["result"])
        assert with_them == self._run(adapter)

    FILL = SEARCHED["fills"][0]
    SHORT, LONG = _entry(4, "down", 0, 3, "??"), _entry(22, "across", 5, 0, "????")

    @pytest.mark.parametrize(
        "answer, said",
        [
            ({"ended": "found", "fills": [FILL] * 3}, "3 fills found, the most one search gives. There may be others"),
            ({}, "1 fill found, and no other exists, counting words of any score: every word was tried"),
            (
                {"fills": [FILL] * 2, "dropped": 1},
                "2 fills found, and no other exists, counting words of any score: every word was tried. "
                "1 more fill was left out, because the fill check found a dead end after it",
            ),
            ({"fills": []}, "no fill exists, counting words of any score: every word was tried"),
            (
                {"fills": [], "dropped": 2},
                "no fill exists, counting words of any score: every word was tried. "
                "2 fills were left out, because the fill check found a dead end after each",
            ),
            ({"ended": "timed_out"}, "1 fill found before the time ran out. There may be others"),
            (
                {"ended": "timed_out", "fills": []},
                "no fill found before the time ran out. That proves nothing: there may be one",
            ),
            (
                {"ended": "timed_out", "fills": [], "dropped": 3},
                "no fill found that the fill check passes before the time ran out. That proves nothing: there may be one. "
                "3 fills were left out, because the fill check found a dead end after each",
            ),
            (
                {"ended": "no_word", "fills": [], "no_word": [SHORT]},
                "not searched, because no word fits 4 Down, counting words of any score",
            ),
            (
                {"ended": "no_word", "fills": [], "no_word": [SHORT, LONG]},
                "not searched, because no word fits 4 Down or 22 Across, " "counting words of any score",
            ),
            (
                {"ended": "dead_end", "fills": [], "dead_entry": SHORT},
                "not searched, because the grid is a dead end already, at 4 Down",
            ),
        ],
    )
    def test_how_it_ended_is_said_in_the_same_words_to_the_model_and_on_the_page(self, adapter, answer, said):
        run = self._run(adapter, answer)
        assert run["result"]["outcome"] == said
        assert run["summary"] == f"Searched rows 1 to 2, columns 1 to 2: {said}"

    def test_a_proof_with_words_kept_or_left_out_says_so(self, adapter):
        kept = {"row": 1, "col": 1, "direction": "down", "word": "SKEWERS"}
        for asked, more in (
            ({"keep": [kept]}, " and keeping SKEWERS"),
            ({"without": ["ARONI", "SELES"]}, " and leaving out ARONI and SELES"),
            ({"keep": [kept], "without": ["ARONI"]}, ", keeping SKEWERS and leaving out ARONI"),
        ):
            for answer, said in (({"fills": []}, "no fill exists"), ({}, "1 fill found, and no other exists")):
                run = self._run(adapter, answer, **asked)
                assert run["result"]["outcome"] == f"{said}, counting words of any score{more}: every word was tried"
            run = self._run(adapter, {"ended": "no_word", "fills": [], "no_word": [self.SHORT]}, **asked)
            assert run["result"]["outcome"] == (
                f"not searched, because no word fits 4 Down, counting words of any score{more}"
            )

    def test_a_dead_end_that_a_kept_word_makes_is_not_put_on_the_grid(self, adapter):
        kept = {"row": 1, "col": 1, "direction": "down", "word": "SKEWERS"}
        run = self._run(adapter, {"ended": "kept_dead_end", "fills": [], "dead_entry": self.SHORT}, keep=[kept])
        assert run["result"]["outcome"] == (
            "not searched, because keeping SKEWERS leaves a dead end, at 4 Down. The grid itself is not one"
        )

    def test_the_minimum_is_named_where_it_decides(self, adapter):
        tools = Tools(15, THEME, LISTS, GRID, FILL_LISTS, min_score=50)
        assert "counting words of 50 or more" in self._run(adapter, {"fills": []}, tools=tools)["summary"]

    def test_the_model_gets_the_ways_out_from_one_with_their_words_and_neither_cells_nor_letters(self, adapter):
        ways = _ways(
            take_back=_part([_taken("STORAGE")], tried=3),
            black_squares=_part([_black((0, 11), (14, 3))], tried=3, timed_out=True),
            minimum=_part([AT_45, UP_TO_4], tried=3),
        )
        words = [{"number": 1, "row": 1, "col": 1, "direction": "across", "word": "ABC", "score": 50}]
        fill = {"words": words}
        entry = _entry(20, "across", 6, 1, "STORAGE")
        assert self._run(adapter, {"fills": [], "ways_out": ways})["result"]["ways_out"] == {
            "take_back": _part([{"entry": entry, "cleared": [[6, 4], [6, 5]], "fill": fill}], tried=3),
            "black_squares": _part([{"squares": [[1, 12], [15, 4]], "fill": fill}], tried=3, timed_out=True),
            "minimum": _part([{"min_score": 45, "fill": fill}, {"any_score_up_to": 4, "fill": fill}], tried=3),
            "take_back_theme": None,
        }
        assert self._run(adapter, {"ways_out": None})["result"]["ways_out"] is None

    @pytest.mark.parametrize(
        "ways, said",
        [
            pytest.param(
                _ways(
                    take_back=_part([_taken("STORAGE")], tried=3),
                    black_squares=_part(tried=3),
                    minimum=_part([AT_45, UP_TO_4], tried=3),
                ),
                "Taking back STORAGE frees it. No black square inside the area frees it without erasing a letter. "
                "It fills at 45. It fills with any word in entries of up to 4 letters.",
                id="the answer of the page",
            ),
            pytest.param(
                _ways(
                    take_back=_part([_taken("STORAGE"), _taken("ASTI")], tried=3),
                    black_squares=_part([_black((0, 11), (14, 3)), _black((1, 12), (13, 2))], tried=3),
                ),
                "Taking back STORAGE or ASTI frees it. " "A black square at row 1, column 12 or at row 2, column 13 frees it.",
                id="several in one part",
            ),
            pytest.param(
                _ways(
                    take_back=_part(tried=3),
                    black_squares=_part(tried=3),
                    minimum=_part(tried=11),
                    take_back_theme=_part(tried=1),
                ),
                "No word crossing the area, theme words aside, frees it when taken back. "
                "No black square inside the area frees it without erasing a letter. No lower minimum frees it. "
                "No theme word crossing the area frees it when taken back.",
                id="every way tried to its end",
            ),
            pytest.param(
                _ways(
                    take_back=_part(tried=2, timed_out=True),
                    black_squares=_part(tried=2, timed_out=True),
                    minimum=_part(tried=2, timed_out=True),
                    take_back_theme=_part(tried=1, timed_out=True),
                ),
                "No word taken back was found that frees it: not every way was tried. "
                "No black square was found that frees it: not every way was tried. "
                "No lower minimum was found that frees it: not every way was tried. "
                "No theme word taken back was found that frees it: not every way was tried.",
                id="clocks ran out",
            ),
            pytest.param(
                _ways(black_squares=_part(timed_out=True)),
                "No black square was found that frees it: not every way was tried.",
                id="cut before the first trial",
            ),
            pytest.param(
                _ways(
                    take_back=_part([_taken("STORAGE")], tried=2, timed_out=True),
                    black_squares=_part([_black((0, 11))], tried=2, timed_out=True),
                    minimum=_part([UP_TO_4], tried=2, timed_out=True),
                ),
                "Taking back STORAGE frees it. A black square at row 1, column 12 frees it. "
                "It fills with any word in entries of up to 4 letters.",
                id="found before the clock ran out",
            ),
            pytest.param(
                _ways(minimum=_part([AT_45], tried=1), take_back_theme=_part([_taken("ONCEINABLUEMOON")], tried=1)),
                "It fills at 45. Taking back the theme word ONCEINABLUEMOON frees it.",
                id="a theme word, and parts with nothing to try",
            ),
            pytest.param(
                _ways(minimum=_part([AT_0, UP_TO_4], tried=12)),
                "It fills at 0. It fills with any word in entries of up to 4 letters.",
                id="a fill found at 0",
            ),
        ],
    )
    def test_the_outcome_says_what_each_part_of_the_ways_out_gave(self, adapter, ways, said):
        tools = Tools(15, THEME, LISTS, GRID, FILL_LISTS, min_score=50)
        run = self._run(adapter, {"fills": [], "ways_out": ways}, tools=tools)
        whole = f"no fill exists, counting words of 50 or more: every word was tried. {said}"
        assert run["result"]["outcome"] == whole
        assert run["summary"] == f"Searched rows 1 to 2, columns 1 to 2: {whole}"

    def test_the_ways_out_follow_the_sentence_about_fills_left_out(self, adapter):
        ways = _ways(take_back=_part([_taken("STORAGE")], tried=1))
        run = self._run(adapter, {"fills": [], "dropped": 2, "ways_out": ways})
        assert run["result"]["outcome"] == (
            "no fill exists, counting words of any score: every word was tried. "
            "2 fills were left out, because the fill check found a dead end after each. Taking back STORAGE frees it."
        )

    def test_a_refusal_of_the_command_is_a_failed_run_in_its_words(self, adapter):
        adapter.answer = {"success": False, "code": "INVALID_KEEP", "error": "SKEWERS does not fit ???"}
        run = _tools().run("search_area", self.ASKED)
        assert (run["failed"], run["summary"]) == (True, "SKEWERS does not fit ???")

    @pytest.mark.parametrize(
        "change",
        [
            {"top_left": {"row": 0, "col": 1}},
            {"bottom_right": {"row": 16, "col": 2}},
            {"top_left": {"row": 3, "col": 1}},
            {"top_left": {"row": 1, "col": 3}},
            {"keep": [{"row": 0, "col": 1, "direction": "down", "word": "ABC"}]},
            {"keep": [{"row": 1, "col": 1, "direction": "up", "word": "ABC"}]},
            {"without": "ARONI"},
        ],
    )
    def test_what_is_not_a_rectangle_of_the_grid_or_a_word_is_told_to_the_model_and_not_run(self, adapter, change):
        with pytest.raises(InputError):
            _tools().run("search_area", {**self.ASKED, **change})
        assert adapter.asked == []


def _defined(name):
    """Fail when there is no such tool: ``run`` raises ``InputError`` for that too, which is not the refusal meant."""
    assert name in [tool["name"] for tool in TOOLS]


def _asked_place(word, row, col, direction):
    return {"word": word, "row": row, "col": col, "direction": direction}


def _tried_place(word, number, row, col, direction, black_squares=()):
    """A place as ``theme try`` prints it, counted from 0."""
    crossed = {"number": 22, "row": row, "col": col + 1, "direction": "across", "length": 5}
    return {
        "word": word,
        "number": number,
        "row": row,
        "col": col,
        "direction": direction,
        "length": len(word),
        "black_squares": [list(square) for square in black_squares],
        "edge_to_edge": 0,
        "crossings": [{**crossed, "count": 3, "count_any": 5, "finished": False}],
    }


def _dead_entry(number, row, col):
    return {"number": number, "row": row, "col": col, "direction": "across", "length": 5, "pattern": "?????"}


HAIL = _tried_place("HAIL", 23, 4, 9, "down", black_squares=[(3, 9), (11, 5)])
TRIED = {
    "success": True,
    "places": [HAIL],
    "dead_end": True,
    "dead_end_any": False,
    "dead_entry": _dead_entry(17, 2, 0),
    "before": {"dead_end": True, "dead_entry": _dead_entry(40, 6, 1)},
}


class TestTryPlaces:
    ASKED = {"places": [_asked_place("HAIL", 5, 10, "down")]}

    def test_the_places_go_to_the_command_counted_from_zero_with_the_turns_lists_and_score(self, adapter):
        adapter.answer = TRIED
        tools = Tools(15, THEME, LISTS, GRID, FILL_LISTS, min_score=50, any_score_up_to=3)
        asked = [_asked_place("HAIL", 5, 10, "down"), _asked_place("Fog", 1, 2, "across")]
        tools.run("try_places", {"places": asked})
        ((document, lists, places),) = adapter.asked
        assert (document["size"], document["grid"]) == (15, GRID)
        assert lists == FILL_LISTS
        assert places == [[4, 9, "down", "HAIL"], [0, 1, "across", "Fog"]]
        assert (adapter.min_score, adapter.any_score_up_to) == (50, 3)

    def test_the_result_is_the_commands_counted_from_one_with_the_words_it_counted(self, adapter):
        adapter.answer = TRIED
        run = Tools(15, THEME, LISTS, GRID, FILL_LISTS, min_score=50).run("try_places", self.ASKED)
        place = {
            **HAIL,
            "row": 5,
            "col": 10,
            "black_squares": [[4, 10], [12, 6]],
            "crossings": [{**HAIL["crossings"][0], "row": 5, "col": 11}],
        }
        assert run == {
            "type": "tool",
            "name": "try_places",
            "summary": "Tried HAIL at 23 Down",
            "failed": False,
            "result": {
                **TRIED,
                "places": [place],
                "dead_entry": _dead_entry(17, 3, 1),
                "before": {"dead_end": True, "dead_entry": _dead_entry(40, 7, 2)},
                "counted": "words of 50 or more",
            },
        }

    def test_several_places_are_named_in_one_line(self, adapter):
        places = [HAIL, _tried_place("FOG", 4, 0, 0, "across"), _tried_place("SNOW", 31, 8, 2, "across")]
        adapter.answer = {**TRIED, "places": places}
        asked = [_asked_place(p["word"], p["row"] + 1, p["col"] + 1, p["direction"]) for p in places]
        run = _tools().run("try_places", {"places": asked})
        assert run["summary"] == "Tried 3 words: HAIL at 23 Down, FOG at 4 Across, SNOW at 31 Across"

    def test_an_empty_list_runs_no_command(self, adapter):
        run = _tools().run("try_places", {"places": []})
        assert (run["result"], run["summary"], run["failed"]) == ({"places": []}, "Tried no place", False)
        assert adapter.asked == []

    def test_a_refusal_is_a_failed_run_with_the_commands_sentence(self, adapter):
        said = "HAIL cannot go down from row 5, column 10: Cannot place 'H' at (5, 10): cell is black."
        adapter.answer = {"success": False, "code": "PLACEMENT_CONFLICT", "error": said, "refused": []}
        run = _tools().run("try_places", self.ASKED)
        assert (run["failed"], run["summary"]) == (True, said)
        assert "counted" not in run["result"]

    def test_the_places_a_refusal_lists_are_counted_from_one_with_their_reasons_as_said(self, adapter):
        said = "HAIL cannot go down from row 5, column 10: Cannot place 'H' at (4, 9): cell is black."
        reasons = ["Cannot place 'H' at (4, 9): cell is black."]
        hail = {"word": "HAIL", "row": 4, "col": 9, "direction": "down", "conflicts": reasons}
        fog = {"word": "FOG", "row": 0, "col": 1, "direction": "across", "conflicts": ["a", "b"]}
        answer = {"success": False, "code": "PLACEMENT_CONFLICT", "error": said, "refused": [hail, fog]}
        adapter.answer = copy.deepcopy(answer)
        run = _tools().run("try_places", self.ASKED)
        assert run["result"]["refused"] == [{**hail, "row": 5, "col": 10}, {**fog, "row": 1, "col": 2}]
        assert (run["failed"], run["summary"]) == (True, said)

    def test_a_refusal_names_lists_and_not_paths(self, adapter):
        error = "cannot read /srv/lists/comprehensive.txt"
        adapter.answer = {"success": False, "code": "INVALID_WORDLIST", "error": error}
        run = _tools().run("try_places", self.ASKED)
        assert run["summary"] == "cannot read comprehensive"
        assert "/srv" not in json.dumps(run)

    def test_a_command_that_breaks_is_a_failed_run(self, adapter):
        adapter.answer = OSError("/srv/lists is gone")
        run = _tools().run("try_places", self.ASKED)
        assert run["failed"] is True
        assert "failed" in run["summary"]
        assert "/srv" not in json.dumps(run)

    @pytest.mark.parametrize(
        "square", [{"row": 0}, {"row": 16}, {"col": 0}, {"col": 16}], ids=["row 0", "row 16", "column 0", "column 16"]
    )
    def test_a_place_outside_the_grid_is_told_to_the_model_and_not_run(self, adapter, square):
        adapter.answer = TRIED
        place = {**_asked_place("HAIL", 5, 10, "down"), **square}
        with pytest.raises(InputError, match="from 1 to 15"):
            _tools().run("try_places", {"places": [_asked_place("FOG", 1, 1, "across"), place]})
        assert adapter.asked == []

    @pytest.mark.parametrize(
        "arguments",
        [
            {},
            {"places": "HAIL"},
            {"places": [["HAIL", 5, 10, "down"]]},
            {"places": [{"word": "HAIL", "row": 5, "col": 10}]},
            {"places": [_asked_place("HAIL", 5, 10, "up")]},
            {"places": [_asked_place("HAIL", "5", 10, "down")]},
            {"places": [_asked_place(7, 5, 10, "down")]},
            {"places": [{**_asked_place("HAIL", 5, 10, "down"), "why": ""}]},
        ],
    )
    def test_an_input_that_is_not_as_defined_is_not_run(self, adapter, arguments):
        _defined("try_places")
        adapter.answer = TRIED
        with pytest.raises(InputError):
            _tools().run("try_places", arguments)
        assert adapter.asked == []


def _fit_place(row, col, direction, dead_end=False, edge=0, room=7, crossings=()):
    """A place as ``theme fit`` prints it, counted from 0."""
    return {
        "row": row,
        "col": col,
        "direction": direction,
        "dead_end": dead_end,
        "dead_end_any": dead_end,
        "room": None if dead_end is not False else room,
        "crossings": list(crossings),
        "edge_to_edge": edge,
    }


def _fit(*entries, on_grid=0, **more):
    found = [
        {"index": i, "text": text, "normalized": text.upper().replace(" ", ""), "length": length, "places": places}
        for i, (text, length, places) in enumerate(entries)
    ]
    counts = {"words": on_grid, "of": on_grid + len(found), "squares": 3 * on_grid}
    placed = [
        {"index": len(found) + i, "text": "Ice", "normalized": "ICE", "length": 3, "row": i, "col": 0, "direction": "across"}
        for i in range(on_grid)
    ]
    return {**NO_FIT, "counts": counts, "on_grid": placed, "entries": found, **more}


def _crossed(row, col, count, count_any, finished):
    return {"row": row, "col": col, "direction": "down", "count": count, "count_any": count_any, "finished": finished}


class TestThemePlaces:
    def _word(self, adapter, *places):
        adapter.fit_answer = _fit(("Ice Storm", 8, list(places)))
        (word,) = _tools().run("theme_places", {})["result"]["words"]
        return word

    def test_it_asks_for_the_fit_of_the_set_on_the_grid_with_the_turns_lists_and_score(self, adapter):
        Tools(15, THEME, LISTS, GRID, FILL_LISTS, min_score=50, any_score_up_to=3).run("theme_places", {})
        ((document, lists, min_score, any_score_up_to),) = adapter.fitted
        assert document == {"size": 15, "grid": GRID, "theme": THEME}
        assert (lists, min_score, any_score_up_to) == (FILL_LISTS, 50, 3)

    def test_the_result_counted_from_one(self, adapter):
        dead = {"row": 2, "col": 0, "direction": "across", "length": 5, "pattern": "Q????", "cells": [[2, 0]]}
        place = _fit_place(3, 8, "down", room=12, crossings=[_crossed(3, 8, 12, 14, False)])
        adapter.fit_answer = _fit(("Ice Storm", 8, [place]), refuted=True, dead_entry=dead, timed_out=True)
        run = Tools(15, THEME, LISTS, GRID, FILL_LISTS, min_score=50).run("theme_places", {})
        assert (run["name"], run["failed"]) == ("theme_places", False)
        result = run["result"]
        assert set(result) == {"words", "timed_out", "refuted", "dead_entry", "counted"}
        assert (result["timed_out"], result["refuted"], result["counted"]) == (True, True, "words of 50 or more")
        entry = result["dead_entry"]
        assert (entry["row"], entry["col"], entry["direction"], entry["pattern"]) == (3, 1, "across", "Q????")
        assert result["words"] == [
            {
                "text": "Ice Storm",
                "length": 8,
                "total": 1,
                "dead_ends": 0,
                "not_judged": 0,
                "places": [
                    {
                        "row": 4,
                        "col": 9,
                        "direction": "down",
                        "dead_end": False,
                        "dead_end_any": False,
                        "room": 12,
                        "finishes": [],
                    }
                ],
            }
        ]

    def test_finishes_names_the_crossing_entries_the_word_ends_as_no_word_of_the_lists_counted(self, adapter):
        crossings = [
            _crossed(0, 0, 0, 1, True),  # a word under the minimum
            _crossed(0, 1, 0, 0, True),  # in no list
            _crossed(0, 2, 1, 1, True),  # a word
            _crossed(0, 3, 4, 4, False),  # still open
            _crossed(0, 4, 0, None, True),  # the time ran out before the words of any score were counted
        ]
        (place,) = self._word(adapter, _fit_place(4, 0, "across", room=0, crossings=crossings))["places"]
        assert place["finishes"] == [
            {"row": 1, "col": 1, "direction": "down", "in_lists": True},
            {"row": 1, "col": 2, "direction": "down", "in_lists": False},
            {"row": 1, "col": 5, "direction": "down"},
        ]

    def test_a_dead_end_at_the_minimum_gives_no_count_so_finishes_none(self, adapter):
        dead = {**_fit_place(4, 0, "across", True, crossings=[_crossed(0, 0, None, 0, True)]), "dead_end_any": False}
        (place,) = self._word(adapter, dead)["places"]
        assert (place["dead_end"], place["dead_end_any"], place["room"], place["finishes"]) == (True, False, None, [])

    def test_a_place_not_judged_has_no_figure_and_no_dead_end(self, adapter):
        word = self._word(adapter, _fit_place(0, 1, "across", dead_end=True, edge=9))
        assert word["places"] == [{"row": 1, "col": 2, "direction": "across", "not_judged": 9}]
        assert (word["total"], word["dead_ends"], word["not_judged"]) == (1, 0, 1)

    def test_the_places_not_judged_move_to_just_before_the_dead_ends_and_five_are_kept(self, adapter):
        # In theme fit's order: those that hold, then the dead ends. The row of each place tells them apart.
        places = [
            _fit_place(0, 0, "across", edge=2),
            _fit_place(1, 0, "across"),
            _fit_place(2, 0, "across", edge=1),
            _fit_place(3, 0, "across"),
            _fit_place(4, 0, "across"),
            _fit_place(5, 0, "across"),
            _fit_place(6, 0, "across", dead_end=True, edge=3),
            _fit_place(7, 0, "across", dead_end=True),
            _fit_place(8, 0, "across", dead_end=True),
        ]
        word = self._word(adapter, *places)
        assert [place["row"] for place in word["places"]] == [2, 4, 5, 6, 1]
        assert (word["total"], word["dead_ends"], word["not_judged"]) == (9, 2, 3)

    def test_those_not_judged_stand_after_a_place_not_tried_and_before_the_dead_ends(self, adapter):
        places = [
            _fit_place(0, 0, "across", edge=2),
            _fit_place(1, 0, "across"),
            _fit_place(2, 0, "across", dead_end=None),
            _fit_place(3, 0, "across", dead_end=True),
        ]
        word = self._word(adapter, *places)
        assert [place["row"] for place in word["places"]] == [2, 3, 1, 4]
        assert [place.get("dead_end", "not judged") for place in word["places"]] == [False, None, "not judged", True]
        assert (word["total"], word["dead_ends"], word["not_judged"]) == (4, 1, 1)

    @pytest.mark.parametrize(
        "fit, line",
        [
            (_fit(("Fog", 3, []), ("Hail", 4, []), on_grid=1), "Looked for places: 2 theme words not on the grid"),
            (_fit(("Fog", 3, []), on_grid=1), "Looked for places: 1 theme word not on the grid"),
            (_fit(on_grid=2), "Looked for places: every theme word is on the grid"),
            (NO_FIT, "Looked for places: no theme word"),
        ],
        ids=["two off the grid", "one", "all on it", "a set that counts none"],
    )
    def test_the_line(self, adapter, fit, line):
        adapter.fit_answer = fit
        assert _tools().run("theme_places", {})["summary"] == line

    def test_a_refusal_is_a_failed_run_that_names_lists_and_not_paths(self, adapter):
        error = "cannot read /srv/lists/comprehensive.txt"
        adapter.fit_answer = {"success": False, "code": "INVALID_WORDLIST", "error": error}
        run = _tools().run("theme_places", {})
        assert (run["failed"], run["summary"]) == (True, "cannot read comprehensive")
        assert "/srv" not in json.dumps(run)

    def test_a_command_that_breaks_is_a_failed_run(self, adapter):
        adapter.fit_answer = subprocess.TimeoutExpired(["/srv/cli"], 60)
        run = _tools().run("theme_places", {})
        assert run["failed"] is True
        assert "took too long" in run["summary"]
        assert "/srv" not in json.dumps(run)

    def test_it_takes_nothing(self, adapter):
        _defined("theme_places")
        with pytest.raises(InputError):
            _tools().run("theme_places", {"word": "Fog"})
        assert adapter.fitted == []


def _row(index, text, status):
    normalized = text.upper().replace(" ", "")
    return {"index": index, "text": text, "normalized": normalized, "length": len(normalized), "status": status}


class TestPlacesInTheGrid:
    """``places_in_grid`` on the proposed entries of ``theme_report`` (plan of 2026-12-22, section C, point 18)."""

    # The report on THEME's two entries and then these, so a candidate's place in the report is not its place alone.
    CANDIDATES = ["Moon Rocks", "Star Trek", "Solar Eclipse", "Ox", "Abcdefghijklmnop", "Comet", "Nova"]
    STATUSES = ["orphan", "aside", "paired", "orphan", "duplicate", "too_short", "too_long", "orphan", "paired"]
    ROWS = list(map(_row, range(9), ["Solar Eclipse", "Moon River", *CANDIDATES], STATUSES))
    LIVE = [_fit_place(row, 0, "across") for row in range(3)]
    DEAD = _fit_place(9, 0, "across", dead_end=True)
    UNTRIED = _fit_place(8, 0, "across", dead_end=None)

    def _fit_of_the_candidates(self):
        """``theme fit`` on the candidates alone, where "Solar Eclipse" repeats nothing and "Comet" is in the grid."""
        entries = [
            {"index": 0, "text": "Moon Rocks", "places": [*self.LIVE, self.DEAD]},
            {"index": 1, "text": "Star Trek", "places": [self.DEAD, self.DEAD]},
            {"index": 2, "text": "Solar Eclipse", "places": self.LIVE},
            {"index": 6, "text": "Nova", "places": [*self.LIVE, self.UNTRIED]},
        ]
        for entry in entries:
            form = entry["text"].upper().replace(" ", "")
            entry.update(normalized=form, length=len(form))
        comet = {"index": 5, "text": "Comet", "normalized": "COMET", "length": 5, "row": 0, "col": 0, "direction": "across"}
        return {**NO_FIT, "on_grid": [comet], "entries": entries, "timed_out": True}

    def _report(self):
        return {**REPORT, "entries": copy.deepcopy(self.ROWS)}

    def _counting(self, **score):
        tools = Tools(15, THEME, LISTS, GRID, FILL_LISTS, **score)
        assert tools.counts_places is False
        tools.counts_places = True
        return tools

    def test_it_is_off_until_the_turn_sets_it(self, adapter):
        tools = _tools()
        assert tools.counts_places is False
        adapter.answer = self._report()
        adapter.fit_answer = self._fit_of_the_candidates()
        run = tools.run("theme_report", {"candidates": self.CANDIDATES})
        assert adapter.fitted == []
        assert run["result"] == self._report()

    def test_the_look_is_one_fit_of_the_candidates_alone(self, adapter):
        rows = [*self.ROWS[:2], _row(2, "Moon Rocks", "paired"), _row(3, "Comet", "orphan")]
        adapter.answer = {**REPORT, "entries": copy.deepcopy(rows)}
        self._counting(min_score=50, any_score_up_to=3).run("theme_report", {"candidates": ["Moon Rocks", "Comet"]})
        ((document, lists, min_score, any_score_up_to),) = adapter.fitted
        assert (document["size"], document["grid"]) == (15, GRID)
        assert document["theme"]["entries"] == [{"text": "Moon Rocks"}, {"text": "Comet"}]
        assert (lists, min_score, any_score_up_to) == (FILL_LISTS, 50, 3)

    def test_who_gets_a_count_and_what_it_counts(self, adapter):
        adapter.answer = self._report()
        adapter.fit_answer = self._fit_of_the_candidates()
        run = self._counting().run("theme_report", {"candidates": self.CANDIDATES})
        given = {row["index"]: row["places_in_grid"] for row in run["result"]["entries"] if "places_in_grid" in row}
        # Moon Rocks: three places and a dead end. Star Trek: dead ends only. Every other entry has no such key: the
        # set's own, the repeat, too short, too long, the one in the grid and the one with a place not tried.
        assert given == {2: 3, 3: 0}
        assert [{k: v for k, v in row.items() if k != "places_in_grid"} for row in run["result"]["entries"]] == self.ROWS
        assert run["summary"] == "Checked 7 entries with your set"

    @pytest.mark.parametrize("dead_end", [True, False], ids=["a dead end", "no dead end"])
    def test_a_place_that_cannot_be_judged_leaves_its_entry_without_the_key(self, adapter, dead_end):
        rows = [*self.ROWS[:2], _row(2, "Moon Rocks", "paired"), _row(3, "Star Trek", "orphan")]
        adapter.answer = {**REPORT, "entries": copy.deepcopy(rows)}
        unjudged = _fit_place(5, 0, "across", dead_end=dead_end, edge=1)
        adapter.fit_answer = _fit(("Moon Rocks", 9, [*self.LIVE, unjudged]), ("Star Trek", 8, [self.LIVE[0], self.DEAD]))
        run = self._counting().run("theme_report", {"candidates": ["Moon Rocks", "Star Trek"]})
        given = {row["index"]: row["places_in_grid"] for row in run["result"]["entries"] if "places_in_grid" in row}
        assert given == {3: 1}

    def test_with_no_candidates_there_is_no_look(self, adapter):
        adapter.answer = REPORT
        tools = self._counting()
        tools.run("theme_report", {"candidates": []})
        assert adapter.fitted == []
        tools.run("theme_report", {"candidates": ["Moon Rocks"]})
        assert len(adapter.fitted) == 1

    @pytest.mark.parametrize(
        "failure",
        [
            {"success": False, "code": "INVALID_WORDLIST", "error": "cannot read /srv/lists/comprehensive.txt"},
            subprocess.TimeoutExpired(["/srv/cli"], 60),
            OSError("/srv/lists is gone"),
        ],
        ids=["a refusal", "a timeout", "a command that breaks"],
    )
    def test_a_look_that_fails_leaves_the_report_as_it_was(self, adapter, failure):
        adapter.answer = self._report()
        adapter.fit_answer = failure
        run = self._counting().run("theme_report", {"candidates": self.CANDIDATES})
        assert len(adapter.fitted) == 1
        assert (run["result"], run["failed"], run["summary"]) == (self._report(), False, "Checked 7 entries with your set")
