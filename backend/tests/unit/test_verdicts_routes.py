"""
The routes of ``My verdicts``, what the list routes do not do with it, and the routes that do not read it.

``GET`` and ``POST /api/wordlists/verdicts`` and ``DELETE /api/wordlists/verdicts/<word>`` run the real
command: a line is read as ``crossword parse-wordlist`` reads it and a word normalised as
``crossword normalize`` does it. The list manager is repointed at a folder of the test's own, so that
nothing touches ``data/wordlists/``.
"""

import json
import os

import pytest

import backend.api.routes as routes
import backend.core.wordlist_resolver as resolver
from backend.api import wordlist_routes
from backend.app import create_app
from backend.data.wordlist_manager import WordListManager

URL = "/api/wordlists/verdicts"


@pytest.fixture
def lists_dir(tmp_path, monkeypatch):
    root = tmp_path / "wordlists"
    (root / "custom").mkdir(parents=True)
    (root / "metadata.json").write_text(json.dumps({"wordlists": {}, "categories": {}, "tags": {}}))
    monkeypatch.setattr(wordlist_routes, "wordlist_manager", WordListManager(wordlist_dir=str(root)))
    monkeypatch.setenv("CROSSWORD_INDEX_DIR", str(tmp_path / "index"))
    return root


@pytest.fixture
def verdicts(lists_dir, monkeypatch):
    """This test's verdicts file, where a checkout keeps it, absent until the test or a route writes it."""
    path = lists_dir / "custom" / "my_verdicts.txt"
    monkeypatch.setenv("CROSSWORD_VERDICTS_FILE", str(path))
    return path


@pytest.fixture
def client(lists_dir):
    app = create_app(testing=True)
    with app.test_client() as c:
        yield c


def _post(client, url, body):
    return client.post(url, data=json.dumps(body), content_type="application/json")


def _answer(*lines):
    return {"success": True, "verdicts": [{"word": word, "score": score} for word, score in lines]}


# --- the three routes -----------------------------------------------------


def test_get_answers_the_files_lines_in_their_order(client, verdicts):
    verdicts.write_text("# mine\nZEBRA;10\n\naroni\nSELES;-5\n")

    resp = client.get(URL)

    assert resp.status_code == 200, resp.get_json()
    assert resp.get_json() == _answer(("ZEBRA", 10), ("ARONI", None), ("SELES", -5))


def test_with_no_file_get_answers_an_empty_list(client, verdicts):
    resp = client.get(URL)

    assert resp.status_code == 200, resp.get_json()
    assert resp.get_json() == _answer()


@pytest.mark.parametrize(
    "word, score, written",
    [
        ("aroni", 0, "ARONI"),
        ("A roni", 0, "ARONI"),
        ("cat", 100, "CAT"),
        ("a" * 21, 50, "A" * 21),
    ],
    ids=["lower case", "a space", "3 letters and 100", "21 letters"],
)
def test_post_creates_the_file_with_the_word_normalised(client, verdicts, word, score, written):
    resp = _post(client, URL, {"word": word, "score": score})

    assert resp.status_code == 200, resp.get_json()
    assert resp.get_json() == _answer((written, score))
    assert verdicts.read_text().splitlines() == [f"{written};{score}"]


def test_post_changes_a_word_in_its_place_adds_a_new_one_last_and_keeps_every_other_line(client, verdicts):
    # The word's line is typed in lower case, one line is no word, and the last has no newline.
    verdicts.write_text("# mine\naroni;40\n!!\n\npretty;95\nZEBRA")
    changed = ["# mine", "ARONI;0", "!!", "", "pretty;95", "ZEBRA"]

    resp = _post(client, URL, {"word": "aroni", "score": 0})

    assert resp.status_code == 200, resp.get_json()
    assert resp.get_json() == _answer(("ARONI", 0), ("PRETTY", 95), ("ZEBRA", None))
    assert verdicts.read_text().splitlines() == changed

    resp = _post(client, URL, {"word": "seles", "score": 7})

    assert resp.get_json() == _answer(("ARONI", 0), ("PRETTY", 95), ("ZEBRA", None), ("SELES", 7))
    assert verdicts.read_text().splitlines() == [*changed, "SELES;7"]


