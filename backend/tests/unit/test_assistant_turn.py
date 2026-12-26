"""
A turn of the theme assistant, from the route to the model's edge (theme-assistant spec, sections
4.3 to 4.5), with the stand-in of ``assistant_stand_in`` in place of the API.
"""

import http.client
import json
import sys
import threading
import time

import pytest
from werkzeug.serving import make_server

from backend.app import create_app
from backend.assistant import loop
from backend.assistant.state import GridState
from backend.assistant.tools import NOTES, Tools
from backend.tests.assistant_stand_in import HOLD, StandIn, reply
from backend.tests.unit.test_assistant_state import STATE as GRID_STATE
from backend.tests.unit.test_assistant_tools import FOUND, GRID_ANSWER, NO_FIT, REPORT, SEARCHED

# An older SDK words its errors and replies otherwise; the version is that of requirements-assistant.txt.
pytest.importorskip("anthropic", minversion="2.22.0")

URL = "/api/assistant/turns"
THEME = {"entries": [{"text": "Solar Eclipse"}]}
GRID = [["."] * 15 for _ in range(14)] + [list("ZYXWVUTSRQPONML")]
BODY = {"message": "What pairs with this?", "size": 15, "theme": THEME, "grid": GRID}
COMMAND_IDS = ["expand", "repair", "check", "prune", "placing-theme", "black-squares"]
KEY = "sk-test-81d0-not-a-real-key"

REAL_OPEN_CLIENT = loop.open_client
REAL_READ_STATE = loop.read_state
STATE = GridState("The grid as it stands with this message (stand-in).", "black squares 0 · words 30", True)
# Every answer's stream opens with the line under the constructor's message.
STATE_EVENT = {"type": "state", "summary": STATE.summary, "read": True}
STATE_CHUNK = f"data: {json.dumps(STATE_EVENT)}\n\n".encode()
# What a stand-in reply used, 10 tokens in and 20 out, at $4 and $20 a million, in a turn that names no model and no
# effort. Both are the request's: the reply itself names the model "stand-in".
USAGE_EVENT = {
    "type": "usage",
    "model": "claude-opus-5-5",
    "effort": "high",
    "input": 10,
    "output": 20,
    "cache_write": 0,
    "cache_read": 0,
    "cost": 0.00044,
}


@pytest.fixture(autouse=True)
def states(monkeypatch):
    """The arguments each turn asked the state with; the state is ``STATE``, so no test runs the CLI unless it says so."""
    asked = []
    monkeypatch.setattr("backend.assistant.loop.read_state", lambda *given: asked.append(given) or STATE)
    return asked


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr("backend.api.assistant_routes.missing_items", lambda: [])
    with create_app(testing=True).test_client() as c:
        yield c


@pytest.fixture
def model(monkeypatch):
    """Start a stand-in that answers as told, and have the loop open its client."""
    started = []

    def start(answer):
        stand_in = StandIn(answer)
        started.append(stand_in)
        monkeypatch.setattr("backend.assistant.loop.open_client", stand_in.client)
        return stand_in

    yield start
    for stand_in in started:
        stand_in.close()


def _events(resp):
    """The objects of a whole stream, its keep-alive comments left out."""
    assert resp.status_code == 200, resp.get_data(as_text=True)
    blocks = resp.get_data(as_text=True).split("\n\n")
    return [json.loads(block[len("data: ") :]) for block in blocks if block.startswith("data: ")]


def _turn_threads():
    return [t for t in threading.enumerate() if t.name == "assistant-turn"]


def _wait_until(condition, seconds=3):
    end = time.monotonic() + seconds
    while not condition() and time.monotonic() < end:
        time.sleep(0.01)
    return condition()


def test_the_reply_comes_in_pieces_and_ends_with_the_conversation(client, model):
    model(lambda body: reply("Moon ", "River ", "does."))
    events = _events(client.post(URL, json=BODY))

    assert events[:-1] == [
        STATE_EVENT,
        {"type": "text", "text": "Moon "},
        {"type": "text", "text": "River "},
        {"type": "text", "text": "does."},
        USAGE_EVENT,
    ]
    done = events[-1]
    assert (done["type"], done["stop"]) == ("done", "end")
    asked, answered = done["conversation"]
    assert asked["role"] == "user"
    assert asked["content"][0] == {"type": "text", "text": "What pairs with this?"}
    assert answered == {
        "role": "assistant",
        "content": [
            {"type": "thinking", "thinking": "", "signature": "c2lnbmVk"},
            {"type": "text", "text": "Moon River does."},
        ],
    }


def test_the_answer_is_an_unbuffered_event_stream(client, model):
    model(lambda body: reply("Hi"))
    resp = client.post(URL, json=BODY)
    assert resp.mimetype == "text/event-stream"
    assert resp.headers["Cache-Control"] == "no-cache"
    assert resp.headers["X-Accel-Buffering"] == "no"


def test_what_the_model_is_sent(client, model):
    stand_in = model(lambda body: reply("Hi"))
    _events(client.post(URL, json=BODY))

    (sent,) = stand_in.requests
    assert sent["model"] == "claude-opus-5-5"
    assert sent["output_config"] == {"effort": "high"}
    assert sent["max_tokens"] == 16000
    assert sent["cache_control"] == {"type": "ephemeral", "ttl": "1h"}
    assert "Markdown" in sent["system"]
    (asked,) = sent["messages"]
    message, data, state = asked["content"]
    assert message["text"] == "What pairs with this?"
    assert json.loads(data["text"][data["text"].index("{") :]) == {"size": 15, "theme": THEME}
    assert state == {"type": "text", "text": STATE.text}


def test_the_state_is_asked_once_with_the_turns_grid_marks_and_selection(client, model, states):
    model(lambda body: reply("Hi"))
    _events(client.post(URL, json={**BODY, "wordlists": ["comprehensive"], "locked": [[14, 0]], "selected": "16 Across"}))
    ((size, theme, lists, grid, fill_lists, locked, selected, *_),) = states
    assert (size, theme, grid, locked, selected) == (15, THEME, GRID, [[14, 0]], "16 Across")
    assert list(lists.values())[0] == "comprehensive"
    assert fill_lists == [path for path, name in lists.items() if name == "comprehensive"]


def test_no_marks_and_no_selection_are_asked_as_none(client, model, states):
    model(lambda body: reply("Hi"))
    _events(client.post(URL, json=BODY))
    ((*_, locked, selected, _, _, _),) = states
    assert (locked, selected) == ([], None)


@pytest.mark.parametrize("sent", [{}, {"min_score": 50}, {"min_score": 50, "any_score_up_to": 3}, {"min_score": 0}])
def test_the_state_counts_with_the_turns_minimum_score_and_cut_off(client, model, states, sent):
    model(lambda body: reply("Hi"))
    _events(client.post(URL, json={**BODY, **sent}))
    ((*_, min_score, any_score_up_to, _),) = states
    assert (min_score, any_score_up_to) == (sent.get("min_score"), sent.get("any_score_up_to"))


@pytest.mark.parametrize("sent", [{}, {"area": {"top": 0, "left": 1, "bottom": 2, "right": 14}}])
def test_the_state_names_the_turns_area(client, model, states, sent):
    model(lambda body: reply("Hi"))
    _events(client.post(URL, json={**BODY, **sent}))
    ((*_, area),) = states
    assert area == sent.get("area")


