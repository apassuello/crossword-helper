"""
``theme placed``: which entries of the theme set a whole entry of the grid reads, and what the command refuses.

The requirement page is docs/superpowers/plans/2026-12-25-theme-row-on-the-grid.md.
"""

import builtins
import io
import json
import os

import pytest
from click.testing import CliRunner

from cli.src.cli import cli
from cli.src.core.fill_check import grid_of


def draw(size=7, black=(), words=()):
    """A grid in text cells with these black squares, and each (text, row, col, direction) written in."""
    rows = [["."] * size for _ in range(size)]
    for row, col in black:
        rows[row][col] = "#"
    for text, row, col, direction in words:
        for i, letter in enumerate(text):
            rows[row + (i if direction == "down" else 0)][col + (i if direction == "across" else 0)] = letter
    return rows


def document_of(rows, entries=None, **more):
    document = {"size": len(rows), "grid": rows, **more}
    if entries is not None:
        document["theme"] = {"entries": [e if isinstance(e, dict) else {"text": e} for e in entries]}
    return document


# BLORP at (0, 0) and ZAF at (2, 0), each closed by a black square.
def two_words(more_black=(), more_words=()):
    return draw(
        black=[(0, 5), (2, 3), *more_black],
        words=[("BLORP", 0, 0, "across"), ("ZAF", 2, 0, "across"), *more_words],
    )


@pytest.fixture
def grid_file(tmp_path):
    def write(document):
        path = tmp_path / "puzzle.json"
        path.write_text(document if isinstance(document, str) else json.dumps(document))
        return str(path)

    return write


def run(*args):
    result = CliRunner().invoke(cli, ["theme", *args])
    assert result.exit_code in (0, 1), result.output
    return result.exit_code, json.loads(result.stdout)


def on_grid(document):
    from cli.src.core.theme_placed import placed

    return placed(document, grid_of(document))


def test_prints_the_indexes_in_the_order_of_the_set(grid_file):
    # ZAF comes first in the set and second on the grid.
    path = grid_file(document_of(two_words(), ["ZAF", "MIRK", "BLORP"]))
    assert run("placed", path) == (0, {"success": True, "on_grid": [0, 2]})


def test_accepts_json_output(grid_file):
    path = grid_file(document_of(two_words(), ["BLORP"]))
    assert run("placed", path, "--json-output") == (0, {"success": True, "on_grid": [0]})


def test_the_function_returns_the_list_of_indexes():
    assert on_grid(document_of(two_words(), ["ZAF", "MIRK", "BLORP"])) == [0, 2]


def test_an_entry_is_read_across_or_down():
    rows = draw(black=[(5, 6), (0, 5)], words=[("BLORP", 0, 0, "across"), ("FENZA", 0, 6, "down")])
    assert on_grid(document_of(rows, ["FENZA", "BLORP"])) == [0, 1]


NOT_A_WHOLE_ENTRY = {
    "a letter follows": draw(words=[("BLORPS", 0, 0, "across")], black=[(0, 6)]),
    "a letter precedes": draw(words=[("SBLORP", 0, 0, "across")], black=[(0, 6)]),
    "part of a longer entry down": draw(words=[("BLORPS", 0, 6, "down")], black=[(6, 6)]),
    "an empty square follows": draw(words=[("BLORP", 0, 0, "across")]),
    "an empty square inside": draw(words=[("BL", 0, 0, "across"), ("RP", 0, 3, "across")], black=[(0, 5)]),
    "a black square inside": draw(words=[("BLO", 0, 0, "across"), ("RP", 0, 4, "across")], black=[(0, 3), (0, 6)]),
}


@pytest.mark.parametrize("rows", NOT_A_WHOLE_ENTRY.values(), ids=NOT_A_WHOLE_ENTRY.keys())
def test_letters_that_are_not_a_whole_entry_of_the_grid_do_not_match(rows):
    # ZAF is a whole entry of each grid, so an answer that is always empty fails.
    for i, letter in enumerate("ZAF"):
        rows[3][i] = letter
    rows[3][3] = "#"
    assert on_grid(document_of(rows, ["BLORP", "ZAF"])) == [1]


def test_a_run_of_two_letters_is_no_match():
    rows = draw(black=[(0, 2), (2, 3)], words=[("QO", 0, 0, "across"), ("ZAF", 2, 0, "across")])
    assert on_grid(document_of(rows, ["QO", "ZAF"])) == [1]


def test_letters_marked_as_a_theme_word_or_typed_by_hand_are_the_same():
    marks = [[2, 0], [2, 1], [2, 2]]
    marked = document_of(two_words(), ["BLORP", "ZAF"], theme_cells=marks, locked=marks)
    typed = document_of(two_words(), ["BLORP", "ZAF"])
    assert (on_grid(marked), on_grid(typed)) == ([0, 1], [0, 1])


