"""
PUT /api/theme/list: the name it gives the file, what it hands to the adapter and what it makes of the answer.

The theme list file design and plan of 2026-12-26. ``theme_list_file`` is stubbed here and writes nothing;
the timeout and the unreadable output patch ``_run_command`` under the real adapter. The route over the real
command is backend/tests/integration/test_theme_list_file_route_e2e.py.
"""

import copy
import json
import os
import re
import subprocess
import time
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

import pytest

import backend.api.theme_routes as theme_routes
import backend.api.wordlist_routes as wordlist_routes
from backend.core.cli_adapter import CLIAdapter
from backend.data.wordlist_manager import WordListManager

ENTRIES = [
    {"text": "Tina Fey"},
    {"text": "Kenneth", "centre": True},
    {"text": "Amy Poehler", "aside": True},
    {"text": "TV"},
    {"text": "kenneth"},
]
THEME = {"title": "Thirty Rock", "entries": ENTRIES}
BODY = {"size": 15, "theme": THEME}
WRITTEN = {"success": True, "words": ["TINAFEY", "KENNETH"]}
TAKEN = {"success": False, "code": "NOT_A_THEME_LIST", "error": "not a theme list"}

BAD_NAME = '"theme.list" must name a theme list file'
NAME_PATTERN = r"custom/theme_[a-z0-9_]{1,60}"


@pytest.fixture
def root(tmp_path, monkeypatch):
    """The list manager's folder, in place of data/wordlists/."""
    folder = tmp_path / "wordlists"
    (folder / "custom").mkdir(parents=True)
    manager = WordListManager(wordlist_dir=str(folder))
    monkeypatch.setattr(theme_routes, "wordlist_manager", manager, raising=False)
    monkeypatch.setattr(wordlist_routes, "wordlist_manager", manager)
    return folder


@pytest.fixture
def adapter(monkeypatch):
    """Refuses the first ``taken`` calls, then answers ``answer``; ``calls`` has (document, out)."""

    class Stub:
        def __init__(self):
            self.answer = WRITTEN
            self.taken = 0
            self.calls = []

        def theme_list_file(self, document, out):
            self.calls.append((copy.deepcopy(document), Path(out)))
            return TAKEN if len(self.calls) <= self.taken else self.answer

        @property
        def names(self):
            return [out.name for _, out in self.calls]

    stub = Stub()
    monkeypatch.setattr(theme_routes, "cli_adapter", stub)
    return stub


@pytest.fixture
def client(root):
    from backend.app import create_app

    with create_app(testing=True).test_client() as c:
        yield c


def _put(client, body):
    return client.put("/api/theme/list", json=body)


def _ok(client, body):
    response = _put(client, body)
    assert response.status_code == 200, response.get_data(as_text=True)
    return response.get_json()


def _body(title=None, list_name=None, size=15, **extra):
    theme = {"entries": ENTRIES}
    if title is not None:
        theme["title"] = title
    if list_name is not None:
        theme["list"] = list_name
    return {"size": size, "theme": theme, **extra}


def _same_file(a, b):
    return os.path.realpath(a) == os.path.realpath(b)


# --- the request and the answer ------------------------------------------------


def test_the_route_shares_the_list_manager_of_the_wordlist_routes():
    assert theme_routes.wordlist_manager is wordlist_routes.wordlist_manager


def test_answers_the_name_of_the_list_and_nothing_else(client, adapter):
    assert _ok(client, BODY) == {"list": "custom/theme_thirty_rock"}


def test_hands_the_adapter_the_size_the_set_and_the_path_of_the_file(client, adapter, root):
    _ok(client, {**BODY, "save_name": "Thirty Rock v2"})
    ((document, out),) = adapter.calls
    assert document == {"size": 15, "theme": THEME}
    assert _same_file(out, root / "custom" / "theme_thirty_rock.txt")
    assert out.is_absolute()


def test_a_set_with_no_word_to_write_is_answered_like_any_other(client, adapter):
    adapter.answer = {"success": True, "words": []}
    answer = _ok(client, {"size": 15, "theme": {"title": "Thirty Rock", "entries": [{"text": "TV"}]}})
    assert answer == {"list": "custom/theme_thirty_rock"}
    assert len(adapter.calls) == 1


# --- the name: given -----------------------------------------------------------


@pytest.mark.parametrize(
    "name",
    ["custom/theme_mine", "custom/theme_x", "custom/theme_2_of__them_", "custom/theme_" + "a" * 60],
)
def test_a_given_name_is_used_as_it_is(client, adapter, root, name):
    answer = _ok(client, _body(title="Thirty Rock", list_name=name, save_name="Other"))
    assert answer["list"] == name
    ((_, out),) = adapter.calls
    assert _same_file(out, root / f"{name}.txt")


