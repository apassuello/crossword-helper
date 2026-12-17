"""One turn of the theme assistant: the model's reply as a stream of events (theme-assistant spec, sections 4.3 to 4.5)."""

import json
import logging
import os
import queue
import socket
import threading
from typing import Any, Dict, Iterator, List

from backend.assistant.prompt import SYSTEM, user_message

logger = logging.getLogger(__name__)

MODEL = "claude-opus-5-5"
EFFORT = "medium"
MAX_TOKENS = 16000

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

    def __init__(self, conversation: List[Any], message: str, size: int, theme: Dict[str, Any]):
        self._messages = [*conversation, user_message(message, size, theme)]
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
        if self._model_stream is None:
            return
        # Closing the stream from this thread would leave the turn's own thread blocked in its read.
        # Shutting the socket down ends that read, and the turn then closes its stream itself.
        connection = self._model_stream.response.extensions["network_stream"].get_extra_info("socket")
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
        with (
            open_client() as client,
            client.messages.stream(
                model=MODEL,
                max_tokens=MAX_TOKENS,
                output_config={"effort": EFFORT},
                cache_control={"type": "ephemeral"},
                system=SYSTEM,
                messages=self._messages,
            ) as model_stream,
        ):
            self._model_stream = model_stream
            if self._stopped.is_set():
                return _failed()
            for event in model_stream:
                if event.type == "text":
                    self._events.put({"type": "text", "text": event.text})
            reply = model_stream.get_final_message().to_dict(mode="json")

        # A connection that drops ends the SDK's stream without an error, and leaves no stop reason.
        if reply["stop_reason"] != "end_turn":
            return _failed()
        conversation = [*self._messages, {"role": "assistant", "content": reply["content"]}]
        return {"type": "done", "stop": "end", "conversation": conversation}


def _failed() -> Dict[str, Any]:
    return {"type": "error", "code": "ASSISTANT_FAILED", "message": "The assistant could not finish its answer."}
