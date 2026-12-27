"""
Real-subprocess seam tests for POST /api/theme/report (milestone-1 theme-set spec, section 4,
Decision 14: "One test runs the real CLI process through the adapter, and one checks that the
real CLI accepts the arguments the adapter builds").

Flask test client -> real CLIAdapter -> real CLI subprocess. Nothing is mocked, except in the
argv contract test, which captures the adapter's argv and feeds it to the real click parser
in-process.

Deliberately UNMARKED (no `slow`): it must run in the default suite.
"""

import json
from pathlib import Path
from unittest.mock import patch

import pytest
from click.testing import CliRunner

from backend.core.cli_adapter import CLIAdapter

URL = "/api/theme/report"

# Task 4's example, transcribed from the spec's worked example. Not computed by running the
# CLI or importing CLI code: it is the oracle.
THEME = {
    "title": "Thirty Rock",
    "entries": [
        {"text": "Tina Fey"},
        {"text": "AMYPOEHLER"},
        {"text": "café au lait"},
        {"text": "Kenneth", "centre": True},
        {"text": "tinafey"},
        {"text": "Hi"},
        {"text": "It's a Wonderful Life", "revealer": True},
    ],
}

# Decision 34: the guides' figures for a grid 15 wide, transcribed too.
GUIDES_15 = [
    {"source": "Berry", "says": "at least 3 entries, at least 39 to 40 letters"},
    {"source": "Salomon", "says": "3 or 4 entries, 40 to 45 squares, sometimes 39"},
    {"source": "Kurzban and Rosen", "says": "at least 3 entries, 34 squares (15% of the grid)"},
    {"source": "Universal", "says": "mostly 4 or 5 entries"},
    {
        "source": "LA Times",
        "says": "4 or more entries is ideal, three 15s may do; at least 40 squares (names no grid size)",
    },
]

EXPECTED = {
    "success": True,
    "size": 15,
    "title": "Thirty Rock",
    "entries": [
        {
            "index": 0,
            "text": "Tina Fey",
            "normalized": "TINAFEY",
            "length": 7,
            "centre": False,
            "revealer": False,
            "aside": False,
            "must": False,
            "status": "orphan",
        },
        {
            "index": 1,
            "text": "AMYPOEHLER",
            "normalized": "AMYPOEHLER",
            "length": 10,
            "centre": False,
            "revealer": False,
            "aside": False,
            "must": False,
            "status": "paired",
        },
        {
            "index": 2,
            "text": "café au lait",
            "normalized": "CAFEAULAIT",
            "length": 10,
            "centre": False,
            "revealer": False,
            "aside": False,
            "must": False,
            "status": "paired",
        },
        {
            "index": 3,
            "text": "Kenneth",
            "normalized": "KENNETH",
            "length": 7,
            "centre": True,
            "revealer": False,
            "aside": False,
            "must": False,
            "status": "centre",
        },
        {
            "index": 4,
            "text": "tinafey",
            "normalized": "TINAFEY",
            "length": 7,
            "centre": False,
            "revealer": False,
            "aside": False,
            "must": False,
            "status": "duplicate",
        },
        {
            "index": 5,
            "text": "Hi",
            "normalized": "HI",
            "length": 2,
            "centre": False,
            "revealer": False,
            "aside": False,
            "must": False,
            "status": "too_short",
        },
        {
            "index": 6,
            "text": "It's a Wonderful Life",
            "normalized": "ITSAWONDERFULLIFE",
            "length": 17,
            "centre": False,
            "revealer": True,
            "aside": False,
            "must": False,
            "status": "too_long",
        },
    ],
    "lengths": [{"length": 7, "indexes": [0]}, {"length": 10, "indexes": [1, 2]}],
    "orphans": [0],
    "centre": {"index": 3, "fits": True},
    "theme_size": {"entries": 4, "letters": 34, "guides": GUIDES_15},
}

# Task 7's example (milestone-1 spec, Decision 29), transcribed from the plan's table. Not computed.
ASIDE_THEME = {
    "entries": [
        {"text": "Tina Fey"},
        {"text": "AMYPOEHLER"},
        {"text": "Seth Meyers", "aside": True},
        {"text": "tinafey", "aside": True},
        {"text": "TINA FEY"},
        {"text": "seth meyers"},
    ]
}