def test_a_state_that_could_not_be_read_is_said_and_the_turn_goes_on(client, model, monkeypatch):
    unread = GridState("The grid could not be read: no.", "The grid could not be read: no.", False)
    monkeypatch.setattr("backend.assistant.loop.read_state", lambda *given: unread)
    stand_in = model(lambda body: reply("Hi"))
    events = _events(client.post(URL, json=BODY))
    assert events[0] == {"type": "state", "summary": unread.summary, "read": False}
    assert events[-1]["type"] == "done"
    (sent,) = stand_in.requests
    assert sent["messages"][0]["content"][-1]["text"] == unread.text


def test_the_state_comes_from_the_real_command(client, model, monkeypatch):
    """The one turn test that runs ``grid-report --state`` itself (CLAUDE.md, seam tests)."""
    monkeypatch.setattr("backend.assistant.loop.read_state", REAL_READ_STATE)
    stand_in = model(lambda body: reply("Hi"))
    events = _events(client.post(URL, json={**BODY, "wordlists": ["core/crosswordese"], "selected": "16 Across"}))

    state = events[0]
    assert (state["type"], state["read"]) == ("state", True)
    assert state["summary"].startswith("0 of 1 theme words on the grid · black squares 0 of 38 · words 30 of 78")
    assert state["summary"].endswith("· selected 16 Across")
    (sent,) = stand_in.requests
    text = sent["messages"][0]["content"][-1]["text"]
    assert text.startswith("The grid as it stands with this message.")
    assert "ZYXWVUTSRQPONML" in text
    assert "Word lists ticked: 1 (core/crosswordese)." in text


def _asked(stand_in):
    """The texts of the one message a turn sent, the size and set left off its end."""
    (sent,) = stand_in.requests
    (asked,) = sent["messages"]
    *texts, data, state = [block["text"] for block in asked["content"]]
    assert json.loads(data[data.index("{") :]) == {"size": 15, "theme": THEME}
    assert state == STATE.text
    return texts


@pytest.mark.parametrize("command", COMMAND_IDS)
def test_a_command_puts_its_text_before_the_message(client, model, command):
    """Section 4.6: the backend holds the command's text, and each sends the model to the note of its name, which
    goes with it after the typed words."""
    stand_in = model(lambda body: reply("Hi"))
    done = _events(client.post(URL, json={**BODY, "command": command, "message": "rivers"}))[-1]

    text, message, note = _asked(stand_in)
    assert message == "rivers"
    assert f"note {command}" in text
    assert note == f"The note {command}:\n{NOTES[command]['text']}"
    assert [block["text"] for block in done["conversation"][0]["content"][:3]] == [text, "rivers", note]


def test_the_commands_do_not_share_a_text(client, model):
    texts = set()
    for command in COMMAND_IDS:
        stand_in = model(lambda body: reply("Hi"))
        _events(client.post(URL, json={**BODY, "command": command, "message": "rivers"}))
        texts.add(_asked(stand_in)[0])
    assert len(texts) == len(COMMAND_IDS)


@pytest.mark.parametrize("message", [{}, {"message": ""}, {"message": "  "}])
def test_a_command_that_needs_only_the_set_goes_without_a_message(client, model, message):
    stand_in = model(lambda body: reply("Hi"))
    body = {name: value for name, value in BODY.items() if name != "message"}
    _events(client.post(URL, json={**body, "command": "check", **message}))

    text, note = _asked(stand_in)
    assert "note check" in text
    assert note.startswith("The note check:\n")


@pytest.mark.parametrize("cell", ["#", "A"])
def test_black_squares_goes_with_neither_message_nor_set_once_the_grid_is_begun(client, model, cell):
    stand_in = model(lambda body: reply("Hi"))
    body = {"command": "black-squares", "size": 2, "theme": {"entries": []}, "grid": [[".", "."], [".", cell]]}
    _events(client.post(URL, json=body))
    assert "note black-squares" in stand_in.requests[0]["messages"][0]["content"][0]["text"]


def test_the_next_turn_sends_the_conversation_back_unchanged(client, model):
    stand_in = model(lambda body: reply("Hi"))
    first = _events(client.post(URL, json=BODY))[-1]["conversation"]
    second = _events(client.post(URL, json={**BODY, "message": "And now?", "conversation": first}))[-1]["conversation"]

    one, two = stand_in.requests
    assert two["messages"][:2] == first
    assert two["messages"][2]["content"][0]["text"] == "And now?"
    assert two["system"] == one["system"]
    assert second[:2] == first
    assert [turn["role"] for turn in second] == ["user", "assistant", "user", "assistant"]


def test_a_piece_is_passed_on_while_the_model_still_writes(client, model):
    go_on = threading.Event()
    steps = reply("first", "second")
    steps.insert(6, go_on)
    model(lambda body: steps)
    chunks = client.post(URL, json=BODY).iter_encoded()

    assert next(chunks) == STATE_CHUNK
    assert next(chunks) == b'data: {"type": "text", "text": "first"}\n\n'
    go_on.set()
    assert b'"second"' in next(chunks)


def test_a_waiting_turn_writes_a_comment_every_two_seconds(client, model, monkeypatch):
    assert loop.KEEP_ALIVE_SECONDS == 2
    monkeypatch.setattr(loop, "KEEP_ALIVE_SECONDS", 0.05)
    model(lambda body: reply()[:1] + [HOLD])
    resp = client.post(URL, json=BODY)
    chunks = resp.iter_encoded()
    assert [next(chunks), next(chunks), next(chunks)] == [STATE_CHUNK] + [b": heartbeat\n\n"] * 2
    resp.close()


def test_stop_ends_the_models_stream_while_it_is_silent(client, model):
    stand_in = model(lambda body: reply("first")[:6] + [HOLD])
    resp = client.post(URL, json=BODY)
    chunks = resp.iter_encoded()
    assert next(chunks) == STATE_CHUNK
    assert b'"first"' in next(chunks)
    assert len(_turn_threads()) == 1
    resp.close()

    assert stand_in.client_left.wait(3)
    assert _wait_until(lambda: not _turn_threads())


def test_stop_before_the_model_has_begun_to_answer(client, model, monkeypatch):
    monkeypatch.setattr(loop, "KEEP_ALIVE_SECONDS", 0.05)
    begin = threading.Event()
    stand_in = model(lambda body: [begin] + reply("late")[:6] + [HOLD])
    resp = client.post(URL, json=BODY)
    next(resp.iter_encoded())
    assert _wait_until(lambda: stand_in.requests)
    resp.close()
    begin.set()

    assert stand_in.client_left.wait(3)
    assert _wait_until(lambda: not _turn_threads())


REPORT_CALL = ("theme_report", {"candidates": ["Moon Rocks"]})
NOTE_CALL = ("read_note", {"name": "expand"})


@pytest.fixture
def tool_runs(monkeypatch):
    """Replace every tool's work; the calls that reached it. Their inputs are checked as ever."""
    from backend.assistant.tools import Tools

    runs = []

    def report(self, candidates):
        runs.append(candidates)
        return {"success": True, "entries": []}, f"Checked {', '.join(candidates)}"

    monkeypatch.setattr(Tools, "_report", report)
    return runs


