"""What the model is told about its tools and notes (theme-assistant spec, sections 4.1 and 4.6)."""

import json
import re
from pathlib import Path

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


# The app's own swap of two theme words: the line over its buttons, and where the app holds its labels.
SWAP_LINE = "Swap … with:"
REPAIR_MOVES = Path(__file__).resolve().parents[3] / "src" / "components" / "bench" / "RepairMoves.jsx"


def _passage(text, mark):
    """The paragraphs and list items of ``text`` that hold ``mark``, each in one line, joined; "" when none does.

    One ends at a blank line, at a heading or at the next item that starts at the left edge, so an item's indented
    lines belong to it and its neighbours do not.
    """
    blocks = [[]]
    for line in text.splitlines():
        heading = line.startswith("#")
        if heading or not line.strip() or re.match(r"([-*]|\d+\.) ", line):
            blocks.append([])
        if not heading:
            blocks[-1].append(line)
    joined = (" ".join(" ".join(block).split()) for block in blocks)
    return " ".join(block for block in joined if mark in block)


def test_the_prompt_names_the_apps_own_swap():
    """In a paragraph of SYSTEM, which is sent whether or not a note is read."""
    passage = _passage(SYSTEM, SWAP_LINE)
    missing = [shown for shown in (SWAP_LINE, "Grid tool", "Repair moves") if shown not in passage]
    assert not missing, f"the prompt's passage on the swap does not name {missing}"
    missing = [term for term in ("marked", "complete", "refuse", "crossing", "letters") if term not in passage.lower()]
    if not re.search(r"one length|same length|equal length", passage):
        missing.append("one length")
    assert not missing, f"the prompt alone does not say when the swap is offered and refused: {missing}"


TOLD_OF_SWAPS = {"the prompt": SYSTEM, "the note fill-dead-end": NOTES["fill-dead-end"]["text"]}


def _on_swaps(text):
    """The paragraphs and list items of ``text`` that speak of a swap, in either case of the word."""
    return _passage(text.replace("Swap", "swap"), "swap")


@pytest.mark.parametrize("where", TOLD_OF_SWAPS)
def test_nothing_says_that_a_swap_cannot_be_tried(where):
    passage = _on_swaps(TOLD_OF_SWAPS[where])
    assert passage, f"{where} no longer speaks of a swap"
    assert "No tool tries a swap" not in " ".join(TOLD_OF_SWAPS[where].split())
    assert "exception" not in passage, f"{where} still makes a swap an exception"


@pytest.mark.parametrize("where", TOLD_OF_SWAPS)
def test_a_swap_is_tried_with_grid_report_before_it_is_proposed(where):
    passage = _on_swaps(TOLD_OF_SWAPS[where])
    facts = {
        "the tool": r"grid_report",
        "its field": r"""[`"]swap[`"]""",
        "before proposing": r"\bbefore\b",
        "done": r"\bdone\b",
        "why": r"\bwhy\b",
        "blocked": r"\bblocked\b",
        "refuted": r"\brefuted\b",
        "dead_entry": r"\bdead_entry\b",
        "the app refuses it too": r"\brefuses\b",
        "the Grid tool": r"Grid tool",
        "no promise of a fill": r"promise|can be filled",
        "no card": r"\bcards?\b",
    }
    missing = [fact for fact, said in facts.items() if not re.search(said, passage)]
    assert not missing, f"{where} does not say, where it speaks of a swap: {missing}"


def test_the_dead_end_note_names_the_swap_and_how_to_take_it_back():
    passage = _passage(NOTES["fill-dead-end"]["text"], SWAP_LINE)
    missing = [shown for shown in (SWAP_LINE, "Grid tool", "Repair moves") if shown not in passage]
    assert not missing, f"the note's passage on the swap does not name {missing}"
    assert re.search(r"\bone `?Undo\b", passage, re.IGNORECASE), "the passage does not say that one Undo takes it back"


def test_the_dead_end_note_says_when_the_swap_is_offered_and_when_it_is_refused():
    passage = _passage(NOTES["fill-dead-end"]["text"], SWAP_LINE)
    missing = [term for term in ("both", "marked", "complete") if term not in passage.lower()]
    if not re.search(r"same length|equal length|as many letters", passage):
        missing.append("the same length")
    assert not missing, f"the passage does not give the button's conditions: {missing}"
    missing = [term for term in ("crossing", "letters", "unmark") if term not in passage.lower()]
    # "cleared" also says that the two words stay, so it is not the remedy.
    if not re.search(r"\bclears?\b", passage, re.IGNORECASE):
        missing.append("clears")
    if "Not swapped" not in passage:
        missing.append("Not swapped")
    assert not missing, f"the passage does not say when the app refuses and what to do then: {missing}"


def test_the_repair_note_sends_a_swap_to_the_dead_end_note():
    assert "fill-dead-end" in _passage(NOTES["repair"]["text"].lower(), "swap")


def _gone_from_the_app(source):
    """Which of the quoted labels ``source``, the text of the app's component, no longer shows."""
    shown = {"Repair moves": r">Repair moves<", "Swap … with:": r"`Swap \$\{[^}]+\} with:`", "Not swapped": r"`Not swapped:"}
    return [label for label, pattern in shown.items() if not re.search(pattern, source)]


def test_the_app_still_shows_the_labels_of_the_swap_that_the_model_is_told():
    gone = _gone_from_the_app(REPAIR_MOVES.read_text(encoding="utf-8"))
    assert not gone, f"{REPAIR_MOVES.name} no longer shows {gone}"
