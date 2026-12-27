"""
Real-subprocess seam tests for POST /api/assistant/next-step (``docs/superpowers/plans/2026-12-22-assistant-five-pieces.md``,
section A, point 10).

Flask test client -> real route -> real CLIAdapter -> real ``grid-report --state`` subprocess. Nothing is mocked; the
list resolver is pointed at a folder of the test's own. Unmarked (no ``slow``): they run in the default suite.
"""

import pytest

import backend.core.wordlist_resolver as resolver
from backend.app import create_app

URL = "/api/assistant/next-step"


def _framed(*top):
    """These rows in the top left corner of a 5x5 that is black everywhere else."""
    rows = [row.ljust(5, "#") for row in top] + ["#" * 5] * (5 - len(top))
    return [list(row) for row in rows]


@pytest.fixture
def client():
    with create_app(testing=True).test_client() as c:
        yield c


@pytest.fixture
def own_list(tmp_path, monkeypatch):
    """Write a list and return its name. Names resolve inside ``tmp_path``, wherever the route imports its resolver from."""
    monkeypatch.setenv("CROSSWORD_INDEX_DIR", str(tmp_path / "index"))
    resolve = resolver._resolve_single_wordlist
    monkeypatch.setattr(resolver, "_resolve_single_wordlist", lambda name, data_dir: resolve(name, tmp_path))

    def write(*words):
        (tmp_path / "mine.txt").write_text("".join(f"{word};{score}\n" for word, score in words))
        return "mine"

    return write


def _line(client, body):
    resp = client.post(URL, json=body)
    assert resp.status_code == 200, resp.get_data(as_text=True)
    return resp.get_json()


def test_the_line_follows_the_theme_set(client, own_list):
    name = own_list(*((word, 50) for word in ("CAT", "ORE", "WED", "COW", "ARE", "TED")))
    body = {"size": 5, "grid": _framed("CAT", "ORE", "WED"), "wordlists": [name]}

    review = {"step": "review", "title": "Review the full grid", "progress": None}
    assert _line(client, body) == {
        "step": "review",
        "text": "Next: review the full grid.",
        "note": "full-grid",
        "steps": {"current": review, "following": None, "pool": None},
    }
    # No square is empty, so the words still to place are followed by the review.
    following = {"step": "review", "title": "Review the full grid"}
    theme = {"entries": [{"text": "Cat"}, {"text": "Hail"}, {"text": "Fog"}]}
    assert _line(client, {**body, "theme": theme}) == {
        "step": "words",
        "text": "Next: 2 theme words still to place: HAIL, FOG.",
        "note": "placing-theme",
        "steps": {
            "current": {"step": "place", "title": "Place the theme", "progress": "1 of 3 on the grid"},
            "following": following,
            "pool": None,
        },
    }
    marked = {"entries": [{"text": "Cat"}, {"text": "Hail", "must": True}, {"text": "Fog"}]}
    assert _line(client, {**body, "theme": marked}) == {
        "step": "words",
        "text": "Next: 1 theme word still to place: HAIL.",
        "note": "placing-theme",
        "steps": {
            "current": {
                "step": "place",
                "title": "Place the theme entries that must go in",
                "progress": "0 of 1 on the grid",
            },
            "following": following,
            "pool": {"on_grid": 1, "total": 2},
        },
    }


def test_the_line_counts_the_words_of_the_minimum_score_and_the_short_entries(client, own_list):
    # 1 Across and 1 Down can take C, B or H; 3 Down and 5 Across D or N. Only C, D and N reach a score of 50.
    low = [(word, 10) for word in ("BAT", "BOW", "HAT", "HOW")]
    high = [(word, 60) for word in ("CAT", "COW", "WED", "TED", "WEN", "TEN")]
    name = own_list(*high, *low)
    body = {"size": 5, "grid": _framed(".AT", "ORE", "WE."), "wordlists": [name]}

    steps = {
        "current": {"step": "fill", "title": "Fill the grid", "progress": "2 squares left"},
        "following": {"step": "review", "title": "Review the full grid"},
        "pool": None,
    }
    any_score = {
        "step": "fill",
        "text": "Next: fill. The tightest entry is 3 Down, 2 words left.",
        "note": "fill-order",
        "steps": steps,
    }
    assert _line(client, body) == any_score
    assert _line(client, {**body, "min_score": 50}) == {
        "step": "fill",
        "text": "Next: fill. The tightest entry is 1 Across, 1 word left.",
        "note": "fill-order",
        "steps": steps,
    }
    assert _line(client, {**body, "min_score": 50, "any_score_up_to": 3}) == any_score
