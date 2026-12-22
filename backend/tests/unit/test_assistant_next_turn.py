"""
A turn that carries ``next``, the next step the app names (``docs/superpowers/plans/2026-12-22-assistant-five-pieces.md``,
section A, points 7 and 11), with the stand-in of ``assistant_stand_in`` in place of the API.

The set is empty and the grid blank unless a test says otherwise: a ``next`` needs nothing of either.
"""

import json

import pytest

from backend.app import create_app
from backend.assistant.commands import COMMANDS
from backend.assistant.state import GridState
from backend.assistant.tools import NOTES
from backend.tests.assistant_stand_in import StandIn, reply

pytest.importorskip("anthropic", minversion="2.22.0")

URL = "/api/assistant/turns"
NO_SET = {"entries": []}
SET = {"entries": [{"text": "Solar Eclipse"}]}
BLANK = [["."] * 15 for _ in range(15)]
BEGUN = [["#"] + ["."] * 14, *BLANK[1:14], ["."] * 14 + ["#"]]
BODY = {"size": 15, "theme": NO_SET, "grid": BLANK}
STATE = GridState("The grid as it stands with this message (stand-in).", "black squares 0 · words 30", True)

# Each step that has a note, with a line of that step and the note, written out from the plan's table.
STEPS = {
    "partner": ("Next: a partner for SECONDWIND, 10 letters.", "repair"),
    "place": ("Next: place the theme. 1 of 3 on the grid.", "placing-theme"),
    "squares": ("Next: black squares. 12 in, 38 is the usual maximum.", "black-squares"),
    "mend": ("Next: mend the pattern. 2 entries under three letters.", "black-squares"),
    "dead_end": ("Next: a way out of the dead end at 17 Across.", "fill-dead-end"),
    "words": ("Next: 2 theme words still to place: HAIL, FOG.", "placing-theme"),
    "fill": ("Next: fill. The tightest entry is 35 Down, 44 words left.", "fill-order"),
    "review": ("Next: review the full grid. 1 word is in none of your lists.", "full-grid"),
}


def _next(step):
    return {"step": step, "text": STEPS[step][0]}


def _sentence(step):
    """Point 7's message, word for word, with the whole line in its quotes."""
    text, note = STEPS[step]
    return f'The app names this next step: "{text}". What should I do? Follow the note {note}.'


def _note(step):
    name = STEPS[step][1]
    return f"The note {name}:\n{NOTES[name]['text']}"


def _blocks(*said, theme=NO_SET):
    """The content of one message to the model: what was said, then the size and set, then the state."""
    data = json.dumps({"size": 15, "theme": theme}, ensure_ascii=False)
    texts = [*said, f"The grid size and the theme set now: {data}", STATE.text]
    return [{"type": "text", "text": text} for text in texts]


@pytest.fixture(autouse=True)
def state(monkeypatch):
    monkeypatch.setattr("backend.assistant.loop.read_state", lambda *given: STATE)


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr("backend.api.assistant_routes.missing_items", lambda: [])
    with create_app(testing=True).test_client() as c:
        yield c


@pytest.fixture
def model(monkeypatch):
    """A stand-in that answers with ``replies`` in turn, the last one again once they are used up."""
    started = []

    def start(*replies):
        replies = replies or (reply("Hi"),)
        stand_in = StandIn(lambda body: replies[min(len(stand_in.requests), len(replies)) - 1])
        started.append(stand_in)
        monkeypatch.setattr("backend.assistant.loop.open_client", stand_in.client)
        return stand_in

    yield start
    for stand_in in started:
        stand_in.close()


def _done(client, body):
    """The last event of a turn that the app accepts and finishes."""
    resp = client.post(URL, json=body)
    assert resp.status_code == 200, resp.get_data(as_text=True)
    events = [json.loads(part[len("data: ") :]) for part in resp.get_data(as_text=True).split("\n\n") if part[:6] == "data: "]
    assert events[-1]["type"] == "done", events[-1]
    return events[-1]


def _given(stand_in):
    """The content of the newest message the model was given."""
    message = stand_in.requests[-1]["messages"][-1]
    assert message["role"] == "user"
    return message["content"]


@pytest.mark.parametrize("step", STEPS)
def test_the_model_is_given_the_sentence_then_the_note(client, model, step):
    stand_in = model()
    done = _done(client, {**BODY, "next": _next(step)})

    assert _given(stand_in) == _blocks(_sentence(step), _note(step))
    assert done["conversation"][0]["content"] == _given(stand_in)


@pytest.mark.parametrize("step", STEPS)
def test_the_typed_words_stand_between_the_sentence_and_the_note(client, model, step):
    stand_in = model()
    _done(client, {**BODY, "next": _next(step), "message": "rivers"})
    assert _given(stand_in) == _blocks(_sentence(step), "rivers", _note(step))


@pytest.mark.parametrize("message", ["", "  \n"], ids=["empty", "blank"])
def test_a_message_with_no_words_adds_no_block(client, model, message):
    stand_in = model()
    _done(client, {**BODY, "next": _next("fill"), "message": message})
    assert _given(stand_in) == _blocks(_sentence("fill"), _note("fill"))


@pytest.mark.parametrize(
    "command, step",
    [
        ("repair", "partner"),
        ("placing-theme", "place"),
        ("placing-theme", "words"),
        ("black-squares", "squares"),
        ("black-squares", "mend"),
    ],
)
def test_a_note_a_command_gave_is_left_out(client, model, command, step):
    stand_in = model()
    first = _done(client, {**BODY, "theme": SET, "grid": BEGUN, "command": command})
    _done(client, {**BODY, "next": _next(step), "message": "rivers", "conversation": first["conversation"]})
    assert _given(stand_in) == _blocks(_sentence(step), "rivers")


