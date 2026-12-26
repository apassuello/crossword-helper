"""One turn of the theme assistant: the model's reply as a stream of events (theme-assistant spec, sections 4.3 to 4.5)."""

import contextlib
import json
import logging
import os
import queue
import socket
import threading
from typing import Any, Dict, Iterator, List, Optional

from backend.assistant.prompt import SYSTEM, user_message
from backend.assistant.state import read_state
from backend.assistant.tools import TOOLS, InputError, Tools

logger = logging.getLogger(__name__)

# How long the cached conversation lives. An hour, Decision 53 (theme-assistant spec 0.1.17, section 1): a pause of more
# than five minutes between messages would otherwise write the whole conversation again.
CACHE_TTL = "1h"
# The models a turn may run on, in the page's order: Decision 62 (theme-assistant spec 0.1.30, section 1). Prices are
# dollars per million tokens (Anthropic's pricing page, read 2026-12-26), a cache write's for CACHE_TTL.
MODELS = {
    "claude-opus-5-5": {
        "label": "Opus 5.5",
        "prices": {"input": 4.0, "output": 20.0, "cache_write": 8.0, "cache_read": 0.20},
    },
    "claude-opus-5-6": {
        "label": "Opus 5.6",
        "prices": {"input": 4.0, "output": 20.0, "cache_write": 8.0, "cache_read": 0.20},
    },
    "claude-sonnet-5-6": {
        "label": "Sonnet 5.6",
        "prices": {"input": 2.0, "output": 10.0, "cache_write": 4.0, "cache_read": 0.10},
    },
    "claude-fable-5-2": {
        "label": "Fable 5.2",
        "prices": {"input": 8.0, "output": 40.0, "cache_write": 16.0, "cache_read": 0.20},
    },
}
DEFAULT_MODEL = "claude-opus-5-5"
# How hard the model thinks. Each of MODELS takes these three; the default is Decision 52's, with SILENCE_SECONDS below.
EFFORTS = ("low", "medium", "high")
DEFAULT_EFFORT = "high"
# Decision 59 (theme-assistant spec 0.1.24, section 1): "summarized" has the thinking come back in words, at the same
# price; "adaptive" is what the model does unasked.
THINKING = {"type": "adaptive", "display": "summarized"}
# Decision 63 (theme-assistant spec 0.1.30, section 1): thinking holds only with the prompt and the tools it was written
# under. For a conversation refused because the app changed them, this has the API leave out what no longer holds.
LEAVE_OUT_OLD_THINKING = {
    "thinking": {**THINKING, "block_binding": {"prefix_mismatch_behavior": "drop_block"}},
    "betas": ["thinking-binding-controls-2026-08-01"],
}
MAX_TOKENS = 16000
MAX_TOOL_ROUNDS = 12

KEEP_ALIVE_SECONDS = 2

# How long a request may go without a byte, Decision 52 (theme-assistant spec 0.1.17, section 1). The SDK's own limit
# on a silent stream is 300. After a look-up the API sends nothing until the whole reply is written, at 100 to 115
# tokens a second, so this also bounds such a reply.
SILENCE_SECONDS = 120

# The stop reasons that end a turn, by section 4.4's word for each; the rest are failures.
STOPS = {"refusal": "declined", "max_tokens": "cut"}

TOO_LONG = "The conversation is too long for the assistant. Start a new one."


def open_client():
    """The one place a client of the Anthropic API is opened; tests put a stand-in here."""
    import anthropic

    # base_url is given because the SDK otherwise takes ANTHROPIC_BASE_URL, and the key goes there.
    return anthropic.Anthropic(api_key=os.environ["ANTHROPIC_API_KEY"], base_url="https://api.anthropic.com")


