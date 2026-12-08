"""
Route error paths at the backend/CLI seam (audit slice 1, docs/dev/audit/ledger.md S1-*).

Each test pins a request that used to get the wrong status or leave something
behind. The resume and number cases run the real CLI subprocess with no mocks on
either side of the adapter (CLAUDE.md "Seam tests").
"""

import io
import uuid

from backend.api import progress_routes
from backend.api.pause_resume_routes import STATE_STORAGE_DIR
from backend.api.routes import _pump_stderr
from backend.tests.integration.test_resume_failure_e2e import _plant_degenerate_state
from cli.src.fill.state_manager import StateManager


def _resume_states():
    return set(STATE_STORAGE_DIR.glob("resume_*.json.gz"))


class _ResumeFixture:
    """Plant a saved state; on exit, delete it and any resume_* state the test leaked."""

    def __enter__(self):
        self.task_id = f"s1_{uuid.uuid4().hex[:8]}"
        _plant_degenerate_state(self.task_id)
        self.before = _resume_states()
        return self

    def leaked(self):
        return _resume_states() - self.before

    def __exit__(self, *exc):
        StateManager(storage_dir=STATE_STORAGE_DIR).delete_state(self.task_id)
        for path in self.leaked():
            path.unlink(missing_ok=True)


def test_resume_with_unknown_algorithm_is_a_400_and_leaves_no_state(client):
    """S1-1: click rejects the value with exit 2 on stderr; that was a 500 RESUME_FAILED."""
    with _ResumeFixture() as fx:
        resp = client.post(
            "/api/fill/resume",
            json={"task_id": fx.task_id, "algorithm": "foo", "timeout": 20, "wordlists": ["comprehensive"]},
        )
        body = resp.get_json()
        assert resp.status_code == 400, body
        assert body["error"]["code"] == "INVALID_REQUEST"
        assert "--algorithm" in body["error"]["message"], body
        assert not fx.leaked()


def test_resume_with_unknown_wordlist_leaves_no_state(client):
    """S1-2: the merged state used to be saved before the wordlist check's 400."""
    with _ResumeFixture() as fx:
        resp = client.post("/api/fill/resume", json={"task_id": fx.task_id, "wordlists": ["no_such_list_s1"]})
        assert resp.status_code == 400, resp.get_json()
        assert resp.get_json()["error"]["code"] == "UNKNOWN_WORDLIST"
        assert not fx.leaked()


def test_resume_refused_by_the_cli_leaves_no_state(client):
    """S1-2: a 422 RESUME_FAILED deletes the copied state; the original stays for a retry."""
    with _ResumeFixture() as fx:
        resp = client.post(
            "/api/fill/resume",
            json={"task_id": fx.task_id, "algorithm": "repair", "timeout": 5, "wordlists": ["comprehensive"]},
        )
        assert resp.status_code == 422, resp.get_json()
        assert not fx.leaked()
        assert (STATE_STORAGE_DIR / f"{fx.task_id}.json.gz").exists()


def test_number_with_a_grid_the_cli_rejects_is_a_400(client):
    """S1-4: the CLI's JSON error (exit 1) became CalledProcessError, a 500 exposing argv."""
    resp = client.post("/api/number", json={"size": 15, "grid": [[".", ".", "."]]})
    body = resp.get_json()
    assert resp.status_code == 400, body
    assert body["error"]["code"] == "INVALID_GRID"
    assert "15" in body["error"]["message"], body
    assert "--json-output" not in body["error"]["message"], body


def test_wordlist_put_evicts_every_spelling_of_the_name(client):
    """S1-5: PUT evicted only `name`; `name.txt` kept serving the old words."""
    name = f"custom/s1_{uuid.uuid4().hex[:8]}"
    assert client.post(f"/api/wordlists/{name}", json={"words": ["OLD"]}).status_code == 201
    try:
        assert client.get(f"/api/wordlists/{name}.txt").get_json()["words"] == ["OLD"]
        assert client.put(f"/api/wordlists/{name}", json={"words": ["NEW"]}).status_code == 200
        assert client.get(f"/api/wordlists/{name}.txt").get_json()["words"] == ["NEW"]
        assert client.get(f"/api/wordlists/{name}").get_json()["words"] == ["NEW"]
    finally:
        client.delete(f"/api/wordlists/{name}")


def test_rejected_resume_task_id_creates_no_progress_tracker(client):
    """S1-6: the tracker was created before the 404 and never freed."""
    before = set(progress_routes.progress_queues)
    resp = client.post(
        "/api/fill/with-progress",
        json={"size": 3, "grid": [["."] * 3] * 3, "resume_task_id": "resume_00000000"},
    )
    assert resp.status_code == 404, resp.get_json()
    assert set(progress_routes.progress_queues) == before


def test_stderr_pump_keeps_reading_past_a_non_object_json_line():
    """S1-7: `null` or `1` on stderr raised AttributeError and ended the pump thread."""
    stream = io.StringIO('null\n1\n"x"\n[1]\nlast line\n')
    lines = []
    _pump_stderr(None, lines, "s1-pump", stderr_stream=stream)
    assert lines == ["null", "1", '"x"', "[1]", "last line"]


def _grid_with_cell(cell):
    return {"size": 3, "grid": [["A", cell, "."], ["#", "#", "#"], ["#", "#", "#"]]}


def test_verify_words_treats_regex_characters_in_cells_as_literals(client):
    """S1-8: a `(` cell made re.compile raise (500); `*` widened the pattern."""
    resp = client.post("/api/grid/verify-words", json=_grid_with_cell("("))
    assert resp.status_code == 200, resp.get_json()
    assert [w["word"] for w in resp.get_json()["invalid_words"]] == ["A(?"]

    # Unescaped, "A*?" means "zero or more A, then one char" and matched real words.
    resp = client.post("/api/grid/verify-words", json=_grid_with_cell("*"))
    assert resp.status_code == 200, resp.get_json()
    assert [w["word"] for w in resp.get_json()["invalid_words"]] == ["A*?"]


def test_clean_treats_regex_characters_in_cells_as_literals(client):
    """S1-8: clean_grid shares the pattern helper: no 500, and the slot is cleared."""
    for cell in ("(", "*"):
        resp = client.post("/api/grid/clean", json=_grid_with_cell(cell))
        body = resp.get_json()
        assert resp.status_code == 200, body
        assert body["grid"][0] == [".", ".", "."], (cell, body)
        assert (body["removed_count"], body["cleared_cells"]) == (1, 2), (cell, body)