@pytest.mark.parametrize("earlier, step", [("squares", "mend"), ("place", "words"), ("fill", "fill")])
def test_a_note_an_earlier_next_gave_is_left_out(client, model, earlier, step):
    stand_in = model()
    first = _done(client, {**BODY, "next": _next(earlier)})
    _done(client, {**BODY, "next": _next(step), "conversation": first["conversation"]})
    assert _given(stand_in) == _blocks(_sentence(step))


@pytest.mark.parametrize("step", ["dead_end", "fill", "review"])
def test_a_note_the_model_looked_up_is_left_out(client, model, step):
    call = ("read_note", {"name": STEPS[step][1]})
    stand_in = model(reply(tools=[call]), reply("Read."))
    first = _done(client, {**BODY, "message": "How do I go on?"})
    _done(client, {**BODY, "next": _next(step), "conversation": first["conversation"]})
    assert _given(stand_in) == _blocks(_sentence(step))


@pytest.mark.parametrize("earlier, step", [("squares", "fill"), ("fill", "dead_end"), ("partner", "words")])
def test_another_note_in_the_conversation_does_not_stand_in_for_this_one(client, model, earlier, step):
    stand_in = model()
    first = _done(client, {**BODY, "next": _next(earlier)})
    _done(client, {**BODY, "next": _next(step), "conversation": first["conversation"]})
    assert _given(stand_in) == _blocks(_sentence(step), _note(step))


@pytest.mark.parametrize("step", ["partner", "place", "squares"])
def test_the_set_and_grid_that_are_there_change_nothing_that_is_said(client, model, step):
    stand_in = model()
    _done(client, {**BODY, "theme": SET, "grid": BEGUN, "next": _next(step)})
    assert _given(stand_in) == _blocks(_sentence(step), _note(step), theme=SET)


# The refusals. Each test first has the good body accepted, so the change alone is what is refused.
GOOD = {**BODY, "message": "rivers", "next": _next("squares")}
LINE = STEPS["squares"][0]


def _refused(client, body):
    resp = client.post(URL, json=body)
    assert resp.status_code == 400, resp.get_data(as_text=True)
    assert resp.mimetype == "application/json"
    error = resp.get_json()["error"]
    assert error["code"] == "INVALID_REQUEST"
    assert error["message"]


@pytest.mark.parametrize(
    "command, needed",
    [("expand", {}), ("black-squares", {"grid": BEGUN}), ("check", {"theme": SET})],
    ids=["expand", "black-squares", "check"],
)
def test_next_beside_a_command_is_refused(client, model, command, needed):
    """``needed`` gives the command all it needs, so only the two together are wrong."""
    stand_in = model()
    good = {**GOOD, **needed}
    _done(client, good)
    _refused(client, {**good, "command": command})
    assert len(stand_in.requests) == 1


@pytest.mark.parametrize(
    "value",
    ["squares", 7, True, [], ["squares", LINE], None],
    ids=["a text", "a number", "true", "an empty array", "an array", "null"],
)
def test_next_that_is_not_an_object_is_refused(client, model, value):
    model()
    _done(client, GOOD)
    _refused(client, {**GOOD, "next": value})


@pytest.mark.parametrize(
    "step",
    ["theme", "nonsense", "black-squares", "Squares", "", None, 7, ["squares"]],
    ids=["theme, which has no note", "unknown", "a note's name", "another case", "empty", "null", "a number", "an array"],
)
def test_a_step_that_has_no_note_is_refused(client, model, step):
    model()
    _done(client, GOOD)
    _refused(client, {**GOOD, "next": {"step": step, "text": LINE}})


def test_a_next_with_no_step_is_refused(client, model):
    model()
    _done(client, GOOD)
    _refused(client, {**GOOD, "next": {"text": LINE}})


@pytest.mark.parametrize("text", ["", None, 7, [LINE]], ids=["empty", "null", "a number", "an array"])
def test_a_text_that_is_empty_or_no_text_is_refused(client, model, text):
    model()
    _done(client, GOOD)
    _refused(client, {**GOOD, "next": {"step": "squares", "text": text}})


def test_a_next_with_no_text_is_refused(client, model):
    model()
    _done(client, GOOD)
    _refused(client, {**GOOD, "next": {"step": "squares"}})


@pytest.mark.parametrize("message", [7, True, ["rivers"]], ids=["a number", "true", "an array"])
def test_a_message_that_is_there_and_not_a_text_is_refused(client, model, message):
    model()
    good = {**BODY, "next": _next("squares")}
    _done(client, good)
    _refused(client, {**good, "message": message})


@pytest.mark.parametrize("change", [{"size": "15"}, {"theme": None}, {"grid": None}], ids=["size", "theme", "grid"])
def test_the_rest_of_the_body_is_checked_as_in_any_turn(client, model, change):
    model()
    _done(client, GOOD)
    _refused(client, {**GOOD, **change})


def test_a_command_alone_is_given_as_before(client, model):
    stand_in = model()
    _done(client, {**BODY, "grid": BEGUN, "command": "black-squares"})
    note = f"The note black-squares:\n{NOTES['black-squares']['text']}"
    assert _given(stand_in) == _blocks(COMMANDS["black-squares"]["text"], note)


def test_a_typed_message_alone_is_given_as_before(client, model):
    stand_in = model()
    _done(client, {**BODY, "message": "rivers"})
    assert _given(stand_in) == _blocks("rivers")
