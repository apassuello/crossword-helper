"""
What POST /api/assistant/turns refuses before its stream starts (theme-assistant spec, section 4.3).

No row needs the SDK: a refusal is decided before the model's client is opened.
"""

import json

import pytest

from backend.app import create_app

URL = "/api/assistant/turns"
BODY = {"message": "What pairs with these?", "size": 15, "theme": {"entries": []}}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr("backend.api.assistant_routes.missing_items", lambda: [])
    with create_app(testing=True).test_client() as c:
        yield c


def _refused(resp, status, code):
    assert resp.status_code == status
    assert resp.mimetype == "application/json"
    error = resp.get_json()["error"]
    assert error["code"] == code
    assert error["message"]
    return error


def test_cannot_run_is_decided_before_the_body_is_read(client, monkeypatch):
    monkeypatch.setattr("backend.api.assistant_routes.missing_items", lambda: ["package", "credentials"])
    error = _refused(client.post(URL, data="not json"), 503, "ASSISTANT_UNAVAILABLE")
    assert error["details"] == {"missing": ["package", "credentials"]}


def test_only_json_is_read(client):
    """A page of another site can post text without asking first, and a turn is billed."""
    resp = client.post(URL, data=json.dumps(BODY), content_type="text/plain")
    _refused(resp, 400, "INVALID_CONTENT_TYPE")


@pytest.mark.parametrize(
    "change",
    [
        {"message": None},
        {"message": 7},
        {"message": "  \n"},
        {"command": "repair"},
        {"message": None, "command": "repair"},
        {"size": None},
        {"size": "15"},
        {"size": True},
        {"theme": None},
        {"theme": []},
        {"conversation": {}},
        {"conversation": None},
        {"wordlists": "comprehensive"},
        {"wordlists": [1]},
    ],
)
def test_a_body_not_as_described(client, change):
    _refused(client.post(URL, json={**BODY, **change}), 400, "INVALID_REQUEST")


@pytest.mark.parametrize("field", ["message", "size", "theme"])
def test_a_field_left_out(client, field):
    body = {name: value for name, value in BODY.items() if name != field}
    _refused(client.post(URL, json=body), 400, "INVALID_REQUEST")


def test_no_list_selected(client):
    _refused(client.post(URL, json={**BODY, "wordlists": []}), 400, "NO_WORDLIST")


def test_an_unknown_list_is_named(client):
    error = _refused(client.post(URL, json={**BODY, "wordlists": ["no_such_list"]}), 400, "UNKNOWN_WORDLIST")
    assert error["details"] == {"unknown_wordlists": ["no_such_list"]}
