"""What the model is told about its tools and notes (theme-assistant spec, sections 4.1 and 4.6)."""

import json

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
