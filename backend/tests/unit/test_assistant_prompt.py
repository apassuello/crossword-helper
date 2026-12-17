"""What the model is told about its tools and notes (theme-assistant spec, sections 4.1 and 4.6)."""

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
