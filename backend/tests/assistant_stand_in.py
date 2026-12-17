"""
A stand-in for the Anthropic API: a local server that answers ``POST /v1/messages`` as scripted.

Theme-assistant spec, section 6, Decision 33. The events and their order are those of the recorded
turn (``fixtures/assistant_turn.json``) without what the SDK's stream helper adds to them. The real
SDK reads them over a real socket, so its parsing and the closing of a stream are part of a test.
"""

import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOLD = object()
"""A step that writes nothing more and waits for the client to leave."""


def reply(*pieces, stop="end_turn", pause=0):
    """The steps of one reply whose text arrives in ``pieces``, ``pause`` seconds before each."""
    steps = [
        {
            "type": "message_start",
            "message": {
                "id": "msg_stand_in",
                "type": "message",
                "role": "assistant",
                "model": "stand-in",
                "content": [],
                "stop_reason": None,
                "stop_sequence": None,
                "usage": {"input_tokens": 10, "output_tokens": 1},
            },
        },
        {"type": "content_block_start", "index": 0, "content_block": {"type": "thinking", "thinking": "", "signature": ""}},
        {"type": "content_block_delta", "index": 0, "delta": {"type": "signature_delta", "signature": "c2lnbmVk"}},
        {"type": "content_block_stop", "index": 0},
        {"type": "content_block_start", "index": 1, "content_block": {"type": "text", "text": ""}},
    ]
    for piece in pieces:
        if pause:
            steps.append(pause)
        steps.append({"type": "content_block_delta", "index": 1, "delta": {"type": "text_delta", "text": piece}})
    return steps + [
        {"type": "content_block_stop", "index": 1},
        {
            "type": "message_delta",
            "delta": {"stop_reason": stop, "stop_sequence": None},
            "usage": {"output_tokens": 20},
        },
        {"type": "message_stop"},
    ]


class StandIn:
    """
    The server, running from construction until ``close``.

    ``answer`` is given a request's body and returns its steps: an event (a dict) is written, a
    number is a pause in seconds, a ``threading.Event`` is waited for, and HOLD ends the script.
    Nothing is sent, the headers included, before the first event. ``(status, body)`` in place of
    the steps is an API error. ``requests`` holds the bodies received, and ``client_left`` is set
    once a client ends a reply before its script does.
    """

    def __init__(self, answer):
        self.requests = []
        self.client_left = threading.Event()
        stand_in = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                stand_in.requests.append(body)
                steps = answer(body)
                if isinstance(steps, tuple):
                    status, error = steps
                    self._head(status, "application/json")
                    self.wfile.write(json.dumps(error).encode())
                    return
                try:
                    self._write(steps)
                except ConnectionError:
                    stand_in.client_left.set()

            def _head(self, status, content_type):
                self.send_response(status)
                self.send_header("Content-Type", content_type)
                self.end_headers()

            def _write(self, steps):
                begun = False
                for step in steps:
                    if step is HOLD:
                        self.connection.settimeout(30)
                        if self.connection.recv(1) == b"":
                            stand_in.client_left.set()
                        return
                    if isinstance(step, threading.Event):
                        step.wait(30)
                    elif isinstance(step, (int, float)):
                        time.sleep(step)
                    else:
                        if not begun:
                            self._head(200, "text/event-stream")
                            begun = True
                        self.wfile.write(f"event: {step['type']}\ndata: {json.dumps(step)}\n\n".encode())

        self._server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self._server.daemon_threads = True
        self.url = f"http://127.0.0.1:{self._server.server_port}"
        threading.Thread(target=self._server.serve_forever, args=(0.01,), daemon=True).start()

    def client(self):
        """What replaces ``backend.assistant.loop.open_client``."""
        import anthropic

        return anthropic.Anthropic(api_key="stand-in", base_url=self.url, max_retries=0)

    def close(self):
        self._server.shutdown()
        self._server.server_close()
