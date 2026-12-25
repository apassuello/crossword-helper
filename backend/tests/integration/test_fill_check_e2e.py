"""
Real-subprocess seam tests for POST /api/grid/check-fill (milestone 2 core plan,
docs/superpowers/plans/2026-12-17-milestone-2-core.md).

Flask test client -> real CLIAdapter -> real CLI subprocess. Nothing is mocked, except in the argv
contract test, which captures the adapter's argv and feeds it to the real click parser in-process while
the adapter's grid file still exists. Some tests point the route's list resolver at a folder of their own.

Deliberately UNMARKED (no `slow`): it must run in the default suite.
"""

import json
from pathlib import Path
from unittest.mock import patch

import pytest
from click.testing import CliRunner

import backend.api.fill_check_routes as fill_check_routes
import backend.core.wordlist_resolver as resolver
from backend.core.cli_adapter import CLIAdapter

URL = "/api/grid/check-fill"
REPO_ROOT = Path(__file__).resolve().parents[3]

# FIX-A of cli/tests/unit/test_fillability.py, and its fourteen words.
FIX_A = [list(row) for row in ["...#.", "...#.", ".....", "#....", ".#..."]]
WORDS = (
    "ARISE;90\nEVERY;80\nTRIES;70\nEARN;60\nNEAR;50\nEAR;40\nPEA;40\nSEA;35\nSPA;30\nPAR;30\nPET;25\nSET;25\nSAP;20\nSPY;20\n"
)
ROW_2_ACROSS = {
    "row": 2,
    "col": 0,
    "direction": "across",
    "length": 5,
    "pattern": "?????",
    "cells": [[2, 0], [2, 1], [2, 2], [2, 3], [2, 4]],
}

NO_COUNTS = {"counts": [], "tightest": None}
# The empty FIX-A: the words each entry has left after its crossings, as test_check_fill_command.py pins them.
FIX_A_COUNTS = [
    {"row": row, "col": col, "direction": direction, "count": count}
    for row, col, direction, count in [
        (0, 0, "across", 2),
        (1, 0, "across", 2),
        (2, 0, "across", 1),
        (3, 1, "across", 1),
        (4, 2, "across", 1),
        (0, 0, "down", 3),
        (0, 1, "down", 1),
        (0, 2, "down", 1),
        (2, 3, "down", 1),
        (0, 4, "down", 1),
    ]
]


def _with(letters):
    grid = [list(row) for row in FIX_A]
    for (row, col), letter in letters.items():
        grid[row][col] = letter
    return grid


@pytest.fixture
def client():
    from backend.app import create_app

    app = create_app(testing=True)
    with app.test_client() as c:
        yield c


@pytest.fixture
def own_lists(tmp_path, monkeypatch):
    """A word-list folder of the test's own, which the route is pointed at."""
    (tmp_path / "comprehensive.txt").write_text(WORDS)
    (tmp_path / "broken.txt").write_bytes(b"caf\xe9;50\n")
    monkeypatch.setattr(
        fill_check_routes,
        "resolve_wordlist_paths_strict",
        lambda names: resolver.resolve_wordlist_paths_strict(names, data_dir=tmp_path),
    )
    return tmp_path


def _post(client, body):
    return client.post(URL, data=json.dumps(body), content_type="application/json")


def test_argv_contract_real_click_parser_accepts_the_adapters_arguments(tmp_path):
    """Parse the actual argv, on the grid file the adapter wrote, not just --help."""
    from cli.src.cli import cli

    words = tmp_path / "words.txt"
    words.write_text(WORDS)
    seen = {}

    def fake(args, timeout=None, check_success=True):
        seen["result"] = CliRunner().invoke(cli, list(args))
        return seen["result"].stdout, "", seen["result"].exit_code

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        answer = CLIAdapter().check_fill({"size": 5, "grid": _with({(0, 4): "A"})}, [str(words)])

    assert seen["result"].exit_code == 0, seen["result"].output
    assert answer == {"success": True, "refuted": True, "entry": ROW_2_ACROSS, **NO_COUNTS}


