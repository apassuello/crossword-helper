"""
Tests for ``crossword theme suggest``: which entries of the theme set get places, and what the command
prints and refuses. How places are ranked is test_theme_suggest.py's subject.
"""

import itertools
import json
import string

import pytest
from click.testing import CliRunner

from cli.src.cli import cli


@pytest.fixture
def suggest(tmp_path):
    def run(entries, *options, size=11, rows=None, **keys):
        rows = rows or ["." * size] * size
        document = {"size": len(rows), "grid": [list(row) for row in rows], **keys}
        if entries is not None:
            document["theme"] = {"entries": [e if isinstance(e, dict) else {"text": e} for e in entries]}
        path = tmp_path / "puzzle.json"
        path.write_text(json.dumps(document))
        result = CliRunner().invoke(cli, ["theme", "suggest", str(path), *options])
        return result.exit_code, json.loads(result.stdout)

    return run


def words(answer):
    return [found["word"] for found in answer["suggestions"]]


def test_each_entry_gets_places_by_its_grid_form(suggest):
    code, answer = suggest(["Make a wish", "Tina Fey"])
    assert (code, answer["success"]) == (0, True)
    assert sorted(words(answer)) == ["MAKEAWISH", "TINAFEY"]
    first = answer["suggestions"][0]
    assert first["length"] == len(first["word"])
    assert len(first["suggestions"]) == 3
    assert set(first["suggestions"][0]) == {
        "word",
        "row",
        "col",
        "direction",
        "score",
        "reasoning",
        "added_black_squares",
    }


def test_an_entry_that_cannot_go_on_the_grid_is_left_out(suggest):
    _, answer = suggest(["OK", "TINAFEY", "tina fey", {"text": "LIZLEMON", "aside": True}, "A WORD LONGER THAN ELEVEN"])
    assert words(answer) == ["TINAFEY"]


@pytest.mark.parametrize("entries", [None, []])
def test_a_file_with_no_entry_gets_an_empty_list(suggest, entries):
    assert suggest(entries) == (0, {"success": True, "suggestions": []})


@pytest.mark.parametrize("centre", [False, True], ids=["unmarked", "centre"])
def test_an_entry_theme_place_would_refuse_gets_no_place_and_changes_no_other(suggest, centre):
    _, without = suggest(["Orbital", "Moonbeam"], size=15)
    assert all(found["suggestions"] for found in without["suggestions"])
    code, answer = suggest([{"text": "Zœuvrex", "centre": centre}, "Orbital", "Moonbeam"], size=15)
    refused = {"word": "ZŒUVREX", "length": 7, "suggestions": []}
    assert (code, answer["suggestions"]) == (0, [*without["suggestions"], refused])


def test_max_suggestions_limits_the_places_of_each_word(suggest):
    _, answer = suggest(["TINAFEY", "LIZLEMON"], "--max-suggestions", "1")
    assert [len(found["suggestions"]) for found in answer["suggestions"]] == [1, 1]


def test_the_grid_is_read_as_it_is(suggest):
    rows = ["#####", "#####", "...##", "#####", "#####"]
    _, answer = suggest(["CAT", "ZEBRA"], rows=rows)
    places = {
        found["word"]: [(s["row"], s["col"], s["direction"]) for s in found["suggestions"]] for found in answer["suggestions"]
    }
    assert places == {"CAT": [(2, 0, "across")], "ZEBRA": []}


def test_the_entry_marked_centre_gets_the_centre_place_first(suggest):
    _, answer = suggest(["ENTERTAINMENT", "CONSIDERATION", {"text": "Rainbow", "centre": True}], size=15)
    first = {found["word"]: found["suggestions"][0] for found in answer["suggestions"]}["RAINBOW"]
    assert (first["row"], first["col"], first["direction"]) == (7, 4, "across")


def test_a_centre_mark_on_an_entry_set_aside_says_nothing(suggest):
    plain = suggest(["ENTERTAINMENT", "CONSIDERATION"], size=15)
    assert suggest(["ENTERTAINMENT", "CONSIDERATION", {"text": "Rainbow", "centre": True, "aside": True}], size=15) == plain


def three_letter_entries(count):
    """``count`` different entries, in alphabetical order."""
    return ["".join(letters) for letters in itertools.islice(itertools.product(string.ascii_uppercase, repeat=3), count)]


def test_a_set_of_more_than_fifty_entries_lists_every_one(suggest):
    entries = three_letter_entries(51)
    code, answer = suggest(entries, "--max-suggestions", "1", size=7)
    assert (code, answer["success"]) == (0, True)
    assert sorted(words(answer)) == entries


def test_a_set_longer_than_pythons_recursion_limit_lists_every_one(suggest):
    # The default limit is 1000, and a search that recursed once per word failed on such a set.
    entries = three_letter_entries(1001)
    # One place for a three-letter entry, which keeps a set this long quick.
    rows = ["#####", "#####", "...##", "#####", "#####"]
    code, answer = suggest(entries, "--max-suggestions", "1", rows=rows)
    assert (code, answer["success"]) == (0, True)
    assert sorted(words(answer)) == entries


def test_a_malformed_set_and_a_malformed_grid_are_refused_with_their_code(suggest):
    code, answer = suggest([{"text": "TINAFEY", "centre": "yes"}])
    assert (code, answer["code"]) == (1, "INVALID_THEME")
    code, answer = suggest(["TINAFEY"], rows=["...", "..", "..."])
    assert (code, answer["code"]) == (1, "INVALID_GRID")
