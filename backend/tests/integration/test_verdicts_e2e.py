"""
Real-subprocess seam tests for word verdicts.

Flask test client or assistant tool -> real CLIAdapter -> real CLI subprocess; nothing is mocked, except
the command of the one test of a crash, which no real run gives on demand. The folder the list names resolve
in and the verdicts file are the test's own.

Deliberately UNMARKED (no `slow`): it must run in the default suite.
"""

import json
import os
import sys

import pytest

import backend.api.fill_check_routes as fill_check_routes
import backend.api.routes as routes
import backend.api.theme_routes as theme_routes
import backend.core.wordlist_resolver as resolver
from backend.assistant.tools import Tools
from backend.tests.integration.conftest import collect_sse_messages


@pytest.fixture
def client():
    from backend.app import create_app

    app = create_app(testing=True)
    with app.test_client() as c:
        yield c


@pytest.fixture
def verdicts(tmp_path, monkeypatch):
    monkeypatch.setenv("CROSSWORD_INDEX_DIR", str(tmp_path / "index"))
    path = tmp_path / "custom" / "my_verdicts.txt"
    path.parent.mkdir()
    monkeypatch.setenv("CROSSWORD_VERDICTS_FILE", str(path))
    return path


def test_a_typed_verdict_beats_the_ticked_score_and_keeps_its_word_in_play_unticked(client, verdicts, tmp_path, monkeypatch):
    (tmp_path / "held.txt").write_text("PRETTY;40\n")
    (tmp_path / "other.txt").write_text("PRETTL;60\n")
    verdicts.write_text("ZEBRA;50\nPRETTY;95\n")
    monkeypatch.setattr(
        fill_check_routes,
        "resolve_wordlist_paths_strict",
        lambda names: resolver.resolve_wordlist_paths_strict(names, data_dir=tmp_path),
    )

    def words_for_prett(*ticked):
        body = {
            "size": 6,
            "grid": [list("PRETT."), *[list("######") for _ in range(5)]],
            "row": 0,
            "col": 0,
            "direction": "across",
            "wordlists": list(ticked),
        }
        resp = client.post("/api/grid/rank-words", data=json.dumps(body), content_type="application/json")
        assert resp.status_code == 200, resp.get_json()
        return [(word["word"], word["score"]) for word in resp.get_json()["words"]]

    assert words_for_prett("held", "other") == [("PRETTY", 95), ("PRETTL", 60)]
    assert words_for_prett("other") == [("PRETTY", 95), ("PRETTL", 60)]

    verdicts.write_text("ZEBRA;50\n")

    assert words_for_prett("other") == [("PRETTL", 60)]


def _from_the_route(client, folder, monkeypatch):
    monkeypatch.setattr(
        theme_routes,
        "theme_search_lists",
        lambda names: resolver.theme_search_lists(names, data_dir=folder),
    )
    resp = client.post("/api/theme/find", json={"word": "cat", "wordlists": ["comprehensive"]})
    assert resp.status_code == 200, resp.get_json()
    return resp.get_json()


def _from_the_assistants_tool(client, folder, monkeypatch):
    lists, _ = resolver.theme_search_lists(["comprehensive"], data_dir=folder)
    grid = [["."] * 15 for _ in range(15)]
    tools = Tools(15, {"entries": []}, lists, grid, list(lists))
    event = tools.run("theme_find", {"word": "cat", "at": "any", "lengths": []})
    assert event["failed"] is False, event["result"]
    return event["result"]


@pytest.mark.parametrize("search", [_from_the_route, _from_the_assistants_tool], ids=["route", "assistant tool"])
def test_a_theme_search_names_the_verdicts_file_my_verdicts(search, client, verdicts, tmp_path, monkeypatch):
    # TOMCAT is in the verdicts file alone, BOBCAT in the ticked list alone, WILDCAT in both.
    (tmp_path / "comprehensive.txt").write_text("bobcat,60\nwildcat,30\ndog,10\n")
    verdicts.write_text("TOMCAT;95\nWILDCAT;90\n")

    found = search(client, tmp_path, monkeypatch)

    rows = {row["normalized"]: (row["score"], row["list"], row["lists"]) for row in found["results"]}
    assert rows == {
        "TOMCAT": (95, "my_verdicts", ["my_verdicts"]),
        "WILDCAT": (90, "my_verdicts", ["my_verdicts", "comprehensive"]),
        "BOBCAT": (60, "comprehensive", ["comprehensive"]),
    }
    assert found["searched"] == ["comprehensive"]
    assert str(tmp_path) not in json.dumps(found)


