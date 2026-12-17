"""
A turn of the theme assistant, from the route to the model's edge (theme-assistant spec, sections
4.3 to 4.5), with the stand-in of ``assistant_stand_in`` in place of the API.
"""

import json
import threading
import time

import pytest

from backend.app import create_app
from backend.assistant import loop
from backend.tests.assistant_stand_in import HOLD, StandIn, reply

pytest.importorskip("anthropic")

URL = "/api/assistant/turns"
THEME = {"entries": [{"text": "Solar Eclipse"}]}
BODY = {"message": "What pairs with this?", "size": 15, "theme": THEME}
KEY = "sk-test-81d0-not-a-real-key"

REAL_OPEN_CLIENT = loop.open_client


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
        {"type": "text", "text": "Moon "},
        {"type": "text", "text": "River "},
        {"type": "text", "text": "does."},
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
    assert sent["output_config"] == {"effort": "medium"}
    assert sent["max_tokens"] == 16000
    assert sent["cache_control"] == {"type": "ephemeral"}
    assert "Markdown" in sent["system"]
    (asked,) = sent["messages"]
    message, data = asked["content"]
    assert message["text"] == "What pairs with this?"
    assert json.loads(data["text"][data["text"].index("{") :]) == {"size": 15, "theme": THEME}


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

    assert next(chunks) == b'data: {"type": "text", "text": "first"}\n\n'
    go_on.set()
    assert b'"second"' in next(chunks)


def test_a_waiting_turn_writes_a_comment_every_two_seconds(client, model, monkeypatch):
    assert loop.KEEP_ALIVE_SECONDS == 2
    monkeypatch.setattr(loop, "KEEP_ALIVE_SECONDS", 0.05)
    model(lambda body: reply()[:1] + [HOLD])
    resp = client.post(URL, json=BODY)
    chunks = resp.iter_encoded()
    assert [next(chunks), next(chunks)] == [b": heartbeat\n\n"] * 2
    resp.close()


def test_stop_ends_the_models_stream_while_it_is_silent(client, model):
    stand_in = model(lambda body: reply("first")[:6] + [HOLD])
    resp = client.post(URL, json=BODY)
    assert b'"first"' in next(resp.iter_encoded())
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


def _failed(events):
    """The stream's one last event, an error that names nothing of the machine or the key."""
    assert [e["type"] for e in events if e["type"] in ("done", "error")] == ["error"]
    error = events[-1]
    assert error["code"] == "ASSISTANT_FAILED"
    assert error["message"]
    return error


def test_a_reply_cut_off_by_the_network_is_not_an_end(client, model):
    """The SDK's stream ends quietly when the connection does; only the stop reason tells."""
    model(lambda body: reply("half a rep")[:6])
    events = _events(client.post(URL, json=BODY))
    assert events[0] == {"type": "text", "text": "half a rep"}
    _failed(events)


def test_a_stop_the_stream_has_no_word_for_is_an_error(client, model):
    model(lambda body: reply("Hi", stop="pause_turn"))
    _failed(_events(client.post(URL, json=BODY)))


def test_an_api_failure_is_an_error_event(client, model, caplog):
    said = {"type": "error", "error": {"type": "authentication_error", "message": f"bad key {KEY}"}}
    model(lambda body: (401, said))
    error = _failed(_events(client.post(URL, json=BODY)))
    assert KEY not in json.dumps(error)
    assert KEY not in caplog.text
    assert "AuthenticationError" in caplog.text


def test_a_fault_of_our_own_ends_the_stream_too(client, monkeypatch):
    def broken():
        raise RuntimeError("boom")

    monkeypatch.setattr("backend.assistant.loop.open_client", broken)
    error = _failed(_events(client.post(URL, json=BODY)))
    assert "boom" not in error["message"]


def test_the_key_goes_to_anthropic_whatever_the_environment_says(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", KEY)
    monkeypatch.setenv("ANTHROPIC_BASE_URL", "http://elsewhere.example")
    with REAL_OPEN_CLIENT() as opened:
        assert opened.api_key == KEY
        assert opened.base_url.host == "api.anthropic.com"