def test_a_tool_is_run_and_its_result_goes_to_the_view_and_to_the_model(client, model, tool_runs):
    replies = [reply("Let me check.", tools=[REPORT_CALL]), reply("They pair.")]
    stand_in = model(lambda body: replies[len(stand_in.requests) - 1])
    events = _events(client.post(URL, json=BODY))

    result = {"success": True, "entries": []}
    assert events[:-1] == [
        STATE_EVENT,
        {"type": "text", "text": "Let me check."},
        USAGE_EVENT,
        {"type": "tool", "name": "theme_report", "summary": "Checked Moon Rocks", "result": result, "failed": False},
        {"type": "text", "text": "They pair."},
        USAGE_EVENT,
    ]
    one, two = stand_in.requests
    assert two["messages"][:1] == one["messages"]
    asked, answered = two["messages"][1:]
    assert [block["type"] for block in asked["content"]] == ["thinking", "text", "tool_use"]
    assert asked["content"][0]["signature"] == "c2lnbmVk"
    call = asked["content"][2]
    assert (call["name"], call["input"]) == REPORT_CALL
    assert answered["role"] == "user"
    (given,) = answered["content"]
    assert (given["type"], given["tool_use_id"], given["is_error"]) == ("tool_result", call["id"], False)
    assert json.loads(given["content"]) == result
    assert (events[-1]["type"], events[-1]["stop"]) == ("done", "end")
    assert events[-1]["conversation"][:3] == two["messages"]
    assert [turn["role"] for turn in events[-1]["conversation"]] == ["user", "assistant", "user", "assistant"]


def test_all_results_of_one_reply_go_back_together_and_a_bad_input_is_not_run(client, model, tool_runs):
    bad = ("theme_report", {"candidates": "Moon Rocks"})
    replies = [reply(tools=[REPORT_CALL, bad, NOTE_CALL]), reply("Done.")]
    stand_in = model(lambda body: replies[len(stand_in.requests) - 1])
    events = _events(client.post(URL, json=BODY))

    assert [e["name"] for e in events if e["type"] == "tool"] == ["theme_report", "read_note"]
    assert tool_runs == [["Moon Rocks"]]
    _, asked, answered = stand_in.requests[1]["messages"]
    calls = [block["id"] for block in asked["content"] if block["type"] == "tool_use"]
    assert [given["tool_use_id"] for given in answered["content"]] == calls
    assert [given["is_error"] for given in answered["content"]] == [False, True, False]
    assert "'candidates' must be of type array" in answered["content"][1]["content"]


def test_every_request_of_a_turn_carries_the_same_tools_and_prompt(client, model, tool_runs):
    replies = [reply(tools=[REPORT_CALL]), reply("Done.")]
    stand_in = model(lambda body: replies[len(stand_in.requests) - 1])
    _events(client.post(URL, json=BODY))
    one, two = stand_in.requests
    assert [tool["name"] for tool in one["tools"]] == [
        "theme_report",
        "theme_find",
        "theme_places",
        "try_places",
        "grid_report",
        "search_area",
        "read_note",
    ]
    assert (one["tools"], one["system"]) == (two["tools"], two["system"])


def test_the_thirteenth_request_for_tools_is_not_run_and_ends_the_turn(client, model, tool_runs):
    stand_in = model(lambda body: reply(tools=[REPORT_CALL, REPORT_CALL]))
    events = _events(client.post(URL, json=BODY))
    assert events[-1] == {"type": "done", "stop": "limit"}
    assert len(stand_in.requests) == 13
    assert len(tool_runs) == 24


def test_twelve_rounds_of_tools_may_still_end_well(client, model, tool_runs):
    stand_in = model(lambda body: reply("Done.") if len(stand_in.requests) == 13 else reply(tools=[REPORT_CALL]))
    assert _events(client.post(URL, json=BODY))[-1]["stop"] == "end"
    assert len(tool_runs) == 12


def test_the_tools_read_the_turns_set_and_lists(client, model, monkeypatch):
    built = []

    class Recorded:
        def __init__(self, *given, **named):
            built.append(given)

    monkeypatch.setattr("backend.assistant.loop.Tools", Recorded)
    model(lambda body: reply("Hi"))
    _events(client.post(URL, json={**BODY, "wordlists": ["comprehensive"]}))
    ((size, theme, lists, grid, fill_lists),) = built
    assert (size, theme, grid) == (15, THEME, GRID)
    assert list(lists.values())[0] == "comprehensive"
    assert fill_lists == [path for path, name in lists.items() if name == "comprehensive"]


def test_a_button_pressed_again_in_a_conversation_does_not_send_its_note_again(client, model):
    stand_in = model(lambda body: reply("Hi"))
    body = {**BODY, "message": "Moon", "command": "expand"}
    first = _events(client.post(URL, json=body))[-1]["conversation"]
    _events(client.post(URL, json={**body, "message": "Sun", "conversation": first}))

    note = f"The note expand:\n{NOTES['expand']['text']}"
    one, two = stand_in.requests
    assert note in [block["text"] for block in one["messages"][0]["content"]]
    assert note not in [block["text"] for block in two["messages"][2]["content"]]


@pytest.mark.parametrize("sent, given", [({}, None), ({"min_score": 50}, 50), ({"min_score": 0}, 0)])
def test_the_tools_count_with_the_turns_minimum_score(client, model, monkeypatch, sent, given):
    built = []

    class Recorded:
        def __init__(self, *given, **named):
            built.append(named)

    monkeypatch.setattr("backend.assistant.loop.Tools", Recorded)
    model(lambda body: reply("Hi"))
    _events(client.post(URL, json={**BODY, **sent}))
    assert [(named["min_score"], named["any_score_up_to"]) for named in built] == [(given, None)]


@pytest.mark.parametrize("sent, given", [({}, None), ({"any_score_up_to": 3}, 3), ({"any_score_up_to": 0}, 0)])
def test_the_tools_count_with_the_turns_short_entry_cut_off(client, model, monkeypatch, sent, given):
    built = []

    class Recorded:
        def __init__(self, *given, **named):
            built.append(named)

    monkeypatch.setattr("backend.assistant.loop.Tools", Recorded)
    model(lambda body: reply("Hi"))
    _events(client.post(URL, json={**BODY, **sent}))
    assert [(named["min_score"], named["any_score_up_to"]) for named in built] == [(None, given)]


def test_each_message_carries_the_state_of_its_own_grid_and_no_clue_reaches_the_model(client, model, monkeypatch):
    """The state stays in the conversation as sent: older than the grid only across turns (plan, Rules)."""
    states = iter([GridState("State at the first message.", "", True), GridState("State at the second message.", "", True)])
    monkeypatch.setattr("backend.assistant.loop.read_state", lambda *given: next(states))
    stand_in = model(lambda body: reply("Hi"))
    first = _events(client.post(URL, json={**BODY, "clues": {"1,A": {"text": "A clue of mine", "answer": "X"}}}))
    _events(client.post(URL, json={**BODY, "message": "And now?", "conversation": first[-1]["conversation"]}))

    _, two = stand_in.requests
    assert [message["content"][-1]["text"] for message in two["messages"][::2]] == [
        "State at the first message.",
        "State at the second message.",
    ]
    assert not any("A clue of mine" in json.dumps(request) for request in stand_in.requests)


def test_stop_while_a_tool_runs_drops_its_result_and_asks_for_nothing_more(client, model, monkeypatch):
    from backend.assistant.tools import Tools

    monkeypatch.setattr(loop, "KEEP_ALIVE_SECONDS", 0.05)
    running, finish, runs = threading.Event(), threading.Event(), []

    def slow(self, candidates):
        runs.append(candidates)
        running.set()
        assert finish.wait(3)
        return {"success": True}, "Checked"

    monkeypatch.setattr(Tools, "_report", slow)
    stand_in = model(lambda body: reply(tools=[REPORT_CALL, REPORT_CALL]))
    resp = client.post(URL, json=BODY)
    next(resp.iter_encoded())
    assert running.wait(3)
    resp.close()
    finish.set()

    assert _wait_until(lambda: not _turn_threads())
    assert len(runs) == 1
    assert len(stand_in.requests) == 1


