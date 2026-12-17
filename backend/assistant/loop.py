"""One turn of the theme assistant: the model's reply as a stream of events (theme-assistant spec, sections 4.3 to 4.5)."""

import json
import logging
import os
import queue
import socket
import threading
from typing import Any, Dict, Iterator, List, Optional

from backend.assistant.prompt import SYSTEM, user_message
from backend.assistant.tools import TOOLS, InputError, Tools

logger = logging.getLogger(__name__)

MODEL = "claude-opus-5-5"
EFFORT = "medium"
MAX_TOKENS = 16000
MAX_TOOL_ROUNDS = 12

KEEP_ALIVE_SECONDS = 2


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

    def __init__(self, conversation: List[Any], message: str, size: int, theme: Dict[str, Any], lists: Dict[str, str]):
        self._messages = [*conversation, user_message(message, size, theme)]
        self._tools = Tools(size, theme, lists)
        self._events: "queue.Queue[Dict[str, Any]]" = queue.Queue()
        self._stopped = threading.Event()
        self._model_stream = None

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
        try:
            self._events.put(self._answer())
        except Exception as error:
            if not self._stopped.is_set():
                # The type alone: the SDK's message may quote what was sent.
                logger.error("Assistant turn failed: %s", type(error).__name__)
            self._events.put(_failed())

    def _answer(self) -> Dict[str, Any]:
        """Run the turn; its last event."""
        with open_client() as client:
            rounds = 0
            while True:
                reply = self._ask(client)
                if reply is None:
                    return _failed()
                self._messages.append({"role": "assistant", "content": reply["content"]})
                if reply["stop_reason"] == "end_turn":
                    return {"type": "done", "stop": "end", "conversation": self._messages}
                if reply["stop_reason"] != "tool_use":
                    return _failed()
                if rounds == MAX_TOOL_ROUNDS:
                    return {"type": "done", "stop": "limit"}
                rounds += 1
                self._messages.append({"role": "user", "content": self._run_tools(reply["content"])})

    def _ask(self, client) -> Optional[Dict[str, Any]]:
        """Send the conversation and pass the reply's text on; the whole reply, or None once the turn is stopped."""
        if self._stopped.is_set():
            return None
        with client.messages.stream(
            model=MODEL,
            max_tokens=MAX_TOKENS,
            output_config={"effort": EFFORT},
            cache_control={"type": "ephemeral"},
            system=SYSTEM,
            tools=TOOLS,
            messages=self._messages,
        ) as model_stream:
            self._model_stream = model_stream
            try:
                if self._stopped.is_set():
                    return None
                for event in model_stream:
                    if event.type == "text":
                        self._events.put({"type": "text", "text": event.text})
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
                event = self._tools.run(block["name"], block["input"])
            except InputError as error:
                said, failed = {"success": False, "error": str(error)}, True
            else:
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


def _failed() -> Dict[str, Any]:
    return {"type": "error", "code": "ASSISTANT_FAILED", "message": "The assistant could not finish its answer."}
