"""
Real-subprocess seam test for POST /api/grid/rank-words (milestone 3 core plan,
docs/superpowers/plans/2026-12-17-milestone-3-core.md): Flask test client, real CLIAdapter, real command.
Only the folder the list names resolve in is the test's own.

Deliberately UNMARKED (no `slow`): it must run in the default suite.
"""

import json

import pytest

import backend.api.fill_check_routes as fill_check_routes
import backend.core.wordlist_resolver as resolver

# XYZ fits row 0 as far as each crossing can tell, and no fill can follow it.
WORDS = (
    ["XYZ;99"]
    + [f"{w};50" for w in "ABC DEF GHI ADG BEH CFI JKL MNO PQR JMP KNQ LOR".split()]
    + [f"{w};50" for w in "XST YUV ZWA SBB BUB BBW TBB BVB BBA".split()]
)
BODY = {"size": 3, "grid": [["."] * 3 for _ in range(3)], "row": 0, "col": 2, "direction": "across"}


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
            return client.post("/api/grid/rank-words", data=json.dumps({**BODY, **change}), content_type="application/json")

        yield post


def test_the_list_then_the_list_without_the_words_that_block_the_grid(ask):
    resp = ask()
    assert resp.status_code == 200, resp.get_json()
    plain = resp.get_json()
    assert plain["words"][0]["word"] == "XYZ"
    assert (plain["entry"]["row"], plain["entry"]["col"], plain["entry"]["length"]) == (0, 0, 3)

    checked = ask(drop_blocking=True).get_json()
    assert "XYZ" not in [w["word"] for w in checked["words"]]
    assert checked["left_out"] >= 1
    assert checked["left_out"] + len(checked["words"]) == plain["total"]

    rest = ask(offset=2).get_json()
    assert rest["words"] == plain["words"][2:]


def test_the_words_not_tried_are_counted_and_next_goes_on_to_them(ask, tmp_path):
    # Plan 2, points 3 and 5: 49 words for the one entry of row 0, 40 a page.
    many = [f"{a}{b}A;50" for a in "BCDFGHJ" for b in "AEIOUYR"]
    (tmp_path / "comprehensive.txt").write_text("\n".join(many) + "\n")
    where = {"grid": [list("..."), list("###"), list("###")], "col": 0, "drop_blocking": True}

    resp = ask(**where)
    assert resp.status_code == 200, resp.get_json()
    first = resp.get_json()
    assert (len(first["words"]), first["next"], first.get("not_tried")) == (40, 40, 9)

    rest = ask(**where, offset=first["next"]).get_json()
    assert (len(rest["words"]), rest["next"], rest.get("not_tried")) == (9, None, 0)
    assert len({w["word"] for w in first["words"] + rest["words"]}) == 49


def test_a_word_of_the_theme_set_comes_back_marked(ask):
    # Under ABC and DEF row 2 takes GHI, from the list; named in the set, it is marked as theme.
    grid = [list("ABC"), list("DEF"), ["."] * 3]
    plain = ask(grid=grid, row=2, col=0).get_json()
    assert plain["words"] == [{"word": "GHI", "score": 50, "room": 1}]

    themed = ask(grid=grid, row=2, col=0, theme={"entries": [{"text": "Ghi"}]})
    assert themed.status_code == 200, themed.get_json()
    assert themed.get_json()["words"] == [{"word": "GHI", "score": 50, "room": 1, "theme": True}]


def test_a_cell_outside_the_grid_is_the_commands_own_refusal(ask):
    resp = ask(row=7)
    assert resp.status_code == 400
    assert resp.get_json()["error"]["code"] == "INVALID_ENTRY"


def test_a_theme_set_the_command_refuses_still_gets_the_list_and_says_why(ask):
    grid = [list("ABC"), list("DEF"), ["."] * 3]
    theme = {"entries": [{"text": "Xyz", "centre": True}, {"text": "Ghi", "centre": True}]}
    resp = ask(grid=grid, row=2, col=0, theme=theme)
    assert resp.status_code == 200, resp.get_json()
    answer = resp.get_json()
    assert answer["words"] == [{"word": "GHI", "score": 50, "room": 1}]
    assert answer["theme_refused"] == 'Invalid theme: more than one entry is marked "centre"'


def test_a_minimum_score_reaches_the_command_and_leaves_out_the_words_under_it(ask):
    # At 99 only XYZ is left, and row 0 cannot be filled under it.
    assert ask().get_json()["refuted"] is False
    found = ask(min_score=99).get_json()
    assert (found["refuted"], found["words"]) == (True, [])


def test_a_short_entry_cut_off_reaches_the_command_and_brings_back_the_words_under_the_minimum(ask):
    found = ask(min_score=99, any_score_up_to=3).get_json()
    assert found["refuted"] is False
    assert found["words"][0]["word"] == "XYZ"
    assert found["total"] == ask().get_json()["total"]
