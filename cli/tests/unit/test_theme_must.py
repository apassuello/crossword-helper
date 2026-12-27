"""
Tests for the mark ``must`` of a theme entry: ``theme report``, and the commands that carry the set
(``docs/superpowers/plans/2026-12-26-procedure-visible.md``, "What must be true in slice 1", items 1 and 3).
"""

import json

import pytest
from click.testing import CliRunner

from cli.src.cli import cli
from cli.tests.unit.test_grid_report_state import state_of
from cli.tests.unit.test_theme_report import (
    MODE_IDS,
    MODES,
    assert_refused,
    assert_report,
    ent,
    lengths_of,
    report,
    theme_doc,
    theme_refusal,
)

MUST_BAD = 'Invalid theme: "must" must be true or false'

SET = {"entries": [{"text": "Cat", "must": True}, {"text": "Ore", "must": False}, {"text": "Wed"}]}
BLANK_3 = [["."] * 3 for _ in range(3)]
CAT_3 = [["C", "A", "T"], [".", "#", "."], [".", ".", "."]]


@pytest.mark.parametrize("mode", MODES, ids=MODE_IDS)
def test_theme_report_gives_every_entry_must_true_or_false(tmp_path, mode):
    expected = report(
        entries=[ent(0, "Cat", "paired", must=True), ent(1, "Ore", "paired"), ent(2, "Wed", "paired")],
        lengths=lengths_of((3, 0, 1, 2)),
    )
    assert_report(tmp_path, theme_doc(SET["entries"]), mode, expected)


@pytest.mark.parametrize("mode", MODES, ids=MODE_IDS)
def test_an_entry_that_is_no_theme_word_reports_its_mark_too(tmp_path, mode):
    entries = [{"text": "Hi", "must": True}, {"text": "Cat", "aside": True, "must": True}]
    expected = report(
        entries=[ent(0, "Hi", "too_short", must=True), ent(1, "Cat", "aside", aside=True, must=True)],
    )
    assert_report(tmp_path, theme_doc(entries), mode, expected)


@pytest.mark.parametrize("mode", MODES, ids=MODE_IDS)
@pytest.mark.parametrize("value", ["true", 1, 0, None], ids=["a string", "one", "zero", "null"])
def test_theme_report_refuses_a_must_that_is_not_true_or_false(tmp_path, mode, value):
    doc = theme_doc([{"text": "Cat"}, {"text": "Ore", "must": value}])
    assert_refused(tmp_path, doc, mode, theme_refusal(MUST_BAD))


@pytest.mark.parametrize("mode", MODES, ids=MODE_IDS)
def test_an_entry_too_long_and_a_repeat_report_their_marks_too(tmp_path, mode):
    entries = [{"text": "Cat"}, {"text": "Silver moon", "must": True}, {"text": "C.A.T.", "must": True}]
    expected = report(
        size=7,
        entries=[
            ent(0, "Cat", "orphan"),
            ent(1, "Silver moon", "too_long", must=True),
            ent(2, "C.A.T.", "duplicate", must=True),
        ],
        lengths=lengths_of((3, 0)),
        orphans=[0],
    )
    assert_report(tmp_path, theme_doc(entries, size=7), mode, expected)


def test_grid_report_refuses_the_same_set(tmp_path):
    found = state_of(tmp_path, theme={"entries": [{"text": "Cat", "must": "yes"}]}, exit_code=1)
    assert found == {"success": False, "code": "INVALID_THEME", "error": MUST_BAD}


def write(tmp_path, doc):
    path = tmp_path / "grid.json"
    path.write_text(json.dumps(doc))
    return path


def run(*args):
    result = CliRunner().invoke(cli, [str(arg) for arg in args])
    assert result.exit_code == 0, result.output
    return result


def assert_marks_kept(document):
    assert document["theme"] == SET
    first, second, third = document["theme"]["entries"]
    assert first["must"] is True and second["must"] is False and "must" not in third


@pytest.mark.parametrize("to_a_file", [False, True], ids=["in place", "with -o"])
def test_fill_keeps_must(tmp_path, to_a_file):
    words = tmp_path / "list.txt"
    words.write_text("".join(f"{word};50\n" for word in ("CAT", "ORE", "WED", "COW", "ARE", "TED")))
    grid = write(tmp_path, {"size": 3, "grid": BLANK_3, "theme": SET})
    out = tmp_path / "out.json" if to_a_file else grid

    run("fill", grid, "-w", words, "-a", "trie", "-t", "60", "--allow-nonstandard", *(["-o", out] if to_a_file else []))

    document = json.loads(out.read_text())
    assert all(cell != "." for row in document["grid"] for cell in row), document["grid"]
    assert_marks_kept(document)


def test_import_grid_keeps_must(tmp_path):
    grid = write(tmp_path, {"size": 3, "grid": CAT_3, "theme": SET})
    assert_marks_kept(json.loads(run("import-grid", grid).stdout))


def test_export_keeps_must(tmp_path):
    grid = write(tmp_path, {"size": 3, "grid": CAT_3, "theme": SET})
    result = run("export", grid, "--format", "json", "-o", "-", "--allow-nonstandard")
    assert_marks_kept(json.loads(result.stdout))