@pytest.mark.parametrize(
    "entries, expected",
    [
        ([{"text": "BLORP", "aside": True}], [0]),
        ([{"text": "BLORP", "centre": True}], [0]),
        ([{"text": "BLORP", "revealer": True}], [0]),
        (["BLORP", "MIRK", "BLORP"], [0, 2]),
        (["BLORP", "blorp"], [0, 1]),
        ([{"text": "BLORP", "aside": True}, "BLORP"], [0, 1]),
    ],
    ids=["set aside", "centre", "revealer", "repeated", "repeated in another case", "set aside, then repeated"],
)
def test_an_entry_set_aside_repeated_or_marked_is_reported_like_any_other(entries, expected):
    assert on_grid(document_of(two_words(), entries)) == expected


def test_the_grid_form_of_an_entry_is_the_one_theme_report_makes(grid_file):
    rows = draw(
        size=9,
        black=[(0, 8), (2, 3), (4, 4), (6, 5)],
        words=[
            ("BLORPFEN", 0, 0, "across"),
            ("ZAF", 2, 0, "across"),
            ("PLIM", 4, 0, "across"),
            ("DRONK", 6, 0, "across"),
        ],
    )
    path = grid_file(document_of(rows, ["blorp fen", " Za-f ", "Pl'im", "Dronk 7"]))
    forms = [entry["normalized"] for entry in run("report", path, "--json-output")[1]["entries"]]
    assert forms == ["BLORPFEN", "ZAF", "PLIM", "DRONK"]
    assert run("placed", path) == (0, {"success": True, "on_grid": [0, 1, 2, 3]})


@pytest.mark.parametrize("theme", [None, {}, {"entries": []}], ids=["no theme", "no entries key", "no entries"])
def test_without_a_theme_or_an_entry_the_list_is_empty(grid_file, theme):
    document = document_of(two_words())
    if theme is not None:
        document["theme"] = theme
    assert run("placed", grid_file(document)) == (0, {"success": True, "on_grid": []})


def _partner(path):
    return run("partner", path, "--row", "0", "--col", "0", "--direction", "across")


def _assert_refused_as_partner_refuses(path, code):
    exit_code, answer = run("placed", path)
    assert (exit_code, answer["success"], answer["code"]) == (1, False, code)
    assert set(answer) == {"success", "code", "error"}
    assert (exit_code, answer) == _partner(path)


@pytest.mark.parametrize(
    "text",
    ["not json", "[]", json.dumps({"size": 5, "grid": [["."] * 4] * 5})],
    ids=["not json", "not an object", "rows of the wrong length"],
)
def test_a_grid_that_cannot_be_read_is_refused(grid_file, text):
    _assert_refused_as_partner_refuses(grid_file(text), "INVALID_GRID")


def test_a_file_that_does_not_exist_is_refused(tmp_path):
    _assert_refused_as_partner_refuses(str(tmp_path / "missing.json"), "INVALID_GRID")


@pytest.mark.parametrize(
    "theme",
    [
        3,
        {"entries": "BLORP"},
        {"entries": [{"text": "BLORP", "centre": "yes"}]},
        {"entries": [{"text": "BLORP", "centre": True}, {"text": "ZAF", "centre": True}]},
    ],
    ids=["theme not an object", "entries not a list", "centre not a boolean", "two centres"],
)
def test_a_set_theme_report_refuses_is_refused(grid_file, theme):
    _assert_refused_as_partner_refuses(grid_file({**document_of(two_words()), "theme": theme}), "INVALID_THEME")


def test_writes_no_file_and_reads_no_word_list(grid_file, tmp_path, monkeypatch):
    path = grid_file(document_of(two_words(), ["BLORP", "ZAF"]))
    with open(path, "rb") as f:
        before = f.read()
    real_open = io.open
    opened = []

    def recording(file, mode="r", *args, **kwargs):
        opened.append((os.path.realpath(str(file)), mode))
        return real_open(file, mode, *args, **kwargs)

    with monkeypatch.context() as patched:
        patched.setattr(builtins, "open", recording)
        patched.setattr(io, "open", recording)
        answer = run("placed", path)

    assert answer == (0, {"success": True, "on_grid": [0, 1]})
    assert {name for name, _ in opened} == {os.path.realpath(path)}
    assert not [mode for _, mode in opened if set(mode) & set("wax+")]
    assert os.listdir(tmp_path) == ["puzzle.json"]
    with open(path, "rb") as f:
        assert f.read() == before
