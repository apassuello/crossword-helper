"""
A stand-in for the Anthropic API: a local server that answers ``POST /v1/messages`` as scripted.

Theme-assistant spec, section 6, Decision 33. The events and their order are those of the recorded
turn (``fixtures/assistant_turn.json``) without what the SDK's stream helper adds to them. The real
SDK reads them over a real socket, so its parsing and the closing of a stream are part of a test.
"""

import base64
import itertools
import json
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOLD = object()
"""A step that writes nothing more and waits for the client to leave."""


_call_numbers = itertools.count(1)


def _thought(number, pieces):
    """The ``number``th thinking block of a reply, its text in ``pieces`` and its signature its own."""
    deltas = [{"type": "thinking_delta", "thinking": piece} for piece in pieces]
    signature = base64.b64encode(b"signed" + str(number).encode() * bool(number)).decode()
    return {"type": "thinking", "thinking": "", "signature": ""}, deltas + [
        {"type": "signature_delta", "signature": signature}
    ]


def reply(*pieces, tools=(), stop=None, pause=0, usage=None, thinking=((),), thinking_after=()):
    """
    The steps of one reply: its text in ``pieces``, ``pause`` seconds before each, then one call for
    each ``(name, input)`` of ``tools``. ``stop`` is "tool_use" with tools and "end_turn" without.
    ``usage`` is added to the usage the reply starts with (10 tokens in); 20 tokens go out.
    ``thinking`` has the pieces of each thinking block before the text, ``thinking_after`` of each after it.
    """
    blocks = [_thought(number, block) for number, block in enumerate(thinking)]
    if pieces or not tools:
        blocks.append(({"type": "text", "text": ""}, [{"type": "text_delta", "text": piece} for piece in pieces]))
    blocks += [_thought(number, block) for number, block in enumerate(thinking_after, len(thinking))]
    for name, arguments in tools:
        call = {
            "type": "tool_use",
            "id": f"toolu_stand_in_{next(_call_numbers)}",
            "name": name,
            "input": {},
            "caller": {"type": "direct"},
        }
        written = json.dumps(arguments)
        blocks.append((call, [{"type": "input_json_delta", "partial_json": part} for part in ("", written[:5], written[5:])]))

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
                "usage": {"input_tokens": 10, "output_tokens": 1, **(usage or {})},
            },
        }
    ]
    for index, (block, deltas) in enumerate(blocks):
        steps.append({"type": "content_block_start", "index": index, "content_block": block})
        for delta in deltas:
            if pause and delta["type"] == "text_delta":
                steps.append(pause)
            steps.append({"type": "content_block_delta", "index": index, "delta": delta})
        steps.append({"type": "content_block_stop", "index": index})
    return steps + [
        {
            "type": "message_delta",
            "delta": {"stop_reason": stop or ("tool_use" if tools else "end_turn"), "stop_sequence": None},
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
    the steps is an API error. ``requests`` holds the bodies received, ``headers`` the headers of
    each, their names in lower case, and ``client_left`` is set once a client ends a reply before
    its script does.
    """

    def __init__(self, answer):
        self.requests = []
        self.headers = []
        self.client_left = threading.Event()
        stand_in = self

        class Handler(BaseHTTPRequestHandler):
            # As the API does: a connection is kept for the next request, and a stream comes in chunks.
            protocol_version = "HTTP/1.1"

            def log_message(self, *args):
                pass

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                stand_in.headers.append({name.lower(): value for name, value in self.headers.items()})
                stand_in.requests.append(body)
                steps = answer(body)
                if isinstance(steps, tuple):
                    status, error = steps
                    said = json.dumps(error).encode()
                    self._head(status, "application/json", "Content-Length", str(len(said)))
                    self.wfile.write(said)
                    return
                try:
                    self._write(steps)
                except ConnectionError:
                    stand_in.client_left.set()

            def _head(self, status, content_type, *length):
                self.send_response(status)
                self.send_header("Content-Type", content_type)
                self.send_header(*length)
                self.end_headers()

            def _write(self, steps):
                begun = False
                for step in steps:
                    if step is HOLD:
                        from backend.assistant import loop

                        self.connection.settimeout(loop.SILENCE_SECONDS + 60)  # longer than the app waits for a silent reply
                        if self.connection.recv(1) == b"":
                            stand_in.client_left.set()
                        self.close_connection = True
                        return
                    if isinstance(step, threading.Event):
                        step.wait(30)
                    elif isinstance(step, (int, float)):
                        time.sleep(step)
                    else:
                        if not begun:
                            self._head(200, "text/event-stream", "Transfer-Encoding", "chunked")
                            begun = True
                        self._chunk(f"event: {step['type']}\ndata: {json.dumps(step)}\n\n".encode())
                if step == {"type": "message_stop"}:
                    self._chunk(b"")
                else:
                    self.close_connection = True  # a script that stops short is a connection that drops

            def _chunk(self, data):
                self.wfile.write(b"%x\r\n%s\r\n" % (len(data), data))

        self._server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self._server.daemon_threads = True
        self.url = f"http://127.0.0.1:{self._server.server_port}"
        threading.Thread(target=self._server.serve_forever, args=(0.01,), daemon=True).start()

    def client(self, max_retries=0):
        """What replaces ``backend.assistant.loop.open_client``."""
        import anthropic

        return anthropic.Anthropic(api_key="stand-in", base_url=self.url, max_retries=max_retries)

    def close(self):
        self._server.shutdown()
        self._server.server_close()
