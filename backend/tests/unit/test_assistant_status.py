"""
GET /api/assistant/status: whether the theme assistant can run (theme-assistant spec, section 4.2).

The SDK's presence and the Python version are set by each test, so every row holds on every Python
of the matrix, with and without the package installed.
"""

import subprocess
import sys
from types import ModuleType

import pytest

from backend.app import create_app

URL = "/api/assistant/status"
KEY = "sk-test-5f1c-not-a-real-key"
# Section 4.6: one command per sub-task, in the order of its table, each with what it needs.
COMMANDS = [
    {"id": "expand", "label": "Expand", "needs": "text"},
    {"id": "repair", "label": "Repair", "needs": "set"},
    {"id": "check", "label": "Check", "needs": "set"},
    {"id": "prune", "label": "Prune", "needs": "set"},
    {"id": "placing-theme", "label": "Place theme", "needs": "set"},
    {"id": "black-squares", "label": "Black squares", "needs": "grid"},
    {"id": "fill-area", "label": "Fill this area", "needs": "area"},
]


def _model(name, label, *dollars):
    return {"id": name, "label": label, "prices": dict(zip(("input", "output", "cache_write", "cache_read"), dollars))}


# What the constructor may choose, whether or not the assistant can run. Prices are dollars per million tokens.
OFFERED = {
    "models": [
        _model("claude-opus-5-5", "Opus 5.5", 4, 20, 8, 0.20),
        _model("claude-opus-5-6", "Opus 5.6", 4, 20, 8, 0.20),
        _model("claude-sonnet-5-6", "Sonnet 5.6", 2, 10, 4, 0.10),
        _model("claude-fable-5-2", "Fable 5.2", 8, 40, 16, 0.20),
    ],
    "efforts": ["low", "medium", "high"],
    "defaults": {"model": "claude-opus-5-5", "effort": "high"},
}


@pytest.fixture
def client():
    with create_app(testing=True).test_client() as c:
        yield c


@pytest.fixture
def able(monkeypatch):
    """A machine on which the assistant can run; each test takes one thing away."""
    monkeypatch.setattr("backend.assistant.availability.PYTHON", (3, 12))
    monkeypatch.setitem(sys.modules, "anthropic", ModuleType("anthropic"))
    monkeypatch.setenv("ANTHROPIC_API_KEY", KEY)
    return monkeypatch


def _status(client):
    resp = client.get(URL)
    assert resp.status_code == 200
    return resp.get_json()


def test_everything_there_is_available(client, able):
    assert _status(client) == {"available": True, "missing": [], "commands": COMMANDS, **OFFERED}


def test_python_3_10_is_enough(client, able):
    able.setattr("backend.assistant.availability.PYTHON", (3, 10))
    assert _status(client)["available"] is True


def test_old_python_is_the_only_item_even_with_the_rest_missing(client, able):
    able.setattr("backend.assistant.availability.PYTHON", (3, 9))
    able.setitem(sys.modules, "anthropic", None)
    able.delenv("ANTHROPIC_API_KEY")
    assert _status(client) == {"available": False, "missing": ["python"], "commands": COMMANDS, **OFFERED}


def test_package_that_cannot_be_imported(client, able):
    able.setitem(sys.modules, "anthropic", None)
    assert _status(client) == {"available": False, "missing": ["package"], "commands": COMMANDS, **OFFERED}


@pytest.mark.parametrize("value", [None, ""])
def test_key_absent_or_empty(client, able, value):
    if value is None:
        able.delenv("ANTHROPIC_API_KEY")
    else:
        able.setenv("ANTHROPIC_API_KEY", value)
    assert _status(client) == {"available": False, "missing": ["credentials"], "commands": COMMANDS, **OFFERED}


def test_another_credential_of_the_sdk_does_not_count(client, able):
    able.delenv("ANTHROPIC_API_KEY")
    able.setenv("ANTHROPIC_AUTH_TOKEN", KEY)
    assert _status(client)["missing"] == ["credentials"]


def test_every_missing_item_is_listed(client, able):
    able.setitem(sys.modules, "anthropic", None)
    able.delenv("ANTHROPIC_API_KEY")
    assert _status(client)["missing"] == ["package", "credentials"]


def test_the_key_is_not_in_the_answer(client, able):
    assert KEY not in client.get(URL).get_data(as_text=True)


def test_loading_the_app_does_not_import_the_sdk():
    """Rule 7 of section 4.1: the app runs without the package, so nothing may import it at load."""
    code = "import sys; sys.modules['anthropic'] = None; import backend.app; import backend.assistant.availability"
    done = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, timeout=60)
    assert done.returncode == 0, done.stderr