ASIDE_EXPECTED = {
    "success": True,
    "size": 15,
    "title": None,
    "entries": [
        {
            "index": 0,
            "text": "Tina Fey",
            "normalized": "TINAFEY",
            "length": 7,
            "centre": False,
            "revealer": False,
            "aside": False,
            "must": False,
            "status": "orphan",
        },
        {
            "index": 1,
            "text": "AMYPOEHLER",
            "normalized": "AMYPOEHLER",
            "length": 10,
            "centre": False,
            "revealer": False,
            "aside": False,
            "must": False,
            "status": "paired",
        },
        {
            "index": 2,
            "text": "Seth Meyers",
            "normalized": "SETHMEYERS",
            "length": 10,
            "centre": False,
            "revealer": False,
            "aside": True,
            "must": False,
            "status": "aside",
        },
        {
            "index": 3,
            "text": "tinafey",
            "normalized": "TINAFEY",
            "length": 7,
            "centre": False,
            "revealer": False,
            "aside": True,
            "must": False,
            "status": "aside",
        },
        {
            "index": 4,
            "text": "TINA FEY",
            "normalized": "TINAFEY",
            "length": 7,
            "centre": False,
            "revealer": False,
            "aside": False,
            "must": False,
            "status": "duplicate",
        },
        {
            "index": 5,
            "text": "seth meyers",
            "normalized": "SETHMEYERS",
            "length": 10,
            "centre": False,
            "revealer": False,
            "aside": False,
            "must": False,
            "status": "paired",
        },
    ],
    "lengths": [{"length": 7, "indexes": [0]}, {"length": 10, "indexes": [1, 5]}],
    "orphans": [0],
    "centre": None,
    "theme_size": {"entries": 3, "letters": 27, "guides": GUIDES_15},
}

# Decision 10 and the paragraph under Decision 13: a report on an empty set.
EMPTY_REPORT = {
    "success": True,
    "size": 15,
    "title": None,
    "entries": [],
    "lengths": [],
    "orphans": [],
    "centre": None,
    "theme_size": {"entries": 0, "letters": 0, "guides": GUIDES_15},
}


@pytest.fixture
def client():
    from backend.app import create_app

    app = create_app(testing=True)
    with app.test_client() as c:
        yield c


def _post(client, body):
    return client.post(URL, data=json.dumps(body), content_type="application/json")


def _error(resp):
    err = resp.get_json()["error"]
    return err["code"], err["message"]


def test_argv_contract_real_click_parser_accepts_the_adapters_arguments(tmp_path):
    """Decision 14: parse the actual argv, not just --help."""
    from cli.src.cli import cli

    doc = {"size": 15, "theme": THEME}
    seen = {}

    def fake(args, timeout=None, check_success=True):
        seen["argv"] = list(args)
        # The temp path is the one argument that names an existing file. Found by what it is,
        # never by index, so an argument dropped or reordered still reaches the exit-code
        # assertion below instead of failing in here.
        named = [a for a in args if isinstance(a, str) and Path(a).is_file()]
        seen["temp_path"] = named[0] if named else None
        return json.dumps(EXPECTED), "", 0

    adapter = CLIAdapter()
    with patch.object(CLIAdapter, "_run_command", side_effect=fake):
        adapter.theme_report(doc)

    real = tmp_path / "theme.json"
    real.write_text(json.dumps(doc))
    argv = [str(real) if a == seen["temp_path"] else a for a in seen["argv"]]

    result = CliRunner().invoke(cli, argv)

    assert result.exit_code == 0, result.output
    assert json.loads(result.output) == EXPECTED


def test_size_and_theme_reach_the_browser_as_the_report(client):
    resp = _post(client, {"size": 15, "theme": THEME})
    assert resp.status_code == 200
    assert resp.get_json() == EXPECTED


def test_a_set_aside_entry_reaches_the_browser_as_the_report(client):
    resp = _post(client, {"size": 15, "theme": ASIDE_THEME})
    assert resp.status_code == 200
    assert resp.get_json() == ASIDE_EXPECTED


def test_whole_document_reaches_the_browser_as_the_same_report(client):
    body = {
        "size": 15,
        "grid": [["."] * 15 for _ in range(15)],
        "clues": {"0,0,across": {"text": "A clue", "answer": "?????"}},
        "theme": THEME,
    }
    resp = _post(client, body)
    assert resp.status_code == 200
    assert resp.get_json() == EXPECTED


def test_size_alone_is_a_report_on_an_empty_set(client):
    resp = _post(client, {"size": 15})
    assert resp.status_code == 200
    assert resp.get_json() == EMPTY_REPORT


def test_theme_without_size_is_a_400_invalid_grid(client):
    resp = _post(client, {"theme": THEME})
    assert resp.status_code == 400
    assert _error(resp) == ("INVALID_GRID", 'Invalid grid data: missing "size"')


def test_null_theme_is_a_400_invalid_theme(client):
    resp = _post(client, {"size": 15, "theme": None})
    assert resp.status_code == 400
    assert _error(resp) == ("INVALID_THEME", 'Invalid grid data: "theme" must be an object')


def test_centre_that_is_not_a_boolean_is_a_400_invalid_theme(client):
    theme = {"title": THEME["title"], "entries": [{"text": "Tina Fey", "centre": 1}] + THEME["entries"][1:]}
    resp = _post(client, {"size": 15, "theme": theme})
    assert resp.status_code == 400
    assert _error(resp) == ("INVALID_THEME", 'Invalid theme: "centre" must be true or false')