def test_stop_in_a_later_round_ends_that_rounds_stream(client, model, tool_runs):
    second = reply("second")[:6] + [HOLD]
    stand_in = model(lambda body: second if len(stand_in.requests) == 2 else reply(tools=[REPORT_CALL]))
    resp = client.post(URL, json=BODY)
    chunks = resp.iter_encoded()
    while b'"second"' not in next(chunks):
        pass
    resp.close()

    assert stand_in.client_left.wait(3)
    assert _wait_until(lambda: not _turn_threads())
    assert len(stand_in.requests) == 2


def test_stop_before_a_later_round_is_answered_does_not_make_the_sdk_send_it_again(client, model, tool_runs, monkeypatch):
    """The client reuses its connection, and the SDK resends a request whose connection breaks before the answer."""
    begin = threading.Event()
    second = [begin] + reply("late")[:6] + [HOLD]
    stand_in = model(lambda body: second if len(stand_in.requests) > 1 else reply(tools=[REPORT_CALL]))
    monkeypatch.setattr(loop, "open_client", lambda: stand_in.client(max_retries=2))
    resp = client.post(URL, json=BODY)
    next(resp.iter_encoded())
    assert _wait_until(lambda: len(stand_in.requests) == 2)
    resp.close()

    assert not _wait_until(lambda: len(stand_in.requests) > 2, seconds=1.5)
    begin.set()
    assert stand_in.client_left.wait(3)
    assert _wait_until(lambda: not _turn_threads())


def _failed(events):
    """The stream's one last event, an error that names nothing of the machine or the key."""
    assert [e["type"] for e in events if e["type"] in ("done", "error")] == ["error"]
    error = events[-1]
    assert error["code"] == "ASSISTANT_FAILED"
    assert error["message"]
    return error


def _api_error(kind, message="no"):
    return {"type": "error", "error": {"type": kind, "message": f"{message} {KEY}"}}


def test_a_reply_cut_off_by_the_network_is_not_an_end(client, model):
    model(lambda body: reply("half a rep")[:6])
    events = _events(client.post(URL, json=BODY))
    assert events[:2] == [STATE_EVENT, {"type": "text", "text": "half a rep"}]
    assert "connection to Anthropic" in _failed(events)["message"]


def test_the_limit_on_a_silence():
    assert loop.SILENCE_SECONDS == 120


@pytest.mark.parametrize("steps", [reply("half a rep")[:6] + [HOLD], [threading.Event()]], ids=["in a reply", "before it"])
def test_a_request_that_goes_silent_ends_and_says_so(client, model, monkeypatch, steps):
    """The SDK's timeout is one of its connection errors, and the connection is not what failed."""
    monkeypatch.setattr(loop, "SILENCE_SECONDS", 0.2)
    model(lambda body: steps)
    began = time.monotonic()
    message = _failed(_events(client.post(URL, json=BODY)))["message"]
    assert time.monotonic() - began < 3
    assert message == "Nothing came from Anthropic for 0.2 seconds, so the wait was ended. Send again, or try later."


def test_a_reply_that_is_slow_but_not_silent_is_not_ended(client, model, monkeypatch):
    monkeypatch.setattr(loop, "SILENCE_SECONDS", 0.4)
    model(lambda body: reply("a ", "b ", "c ", "d ", pause=0.2))
    assert _events(client.post(URL, json=BODY))[-1]["stop"] == "end"


def test_a_connection_that_is_never_made_is_a_matter_of_the_connection():
    import anthropic

    class ConnectTimeout(Exception):
        pass

    error = anthropic.APITimeoutError(request=None)
    error.__cause__ = ConnectTimeout()
    assert "no connection to Anthropic" in loop._what_failed(error)


@pytest.mark.parametrize("stop", ["pause_turn", "stop_sequence"])
def test_a_stop_the_stream_has_no_word_for_is_an_error(client, model, stop):
    model(lambda body: reply("Hi", stop=stop))
    _failed(_events(client.post(URL, json=BODY)))


@pytest.mark.parametrize("stop, said", [("refusal", "declined"), ("max_tokens", "cut")])
def test_a_declined_or_cut_reply_ends_the_turn_without_a_conversation(client, model, stop, said):
    model(lambda body: reply("Hi", stop=stop))
    events = _events(client.post(URL, json=BODY))
    assert events == [STATE_EVENT, {"type": "text", "text": "Hi"}, USAGE_EVENT, {"type": "done", "stop": said}]


def test_a_reply_cut_while_it_asks_for_a_tool_runs_nothing(client, model, tool_runs):
    stand_in = model(lambda body: reply(tools=[REPORT_CALL], stop="max_tokens"))
    assert _events(client.post(URL, json=BODY)) == [STATE_EVENT, USAGE_EVENT, {"type": "done", "stop": "cut"}]
    assert tool_runs == []
    assert len(stand_in.requests) == 1


@pytest.mark.parametrize(
    "status, body, says",
    [
        (401, _api_error("authentication_error"), "rejected the API key"),
        (403, _api_error("permission_error"), "rejected the API key"),
        (402, _api_error("billing_error"), "billing"),
        (429, _api_error("rate_limit_error"), "too many requests"),
        (400, _api_error("invalid_request_error", "prompt is too long: 1000001 tokens > 1000000 maximum"), "Start a new one"),
        (413, _api_error("request_too_large"), "Start a new one"),
        (400, _api_error("invalid_request_error", "messages.0: bad"), "(status 400)"),
        # A bad signature that is not said to belong to another conversation is any other 400.
        (400, _api_error("invalid_request_error", "messages.1.content.0: Invalid `signature`"), "(status 400)"),
        (529, _api_error("overloaded_error"), "(status 529)"),
    ],
)
def test_an_api_failure_says_which_kind_it_is(client, model, caplog, status, body, says):
    stand_in = model(lambda sent: (status, body))
    error = _failed(_events(client.post(URL, json=BODY)))
    assert says in error["message"]
    assert len(stand_in.requests) == 1
    assert KEY not in json.dumps(error)
    assert KEY not in caplog.text
    assert "Assistant turn failed" in caplog.text


BOUND_ELSEWHERE = (
    "messages.1.content.0: Invalid `signature` in `thinking` block. The block is bound to a different conversation. "
    'Remove the block, or set `thinking.block_binding.prefix_mismatch_behavior` to "drop_block".'
)
NO_RETENTION = "In order to access this model, your organization or workspace must have data retention enabled."


REFUSAL = (400, _api_error("invalid_request_error", BOUND_ELSEWHERE))
BINDING_BETA = "thinking-binding-controls-2026-08-01"
# How a request asks for the thinking, and whether it carries the beta header: as ever, and after that refusal.
PLAIN = ({"type": "adaptive", "display": "summarized"}, False)
DROPPING = ({**PLAIN[0], "block_binding": {"prefix_mismatch_behavior": "drop_block"}}, True)


def _how_asked(stand_in):
    return [
        (sent["thinking"], BINDING_BETA in headers.get("anthropic-beta", "").replace(" ", "").split(","))
        for sent, headers in zip(stand_in.requests, stand_in.headers)
    ]


