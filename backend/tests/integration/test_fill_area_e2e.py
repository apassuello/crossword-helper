"""
Real-subprocess seam test for POST /api/grid/fill-area (item B of the plan page,
docs/superpowers/plans/2026-12-18-counts-area-fill-placement.md): Flask test client, real CLIAdapter, real command, real fills.
Only the folder the list names resolve in is the test's own.

Deliberately UNMARKED (no `slow`): it must run in the default suite.
"""

import json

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

        def post(**change):
            return client.post("/api/grid/fill-area", data=json.dumps({**BODY, **change}), content_type="application/json")

        yield post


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
