"""Shared fixtures for integration tests."""

import json
import os
import select
import subprocess
import time

import pytest

from backend.app import create_app


@pytest.fixture
def client():
    """Create Flask test client."""
    app = create_app()
    app.config["TESTING"] = True
    with app.test_client() as client:
        yield client


def parse_sse_messages(data_bytes):
    """Parse SSE stream bytes into the list of JSON message dicts, one per ``data:`` line.

    A ``data:`` line that is not JSON raises ``json.JSONDecodeError``: skipping it let a
    test whose job is "every SSE message is valid JSON" pass on one good message
    (audit S6-5). The space after ``data:`` is optional in SSE, and at most one is
    removed. Comment lines (``: heartbeat``) carry no data and are skipped.
    """
    messages = []
    for chunk in data_bytes.decode("utf-8").split("\n\n"):
        for line in chunk.split("\n"):
            if line.startswith("data:"):
                value = line[5:]
                messages.append(json.loads(value[1:] if value.startswith(" ") else value))
    return messages


@pytest.fixture
def sse_parser():
    """The shared SSE parser, ``parse_sse_messages``."""
    return parse_sse_messages


def create_test_grid(size=11):
    """Create empty grid in frontend format."""
    return [[{"letter": "", "isBlack": False} for _ in range(size)] for _ in range(size)]


def start_fill_task(client, size=5, algorithm="trie", timeout=10, **extra):
    """Start an autofill task and return task_id. Asserts 202."""
    grid = extra.pop("grid", None) or create_test_grid(size)
    request_data = {
        "size": size,
        "grid": grid,
        "wordlists": ["comprehensive"],
        "timeout": timeout,
        "min_score": 10,
        "algorithm": algorithm,
        **extra,
    }
    response = client.post(
        "/api/fill/with-progress",
        data=json.dumps(request_data),
        content_type="application/json",
    )
    assert response.status_code == 202, f"Expected 202, got {response.status_code}: {response.data}"
    return response.json["task_id"]


def collect_sse_messages(client, task_id):
    """
    Fetch SSE stream for task_id. Blocks until stream ends (complete/error).
    Returns list of parsed JSON messages.

    NOTE: Flask test client's client.get() on an SSE endpoint blocks
    synchronously until the generator finishes. No sleep needed before calling this.

    Safety: The SSE generator sends a heartbeat whenever the progress queue's
    get() call times out (see the timeout in stream_progress's generator,
    backend/api/progress_routes.py). If the fill thread crashes without
    posting complete/error, the generator loops forever. In practice the
    fill runner always posts a terminal event, but if a test hangs here,
    that's the likely cause.
    """
    sse_response = client.get(f"/api/progress/{task_id}")
    return parse_sse_messages(sse_response.data)


def run_cli_until_output(cmd, target_text, timeout=10):
    """
    Run a CLI subprocess and return stdout as soon as target_text appears.
    Kills the process immediately after — does NOT wait for fill to complete.

    Args:
        cmd: Command list for subprocess.Popen
        target_text: String to search for in stdout (case-sensitive)
        timeout: Max seconds to wait for target_text to appear

    Returns:
        str: All stdout read by the time target_text appeared (it can run past the matching
            line, since the pipe is read in chunks)

    Raises:
        TimeoutError: If target_text doesn't appear within timeout
    """
    # Read the raw pipe with os.read, never a buffered readline: select() reports only what is
    # still in the pipe, so a line a buffered reader had already pulled in with an earlier one
    # was invisible to it, and the helper timed out on text the process had printed (audit S6-3).
    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,  # Don't capture stderr — avoids pipe buffer deadlock
    )

    fd = proc.stdout.fileno()
    received = b""
    deadline = time.monotonic() + timeout

    try:
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                break
            ready, _, _ = select.select([fd], [], [], min(remaining, 0.5))
            if not ready:
                continue
            chunk = os.read(fd, 65536)
            if not chunk:
                break  # EOF — process exited
            received += chunk
            text = received.decode("utf-8", errors="replace")
            if target_text in text:
                return text
    finally:
        proc.kill()
        proc.wait()
        proc.stdout.close()

    stdout_so_far = received.decode("utf-8", errors="replace")
    if target_text in stdout_so_far:
        return stdout_so_far
    raise TimeoutError(f"'{target_text}' not found in stdout within {timeout}s. " f"Got: {stdout_so_far[:500]}")
