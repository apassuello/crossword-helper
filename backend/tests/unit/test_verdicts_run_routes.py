"""
Word verdicts in the routes that run a command in the background or resume one.

``POST /api/pattern/with-progress`` and ``POST /api/fill/with-progress`` write their own arguments, so
``My verdicts`` is checked on what they hand to the background run; no command runs.
"""

import json
import uuid
from pathlib import Path

import pytest

import backend.api.routes as routes
import backend.core.wordlist_resolver as resolver
from backend.api.pause_resume_routes import STATE_STORAGE_DIR
from backend.core.cli_adapter import CLIAdapter
from cli.src.cli import _save_degenerate_pause_state
from cli.src.core.grid import Grid
from cli.src.fill.state_manager import StateManager

LIST_FLAGS = ("-w", "--wordlists")
TICKED = ["zeta", "alpha"]
RESUMED = "resume_abc12345"
FILL = {"size": 5, "grid": [["."] * 5] * 5, "wordlists": TICKED}
RUNS = {
    "pattern": ("/api/pattern/with-progress", {"pattern": "C?T", "wordlists": TICKED}),
    "fill": ("/api/fill/with-progress", FILL),
    "resumed fill": ("/api/fill/with-progress", {**FILL, "resume_task_id": RESUMED}),
}


@pytest.fixture
def client():
    from backend.app import create_app

    app = create_app(testing=True)
    with app.test_client() as c:
        yield c


@pytest.fixture
def verdicts(tmp_path, monkeypatch):
    path = tmp_path / "my_verdicts.txt"
    monkeypatch.setenv("CROSSWORD_VERDICTS_FILE", str(path))
    return path


def _lists_in(argv):
    return [argv[i + 1] for i, arg in enumerate(argv) if arg in LIST_FLAGS]


def _comparable(argv):
    """``argv`` with what is new at every request replaced: the task id and the temporary grid file."""
    same = ["<temp>" if Path(arg).name.startswith("tmp") and arg.endswith(".json") else arg for arg in argv]
    for i, arg in enumerate(argv):
        if arg == "--task-id":
            same[i + 1] = "<task>"
    return same


@pytest.mark.parametrize("run", RUNS)
def test_the_file_is_the_first_list_of_a_background_run(run, client, verdicts, tmp_path, monkeypatch, mocker):
    for name in TICKED:
        (tmp_path / f"{name}.txt").write_text("CAT;50\n")
    ticked = [str(tmp_path / f"{name}.txt") for name in TICKED]
    monkeypatch.setattr(
        routes,
        "resolve_wordlist_paths_strict",
        lambda names: resolver.resolve_wordlist_paths_strict(names, data_dir=tmp_path),
    )
    monkeypatch.setattr(routes, "STATE_DIR", tmp_path)
    (tmp_path / f"{RESUMED}.json.gz").write_bytes(b"x")
    thread = mocker.patch("backend.api.routes.threading.Thread")
    url, body = RUNS[run]

    def argv_of_a_request():
        resp = client.post(url, data=json.dumps(body), content_type="application/json")
        assert resp.status_code == 202, resp.get_json()
        argv = thread.call_args.kwargs["args"][1]
        if argv[0] == "fill":
            Path(argv[1]).unlink(missing_ok=True)
        return argv

    today = argv_of_a_request()
    assert _lists_in(today) == ticked
    assert str(verdicts) not in today

    verdicts.write_text("ARONI;0\n")
    argv = argv_of_a_request()

    assert _lists_in(argv) == [str(verdicts), *ticked]
    at = argv.index(str(verdicts))
    assert _comparable(argv[: at - 1] + argv[at + 1 :]) == _comparable(today)


def test_a_saved_state_that_recorded_the_file_is_resumed_with_it_once_and_first(client, verdicts, tmp_path, monkeypatch):
    verdicts.write_text("ARONI;0\n")
    words = tmp_path / "words.txt"
    words.write_text("CAT;50\n")
    grid = Grid.from_dict({"size": 9, "grid": [["."] * 3 + ["#"] * 6] + [["#"] * 9] * 8}, strict_size=False)
    task_id = f"resume_{uuid.uuid4().hex[:8]}"
    states = StateManager(storage_dir=STATE_STORAGE_DIR)
    _save_degenerate_pause_state(
        states,
        task_id,
        grid,
        algorithm="repair",
        slots_filled=0,
        total_slots=len(grid.get_word_slots()),
        wordlists=[str(words), str(verdicts)],
        min_score=10,
        timeout=40,
        clues_carry={},
    )
    ran = []

    def fake(self, args, timeout=None, check_success=True):
        ran.append(list(args))
        return "{}", "", 0

    monkeypatch.setattr(CLIAdapter, "_run_command", fake)
    try:
        client.post("/api/fill/resume", json={"task_id": task_id})

        assert len(ran) == 1, ran
        assert _lists_in(ran[0]) == [str(verdicts), str(words)]
    finally:
        states.delete_state(task_id)
        for argv in ran:
            Path(argv[argv.index("--resume") + 1]).unlink(missing_ok=True)
