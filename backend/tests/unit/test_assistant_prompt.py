"""What the model is told about its tools and notes (theme-assistant spec, sections 4.1 and 4.6)."""

import json
import re

import pytest

from backend.assistant.commands import COMMANDS
from backend.assistant.prompt import SYSTEM, user_message
from backend.assistant.tools import NOTES, TOOLS

THEME = {"entries": [{"text": "Moon"}]}


def test_the_index_holds_each_notes_name_and_when_to_read_it():
    assert list(NOTES) == sorted(NOTES)
    assert {"expand", "repair"} <= set(NOTES)
    for name, note in NOTES.items():
        assert f"{name}: {note['when']}" in SYSTEM
        assert note["text"] not in SYSTEM


def test_the_prompt_speaks_of_every_tool_and_of_the_phrase_list():
    for tool in TOOLS:
        assert tool["name"] in SYSTEM
    assert "broda" in SYSTEM


def test_the_prompt_and_the_note_on_placing_name_the_tools_for_places():
    assert "try_places" in SYSTEM
    assert "theme_places" in SYSTEM
    assert "try_places" in NOTES["placing-theme"]["text"]


def test_each_command_sends_the_model_to_the_note_of_its_name_and_the_note_is_there():
    for name, command in COMMANDS.items():
        assert f"Follow the note {name}." in command["text"]
        assert "Read the note" not in command["text"]
        assert name in NOTES


def _texts(message):
    return [block["text"] for block in message["content"]]


def _note(name):
    return f"The note {name}:\n{NOTES[name]['text']}"


def test_a_buttons_message_carries_its_note_after_the_typed_words():
    texts = _texts(user_message("Moon", 15, THEME, "expand", "STATE", earlier=[]))
    assert texts[:3] == [COMMANDS["expand"]["text"], "Moon", _note("expand")]
    assert texts[-1] == "STATE"
    assert len(texts) == 5


def test_a_button_with_no_typed_words_carries_its_note_after_its_text():
    assert _texts(user_message("", 15, THEME, "prune", "STATE", earlier=[]))[:2] == [COMMANDS["prune"]["text"], _note("prune")]


def test_typed_words_alone_carry_no_note():
    assert len(_texts(user_message("Moon", 15, THEME, None, "STATE", earlier=[]))) == 3


def _read_note_result(name, text):
    return {
        "role": "user",
        "content": [{"type": "tool_result", "tool_use_id": "t1", "content": json.dumps({"name": name, "text": text})}],
    }


@pytest.mark.parametrize(
    "earlier",
    [
        [user_message("", 15, THEME, "expand", "OLD", earlier=[])],
        [_read_note_result("expand", NOTES["expand"]["text"])],
    ],
    ids=["given by a button", "read by the tool"],
)
def test_a_note_the_conversation_holds_is_not_given_again(earlier):
    texts = _texts(user_message("Sun", 15, THEME, "expand", "STATE", earlier=earlier))
    assert _note("expand") not in texts
    assert texts[:2] == [COMMANDS["expand"]["text"], "Sun"]


@pytest.mark.parametrize(
    "earlier",
    [
        [user_message("", 15, THEME, "repair", "OLD", earlier=[])],
        [_read_note_result("repair", NOTES["repair"]["text"])],
        [_read_note_result("expand", "an older wording of the note")],
        [{"role": "user", "content": "Not a list of blocks"}],
        [{"role": "user", "content": [{"type": "tool_result", "tool_use_id": "t1", "content": "not json"}]}],
    ],
    ids=["another button's note", "another note read", "an older wording", "a plain text", "a result not in JSON"],
)
def test_anything_else_in_the_conversation_does_not_count_as_the_note(earlier):
    assert _note("expand") in _texts(user_message("Sun", 15, THEME, "expand", "STATE", earlier=earlier))


def test_the_prompt_says_the_grid_comes_with_every_message_and_no_longer_that_it_does_not():
    assert "the grid's state" in SYSTEM
    assert "which those messages do not hold" not in SYSTEM
    assert "Call it before you say anything about the grid" not in SYSTEM


def test_a_fact_the_newest_state_gives_needs_no_tool_to_be_stated():
    assert "unless a tool result in this conversation, or the grid's state in the newest message, says so" in SYSTEM


def test_the_prompt_says_what_no_word_left_means_under_a_minimum_score():
    assert '"counted" says which words' in SYSTEM
    assert "words of a lower score may still fit" in SYSTEM


def test_the_rules_on_trying_squares_are_kept_word_for_word():
    assert "Propose no black square that grid_report has not tried in this answer." in SYSTEM
    assert "Propose to open or to move no square that a try has not opened in this answer" in SYSTEM


def test_the_prompt_says_what_an_ended_search_proves_and_what_it_does_not():
    assert '"outcome" says how the search ended' in SYSTEM
    assert "never that there is no fill" in SYSTEM
    assert "Name no word for the grid that search_area has not returned" in SYSTEM


@pytest.mark.parametrize("name", ["black-squares", "placing-theme"])
def test_a_note_that_looks_at_the_grid_reads_the_state_first(name):
    text = NOTES[name]["text"]
    assert "the grid's state" in text
    assert text.index("the grid's state") < text.index("grid_report")


# Keys that a tool's result holds and that a note names in backticks. They are not tools.
RESULT_KEYS = {"dead_entry", "differ_in", "in_lists", "theme_size", "too_long", "too_short", "usual_limits"}


def _said(name):
    """The note's text with its line breaks taken as spaces, so that a quoted line is found across them."""
    return " ".join(NOTES[name]["text"].split())


def test_no_note_quotes_a_line_the_word_list_no_longer_shows():
    """Plan 2 of milestone 3, "From the branch's one review", item 1: the notes are read to the model at run time."""
    gone = ("Checking which words would block the grid", "Not every word below was checked")
    quoted = [(name, line) for name in NOTES for line in gone if line in _said(name)]
    assert not quoted, f"notes quote a line the screen no longer shows: {quoted}"


@pytest.mark.parametrize("name", ["fill-order", "open-corner"])
def test_a_note_that_sends_to_the_word_list_says_what_it_shows_now(name):
    """The same item: these two notes send the constructor to the list headed "Words for"."""
    missing = [shown for shown in ("Check more", "Trying the words…") if shown not in _said(name)]
    assert not missing, f"the note {name} does not name {missing}"


def test_a_note_names_no_tool_that_does_not_exist():
    """Every lowercase snake_case word in backticks, in any note, is a tool in ``TOOLS`` or a result key of ``RESULT_KEYS``.

    "Looks like a tool" is any such word, and the rule fails closed: a tool the model has no definition for, such as
    ``rank_words``, is a hit unless someone adds it to ``RESULT_KEYS`` knowingly. A note name (``fill-dead-end``, with
    hyphens) or a control (``Tightest``, ``Save grid``) is not snake_case and is not looked at.
    """
    tools = {tool["name"] for tool in TOOLS}
    snake_case = re.compile(r"`([a-z]+(?:_[a-z]+)+)`")
    named = {(name, word) for name, note in NOTES.items() for word in snake_case.findall(note["text"])}
    assert named, "no note names a tool in backticks: the pattern no longer matches anything"
    assert {word for _, word in named} & tools, "no note names a real tool: the pattern is blind to them"
    unknown = {(name, word) for name, word in named if word not in tools | RESULT_KEYS}
    assert not unknown, f"notes name a tool or key that does not exist: {sorted(unknown)}"