ARISE_PLACED = {(row, 4): letter for row, letter in enumerate("ARISE")}
WITH_ARISE_TO_TAKE_BACK = {
    "success": True,
    "refuted": True,
    "entry": {**ROW_2_ACROSS, "pattern": "????I"},
    **NO_COUNTS,
    "take_back": [
        {
            "row": 0,
            "col": 4,
            "direction": "down",
            "length": 5,
            "pattern": "ARISE",
            "cells": [[0, 4], [1, 4], [2, 4], [3, 4], [4, 4]],
        }
    ],
    "take_back_timed_out": False,
}


def test_argv_contract_real_click_parser_accepts_the_take_back_flag(tmp_path):
    from cli.src.cli import cli

    words = tmp_path / "words.txt"
    words.write_text(WORDS)
    seen = {}

    def fake(args, timeout=None, check_success=True):
        seen["argv"] = list(args)
        seen["result"] = CliRunner().invoke(cli, list(args))
        return seen["result"].stdout, "", seen["result"].exit_code

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        answer = CLIAdapter().check_fill({"size": 5, "grid": _with(ARISE_PLACED)}, [str(words)], take_back=True)

    assert "--take-back" in seen["argv"]
    assert seen["result"].exit_code == 0, seen["result"].output
    assert answer == WITH_ARISE_TO_TAKE_BACK


def test_the_word_to_take_back_reaches_the_browser_with_the_dead_entry(client, own_lists):
    body = {"grid": _with(ARISE_PLACED), "size": 5, "wordlists": ["comprehensive"], "take_back": True}
    resp = _post(client, body)
    assert resp.status_code == 200
    assert resp.get_json() == WITH_ARISE_TO_TAKE_BACK


ARISE_TYPED = [[row, 4, ""] for row in range(5)]


def test_argv_contract_real_click_parser_accepts_the_squares_written(tmp_path):
    from cli.src.cli import cli

    words = tmp_path / "words.txt"
    words.write_text(WORDS)
    seen = {}

    def fake(args, timeout=None, check_success=True):
        seen["argv"] = list(args)
        seen["result"] = CliRunner().invoke(cli, list(args))
        return seen["result"].stdout, "", seen["result"].exit_code

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        answer = CLIAdapter().check_fill({"size": 5, "grid": _with(ARISE_PLACED)}, [str(words)], written=ARISE_TYPED)

    assert "--written" in seen["argv"]
    assert seen["result"].exit_code == 0, seen["result"].output
    assert answer["went_dead_at"] == {"row": 2, "col": 4}


def test_the_square_that_went_dead_reaches_the_browser_beside_the_word_to_take_back(client, own_lists):
    body = {"grid": _with(ARISE_PLACED), "size": 5, "wordlists": ["comprehensive"], "take_back": True, "written": ARISE_TYPED}
    resp = _post(client, body)
    assert resp.status_code == 200
    assert resp.get_json() == {
        **WITH_ARISE_TO_TAKE_BACK,
        "went_dead_at": {"row": 2, "col": 4},
        "went_dead_timed_out": False,
    }


def test_a_written_square_the_command_refuses_is_a_400_with_its_code(client, own_lists):
    body = {"grid": _with(ARISE_PLACED), "size": 5, "wordlists": ["comprehensive"], "written": [[0, 3, ""]]}
    resp = _post(client, body)
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVALID_SQUARE"


# Rows 0 and 6 across, joined by column 3 down, as in test_check_fill_command.py. The Z fits no word of seven;
# black at (0, 0) and (6, 6) leaves CRAZED, ANGLING and BADGER.
JOINED_ROWS = [list(row) for row in ["....Z..", *["###.###"] * 5, "......."]]
JOINED_WORDS = "ANGLING;50\nCRAZED;50\nBADGER;50\n"