@pytest.mark.parametrize(
    "said, says, asked",
    [(BOUND_ELSEWHERE, "Start a new one", [PLAIN, DROPPING]), (NO_RETENTION, "Choose another model", [PLAIN])],
    ids=["the conversation began before an update", "data retention"],
)
def test_a_400_the_app_knows_gets_its_own_sentence(client, model, caplog, said, says, asked):
    stand_in = model(lambda sent: (400, _api_error("invalid_request_error", f"{said} marker-93c1")))
    error = _failed(_events(client.post(URL, json=BODY)))

    assert says in error["message"]
    # Neither of the sentences the app has for other failures.
    assert "(status 400)" not in error["message"]
    assert "too long" not in error["message"]
    for theirs in (KEY, "marker-93c1", "messages.1.content.0", "block_binding", "In order to access this model"):
        assert theirs not in json.dumps(error)
    assert KEY not in caplog.text
    assert "Assistant turn failed" in caplog.text
    assert _how_asked(stand_in) == asked


@pytest.mark.parametrize(
    "chosen, cost",
    [({}, 0.00044), ({"model": "claude-fable-5-2", "effort": "low"}, 0.00088)],
    ids=["the defaults", "a chosen model and effort"],
)
def test_a_refused_conversation_is_sent_again_without_the_thinking_the_api_cannot_use(client, model, caplog, chosen, cost):
    model(lambda body: reply("Hi", thinking=[["Which ", "pairs?"]]))
    begun = _events(client.post(URL, json={**BODY, **chosen}))[-1]["conversation"]
    # The app has been updated: the API takes this conversation only with leave to drop what it cannot use.
    stand_in = model(lambda body: reply("Still here.") if "block_binding" in body["thinking"] else REFUSAL)
    events = _events(client.post(URL, json={**BODY, **chosen, "message": "And now?", "conversation": begun}))

    assert [event["type"] for event in events] == ["state", "text", "usage", "done"]
    assert _how_asked(stand_in) == [PLAIN, DROPPING]
    refused, again = stand_in.requests
    assert {**again, "thinking": PLAIN[0]} == refused
    assert refused["messages"][:2] == begun
    usage = {**USAGE_EVENT, **chosen, "cost": pytest.approx(cost)}
    assert events[:3] == [STATE_EVENT, {"type": "text", "text": "Still here."}, usage]
    done = events[-1]
    assert done["stop"] == "end"
    assert done["conversation"][:-1] == again["messages"]
    assert done["conversation"][-1]["content"][-1] == {"type": "text", "text": "Still here."}
    assert KEY not in caplog.text


def test_once_refused_every_later_request_of_the_turn_asks_for_that_from_the_start(client, model, tool_runs):
    replies = [REFUSAL, reply(tools=[REPORT_CALL]), reply(tools=[REPORT_CALL]), reply("Done.")]
    stand_in = model(lambda body: replies[len(stand_in.requests) - 1])
    events = _events(client.post(URL, json=BODY))

    assert [event["type"] for event in events] == ["state", "usage", "tool", "usage", "tool", "text", "usage", "done"]
    assert _how_asked(stand_in) == [PLAIN, DROPPING, DROPPING, DROPPING]
    assert events[-1]["stop"] == "end"
    assert len(tool_runs) == 2


def test_a_later_request_of_a_turn_that_is_refused_is_sent_again_too(client, model, tool_runs):
    replies = [reply(tools=[REPORT_CALL]), REFUSAL, reply(tools=[REPORT_CALL]), reply("Done.")]
    stand_in = model(lambda body: replies[len(stand_in.requests) - 1])
    events = _events(client.post(URL, json=BODY))

    assert [event["type"] for event in events] == ["state", "usage", "tool", "usage", "tool", "text", "usage", "done"]
    assert _how_asked(stand_in) == [PLAIN, PLAIN, DROPPING, DROPPING]
    refused, again = stand_in.requests[1:3]
    assert {**again, "thinking": PLAIN[0]} == refused
    # The tools asked for before the refusal are not run a second time.
    assert len(tool_runs) == 2


def test_a_request_that_already_asks_for_it_is_not_sent_again(client, model, tool_runs):
    replies = [REFUSAL, reply(tools=[REPORT_CALL]), REFUSAL, reply("Never asked for.")]
    stand_in = model(lambda body: replies[len(stand_in.requests) - 1])
    error = _failed(_events(client.post(URL, json=BODY)))

    assert "Start a new one" in error["message"]
    assert _how_asked(stand_in) == [PLAIN, DROPPING, DROPPING]


def test_the_turn_after_a_refused_one_starts_plain_again(client, model):
    replies = [REFUSAL, reply("Still here."), reply("And again.")]
    stand_in = model(lambda body: replies[len(stand_in.requests) - 1])
    first = _events(client.post(URL, json=BODY))
    assert [event["type"] for event in first] == ["state", "text", "usage", "done"]
    _events(client.post(URL, json={**BODY, "message": "And now?", "conversation": first[-1]["conversation"]}))

    assert _how_asked(stand_in) == [PLAIN, DROPPING, PLAIN]


@pytest.mark.parametrize(
    "second, says",
    [
        ((429, _api_error("rate_limit_error")), "too many requests"),
        ((529, _api_error("overloaded_error")), "(status 529)"),
        ((400, _api_error("invalid_request_error", "messages.0: bad")), "(status 400)"),
        ((400, _api_error("invalid_request_error", NO_RETENTION)), "Choose another model"),
    ],
    ids=["too many requests", "overloaded", "another 400", "data retention"],
)
def test_a_second_request_that_fails_otherwise_is_told_as_that_failure(client, model, second, says):
    stand_in = model(lambda body: second if "block_binding" in body["thinking"] else REFUSAL)
    error = _failed(_events(client.post(URL, json=BODY)))

    assert says in error["message"]
    assert KEY not in json.dumps(error)
    assert _how_asked(stand_in) == [PLAIN, DROPPING]


def test_a_turn_stopped_between_the_refusal_and_the_second_request_sends_no_second(client, model):
    """The refusal leaves the stand-in only after the turn has been stopped, so the stop cannot come too late."""
    stopped = threading.Event()

    def answer(body):
        if "block_binding" in body["thinking"]:
            return reply("late")
        stopped.wait(3)
        return REFUSAL

    stand_in = model(answer)
    resp = client.post(URL, json=BODY)
    next(resp.iter_encoded())
    assert _wait_until(lambda: stand_in.requests)
    resp.close()
    stopped.set()

    assert _wait_until(lambda: not _turn_threads())
    assert len(stand_in.requests) == 1


@pytest.mark.parametrize("kind, says", [("rate_limit_error", "too many requests"), ("overloaded_error", "(overloaded_error)")])
def test_a_failure_in_the_middle_of_a_reply_is_told_by_its_type(client, model, kind, says):
    """It comes after the answer's status, which is 200."""
    model(lambda body: reply("half")[:6] + [_api_error(kind)])
    events = _events(client.post(URL, json=BODY))
    assert events[:2] == [STATE_EVENT, {"type": "text", "text": "half"}]
    message = _failed(events)["message"]
    assert says in message
    assert "200" not in message


def test_no_connection_to_the_api_says_so(client, model):
    model(lambda body: reply("never")).close()
    assert "connection to Anthropic" in _failed(_events(client.post(URL, json=BODY)))["message"]


def test_a_conversation_that_fills_the_models_window_says_to_start_a_new_one(client, model):
    model(lambda body: reply("Hi", stop="model_context_window_exceeded"))
    assert "Start a new one" in _failed(_events(client.post(URL, json=BODY)))["message"]


