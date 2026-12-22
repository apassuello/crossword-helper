"""
Real-subprocess seam test for POST /api/theme/fit: Flask test client, real CLIAdapter, real command.
Only the folder the list names resolve in is the test's own.

Deliberately UNMARKED (no `slow`): it must run in the default suite.
"""

import json

import pytest

import backend.api.fill_check_routes as fill_check_routes
import backend.core.wordlist_resolver as resolver

# XYZ, in no list, has two places that hold in the open 3x3 and four the proof refutes (cli/tests/unit/test_placement.py).
WORDS = [f"{w};50" for w in "ABC DEF GHI ADG BEH CFI ADX BEY CFZ XST YUV ZWA SBB BUB BBW TBB BVB BBA".split()]
WEAK = ["GDX;20", "HEY;20", "IFZ;20"]
BODY = {"size": 3, "grid": [["."] * 3 for _ in range(3)], "theme": {"entries": [{"text": "x-y z"}]}}


@pytest.fixture
def ask(tmp_path, monkeypatch):
    from backend.app import create_app

    (tmp_path / "comprehensive.txt").write_text("\n".join(WORDS + WEAK) + "\n")
    monkeypatch.setattr(
        fill_check_routes,
        "resolve_wordlist_paths_strict",
        lambda names: resolver.resolve_wordlist_paths_strict(names, data_dir=tmp_path),
    )
    with create_app(testing=True).test_client() as client:

        def post(**change):
            return client.post("/api/theme/fit", data=json.dumps({**BODY, **change}), content_type="application/json")

        yield post


def test_the_list_with_its_places_then_the_same_at_a_minimum_score(ask):
    resp = ask()
    assert resp.status_code == 200, resp.get_json()
    found = resp.get_json()
    assert found["counts"] == {"words": 0, "of": 1, "squares": 0}
    places = found["entries"][0]["places"]
    assert [place["dead_end"] for place in places] == [False, False, True, True, True, True]
    assert [(crossing["count"], crossing["count_any"]) for crossing in places[0]["crossings"]] == [(2, 2)] * 3

    at_50 = ask(min_score=50).get_json()["entries"][0]["places"]
    assert [(crossing["count"], crossing["count_any"]) for crossing in at_50[0]["crossings"]] == [(1, 2)] * 3

    # Every entry of the 3x3 has three letters: with the cut-off at 3, every one counts every word again.
    cut_off = ask(min_score=50, any_score_up_to=3).get_json()["entries"][0]["places"]
    assert [(crossing["count"], crossing["count_any"]) for crossing in cut_off[0]["crossings"]] == [(2, 2)] * 3


def test_a_theme_set_the_command_refuses_is_a_400_with_its_code(ask):
    resp = ask(theme={"entries": [{"text": "XYZ", "aside": "yes"}]})
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVALID_THEME"
