"""
POST /api/fill/resume reports a failed CLI run as a failure (#38).

Real Flask app + real `python -m cli.src.cli fill --resume` subprocess, no
mocks on either side of the adapter (CLAUDE.md "Seam tests"). The trigger is
the one the issue names: a repair resume with --timeout below
IterativeRepair's 10-second floor, which the CLI rejects through _fail_fill
(`{"success": false, "error": ...}`, exit 1).

Before the fix the adapter dropped the exit code and the route hardcoded
`"success": true, "message": "Resume completed"`, with slots_filled/total_slots
falling back to the saved state's pre-resume numbers.
"""

import uuid
from datetime import datetime

from backend.api.pause_resume_routes import STATE_STORAGE_DIR
from cli.src.core.grid import Grid
from cli.src.fill.state_manager import CSPState, StateManager


def _plant_degenerate_state(task_id: str) -> None:
    grid = Grid.from_dict({"size": 5, "grid": [["."] * 5 for _ in range(5)]}, strict_size=False)
    state = CSPState(
        grid_dict=grid.to_dict(),
        domains={},
        constraints={},
        used_words=[],
        slot_id_map={},
        slot_list=[],
        slots_sorted=[],
        current_slot_index=0,
        iteration_count=0,
        locked_slots=[],
        timestamp=datetime.now().isoformat(),
    )
    StateManager(storage_dir=STATE_STORAGE_DIR).save_csp_state(
        task_id=task_id,
        csp_state=state,
        # Sentinel progress numbers: a response carrying them is reporting the
        # saved state, not the resumed run.
        metadata={"algorithm": "repair", "slots_filled": 7, "total_slots": 99},
    )


def test_resume_reports_cli_failure_instead_of_success(client):
    task_id = f"t38_{uuid.uuid4().hex[:8]}"
    _plant_degenerate_state(task_id)
    new_task_id = None
    try:
        resp = client.post(
            "/api/fill/resume",
            json={"task_id": task_id, "algorithm": "repair", "timeout": 5, "wordlists": ["comprehensive"]},
        )
        body = resp.get_json()

        assert resp.status_code == 422, body
        assert body["error"]["code"] == "RESUME_FAILED"
        assert "timeout must be" in body["error"]["message"], body
        new_task_id = body["error"]["details"]["new_task_id"]
        assert "success" not in body and "slots_filled" not in body, body
    finally:
        sm = StateManager(storage_dir=STATE_STORAGE_DIR)
        for tid in (task_id, new_task_id):
            if tid:
                sm.delete_state(tid)