def test_argv_contract_real_click_parser_accepts_the_free_squares_flag(tmp_path):
    from cli.src.cli import cli

    words = tmp_path / "words.txt"
    words.write_text(JOINED_WORDS)
    seen = {}

    def fake(args, timeout=None, check_success=True):
        seen["argv"] = list(args)
        seen["result"] = CliRunner().invoke(cli, list(args))
        return seen["result"].stdout, "", seen["result"].exit_code

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        answer = CLIAdapter().check_fill({"size": 7, "grid": JOINED_ROWS}, [str(words)], free_squares=True)

    assert "--free-squares" in seen["argv"]
    assert seen["result"].exit_code == 0, seen["result"].output
    assert answer["free_squares"] == [{"row": 0, "col": 0}]


def test_the_three_hints_at_a_dead_end_reach_the_browser_in_one_answer(client, own_lists):
    # What the page asks after a dead end.
    (own_lists / "comprehensive.txt").write_text(JOINED_WORDS)
    body = {"grid": JOINED_ROWS, "size": 7, "wordlists": ["comprehensive"], "take_back": True, "free_squares": True}
    resp = _post(client, {**body, "written": [[0, 4, ""]]})
    assert resp.status_code == 200
    answer = resp.get_json()
    assert answer["entry"]["pattern"] == "????Z??"
    assert {key: answer[key] for key in answer if key not in ("success", "refuted", "entry", *NO_COUNTS)} == {
        "take_back": [],
        "take_back_timed_out": False,
        "went_dead_at": None,
        "went_dead_timed_out": False,
        "free_squares": [{"row": 0, "col": 0}],
        "free_squares_timed_out": False,
    }


# As in test_check_fill_command.py, whose top right square holds an O, an R or a T.
RING = [list(row) for row in ["...", ".#.", "..."]]
RING_WORDS = "OAT;50\nRAT;50\nTAO;50\nTAU;50\nTAR;10\n"


def test_argv_contract_real_click_parser_accepts_the_square_whose_letters_are_wanted(tmp_path):
    from cli.src.cli import cli

    words = tmp_path / "words.txt"
    words.write_text(RING_WORDS)
    seen = {}

    def fake(args, timeout=None, check_success=True):
        seen["argv"] = list(args)
        seen["result"] = CliRunner().invoke(cli, list(args))
        return seen["result"].stdout, "", seen["result"].exit_code

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        answer = CLIAdapter().check_fill({"size": 3, "grid": RING}, [str(words)], letters_at=[0, 2])

    assert "--letters-at" in seen["argv"]
    assert seen["result"].exit_code == 0, seen["result"].output
    assert answer["letters"] == "ORT"


def test_the_letters_of_a_square_reach_the_browser_and_a_full_square_is_a_400(client, own_lists):
    (own_lists / "comprehensive.txt").write_text(RING_WORDS)
    body = {"grid": RING, "size": 3, "wordlists": ["comprehensive"], "letters_at": [0, 2]}
    resp = _post(client, body)
    assert resp.status_code == 200
    assert (resp.get_json()["letters"], resp.get_json()["letters_timed_out"]) == ("ORT", False)

    resp = _post(client, {**body, "letters_at": [1, 1]})
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVALID_SQUARE"


def test_without_take_back_the_same_grid_names_the_entry_alone(client, own_lists):
    resp = _post(client, {"grid": _with(ARISE_PLACED), "size": 5, "wordlists": ["comprehensive"]})
    assert resp.status_code == 200
    assert resp.get_json() == {
        "success": True,
        "refuted": True,
        "entry": {**ROW_2_ACROSS, "pattern": "????I"},
        **NO_COUNTS,
    }


def test_a_dead_end_reaches_the_browser_as_the_entry_to_light(client, own_lists):
    resp = _post(client, {"grid": _with({(0, 4): "A"}), "size": 5, "wordlists": ["comprehensive"]})
    assert resp.status_code == 200
    assert resp.get_json() == {"success": True, "refuted": True, "entry": ROW_2_ACROSS, **NO_COUNTS}