@pytest.mark.parametrize(
    "name",
    [
        "custom/../theme_x",
        "custom/theme_x/../../core/y",
        "/tmp/custom/theme_x",
        "custom/theme_X",
        "Custom/theme_x",
        "core/theme_x",
        "theme_x",
        "custom/other_x",
        "custom/sub/theme_x",
        "custom/theme_x.txt",
        "custom/theme_a-b",
        "custom/theme_é",
        "custom/theme_",
        "",
        "custom/theme_" + "a" * 61,
        "custom/theme_x\n",
        "custom/theme_x\x00",
        5,
        True,
        [],
        ["custom/theme_x"],
        {},
        None,
    ],
)
def test_a_given_name_outside_the_pattern_is_refused(client, adapter, name):
    body = {"size": 15, "theme": {**THEME, "list": name}}
    response = _put(client, body)
    assert response.status_code == 400, response.get_data(as_text=True)
    assert response.get_json()["error"] == {"code": "INVALID_REQUEST", "message": BAD_NAME}
    assert adapter.calls == []


def test_a_name_that_leads_out_of_the_list_folder_is_not_handed_on(client, adapter, root, tmp_path):
    outside = tmp_path / "outside"
    outside.mkdir()
    (root / "custom").rmdir()
    (root / "custom").symlink_to(outside, target_is_directory=True)

    response = _put(client, _body(list_name="custom/theme_x"))

    assert response.status_code not in (200, 404, 405), response.get_data(as_text=True)
    assert "error" in response.get_json()
    assert adapter.calls == []
    assert list(outside.iterdir()) == []


# --- the name: made ------------------------------------------------------------


@pytest.mark.parametrize(
    "title, short",
    [
        ("Thirty Rock", "thirty_rock"),
        ("  Thirty   Rock  ", "thirty_rock"),
        ("Café Déjà Vu", "cafe_deja_vu"),
        ("Señor Ümlaut ça", "senor_umlaut_ca"),
        ("Rock -- & -- Roll", "rock_roll"),
        ("...30 Rock?!", "30_rock"),
        ("A_B__C", "a_b_c"),
        ("a" * 50, "a" * 40),
        ("a" * 38 + " bbb", "a" * 38 + "_b"),
        ("a" * 39 + " bbb", "a" * 39),
    ],
)
def test_the_name_is_made_from_the_title(client, adapter, root, title, short):
    answer = _ok(client, _body(title=title, save_name="Other"))
    assert answer["list"] == f"custom/theme_{short}"
    ((_, out),) = adapter.calls
    assert _same_file(out, root / "custom" / f"theme_{short}.txt")


@pytest.mark.parametrize("title", [None, "", "   ", "?! ... --", "Кроссворд"])
def test_without_a_usable_title_the_name_is_made_from_the_saves_name(client, adapter, title):
    answer = _ok(client, _body(title=title, save_name="Thirty Rock v2"))
    assert answer["list"] == "custom/theme_thirty_rock_v2"


def test_a_save_under_its_automatic_name_gives_that_name(client, adapter):
    answer = _ok(client, _body(save_name="15×15 2026-12-26 18:56"))
    assert answer["list"] == "custom/theme_15_15_2026_12_26_18_56"


def test_the_saves_name_is_shortened_as_a_title_is(client, adapter):
    answer = _ok(client, _body(save_name="  Été: " + "a" * 50))
    assert answer["list"] == "custom/theme_ete_" + "a" * 36


@pytest.fixture
def far_from_utc():
    """Local time 14 hours ahead of UTC, so that a name made from UTC shows."""
    with pytest.MonkeyPatch.context() as environment:
        environment.setenv("TZ", "Pacific/Kiritimati")
        time.tzset()
        yield
    time.tzset()


def _assert_dated(client, body, size):
    before = datetime.now().replace(second=0, microsecond=0)
    answer = _ok(client, body)
    after = datetime.now()
    match = re.fullmatch(rf"custom/theme_{size}x{size}_(\d{{8}}_\d{{4}})", answer["list"])
    assert match, answer["list"]
    assert before <= datetime.strptime(match.group(1), "%Y%m%d_%H%M") <= after


@pytest.mark.parametrize("extra", [{}, {"save_name": None}, {"save_name": ""}, {"save_name": "!!!"}])
def test_with_neither_the_name_is_the_size_and_the_local_date(client, adapter, far_from_utc, extra):
    _assert_dated(client, _body(**extra), 15)


def test_the_dated_name_holds_the_grids_size(client, adapter, far_from_utc):
    _assert_dated(client, _body(title="???", size=7), 7)


# --- a name that is taken ------------------------------------------------------


