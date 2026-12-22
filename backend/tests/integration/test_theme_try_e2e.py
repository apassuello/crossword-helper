"""
Real-subprocess seam tests for ``theme try`` and for the two looks the assistant takes through ``theme fit``:
real CLIAdapter, real command, no fake on either side.

Deliberately UNMARKED (no `slow`): it must run in the default suite.
"""

import pytest

from backend.assistant.tools import Tools
from backend.core.cli_adapter import CLIAdapter

# A 4x4 block under column 2, which is open to the top (cli/tests/unit/test_theme_try_command.py).
BLOCK = [list(row) for row in ("##.####", "##.####", "##.####", "....###", ".....##", "....###", "....###")]
BLOCK_WORDS = "ABCD EFGH IJKL MNOP AEIM BFJN CGKO DHLP XJKL YNOP AEXY".split()
# An open 3x3 in a black frame: XYZ, in no list, has two places that hold and four the proof refutes.
FRAMED = [list(row) for row in ("...##", "...##", "...##", "#####", "#####")]
LISTED = "ABC DEF GHI ADG BEH CFI ADX BEY CFZ XST YUV ZWA SBB BUB BBW TBB BVB BBA".split()


@pytest.fixture
def words(tmp_path):
    def write(listed):
        path = tmp_path / "words.txt"
        path.write_text("".join(f"{word};50\n" for word in listed))
        return str(path)

    return write


def _tools(path, grid, *texts):
    return Tools(len(grid), {"entries": [{"text": text} for text in texts]}, {path: "mine"}, grid, [path])


def test_the_adapter_runs_theme_try(words):
    places = [[4, 0, "across", "e-f gh"]]
    answer = CLIAdapter().theme_try({"size": 7, "grid": BLOCK}, [words(BLOCK_WORDS)], places)
    assert answer["success"] is True, answer
    (place,) = answer["places"]
    assert (place["word"], place["number"], place["edge_to_edge"]) == ("EFGH", 6, 0)
    assert sorted(place["black_squares"]) == [[2, 2], [4, 4]]
    assert sorted((c["col"], c["count"]) for c in place["crossings"]) == [(0, 2), (1, 1), (2, 1), (3, 1)]
    assert (answer["dead_end"], answer["before"]["dead_end"]) == (False, True)


def test_the_adapter_gets_a_refusal(words):
    places = [[3, 4, "across", "ZZZ"]]
    answer = CLIAdapter().theme_try({"size": 7, "grid": BLOCK}, [words(BLOCK_WORDS)], places)
    assert (answer["success"], answer["code"]) == (False, "PLACEMENT_CONFLICT"), answer
    assert [refused["word"] for refused in answer["refused"]] == ["ZZZ"]


def test_try_places_on_the_real_command_counts_from_one(words):
    tools = _tools(words(BLOCK_WORDS), BLOCK)
    run = tools.run("try_places", {"places": [{"word": "EFGH", "row": 5, "col": 1, "direction": "across"}]})
    assert run["failed"] is False, run
    assert run["summary"] == "Tried EFGH at 6 Across"
    (place,) = run["result"]["places"]
    assert (place["row"], place["col"]) == (5, 1)
    assert sorted(place["black_squares"]) == [[3, 3], [5, 5]]
    assert sorted((c["number"], c["row"], c["col"]) for c in place["crossings"]) == [
        (2, 4, 1),
        (3, 4, 2),
        (4, 4, 3),
        (5, 4, 4),
    ]
    assert run["result"]["before"]["dead_entry"]["row"] == 5


def test_theme_places_on_the_real_command(words):
    run = _tools(words(LISTED), FRAMED, "XYZ").run("theme_places", {})
    assert run["failed"] is False, run
    assert run["summary"] == "Looked for places: 1 theme word not on the grid"
    (word,) = run["result"]["words"]
    assert (word["text"], word["total"], word["dead_ends"], word["not_judged"]) == ("XYZ", 6, 4, 0)
    assert len(word["places"]) == 5
    assert [(p["row"], p["col"], p["direction"], p["dead_end"]) for p in word["places"][:2]] == [
        (1, 3, "down", False),
        (3, 1, "across", False),
    ]


def test_a_proposed_entry_gets_its_places_from_the_real_commands(words):
    # "Ab" is too short to count; the set's own word, proposed again, is a repeat.
    tools = _tools(words(LISTED), FRAMED, "Moon")
    tools.counts_places = True
    run = tools.run("theme_report", {"candidates": ["Ab", "XYZ", "Moon"]})
    assert run["failed"] is False, run
    assert [(e["text"], e.get("places_in_grid")) for e in run["result"]["entries"]] == [
        ("Moon", None),
        ("Ab", None),
        ("XYZ", 2),
        ("Moon", None),
    ]