# --- a path with letters outside ASCII, which a command prints JSON-escaped ------


@pytest.fixture
def accented(tmp_path, monkeypatch):
    """A verdicts file in a folder ``é``."""
    monkeypatch.setenv("CROSSWORD_INDEX_DIR", str(tmp_path / "index"))
    path = tmp_path / "é" / "my_verdicts.txt"
    path.parent.mkdir()
    monkeypatch.setenv("CROSSWORD_VERDICTS_FILE", str(path))
    return path


def test_theme_find_names_the_rows_of_a_file_in_an_accented_folder(client, accented, tmp_path, monkeypatch):
    (tmp_path / "comprehensive.txt").write_text("bobcat,60\n")
    accented.write_text("TOMCAT;95\n")

    found = _from_the_route(client, tmp_path, monkeypatch)

    rows = {row["normalized"]: (row["list"], row["lists"]) for row in found["results"]}
    assert rows == {"TOMCAT": ("my_verdicts", ["my_verdicts"]), "BOBCAT": ("comprehensive", ["comprehensive"])}


def test_a_refusal_does_not_show_an_accented_path(client, accented, tmp_path, monkeypatch):
    (tmp_path / "comprehensive.txt").write_text("CAT;50\n")
    accented.write_bytes(b"ARONI;0\ncaf\xe9;50\n")
    monkeypatch.setattr(
        fill_check_routes,
        "resolve_wordlist_paths_strict",
        lambda names: resolver.resolve_wordlist_paths_strict(names, data_dir=tmp_path),
    )
    body = {"size": 3, "grid": [["."] * 3, ["#"] * 3, ["#"] * 3], "row": 0, "col": 0, "direction": "across"}

    resp = client.post("/api/grid/rank-words", json=body)

    assert resp.status_code == 400, resp.get_json()
    error = resp.get_json()["error"]
    assert error["code"] == "INVALID_WORDLIST"
    assert "my_verdicts" in error["message"]
    assert "é" not in error["message"]
    assert str(tmp_path) not in error["message"]


# --- a background run ------------------------------------------------------------


def _end_of_a_background_fill(client, folder, monkeypatch):
    """The last event of ``POST /api/fill/with-progress`` with the ticked list of ``folder``."""
    (folder / "comprehensive.txt").write_text("CAT;50\nDOG;50\n")
    monkeypatch.setattr(
        routes,
        "resolve_wordlist_paths_strict",
        lambda names: resolver.resolve_wordlist_paths_strict(names, data_dir=folder),
    )
    body = {"size": 3, "grid": [["."] * 3, ["#"] * 3, ["#"] * 3], "wordlists": ["comprehensive"], "timeout": 10}
    resp = client.post("/api/fill/with-progress", json=body)
    assert resp.status_code == 202, resp.get_json()
    return collect_sse_messages(client, resp.get_json()["task_id"])[-1]


@pytest.mark.parametrize("ends", ["complete", "error"])
def test_a_background_runs_end_does_not_show_the_verdicts_files_path(ends, client, verdicts, tmp_path, monkeypatch):
    # The answer of a fill names its lists; a list it may not open is refused with its path.
    if ends == "error" and os.geteuid() == 0:
        pytest.skip("root reads a file without permission")
    verdicts.write_text("ZEBRA;50\n")
    verdicts.chmod(0o000 if ends == "error" else 0o644)

    try:
        last = _end_of_a_background_fill(client, tmp_path, monkeypatch)
    finally:
        verdicts.chmod(0o644)

    assert last["status"] == ends, last
    assert "my_verdicts" in json.dumps(last)
    assert str(verdicts) not in json.dumps(last)


def test_a_crashed_background_run_does_not_show_the_verdicts_files_path(client, verdicts, tmp_path, monkeypatch):
    # A crash writes to stderr alone: the stand-in command raises as an unreadable first list would, uncaught.
    stand_in = tmp_path / "crossword"
    stand_in.write_text(
        f"#!{sys.executable}\nimport sys\n"
        "raise PermissionError(13, 'Permission denied', sys.argv[sys.argv.index('--wordlists') + 1])\n"
    )
    stand_in.chmod(0o755)
    monkeypatch.setattr(routes.cli_adapter, "cli_path", stand_in)
    verdicts.write_text("ZEBRA;50\n")

    last = _end_of_a_background_fill(client, tmp_path, monkeypatch)

    assert last["status"] == "error", last
    assert "my_verdicts" in last["message"]
    assert str(verdicts) not in last["message"]