def test_a_conversation_the_api_will_not_take_is_an_error_event(client, model):
    stand_in = model(lambda body: (400, _api_error("invalid_request_error", "messages.0: bad")))
    _failed(_events(client.post(URL, json={**BODY, "conversation": ["not a message"]})))
    assert stand_in.requests[0]["messages"][0] == "not a message"


@pytest.mark.parametrize("writing", [True, False], ids=["while the model writes", "while it is silent"])
def test_a_browser_that_leaves_stops_the_models_stream(client, model, monkeypatch, writing):
    """Over a real connection: the server learns that the browser has gone only by writing to it."""
    monkeypatch.setattr(loop, "KEEP_ALIVE_SECONDS", 0.05)
    steps = reply(*["word "] * 200, pause=0.05) if writing else reply("first")[:6] + [HOLD]
    stand_in = model(lambda body: steps)
    server = make_server("127.0.0.1", 0, client.application, threaded=True)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        browser = http.client.HTTPConnection("127.0.0.1", server.server_port)
        browser.request("POST", URL, json.dumps(BODY), {"Content-Type": "application/json"})
        answer = browser.getresponse()
        while b'"text"' not in answer.readline():
            pass
        answer.close()
        browser.close()

        assert stand_in.client_left.wait(3)
        assert _wait_until(lambda: not _turn_threads())
    finally:
        server.shutdown()
        server.server_close()


def test_a_fault_of_our_own_ends_the_stream_too(client, monkeypatch):
    def broken():
        raise RuntimeError("boom")

    monkeypatch.setattr("backend.assistant.loop.open_client", broken)
    error = _failed(_events(client.post(URL, json=BODY)))
    assert "boom" not in error["message"]


def _ends_with_an_error(client):
    """Read piece by piece: a turn that never ends would only write its keep-alive for ever."""
    chunks = client.post(URL, json=BODY).iter_encoded()
    return any(b'"ASSISTANT_FAILED"' in next(chunks) for _ in range(40))


def test_a_package_that_cannot_be_imported_ends_the_stream_too(client, monkeypatch):
    monkeypatch.setitem(sys.modules, "anthropic", None)
    monkeypatch.setattr("backend.assistant.loop.open_client", REAL_OPEN_CLIENT)
    monkeypatch.setenv("ANTHROPIC_API_KEY", KEY)
    monkeypatch.setattr(loop, "KEEP_ALIVE_SECONDS", 0.05)
    assert _ends_with_an_error(client)


def test_a_fault_while_the_failure_is_worded_ends_the_stream_too(client, model, monkeypatch):
    """An error whose message is no text, as something between the app and the API might send."""
    monkeypatch.setattr(loop, "KEEP_ALIVE_SECONDS", 0.05)
    model(lambda body: (400, {"type": "error", "error": {"type": "invalid_request_error", "message": 123}}))
    assert _ends_with_an_error(client)