@pytest.mark.parametrize("taken, suffix", [(1, "_2"), (2, "_3"), (8, "_9")])
def test_a_taken_made_name_is_followed_by_the_next_number(client, adapter, taken, suffix):
    adapter.taken = taken
    answer = _ok(client, BODY)
    assert answer == {"list": f"custom/theme_thirty_rock{suffix}"}
    numbers = ["", *[f"_{n}" for n in range(2, taken + 2)]]
    assert adapter.names == [f"theme_thirty_rock{n}.txt" for n in numbers]


def test_a_taken_given_name_is_followed_by_the_next_number(client, adapter):
    adapter.taken = 2
    answer = _ok(client, _body(title="Thirty Rock", list_name="custom/theme_mine"))
    assert answer["list"] == "custom/theme_mine_3"
    assert adapter.names == ["theme_mine.txt", "theme_mine_2.txt", "theme_mine_3.txt"]


@pytest.mark.parametrize("body", [BODY, _body(list_name="custom/theme_mine")], ids=["made", "given"])
def test_nine_taken_names_are_a_409(client, adapter, body):
    adapter.taken = 99
    response = _put(client, body)
    assert response.status_code == 409, response.get_data(as_text=True)
    assert response.get_json()["error"]["code"] == "THEME_LIST_NAME_TAKEN"
    assert len(adapter.calls) == 9
    assert adapter.names[-1].endswith("_9.txt")


@pytest.mark.parametrize("length", [59, 60])
def test_a_number_added_to_a_long_name_never_answers_a_name_the_route_refuses(client, adapter, length):
    # The plan gives no rule here: cutting the name or a 409 both pass. Answering a name that the pattern
    # refuses on the next write does not.
    given = "custom/theme_" + "a" * length
    adapter.taken = 1
    response = _put(client, _body(list_name=given))
    assert response.status_code in (200, 409), response.get_data(as_text=True)
    if response.status_code == 200:
        written = response.get_json()["list"]
        assert written != given
        assert re.fullmatch(NAME_PATTERN, written), written


# --- refusals ------------------------------------------------------------------


@pytest.mark.parametrize("size", ["15", 1.5, True, None, [15], {}])
def test_a_size_that_is_not_a_whole_number_is_an_invalid_request(client, adapter, size):
    _assert_invalid(_put(client, {**BODY, "size": size}), adapter)


def test_a_missing_size_is_an_invalid_request(client, adapter):
    _assert_invalid(_put(client, {"theme": THEME}), adapter)


@pytest.mark.parametrize("theme", ["Thirty Rock", 3, [], True, None])
def test_a_theme_that_is_not_an_object_is_an_invalid_request(client, adapter, theme):
    _assert_invalid(_put(client, {"size": 15, "theme": theme}), adapter)


def test_a_missing_theme_is_an_invalid_request(client, adapter):
    _assert_invalid(_put(client, {"size": 15}), adapter)


@pytest.mark.parametrize("save_name", [5, 1.5, True, [], {}])
def test_a_saves_name_that_is_not_text_is_an_invalid_request(client, adapter, save_name):
    _assert_invalid(_put(client, _body(save_name=save_name)), adapter)


def _assert_invalid(response, adapter):
    assert response.status_code == 400, response.get_data(as_text=True)
    assert response.get_json()["error"]["code"] == "INVALID_REQUEST"
    assert adapter.calls == []


@pytest.mark.parametrize("code", ["INVALID_THEME", "INVALID_GRID"])
def test_a_refused_document_is_a_400_with_the_commands_message(client, adapter, code):
    adapter.answer = {"success": False, "code": code, "error": 'Invalid theme: "entries" is wrong'}
    response = _put(client, BODY)
    assert response.status_code == 400, response.get_data(as_text=True)
    assert response.get_json()["error"] == {"code": code, "message": 'Invalid theme: "entries" is wrong'}
    assert len(adapter.calls) == 1


def test_a_failed_write_is_an_error_and_no_other_name_is_tried(client, adapter):
    adapter.answer = {"success": False, "code": "CANNOT_WRITE", "error": "disk full"}
    response = _put(client, BODY)
    assert response.status_code not in (200, 404, 405, 409), response.get_data(as_text=True)
    assert "error" in response.get_json()
    assert "list" not in response.get_json()
    assert len(adapter.calls) == 1


def test_a_timeout_is_a_504(client):
    with patch.object(CLIAdapter, "_run_command", side_effect=subprocess.TimeoutExpired("crossword", 60)):
        response = _put(client, BODY)
    assert response.status_code == 504, response.get_data(as_text=True)
    assert response.get_json()["error"]["code"] == "TIMEOUT"


@pytest.mark.parametrize("stdout", ["not json", json.dumps(["x"])])
def test_unreadable_output_is_a_500(client, stdout):
    with patch.object(CLIAdapter, "_run_command", return_value=(stdout, "", 0)):
        response = _put(client, BODY)
    assert response.status_code == 500, response.get_data(as_text=True)
    assert response.get_json()["error"]["code"] == "INTERNAL_ERROR"