REFUSED = {
    "no body": None,
    "not JSON": "aroni;0",
    "a list": '["aroni", 0]',
    "a text": '"aroni"',
    "no word": {"score": 0},
    "word a number": {"word": 12345, "score": 0},
    "word null": {"word": None, "score": 0},
    "word a list": {"word": ["aroni"], "score": 0},
    "word empty": {"word": "", "score": 0},
    "no letter": {"word": "?!", "score": 0},
    "2 letters": {"word": "a b", "score": 0},
    "22 letters": {"word": "a" * 22, "score": 0},
    "no score": {"word": "aroni"},
    "score a text": {"word": "aroni", "score": "0"},
    "score 1.5": {"word": "aroni", "score": 1.5},
    "score true": {"word": "aroni", "score": True},
    "score null": {"word": "aroni", "score": None},
    "score -1": {"word": "aroni", "score": -1},
    "score 101": {"word": "aroni", "score": 101},
}


def _assert_refused(resp):
    assert resp.status_code == 400, resp.get_data(as_text=True)
    body = resp.get_json()
    assert body.get("success") is False, body
    assert isinstance(body["error"], str) and body["error"]


@pytest.mark.parametrize("body", REFUSED.values(), ids=REFUSED)
def test_a_refused_post_leaves_the_file_as_it_was(client, verdicts, body):
    verdicts.write_bytes(b"# mine\nARONI;40\nZEBRA")
    data = json.dumps(body) if isinstance(body, dict) else body

    resp = client.post(URL, data=data, content_type="application/json")

    _assert_refused(resp)
    assert verdicts.read_bytes() == b"# mine\nARONI;40\nZEBRA"


def test_a_refused_post_creates_no_file(client, verdicts):
    resp = _post(client, URL, {"word": "aroni", "score": 101})

    _assert_refused(resp)
    assert not verdicts.exists()


@pytest.mark.parametrize("spelled", ["ARONI", "aroni", "A%20roni"])
def test_delete_removes_the_words_line_and_keeps_the_others(client, verdicts, spelled):
    verdicts.write_text("# mine\npretty;95\nARONI;0\n\nZEBRA\n")

    resp = client.delete(f"{URL}/{spelled}")

    assert resp.status_code == 200, resp.get_json()
    assert resp.get_json() == _answer(("PRETTY", 95), ("ZEBRA", None))
    assert verdicts.read_text().splitlines() == ["# mine", "pretty;95", "", "ZEBRA"]


@pytest.mark.parametrize(
    "held, left", [("PRETTY;95\n", [("PRETTY", 95)]), (None, [])], ids=["no line for the word", "no file"]
)
def test_delete_succeeds_when_there_is_nothing_to_remove(client, verdicts, held, left):
    if held:
        verdicts.write_text(held)

    resp = client.delete(f"{URL}/ARONI")

    assert resp.status_code == 200, resp.get_json()
    assert resp.get_json() == _answer(*left)
    if held:
        assert verdicts.read_text() == held


UNREADABLE = {"not UTF-8 text": b"ARONI;0\ncaf\xe9;50\n", "no permission": b"ARONI;0\n"}
# Each would change the file or show its lines, were the file readable.
ON_ARONI = {
    "GET": ("GET", URL, None),
    "POST": ("POST", URL, {"word": "aroni", "score": 40}),
    "DELETE": ("DELETE", f"{URL}/ARONI", None),
}


@pytest.mark.parametrize("how", UNREADABLE)
@pytest.mark.parametrize("request_", ON_ARONI.values(), ids=ON_ARONI)
def test_a_file_that_cannot_be_read_is_told_and_not_changed(client, verdicts, how, request_):
    method, url, body = request_
    if how == "no permission" and os.geteuid() == 0:
        pytest.skip("root reads a file without permission")
    verdicts.write_bytes(UNREADABLE[how])
    verdicts.chmod(0o000 if how == "no permission" else 0o644)

    try:
        resp = client.open(url, method=method, json=body)
    finally:
        verdicts.chmod(0o644)

    assert resp.status_code == 500, resp.get_json()
    answer = resp.get_json()
    assert answer["success"] is False
    if how == "no permission":
        assert answer["error"] == "my_verdicts could not be read"
    else:
        # The reason follows, in words this test does not fix, and the file's path stays out of it.
        assert answer["error"].startswith("my_verdicts could not be read")
        assert "UTF-8" in answer["error"].upper()
        assert str(verdicts) not in answer["error"]
    assert verdicts.read_bytes() == UNREADABLE[how]
    assert os.listdir(verdicts.parent) == ["my_verdicts.txt"]