class Turn:
    """
    A turn runs in a thread of its own and hands its events to ``stream``.

    A generator that waited on the model itself could not write the keep-alive, and without a
    write the backend never learns that the browser has gone (spec, section 7).
    """

    def __init__(
        self,
        conversation: List[Any],
        message: str,
        size: int,
        theme: Dict[str, Any],
        lists: Dict[str, str],
        grid: List[Any],
        fill_lists: List[str],
        command: Optional[str] = None,
        locked: Optional[List[List[int]]] = None,
        selected: Optional[str] = None,
        min_score: Optional[int] = None,
        any_score_up_to: Optional[int] = None,
        area: Optional[Dict[str, int]] = None,
        next_step: Optional[Dict[str, str]] = None,
        model: str = DEFAULT_MODEL,
        effort: str = DEFAULT_EFFORT,
    ):
        self._model, self._effort = model, effort
        self._messages = list(conversation)
        self._said = (message, size, theme, command)
        self._next_step = next_step
        self._grid = (size, theme, lists, grid, fill_lists, locked or [], selected, min_score, any_score_up_to, area)
        self._tools = Tools(
            size, theme, lists, grid, fill_lists, min_score=min_score, any_score_up_to=any_score_up_to, locked=locked
        )
        self._events: "queue.Queue[Dict[str, Any]]" = queue.Queue()
        self._stopped = threading.Event()
        self._model_stream = None
        self._leaves_out_old_thinking = False
        # Whether the last thing shown is thinking, so that another block of it belongs to the same stretch.
        self._in_stretch = False

    def stream(self) -> Iterator[str]:
        """The body of the answer. Closing it, as the server does when the browser goes, stops the turn."""
        threading.Thread(target=self._run, name="assistant-turn", daemon=True).start()
        try:
            while True:
                try:
                    event = self._events.get(timeout=KEEP_ALIVE_SECONDS)
                except queue.Empty:
                    yield ": heartbeat\n\n"
                    continue
                yield f"data: {json.dumps(event)}\n\n"
                if event["type"] in ("done", "error"):
                    return
        finally:
            self._stop()

    def _stop(self):
        self._stopped.set()
        model_stream = self._model_stream
        if model_stream is None:
            return
        # Closing the stream from this thread would leave the turn's own thread blocked in its read.
        # Shutting the socket down ends that read, and the turn then closes its stream itself.
        connection = model_stream.response.extensions["network_stream"].get_extra_info("socket")
        try:
            connection.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass  # the reply had ended and its connection with it

    def _run(self):
        last = _failed()
        try:
            last = self._answer()
        except Exception as error:
            if not self._stopped.is_set():
                # The type alone: the SDK's message may quote what was sent.
                logger.error("Assistant turn failed: %s", type(error).__name__)
            # Without a last event the browser would wait for ever, so a fault in the wording must not cost it.
            with contextlib.suppress(Exception):
                last = _failed(_what_failed(error))
        self._events.put(last)

    def _answer(self) -> Dict[str, Any]:
        """Run the turn; its last event. The grid's state is read first, and goes with the message (section 4.5)."""
        state = read_state(*self._grid)
        self._events.put({"type": "state", "summary": state.summary, "read": state.read})
        self._tools.counts_places = state.counts_places
        said = user_message(*self._said, state.text, earlier=self._messages, next_step=self._next_step)
        self._messages.append(said)
        with open_client() as client:
            rounds = 0
            while True:
                reply = self._ask(client)
                if reply is None:
                    return _failed()
                self._events.put(_usage(reply, self._model, self._effort))
                self._messages.append({"role": "assistant", "content": reply["content"]})
                if reply["stop_reason"] == "end_turn":
                    return {"type": "done", "stop": "end", "conversation": self._messages}
                if reply["stop_reason"] in STOPS:
                    return {"type": "done", "stop": STOPS[reply["stop_reason"]]}
                if reply["stop_reason"] == "model_context_window_exceeded":
                    return _failed(TOO_LONG)
                if reply["stop_reason"] != "tool_use":
                    return _failed()
                if rounds == MAX_TOOL_ROUNDS:
                    return {"type": "done", "stop": "limit"}
                rounds += 1
                self._messages.append({"role": "user", "content": self._run_tools(reply["content"])})

    def _ask(self, client) -> Optional[Dict[str, Any]]:
        """The reply to the conversation, as ``_send`` gives it; one refused for its old thinking is sent again without."""
        import anthropic

        try:
            return self._send(client)
        except anthropic.BadRequestError as error:
            if self._leaves_out_old_thinking or not _is_bound_elsewhere(error):
                raise
        self._leaves_out_old_thinking = True
        return self._send(client)

    def _send(self, client) -> Optional[Dict[str, Any]]:
        """Send the conversation, pass the reply's thinking and text on; the whole reply, or None once the turn is stopped."""
        import anthropic

        if self._stopped.is_set():
            return None
        messages, asking = client.messages, {"thinking": THINKING}
        if self._leaves_out_old_thinking:
            messages, asking = client.beta.messages, LEAVE_OUT_OLD_THINKING
        with messages.stream(
            model=self._model,
            max_tokens=MAX_TOKENS,
            **asking,
            output_config={"effort": self._effort},
            cache_control={"type": "ephemeral", "ttl": CACHE_TTL},
            system=SYSTEM,
            tools=TOOLS,
            messages=self._messages,
            timeout=anthropic.Timeout(SILENCE_SECONDS, connect=5),
        ) as model_stream:
            self._model_stream = model_stream
            try:
                if self._stopped.is_set():
                    return None
                for event in model_stream:
                    if event.type == "text":
                        self._in_stretch = False
                        self._events.put({"type": "text", "text": event.text})
                    elif event.type == "thinking" and event.thinking:
                        new_block = event.snapshot == event.thinking
                        between = "\n\n" if self._in_stretch and new_block else ""
                        self._in_stretch = True
                        self._events.put({"type": "thinking", "text": between + event.thinking})
                return model_stream.get_final_message().to_dict(mode="json")
            finally:
                # The client keeps the connection for its next request: a stop that cut it there would
                # look like a network fault, and the SDK would send that request again.
                self._model_stream = None

    def _run_tools(self, content: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        """Run the tools a reply asks for, one after the other; their results for the model, until a stop."""
        results = []
        for block in content:
            if block["type"] != "tool_use" or self._stopped.is_set():
                continue
            try:
                event = self._tools.run(block["name"], block["input"], lambda: self._events.put({"type": "searching"}))
            except InputError as error:
                said, failed = {"success": False, "error": str(error)}, True
            else:
                self._in_stretch = False
                self._events.put(event)
                said, failed = event["result"], event["failed"]
            results.append(
                {
                    "type": "tool_result",
                    "tool_use_id": block["id"],
                    "content": json.dumps(said, ensure_ascii=False),
                    "is_error": failed,
                }
            )
        return results


def _usage(reply: Dict[str, Any], model: str, effort: str) -> Dict[str, Any]:
    """What one finished request used, from the usage the API returned, and its cost in dollars (spec, section 4.4)."""
    used = reply.get("usage") or {}
    counts = {
        "input": used.get("input_tokens") or 0,
        "output": used.get("output_tokens") or 0,
        "cache_write": used.get("cache_creation_input_tokens") or 0,
        "cache_read": used.get("cache_read_input_tokens") or 0,
    }
    prices = MODELS[model]["prices"]
    cost = sum(count * prices[kind] for kind, count in counts.items()) / 1_000_000
    return {"type": "usage", "model": model, "effort": effort, **counts, "cost": cost}


def _failed(message: str = "The assistant could not finish its answer.") -> Dict[str, Any]:
    return {"type": "error", "code": "ASSISTANT_FAILED", "message": message}


def _is_bound_elsewhere(error) -> bool:
    """Whether the API refused thinking written under another prompt or other tools. Only its wording says so."""
    return "bound to a different conversation" in (error.api_message or "")


def _what_failed(error: Exception) -> str:
    """Section 4.5: which kind of failure this is, for the constructor. Nothing the API or the SDK says is repeated."""
    import anthropic

    # The SDK's timeout is one of its connection errors. One that came while the connection was being made is that.
    if isinstance(error, anthropic.APITimeoutError) and type(error.__cause__).__name__ != "ConnectTimeout":
        return f"Nothing came from Anthropic for {SILENCE_SECONDS} seconds, so the wait was ended. Send again, or try later."
    if isinstance(error, anthropic.APIConnectionError):
        return "There is no connection to Anthropic, or it was lost. Check your internet connection, then send again."
    if not isinstance(error, anthropic.APIStatusError):
        return _failed()["message"]
    # An error in the middle of a reply comes with the answer's status, 200, so its type is read first.
    status = error.status_code
    if error.type in ("authentication_error", "permission_error") or status in (401, 403):
        return "Anthropic rejected the API key. Check it, then start the app again with it."
    if error.type == "billing_error" or status == 402:
        return "Anthropic reports a problem with your account's billing. Check it in the Claude Console."
    if error.type == "rate_limit_error" or status == 429:
        return "Anthropic answers that there were too many requests, or that your spending limit is reached. Try again later."
    # These have no code of their own, only this wording in the API's documentation.
    said = error.api_message or ""
    if status == 413 or "prompt is too long" in said:
        return TOO_LONG
    if _is_bound_elsewhere(error):
        return "The assistant was updated since this conversation began, and this model cannot go on with it. Start a new one."
    if "data retention" in said:
        return (
            "This model needs an account that lets Anthropic keep data for 30 days, and yours does not. Choose another model."
        )
    return f"Anthropic could not answer ({f'status {status}' if status >= 400 else error.type or 'no reason given'})."