def test_a_grid_with_no_dead_end_says_so_with_a_count_for_each_open_entry(client, own_lists):
    resp = _post(client, {"grid": FIX_A, "size": 5, "wordlists": ["comprehensive"]})
    assert resp.status_code == 200
    assert resp.get_json() == {
        "success": True,
        "refuted": False,
        "entry": None,
        "counts": FIX_A_COUNTS,
        "tightest": {"row": 0, "col": 1, "direction": "down", "count": 1},
    }


def test_the_real_default_list_on_the_example_grid(client):
    grid = json.loads((REPO_ROOT / "data" / "grids" / "example_15x15.json").read_text())
    resp = _post(client, {"grid": grid["grid"], "size": grid["size"]})
    assert resp.status_code == 200
    answer = resp.get_json()
    assert set(answer) == {"success", "refuted", "entry", "counts", "tightest"}
    assert (answer["success"], answer["refuted"], answer["entry"]) == (True, False, None)
    # The grid is empty, so each of its entries is open and has words left.
    assert answer["counts"] and all(entry["count"] > 0 for entry in answer["counts"])
    assert answer["tightest"]["count"] == min(entry["count"] for entry in answer["counts"])


def test_a_grid_the_command_refuses_is_a_400_with_its_code(client, own_lists):
    resp = _post(client, {"grid": FIX_A[:2], "size": 5, "wordlists": ["comprehensive"]})
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVALID_GRID"


def test_a_list_the_command_cannot_read_is_a_400_naming_the_list_and_no_path(client, own_lists):
    resp = _post(client, {"grid": FIX_A, "size": 5, "wordlists": ["broken"]})
    assert resp.status_code == 400
    error = resp.get_json()["error"]
    assert error["code"] == "INVALID_WORDLIST"
    assert "broken" in error["message"]
    assert str(own_lists) not in resp.get_data(as_text=True)


def test_argv_contract_real_click_parser_accepts_a_minimum_score(tmp_path):
    from cli.src.cli import cli

    words = tmp_path / "words.txt"
    words.write_text(WORDS)
    seen = {}

    def fake(args, timeout=None, check_success=True):
        seen["argv"] = list(args)
        seen["result"] = CliRunner().invoke(cli, list(args))
        return seen["result"].stdout, "", seen["result"].exit_code

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        answer = CLIAdapter().check_fill({"size": 5, "grid": FIX_A}, [str(words)], min_score=25)

    assert seen["argv"][seen["argv"].index("--min-score") + 1] == "25"
    assert seen["result"].exit_code == 0, seen["result"].output
    assert answer["refuted"] is True


def test_a_minimum_score_reaches_the_command_and_its_dead_end_the_browser(client, own_lists):
    # FIX-A at 25 or more: every entry runs out, where at any score none does.
    body = {"grid": FIX_A, "size": 5, "wordlists": ["comprehensive"]}
    assert _post(client, body).get_json()["refuted"] is False
    resp = _post(client, {**body, "min_score": 25})
    assert resp.status_code == 200
    assert resp.get_json()["refuted"] is True


def test_argv_contract_real_click_parser_accepts_a_short_entry_cut_off(tmp_path):
    from cli.src.cli import cli

    words = tmp_path / "words.txt"
    words.write_text(WORDS)
    seen = {}

    def fake(args, timeout=None, check_success=True):
        seen["argv"] = list(args)
        seen["result"] = CliRunner().invoke(cli, list(args))
        return seen["result"].stdout, "", seen["result"].exit_code

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        answer = CLIAdapter().check_fill({"size": 5, "grid": FIX_A}, [str(words)], min_score=25, any_score_up_to=5)

    assert seen["argv"][seen["argv"].index("--any-score-up-to") + 1] == "5"
    assert seen["result"].exit_code == 0, seen["result"].output
    assert answer["refuted"] is False