# --- not a list to tick, upload over or delete -----------------------------


def test_the_lists_do_not_include_my_verdicts(client, lists_dir, verdicts):
    (lists_dir / "custom" / "mine.txt").write_text("CAT;50\n")
    verdicts.write_text("ARONI;0\n")

    resp = client.get("/api/wordlists")

    assert resp.status_code == 200, resp.get_json()
    assert [listed["key"] for listed in resp.get_json()["wordlists"]] == ["custom/mine"]


# Each request succeeds today; "{name}" is the list it is aimed at.
OVERWRITES = {
    "create": ("POST", "/api/wordlists/custom/{name}", {"words": ["ZEBRA"]}),
    "create .txt": ("POST", "/api/wordlists/custom/{name}.txt", {"words": ["ZEBRA"]}),
    "replace": ("PUT", "/api/wordlists/custom/{name}", {"words": ["ZEBRA"]}),
    "replace .txt": ("PUT", "/api/wordlists/custom/{name}.txt", {"words": ["ZEBRA"]}),
    "delete": ("DELETE", "/api/wordlists/custom/{name}", None),
    "delete .txt": ("DELETE", "/api/wordlists/custom/{name}.txt", None),
    "import": ("POST", "/api/wordlists/import", {"category": "custom", "name": "{name}", "content": "ZEBRA\n"}),
    "import .txt": ("POST", "/api/wordlists/import", {"category": "custom", "name": "{name}.txt", "content": "ZEBRA\n"}),
    "create by the bare name": ("POST", "/api/wordlists/{name}", {"words": ["ZEBRA"]}),
}


@pytest.mark.parametrize("request_", OVERWRITES.values(), ids=OVERWRITES)
def test_the_list_routes_do_not_change_my_verdicts(client, lists_dir, verdicts, request_):
    method, url, body = request_
    other = lists_dir / "custom" / "mine.txt"
    other.write_text("CAT;50\n")
    verdicts.write_text("ARONI;0\n")

    def send(name):
        sent = None if body is None else {key: _named(value, name) for key, value in body.items()}
        return client.open(url.format(name=name), method=method, json=sent)

    resp = send("my_verdicts")

    assert resp.status_code == 400, resp.get_json()
    assert resp.get_json()["error"]
    assert verdicts.read_text() == "ARONI;0\n"
    # The refusal is of this name alone.
    assert send("mine").status_code in (200, 201)


def _named(value, name):
    return value.replace("{name}", name) if isinstance(value, str) else value


# --- Verify and Clean do not read it ---------------------------------------

CHECKED = {
    "/api/grid/verify-words": {
        "invalid_words": [{"word": "DOG", "direction": "across", "cells": [[2, 0], [2, 1], [2, 2]], "status": "invalid"}],
        "invalid_count": 1,
        "total_checked": 2,
        "wordlist_size": 1,
    },
    "/api/grid/clean": {
        "grid": [["C", "A", "T"], ["#", "#", "#"], [".", ".", "."]],
        "removed_count": 1,
        "valid_count": 1,
    },
}


@pytest.mark.parametrize("url", CHECKED)
def test_verify_and_clean_answer_the_same_with_and_without_the_file(url, client, lists_dir, verdicts, monkeypatch):
    # CAT is in the ticked list and DOG is not; the verdicts file says the opposite of each.
    (lists_dir / "comprehensive.txt").write_text("CAT;50\n")
    monkeypatch.setattr(
        routes,
        "resolve_wordlist_paths_strict",
        lambda names: resolver.resolve_wordlist_paths_strict(names, data_dir=lists_dir),
    )

    def ask():
        grid = [list("CAT"), list("###"), list("DOG")]
        resp = _post(client, url, {"size": 3, "grid": grid, "wordlists": ["comprehensive"]})
        assert resp.status_code == 200, resp.get_json()
        return resp.get_json()

    without = ask()
    verdicts.write_text("CAT;0\nDOG;90\n")

    assert ask() == without
    assert {key: without[key] for key in CHECKED[url]} == CHECKED[url]
