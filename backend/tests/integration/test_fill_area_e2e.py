"""
Real-subprocess seam test for POST /api/grid/fill-area (item B of the plan page,
docs/superpowers/plans/2026-12-18-counts-area-fill-placement.md): Flask test client, real CLIAdapter, real command, real fills.
Only the folder the list names resolve in is the test's own.

POST /api/grid/fill-area/with-progress is run the same way and its task's events are read to the end:
each alternative as a running event, then the answer; a refusal and a cancel as the stream's error.

Deliberately UNMARKED (no `slow`): it must run in the default suite.
"""

import json
import queue
import time

import pytest

import backend.api.fill_check_routes as fill_check_routes
import backend.core.wordlist_resolver as resolver

# An open 3x3 fills four ways with these: ABC/DEF/GHI and JKL/MNO/PQR, each also read downwards.
WORDS = [f"{w};90" for w in "ABC DEF GHI ADG BEH CFI".split()] + [f"{w};50" for w in "JKL MNO PQR JMP KNQ LOR".split()]
ALL_9 = [[row, col] for row in range(3) for col in range(3)]
BODY = {"size": 3, "grid": [["."] * 3 for _ in range(3)], "cells": ALL_9}


@pytest.fixture
def ask(tmp_path, monkeypatch):
    from backend.app import create_app

    (tmp_path / "comprehensive.txt").write_text("\n".join(WORDS) + "\n")
    monkeypatch.setattr(
        fill_check_routes,
        "resolve_wordlist_paths_strict",
        lambda names: resolver.resolve_wordlist_paths_strict(names, data_dir=tmp_path),
    )
    with create_app(testing=True).test_client() as client:

        def post(url="/api/grid/fill-area", **change):
            return client.post(url, data=json.dumps({**BODY, **change}), content_type="application/json")

        post.client, post.lists = client, tmp_path
        yield post


def start(ask, **change):
    """Start the streamed route; the task's id."""
    resp = ask(url="/api/grid/fill-area/with-progress", **change)
    assert resp.status_code == 202, resp.get_data(as_text=True)
    return resp.get_json()["task_id"]


def events_of(task_id, limit=60):
    """The task's events up to its terminal one, read from the queue the stream reads."""
    from backend.api import progress_routes

    waiting, events, deadline = progress_routes.progress_queues[task_id], [], time.time() + limit
    while time.time() < deadline:
        try:
            events.append(waiting.get(timeout=1))
        except queue.Empty:
            continue
        if events[-1].get("status") in ("complete", "error", "paused"):
            return events
    pytest.fail(f"no terminal event within {limit}s; got {events}")


def rows_of(alternative):
    rows = [["."] * 3 for _ in range(3)]
    for cell in alternative["letters"]:
        rows[cell["row"]][cell["col"]] = cell["letter"]
    return ["".join(row) for row in rows]


def test_the_area_comes_back_filled_three_ways(ask):
    resp = ask()
    assert resp.status_code == 200, resp.get_json()
    found = resp.get_json()
    assert found["cells"] == ALL_9
    assert [(a["word"], rows_of(a)) for a in found["alternatives"]] == [
        ("ABC", ["ABC", "DEF", "GHI"]),
        ("ADG", ["ADG", "BEH", "CFI"]),
        ("JKL", ["JKL", "MNO", "PQR"]),
    ]


def test_a_typed_letter_stays_where_it_is(ask):
    grid = [[".", ".", "."], [".", ".", "."], [".", ".", "I"]]
    found = ask(grid=grid).get_json()
    assert [(a["word"], rows_of(a)) for a in found["alternatives"]] == [
        ("ABC", ["ABC", "DEF", "GH."]),
        ("ADG", ["ADG", "BEH", "CF."]),
    ]


def test_the_panels_minimum_score_and_algorithm_reach_the_command(ask):
    found = ask(min_score=60, algorithm="trie").get_json()
    assert [a["word"] for a in found["alternatives"]] == ["ABC", "ADG"]  # JKL scores 50


def test_a_cell_outside_the_grid_is_the_commands_own_refusal(ask):
    resp = ask(cells=[[0, 0], [7, 0]])
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVALID_AREA"


def test_each_alternative_arrives_on_the_stream_and_then_the_answer(ask):
    events = events_of(start(ask))

    handed = [e["data"]["alternative"] for e in events[:-1] if "alternative" in (e.get("data") or {})]
    assert [(a["word"], rows_of(a)) for a in handed] == [
        ("ABC", ["ABC", "DEF", "GHI"]),
        ("ADG", ["ADG", "BEH", "CFI"]),
        ("JKL", ["JKL", "MNO", "PQR"]),
    ]
    assert all(e["status"] == "running" for e in events[:-1])
    assert events[-1]["status"] == "complete"
    assert events[-1]["data"]["alternatives"] == handed
    assert events[-1]["data"]["cells"] == ALL_9


def test_the_commands_refusal_ends_the_stream_as_an_error_in_its_words(ask):
    terminal = events_of(start(ask, cells=[[0, 0], [7, 0]]))[-1]

    assert (terminal["status"], terminal["message"]) == ("error", "Cell (7, 0) is outside the 3x3 grid")


def test_a_list_the_command_cannot_read_is_named_on_the_stream_as_the_browser_named_it(ask):
    (ask.lists / "comprehensive.txt").write_bytes(b"\xff\xfe\xfa")

    terminal = events_of(start(ask))[-1]

    assert (terminal["status"], terminal["message"]) == ("error", "comprehensive is not UTF-8 text")


def test_the_fill_cancel_route_ends_a_streamed_area_fill(ask):
    task_id = start(ask)

    cancelled = ask.client.post(f"/api/fill/cancel/{task_id}")

    assert cancelled.status_code == 200, cancelled.get_data(as_text=True)
    events = events_of(task_id)
    assert events[-1]["status"] == "error"
    assert not any("alternatives" in (e.get("data") or {}) for e in events)