def test_the_key_goes_to_anthropic_whatever_the_environment_says(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", KEY)
    monkeypatch.setenv("ANTHROPIC_BASE_URL", "http://elsewhere.example")
    with REAL_OPEN_CLIENT() as opened:
        assert opened.api_key == KEY
        assert opened.base_url.host == "api.anthropic.com"


def test_each_finished_request_says_what_it_used_and_cost(client, model, tool_runs):
    replies = [
        reply("Let me check.", tools=[REPORT_CALL]),
        reply("Done.", usage={"cache_creation_input_tokens": 3000, "cache_read_input_tokens": 50000}),
    ]
    stand_in = model(lambda body: replies[len(stand_in.requests) - 1])
    usages = [event for event in _events(client.post(URL, json=BODY)) if event["type"] == "usage"]

    assert usages[0] == USAGE_EVENT
    # 10 x $4 + 20 x $20 + 3000 x $8 (a one-hour write) + 50000 x $0.20, a million tokens each.
    assert usages[1] == {**USAGE_EVENT, "cache_write": 3000, "cache_read": 50000, "cost": pytest.approx(0.03444)}
    assert len(usages) == 2


def test_the_usage_comes_after_the_requests_text_and_before_its_tools_run(client, model, tool_runs):
    replies = [reply("Let me check.", tools=[REPORT_CALL]), reply("They pair.")]
    stand_in = model(lambda body: replies[len(stand_in.requests) - 1])
    kinds = [event["type"] for event in _events(client.post(URL, json=BODY))]
    assert kinds == ["state", "text", "usage", "tool", "text", "usage", "done"]


def _search_call(bottom_right):
    rectangle = {"top_left": {"row": 1, "col": 1}, "bottom_right": bottom_right}
    return "search_area", {**rectangle, "keep": [], "without": []}


SEARCH_CALL = _search_call({"row": 2, "col": 2})


class CannedCli:
    """The CLI behind the tools. Its search says that it has begun, and ends when ``search_may_end`` is set."""

    def __init__(self):
        self.searching = threading.Event()
        self.search_may_end = threading.Event()
        self.search_may_end.set()

    def search_area(self, *args, **options):
        self.searching.set()
        self.search_may_end.wait(10)
        return SEARCHED

    def theme_report(self, document):
        return REPORT

    def theme_find(self, *args, **options):
        return {**FOUND, "results": []}  # its rows name lists this app does not have

    def grid_report(self, *args, **options):
        return {"success": True, "entries": [], **GRID_ANSWER, "removed": [], "added": [], "refused": [], "lengths": []}


@pytest.fixture
def canned_cli(monkeypatch):
    canned = CannedCli()
    monkeypatch.setattr("backend.assistant.tools.get_adapter", lambda: canned)
    return canned


def test_a_search_is_announced_while_it_runs(client, model, canned_cli, monkeypatch):
    monkeypatch.setattr(loop, "KEEP_ALIVE_SECONDS", 0.05)
    canned_cli.search_may_end.clear()
    replies = [reply(tools=[SEARCH_CALL]), reply("No fill.")]
    stand_in = model(lambda body: replies[len(stand_in.requests) - 1])
    chunks = client.post(URL, json=BODY).iter_encoded()

    seen, quiet = [], 0
    try:
        # Ten keep-alives with the search under way and nothing else: nothing more is coming until it ends.
        while quiet < 10 and "searching" not in [event["type"] for event in seen]:
            chunk = next(chunks)
            if chunk.startswith(b"data: "):
                seen.append(json.loads(chunk[len(b"data: ") :]))
            elif canned_cli.searching.is_set():
                quiet += 1
        assert [event["type"] for event in seen] == ["state", "usage", "searching"]
        assert seen[-1] == {"type": "searching"}
    finally:
        canned_cli.search_may_end.set()

    after = [json.loads(chunk[len(b"data: ") :]) for chunk in chunks if chunk.startswith(b"data: ")]
    assert (after[0]["type"], after[0]["name"]) == ("tool", "search_area")


@pytest.mark.parametrize(
    "other, shown",
    [
        pytest.param(NOTE_CALL, ["read_note"], id="a note"),
        pytest.param(REPORT_CALL, ["theme_report"], id="a report on the set"),
        pytest.param(("theme_find", {"word": "moon", "at": "any", "lengths": []}), ["theme_find"], id="a theme search"),
        pytest.param(("grid_report", {"squares": [], "open": [], "swap": []}), ["grid_report"], id="a look at the grid"),
        pytest.param(_search_call({"row": 16, "col": 2}), [], id="a rectangle outside the grid"),
    ],
)
def test_only_a_search_that_is_run_is_announced(client, model, canned_cli, other, shown):
    """``other`` is called first and then a search that runs, so there is one announcement, that one's."""
    replies = [reply(tools=[other, SEARCH_CALL]), reply("No fill.")]
    stand_in = model(lambda body: replies[len(stand_in.requests) - 1])
    events = _events(client.post(URL, json=BODY))

    named = [event.get("name", event["type"]) for event in events if event["type"] in ("tool", "searching")]
    assert named == [*shown, "searching", "search_area"]


@pytest.mark.parametrize("sent, locked", [({}, []), ({"locked": [[14, 0], [14, 1]]}, [[14, 0], [14, 1]])])
def test_a_swap_is_tried_with_the_marked_squares_the_turn_was_sent(client, model, monkeypatch, sent, locked):
    asked = []

    class Cli:
        def grid_report(self, document, wordlist_paths, swap=None, **options):
            asked.append((document, swap))
            refused = {"done": False, "why": "a word is not complete", "words": [None, None], "blocked": []}
            return {**GRID_ANSWER, **({"swap": refused} if swap else {})}

    monkeypatch.setattr("backend.assistant.tools.get_adapter", Cli)
    entries = [{"row": 15, "col": 1, "direction": "across"}, {"row": 1, "col": 1, "direction": "across"}]
    tried = ("grid_report", {"squares": [], "open": [], "swap": entries})
    looked = ("grid_report", {"squares": [], "open": [], "swap": []})
    replies = [reply(tools=[tried, looked]), reply("Done.")]
    stand_in = model(lambda body: replies[len(stand_in.requests) - 1])
    events = _events(client.post(URL, json={**BODY, **sent}))

    assert [event["failed"] for event in events if event["type"] == "tool"] == [False, False]
    (with_swap, swap), (without, no_swap) = asked
    assert swap == [[14, 0, "across"], [0, 0, "across"]]
    assert with_swap.get("locked", []) == locked
    assert "locked" not in without
    assert not no_swap


THINKING_REQUEST = {"type": "adaptive", "display": "summarized"}


def _asked_for(sent):
    return sent["model"], sent["output_config"]


@pytest.mark.parametrize(
    "chosen, name, effort",
    [
        ({"model": "claude-opus-5-6"}, "claude-opus-5-6", "high"),
        ({"model": "claude-sonnet-5-6"}, "claude-sonnet-5-6", "high"),
        ({"model": "claude-fable-5-2"}, "claude-fable-5-2", "high"),
        ({"effort": "low"}, "claude-opus-5-5", "low"),
        ({"effort": "medium"}, "claude-opus-5-5", "medium"),
        ({"model": "claude-opus-5-5", "effort": "low"}, "claude-opus-5-5", "low"),
        ({"model": "claude-fable-5-2", "effort": "high"}, "claude-fable-5-2", "high"),
        ({"model": "claude-sonnet-5-6", "effort": "medium"}, "claude-sonnet-5-6", "medium"),
    ],
)
def test_every_request_of_a_turn_goes_to_the_chosen_model_with_the_chosen_effort(
    client, model, tool_runs, chosen, name, effort
):
    replies = [reply(tools=[REPORT_CALL]), reply("Done.")]
    stand_in = model(lambda body: replies[len(stand_in.requests) - 1])
    _events(client.post(URL, json={**BODY, **chosen}))

    assert [_asked_for(sent) for sent in stand_in.requests] == [(name, {"effort": effort})] * 2


@pytest.mark.parametrize(
    "name, effort", [("claude-opus-5-6", "medium"), ("claude-sonnet-5-6", "low"), ("claude-fable-5-2", "low")]
)
def test_nothing_else_in_a_request_depends_on_the_model_or_the_effort(client, model, tool_runs, name, effort):
    stand_in = model(lambda body: reply(tools=[REPORT_CALL]) if len(stand_in.requests) % 2 else reply("Done."))
    _events(client.post(URL, json=BODY))
    _events(client.post(URL, json={**BODY, "model": name, "effort": effort}))

    usual, chosen = stand_in.requests[:2], stand_in.requests[2:]
    for one, other in zip(usual, chosen):
        assert sorted(one) == sorted(other)
        for key in set(one) - {"model", "output_config", "messages"}:
            assert one[key] == other[key], key
    # Later requests carry tool calls, whose ids the stand-in never repeats.
    assert usual[0]["messages"] == chosen[0]["messages"]
    assert [_asked_for(sent) for sent in chosen] == [(name, {"effort": effort})] * 2


@pytest.mark.parametrize(
    "name, effort, cost",
    [
        # 10 input, 20 output, 3000 cache write and 50000 cache read tokens, at each model's four prices.
        ("claude-opus-5-6", "medium", 0.03444),
        ("claude-sonnet-5-6", "low", 0.01722),
        ("claude-fable-5-2", "medium", 0.05888),
    ],
)
def test_a_usage_names_the_turns_model_and_effort_and_is_at_that_models_prices(client, model, tool_runs, name, effort, cost):
    used = {"cache_creation_input_tokens": 3000, "cache_read_input_tokens": 50000}
    replies = [reply(tools=[REPORT_CALL], usage=used), reply("Done.", usage=used)]
    stand_in = model(lambda body: replies[len(stand_in.requests) - 1])
    events = _events(client.post(URL, json={**BODY, "model": name, "effort": effort}))

    counts = {"input": 10, "output": 20, "cache_write": 3000, "cache_read": 50000}
    usage = {"type": "usage", "model": name, "effort": effort, **counts, "cost": pytest.approx(cost)}
    assert [event for event in events if event["type"] == "usage"] == [usage, usage]
    assert [sent["model"] for sent in stand_in.requests] == [name, name]


@pytest.mark.parametrize(
    "first, then, before, after",
    [
        ({}, {"model": "claude-fable-5-2"}, ("claude-opus-5-5", "high"), ("claude-fable-5-2", "high")),
        ({"model": "claude-sonnet-5-6"}, {}, ("claude-sonnet-5-6", "high"), ("claude-opus-5-5", "high")),
        ({}, {"effort": "low"}, ("claude-opus-5-5", "high"), ("claude-opus-5-5", "low")),
    ],
    ids=["another model", "back to the default", "another effort"],
)
def test_a_conversation_goes_on_with_another_choice_and_is_sent_as_it_came_back(client, model, first, then, before, after):
    stand_in = model(lambda body: reply("Hi", thinking=[["Which ", "pairs?"]]))
    begun = _events(client.post(URL, json={**BODY, **first}))[-1]["conversation"]
    done = _events(client.post(URL, json={**BODY, "message": "And now?", "conversation": begun, **then}))[-1]

    assert begun[1]["content"][0] == {"type": "thinking", "thinking": "Which pairs?", "signature": "c2lnbmVk"}
    assert stand_in.requests[1]["messages"][:2] == begun
    assert done["conversation"][:2] == begun
    assert [_asked_for(sent) for sent in stand_in.requests] == [(name, {"effort": effort}) for name, effort in (before, after)]


def _thinking(piece):
    return {"type": "thinking", "text": piece}


def _text(piece):
    return {"type": "text", "text": piece}


def test_every_request_of_a_turn_asks_for_the_thinking_as_a_summary_and_changes_nothing_else(client, model, tool_runs):
    replies = [reply(tools=[REPORT_CALL]), reply("Done.")]
    stand_in = model(lambda body: replies[len(stand_in.requests) - 1])
    _events(client.post(URL, json=BODY))

    assert [sent.get("thinking") for sent in stand_in.requests] == [THINKING_REQUEST, THINKING_REQUEST]
    for sent in stand_in.requests:
        today = ["cache_control", "max_tokens", "messages", "model", "output_config", "stream", "system", "tools"]
        assert sorted(sent) == sorted([*today, "thinking"])
        assert sent["output_config"] == {"effort": "high"}
    assert ["anthropic-version" in headers for headers in stand_in.headers] == [True, True]
    assert _how_asked(stand_in) == [PLAIN, PLAIN]


def test_each_piece_of_thinking_is_an_event_in_its_place(client, model, tool_runs):
    replies = [
        reply(thinking=[["Which ", "pairs?"]], tools=[REPORT_CALL]),
        reply("One more look.", thinking=[["Not yet."]], tools=[REPORT_CALL]),
        reply("They pair.", thinking=[["So ", "yes."]]),
    ]
    stand_in = model(lambda body: replies[len(stand_in.requests) - 1])
    events = _events(client.post(URL, json=BODY))

    tool = {
        "type": "tool",
        "name": "theme_report",
        "summary": "Checked Moon Rocks",
        "result": {"success": True, "entries": []},
        "failed": False,
    }
    assert events[:-1] == [
        STATE_EVENT,
        _thinking("Which "),
        _thinking("pairs?"),
        USAGE_EVENT,
        tool,
        _thinking("Not yet."),
        _text("One more look."),
        USAGE_EVENT,
        tool,
        _thinking("So "),
        _thinking("yes."),
        _text("They pair."),
        USAGE_EVENT,
    ]
    assert events[-1]["type"] == "done"


def test_a_piece_of_thinking_with_no_text_sends_no_event(client, model):
    model(lambda body: reply("Hi", thinking=[["", "First, ", "", "then."]]))
    events = _events(client.post(URL, json=BODY))
    assert [event for event in events if event["type"] == "thinking"] == [_thinking("First, "), _thinking("then.")]


def test_blocks_of_thinking_with_nothing_between_them_have_an_empty_line_between_them(client, model):
    model(lambda body: reply("Hi", thinking=[["One, ", "still one."], ["Two, ", "still two."], ["Three."]]))
    events = _events(client.post(URL, json=BODY))
    assert [event["text"] for event in events if event["type"] == "thinking"] == [
        "One, ",
        "still one.",
        "\n\nTwo, ",
        "still two.",
        "\n\nThree.",
    ]


def test_thinking_that_follows_text_begins_without_an_empty_line(client, model):
    model(lambda body: reply("Between.", thinking=[["Before."]], thinking_after=[["After."]]))
    events = _events(client.post(URL, json=BODY))
    assert events[1:4] == [_thinking("Before."), _text("Between."), _thinking("After.")]


def test_the_thinking_goes_back_to_the_model_exactly_as_it_came(client, model, tool_runs):
    replies = [reply(thinking=[["One, ", "still one."], ["Two."]], tools=[REPORT_CALL]), reply("Done.", thinking=[["Three."]])]
    stand_in = model(lambda body: replies[len(stand_in.requests) - 1])
    done = _events(client.post(URL, json=BODY))[-1]

    first = [
        {"type": "thinking", "thinking": "One, still one.", "signature": "c2lnbmVk"},
        {"type": "thinking", "thinking": "Two.", "signature": "c2lnbmVkMQ=="},
    ]
    assert stand_in.requests[1]["messages"][1]["content"][:2] == first
    _, asked, _, answered = done["conversation"]
    assert asked["content"][:2] == first
    assert answered["content"] == [
        {"type": "thinking", "thinking": "Three.", "signature": "c2lnbmVk"},
        {"type": "text", "text": "Done."},
    ]


def test_a_piece_of_thinking_is_passed_on_while_the_model_still_thinks(client, model, monkeypatch):
    monkeypatch.setattr(loop, "KEEP_ALIVE_SECONDS", 0.05)
    go_on = threading.Event()
    steps = reply("Hi", thinking=[["first", "second"]])
    steps.insert(3, go_on)
    model(lambda body: steps)
    chunks = client.post(URL, json=BODY).iter_encoded()

    try:
        assert next(chunks) == STATE_CHUNK
        # A few keep-alives at most: the model is held, so a piece that is not here by then is not coming.
        arrived = next((chunk for chunk in (next(chunks) for _ in range(60)) if chunk.startswith(b"data: ")), None)
        assert arrived == b'data: {"type": "thinking", "text": "first"}\n\n'
    finally:
        go_on.set()
    assert any(b'"second"' in chunk for chunk in chunks)


IN_THE_SET = {"index": 0, "text": "Solar Eclipse", "normalized": "SOLARECLIPSE", "length": 12, "status": "orphan"}
PROPOSED = {"index": 1, "text": "Moon Rocks", "normalized": "MOONROCKS", "length": 9, "status": "paired"}
OPEN_PLACE = {"row": 0, "col": 0, "direction": "across", "dead_end": False, "edge_to_edge": 0, "crossings": []}


class PlacesCli:
    """The CLI behind the state and behind the tools: ``state`` is what ``grid-report --state`` answers."""

    def __init__(self, state):
        self.state = state
        self.fitted = 0

    def grid_state(self, *args, **options):
        return self.state

    def theme_report(self, document):
        return {**REPORT, "entries": [dict(IN_THE_SET), dict(PROPOSED)]}

    def theme_fit(self, *args, **options):
        self.fitted += 1
        entry = {"index": 0, "text": "Moon Rocks", "normalized": "MOONROCKS", "length": 9, "places": [OPEN_PLACE]}
        return {**NO_FIT, "entries": [entry]}


DEAD_AT = {"number": 1, "direction": "across", "row": 0, "col": 0, "length": 3, "pattern": "???"}


@pytest.mark.parametrize(
    "state, counts",
    [
        pytest.param({**GRID_STATE, "pattern_in": True, "refuted": False}, True, id="pattern in"),
        pytest.param({**GRID_STATE, "pattern_in": False, "refuted": False}, False, id="pattern not in"),
        pytest.param({**GRID_STATE, "pattern_in": True, "refuted": True, "dead_entry": DEAD_AT}, False, id="a dead end"),
        pytest.param({"success": False, "code": "INVALID_GRID", "error": "no"}, False, id="a state not read"),
    ],
)
def test_the_report_counts_places_only_with_the_pattern_in_and_no_dead_end(client, model, monkeypatch, state, counts):
    cli = PlacesCli(state)
    monkeypatch.setattr("backend.assistant.loop.read_state", REAL_READ_STATE)
    monkeypatch.setattr("backend.assistant.state.get_adapter", lambda: cli)
    monkeypatch.setattr("backend.assistant.tools.get_adapter", lambda: cli)
    run, seen = Tools.run, []

    def watched(self, *args, **kwargs):
        seen.append(getattr(self, "counts_places", "Tools has no counts_places"))
        return run(self, *args, **kwargs)

    monkeypatch.setattr(Tools, "run", watched)
    replies = [reply(tools=[REPORT_CALL]), reply("Done.")]
    stand_in = model(lambda body: replies[len(stand_in.requests) - 1])
    events = _events(client.post(URL, json=BODY))

    (event,) = [event for event in events if event["type"] == "tool"]
    _, entry = event["result"]["entries"]
    assert seen == [counts]
    assert cli.fitted == int(counts)
    assert entry.get("places_in_grid") == (1 if counts else None)
    assert events[-1]["type"] == "done"