def test_a_short_entry_cut_off_reaches_the_command_and_lifts_the_dead_end_for_the_browser(client, own_lists):
    # FIX-A at 25 runs out in every entry; its entries are all of five letters or fewer.
    body = {"grid": FIX_A, "size": 5, "wordlists": ["comprehensive"], "min_score": 25}
    assert _post(client, body).get_json()["refuted"] is True
    resp = _post(client, {**body, "any_score_up_to": 5})
    assert resp.status_code == 200
    assert resp.get_json()["refuted"] is False


# Top left of this 7x7 is a 3x3 with a black centre that has no fill, with a letter in the middle of each side, though
# the check finds no dead end; top right is one open entry, and the two bottom corners are black. As in
# test_check_fill_command.py, which derives it.
CORNER_ROWS = [list(row) for row in [".K.#...", "M#N####", ".L.####", *["#######"] * 4]]
CORNER_WORDS = "AKA;50\nBKB;50\nANA;50\nBNB;50\nAMA;50\nBMB;50\nALB;50\nBLA;50\n"
CORNER_ANSWER = {
    "success": True,
    "refuted": False,
    "entry": None,
    "counts": [
        {"row": row, "col": col, "direction": direction, "count": count}
        for row, col, direction, count in [
            (0, 0, "across", 2),
            (0, 4, "across", 8),
            (2, 0, "across", 2),
            (0, 0, "down", 2),
            (0, 2, "down", 2),
        ]
    ],
    "tightest": {"row": 0, "col": 0, "direction": "across", "count": 2},
}
CORNERS = [
    {"corner": "top left", "row": 0, "col": 0, "size": 3, "state": "no_fill"},
    {"corner": "top right", "row": 0, "col": 4, "size": 3, "state": "fill"},
    {"corner": "bottom left", "row": 4, "col": 0, "size": 3, "state": "full"},
    {"corner": "bottom right", "row": 4, "col": 4, "size": 3, "state": "full"},
]


def test_argv_contract_real_click_parser_accepts_the_corners_flag(tmp_path):
    from cli.src.cli import cli

    words = tmp_path / "words.txt"
    words.write_text(CORNER_WORDS)
    seen = {}

    def fake(args, timeout=None, check_success=True, **options):
        seen["argv"] = list(args)
        seen["result"] = CliRunner().invoke(cli, list(args))
        return seen["result"].stdout, "", seen["result"].exit_code

    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        answer = CLIAdapter().check_fill({"size": 7, "grid": CORNER_ROWS}, [str(words)], corners=True)

    assert "--corners" in seen["argv"]
    assert seen["result"].exit_code == 0, seen["result"].output
    assert answer == {**CORNER_ANSWER, "corners": CORNERS}


def test_the_corner_with_no_fill_reaches_the_browser_on_real_subprocesses(client, own_lists):
    (own_lists / "comprehensive.txt").write_text(CORNER_WORDS)
    body = {"grid": CORNER_ROWS, "size": 7, "wordlists": ["comprehensive"]}

    plain = _post(client, body)
    assert (plain.status_code, plain.get_json()) == (200, CORNER_ANSWER)

    resp = _post(client, {**body, "corners": True})
    assert resp.status_code == 200
    assert resp.get_json() == {**CORNER_ANSWER, "corners": CORNERS}


def test_a_dead_end_reaches_the_browser_with_corners_null(client, own_lists):
    # No word starts with Z. The black squares of this grid are in, so only the dead end holds the corners back.
    (own_lists / "comprehensive.txt").write_text(CORNER_WORDS)
    grid = [list(row) for row in CORNER_ROWS]
    grid[0][4] = "Z"
    resp = _post(client, {"grid": grid, "size": 7, "wordlists": ["comprehensive"], "corners": True})
    assert resp.status_code == 200
    row_0 = {"row": 0, "col": 4, "direction": "across", "length": 3, "pattern": "Z??"}
    entry = {**row_0, "cells": [[0, 4], [0, 5], [0, 6]]}
    assert resp.get_json() == {"success": True, "refuted": True, "entry": entry, **NO_COUNTS, "corners": None}
