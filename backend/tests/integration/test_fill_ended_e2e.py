"""
Real-subprocess seam test: the CLI's ``ended`` reaches the data of the ``complete`` event of
POST /api/fill/with-progress.

Deliberately UNMARKED (no ``slow``): it must run in the default suite.
"""

import json
import queue
import time

import pytest

from backend.api import progress_routes, routes

TERMINAL = ("complete", "error", "paused")


@pytest.fixture
def client():
    from backend.app import create_app

    app = create_app(testing=True)
    with app.test_client() as c:
        yield c


def _events_until_terminal(task_id, limit=60):
    q = progress_routes.progress_queues[task_id]
    events = []
    deadline = time.time() + limit
    while time.time() < deadline:
        try:
            event = q.get(timeout=1)
        except queue.Empty:
            continue
        events.append(event)
        if event.get("status") in TERMINAL:
            return events
    pytest.fail(f"no terminal event within {limit}s; got {events}")


def test_ended_reaches_the_complete_event(client, tmp_path, monkeypatch):
    """Row 0 across and column 0 down share a square, and CAT and DOGS do not agree on it: no fill exists."""
    words = tmp_path / "dead.txt"
    words.write_text("CAT;50\nDOGS;50\n")
    monkeypatch.setattr(routes, "resolve_wordlist_paths_strict", lambda names: ([str(words)], []))
    monkeypatch.setenv("CROSSWORD_VERDICTS_FILE", str(tmp_path / "no_verdicts.txt"))
    grid = [list("...#"), list(".###"), list(".###"), list(".###")]
    body = {"size": 4, "grid": grid, "locked_cells": [], "wordlists": ["dead"], "algorithm": "trie", "timeout": 10}

    response = client.post("/api/fill/with-progress", data=json.dumps(body), content_type="application/json")
    assert response.status_code == 202, response.get_data(as_text=True)
    terminal = _events_until_terminal(response.get_json()["task_id"])[-1]

    assert terminal["status"] == "complete", terminal
    data = terminal["data"]
    assert (data["blocked"], data["success"]) == (False, False), data
    assert data.get("ended") == "no_fill", data
