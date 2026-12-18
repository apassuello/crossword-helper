"""What the model is told about its tools and notes (theme-assistant spec, sections 4.1 and 4.6)."""

from backend.assistant.commands import COMMANDS
from backend.assistant.prompt import SYSTEM
from backend.assistant.tools import NOTES, TOOLS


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
        assert f"Read the note {name} first." in command["text"]
        assert name in NOTES
