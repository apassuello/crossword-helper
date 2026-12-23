"""
Real-subprocess seam test for word verdicts in the words of the area search (source page, Part 5, last paragraph).

Flask test client -> real CLIAdapter -> real ``crossword search-area``; nothing is mocked. The folder the list
names resolve in and the verdicts file are the test's own.

Deliberately UNMARKED (no `slow`): it must run in the default suite.
"""

import backend.api.fill_check_routes as fill_check_routes
import backend.core.wordlist_resolver as resolver


def test_the_words_of_the_area_search_leave_out_a_rejected_word(tmp_path, monkeypatch):
    from backend.app import create_app

    monkeypatch.setenv("CROSSWORD_INDEX_DIR", str(tmp_path / "index"))
    verdicts = tmp_path / "custom" / "my_verdicts.txt"
    verdicts.parent.mkdir()
    monkeypatch.setenv("CROSSWORD_VERDICTS_FILE", str(verdicts))
    # One entry of five letters, which ARONI and CROCI both fit.
    (tmp_path / "comprehensive.txt").write_text("ARONI;60\nCROCI;50\n")
    monkeypatch.setattr(
        fill_check_routes,
        "resolve_wordlist_paths_strict",
        lambda names: resolver.resolve_wordlist_paths_strict(names, data_dir=tmp_path),
    )
    body = {
        "size": 5,
        "grid": [list("....."), *[list("#####") for _ in range(4)]],
        "wordlists": ["comprehensive"],
        "cells": [[0, col] for col in range(5)],
        "differ_in": [0, 0, "across"],
    }

    def differ_in_words(client):
        resp = client.post("/api/fill/search-area", json=body)
        assert resp.status_code == 200, resp.get_json()
        return [word["word"] for word in resp.get_json()["differ_in_words"]]

    with create_app(testing=True).test_client() as client:
        assert differ_in_words(client) == ["ARONI", "CROCI"]

        verdicts.write_text("ARONI;0\n")

        assert differ_in_words(client) == ["CROCI"]
