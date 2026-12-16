"""
A cell locked in the original run stays locked through the web app's resume (real Flask + real CLI).

The state is written by the CLI's own `_save_degenerate_pause_state` from a grid whose `locked_cells`
hold a typed word that is in no word list (XQZ). Each test then resumes it through a route and
reads the grid the real CLI subprocess returns, and the state the route wrote under a new task id.

The grid is one repair can finish, so a swapped XQZ is the only way these fail: 9x9, each word alone
on its row, every other cell black. XQZ in row 0 (locked), an open 3-cell row 2 and an open 4-cell row 4.
"""

import uuid
from pathlib import Path

import pytest

from backend.api.pause_resume_routes import STATE_STORAGE_DIR
from backend.core.state_paths import PAUSE_FLAG_DIR
from backend.tests.integration.conftest import collect_sse_messages
from backend.tests.response_diag import resp_diag
from cli.src.cli import _save_degenerate_pause_state
from cli.src.core.grid import Grid
from cli.src.fill.state_manager import StateManager

XQZ_CELLS = [[0, 0], [0, 1], [0, 2]]
WORDS = "CAT;50\nDOG;50\nPIG;50\nLAMB;50\n"


def _rows(row2: str = "...") -> list:
    """XQZ typed in row 0; row 2 as given; row 4 open; every other cell black."""

    def row(text):
        return list(text) + ["#"] * (9 - len(text))

    blank = ["#"] * 9
    return [row("XQZ"), blank[:], row(row2), blank[:], row("...."), blank[:], blank[:], blank[:], blank[:]]


def _frontend_grid(rows: list) -> list:
    """The cells the web app sends: `{"letter", "isBlack"}`."""
    return [[{"letter": "" if c in ".#" else c, "isBlack": c == "#"} for c in row] for row in rows]


def _plant_state(tmp_path: Path) -> str:
    """Write a paused repair state, XQZ locked, into the shared store the routes read."""
    words = tmp_path / "words.txt"
    words.write_text(WORDS)
    grid = Grid.from_dict({"size": 9, "grid": _rows()}, strict_size=False)
    grid.locked_cells = {(0, 0), (0, 1), (0, 2)}
    task_id = f"resume_{uuid.uuid4().hex[:8]}"
    _save_degenerate_pause_state(
        StateManager(storage_dir=STATE_STORAGE_DIR),
        task_id,
        grid,
        algorithm="repair",
        slots_filled=0,
        total_slots=len(grid.get_word_slots()),
        wordlists=[str(words)],
        min_score=10,
        timeout=40,
        clues_carry={},
    )
    return task_id


def _locked_in_saved_state(task_id: str):
    """The `"locked"` list of the state saved under `task_id`, or None when it has no such key."""
    state, _ = StateManager(storage_dir=STATE_STORAGE_DIR).load_csp_state(task_id)
    return state.grid_dict.get("locked")


def _row_text(grid, index: int) -> str:
    return "".join(grid[index])


@pytest.fixture
def cleanup():
    """Delete every state and pause flag a test names, whatever the outcome."""
    ids = []
    yield ids
    manager = StateManager(storage_dir=STATE_STORAGE_DIR)
    for task_id in ids:
        manager.delete_state(task_id)
        (PAUSE_FLAG_DIR / f"crossword_pause_{task_id}.flag").unlink(missing_ok=True)


def test_resume_route_keeps_a_locked_word_and_saves_it_locked(client, tmp_path, cleanup):
    """E1 [R1 R2]: POST /api/fill/resume without edits. The result grid keeps XQZ, and the state
    saved under `new_task_id` lists the XQZ cells."""
    task_id = _plant_state(tmp_path)
    cleanup.append(task_id)

    resp = client.post("/api/fill/resume", json={"task_id": task_id, "algorithm": "repair", "timeout": 10})
    assert resp.status_code == 200, resp_diag(resp)
    body = resp.get_json()
    cleanup.append(body["new_task_id"])

    assert _row_text(body["result"]["grid"], 0)[:3] == "XQZ", body["result"]["grid"][0]
    assert _locked_in_saved_state(body["new_task_id"]) == XQZ_CELLS


def test_resume_route_with_an_edit_keeps_both_the_locked_and_the_typed_word(client, tmp_path, cleanup):
    """E2 [R5]: `edited_grid` holds an extra off-list word typed into an open slot (QXQ in row 2).
    Both words are kept, and both are in the list the route saves."""
    task_id = _plant_state(tmp_path)
    cleanup.append(task_id)

    edited = _frontend_grid(_rows(row2="QXQ"))
    resp = client.post(
        "/api/fill/resume", json={"task_id": task_id, "edited_grid": edited, "algorithm": "repair", "timeout": 10}
    )
    assert resp.status_code == 200, resp_diag(resp)
    body = resp.get_json()
    cleanup.append(body["new_task_id"])

    grid = body["result"]["grid"]
    assert (_row_text(grid, 0)[:3], _row_text(grid, 2)[:3]) == ("XQZ", "QXQ"), (grid[0], grid[2])
    assert _locked_in_saved_state(body["new_task_id"]) == XQZ_CELLS + [[2, 0], [2, 1], [2, 2]]


def test_with_progress_resume_keeps_the_locked_word(client, tmp_path, cleanup):
    """E3 [R1]: the web app's own path. POST /api/fill/with-progress with `resume_task_id`, the body
    the app sends (a grid, `locked_cells`, `algorithm: repair`); the final event's grid keeps XQZ."""
    task_id = _plant_state(tmp_path)
    cleanup.append(task_id)

    resp = client.post(
        "/api/fill/with-progress",
        json={
            "size": 9,
            "grid": _frontend_grid(_rows()),
            "locked_cells": XQZ_CELLS,
            "wordlists": ["comprehensive"],
            "algorithm": "repair",
            "timeout": 10,
            "min_score": 10,
            "resume_task_id": task_id,
        },
    )
    assert resp.status_code == 202, resp_diag(resp)
    run_id = resp.get_json()["task_id"]
    cleanup.append(run_id)

    messages = collect_sse_messages(client, run_id)
    terminal = messages[-1]
    assert terminal["status"] == "complete", messages[-3:]
    assert _row_text(terminal["data"]["grid"], 0)[:3] == "XQZ", terminal["data"]["grid"][0]
