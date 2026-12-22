"""
Tests for plan 6 of milestone 3, "the review says when two obscure entries cross". The point numbers below are
that plan's, under "What must be true".

``crossword review`` marks each finished entry ``"obscure"`` and adds ``"obscure_crossings"``, one object for each
square where an obscure Across entry and an obscure Down entry cross. Every test drives the command through
``CliRunner`` on files it writes in ``tmp_path``. Every square of a test grid that no word is written on is black,
so the words named are the grid's only entries; each test asserts that before it asks about obscurity.

By its letters ESNE and ANOA score 38 and EEL scores 1: all under the default line of 40.
"""

import json

import pytest
from click.testing import CliRunner

from cli.src.cli import cli

LISTED = ["ESNE;35", "ANOA;30", "AREA;90"]


def grid_rows(size, across=(), down=()):
    """A grid of black squares with each ``(row, col, word)`` written on it; ``.`` in a word is an empty square."""
    rows = [["#"] * size for _ in range(size)]
    for words, step_row, step_col in ((across, 0, 1), (down, 1, 0)):
        for row, col, word in words:
            for i, letter in enumerate(word):
                r, c = row + step_row * i, col + step_col * i
                # a square two words share holds the letter of both, unless one of them leaves it empty
                assert rows[r][c] in ("#", letter), f"fixture: {word} disagrees with the grid at {(r, c)}"
                rows[r][c] = letter
    return ["".join(row) for row in rows]


# ESNE (2 Across) and ANOA (1 Down) share the N at row 2, column 4, which is the first square of neither.
ESNE_ANOA = grid_rows(7, across=[(2, 2, "ESNE")], down=[(1, 4, "ANOA")])


def review(tmp_path, rows, lines, *options, **document):
    grid = tmp_path / "grid.json"
    grid.write_text(json.dumps({"size": len(rows), "grid": [list(row) for row in rows], **document}))
    words = tmp_path / "list.txt"
    words.write_text("".join(f"{line}\n" for line in lines))
    args = ["review", str(grid), "-w", str(words), "--index-dir", str(tmp_path / "index"), *options]
    result = CliRunner().invoke(cli, args)
    assert result.exit_code == 0, result.output
    return json.loads(result.stdout)


def by_word(found, *words):
    """The entries of the answer by their word; ``words`` must be exactly the finished entries."""
    assert sorted(entry["word"] for entry in found["entries"]) == sorted(words)
    return {entry["word"]: entry for entry in found["entries"]}


def crossing(row, col, letter, across, down):
    assert (across["direction"], down["direction"]) == ("across", "down")
    return {"row": row, "col": col, "letter": letter, "across": across, "down": down}


def flags(entries):
    return {word: entry["obscure"] for word, entry in entries.items()}


# points 4 and 5
def test_two_obscure_entries_that_cross_give_one_crossing_at_the_shared_square(tmp_path):
    assert ESNE_ANOA[2][4] == "N"
    found = review(tmp_path, ESNE_ANOA, LISTED)
    entries = by_word(found, "ESNE", "ANOA")
    assert (entries["ESNE"]["number"], entries["ANOA"]["number"]) == (2, 1)
    assert flags(entries) == {"ESNE": True, "ANOA": True}
    assert found["obscure_crossings"] == [crossing(2, 4, "N", entries["ESNE"], entries["ANOA"])]


# point 5: only one of the two is obscure, whichever way it runs
@pytest.mark.parametrize(
    "rows",
    [
        grid_rows(7, across=[(2, 2, "ESNE")], down=[(0, 5, "AREA")]),
        grid_rows(7, across=[(4, 2, "AREA")], down=[(1, 4, "ESNE")]),
    ],
    ids=["obscure_across", "obscure_down"],
)
def test_one_obscure_entry_crossing_one_that_is_not_gives_no_crossing(tmp_path, rows):
    found = review(tmp_path, rows, LISTED)
    assert flags(by_word(found, "ESNE", "AREA")) == {"ESNE": True, "AREA": False}
    assert found["obscure_crossings"] == []


# points 2 and 6: a score by letters only is never obscure, whatever its score and wherever the line is
@pytest.mark.parametrize("options", [(), ("--obscure-under", "1000")], ids=["default_line", "line_1000"])
def test_words_of_a_list_of_plain_lines_are_not_obscure_and_give_no_crossing(tmp_path, options):
    found = review(tmp_path, ESNE_ANOA, ["ESNE", "ANOA"], *options)
    entries = by_word(found, "ESNE", "ANOA")
    assert {word: (e["score"], e["scored_by"]) for word, e in entries.items()} == {
        "ESNE": (38, "letters"),
        "ANOA": (38, "letters"),
    }
    assert flags(entries) == {"ESNE": False, "ANOA": False}
    assert found["obscure_crossings"] == []


# points 1 and 7
def test_two_entries_no_list_holds_are_obscure_and_cross(tmp_path):
    found = review(tmp_path, ESNE_ANOA, ["AREA;90"])
    entries = by_word(found, "ESNE", "ANOA")
    assert [e["in_lists"] for e in entries.values()] == [False, False]
    assert flags(entries) == {"ESNE": True, "ANOA": True}
    assert found["obscure_crossings"] == [crossing(2, 4, "N", entries["ESNE"], entries["ANOA"])]


# points 2 and 7: a theme word no list holds
@pytest.mark.parametrize("theme_word, other", [("ESNE", "ANOA"), ("ANOA", "ESNE")])
def test_a_theme_word_no_list_holds_is_not_obscure_and_ends_the_crossing(tmp_path, theme_word, other):
    found = review(tmp_path, ESNE_ANOA, ["AREA;90"], theme={"entries": [{"text": theme_word}]})
    entries = by_word(found, "ESNE", "ANOA")
    assert (entries[theme_word]["theme"], entries[theme_word]["in_lists"]) == (True, False)
    assert flags(entries) == {theme_word: False, other: True}
    assert found["obscure_crossings"] == []


# point 2: a theme word is never obscure, a list's own score under the line included
def test_a_theme_word_with_a_lists_own_score_under_40_is_not_obscure(tmp_path):
    found = review(tmp_path, ESNE_ANOA, LISTED, theme={"entries": [{"text": "ESNE"}]})
    entries = by_word(found, "ESNE", "ANOA")
    assert (entries["ESNE"]["theme"], entries["ESNE"]["score"], entries["ESNE"]["scored_by"]) == (True, 35, "list")
    assert flags(entries) == {"ESNE": False, "ANOA": True}
    assert found["obscure_crossings"] == []


# point 1, with N absent: 40, and "under N" leaves 40 itself out
@pytest.mark.parametrize("score, obscure", [(0, True), (39, True), (40, False), (90, False)])
def test_without_the_option_a_lists_own_score_is_obscure_under_40(tmp_path, score, obscure):
    found = review(tmp_path, ESNE_ANOA, [f"ESNE;{score}", "ANOA;30"])
    entries = by_word(found, "ESNE", "ANOA")
    assert (entries["ESNE"]["score"], entries["ESNE"]["scored_by"]) == (score, "list")
    assert flags(entries) == {"ESNE": obscure, "ANOA": True}
    expected = [crossing(2, 4, "N", entries["ESNE"], entries["ANOA"])] if obscure else []
    assert found["obscure_crossings"] == expected


# point 8
@pytest.mark.parametrize("line, obscure", [("50", False), ("51", True)])
def test_obscure_under_moves_the_line(tmp_path, line, obscure):
    rows = grid_rows(7, across=[(2, 2, "ESNE")], down=[(0, 5, "ALEE")])
    assert rows[2][5] == "E"
    found = review(tmp_path, rows, [*LISTED, "ALEE;50"], "--obscure-under", line)
    entries = by_word(found, "ESNE", "ALEE")
    assert flags(entries) == {"ESNE": True, "ALEE": obscure}
    expected = [crossing(2, 5, "E", entries["ESNE"], entries["ALEE"])] if obscure else []
    assert found["obscure_crossings"] == expected


# point 9: the unfinished entry has the shared letter, and no list holds what it would become
@pytest.mark.parametrize(
    "across, down, finished",
    [("ESNE", "AN.A", "ESNE"), ("ESN.", "ANOA", "ANOA")],
    ids=["down_unfinished", "across_unfinished"],
)
def test_an_unfinished_entry_takes_part_in_no_crossing(tmp_path, across, down, finished):
    rows = grid_rows(7, across=[(2, 2, across)], down=[(1, 4, down)])
    assert rows[2][4] == "N"
    found = review(tmp_path, rows, ["AREA;90"])
    assert found["open"] == 1
    assert flags(by_word(found, finished)) == {finished: True}
    assert found["obscure_crossings"] == []


# point 4: reading order of the squares, row first, then column
def test_crossings_come_in_the_reading_order_of_their_squares(tmp_path):
    # The crossing lowest in the grid belongs to the Down entry that starts first (PIGEONS), is in the leftmost
    # column, and has the worst-scored Across entry: neither column, Down entry nor list order is reading order.
    rows = grid_rows(9, across=[(1, 5, "ESNE"), (6, 0, "SEA")], down=[(0, 0, "PIGEONS"), (0, 5, "TEA"), (0, 8, "PEA")])
    found = review(tmp_path, rows, ["SEA;5", "PIGEONS;10", "PEA;20", "ESNE;25", "TEA;30"])
    entries = by_word(found, "ESNE", "SEA", "PIGEONS", "TEA", "PEA")
    assert all(flags(entries).values())
    assert found["obscure_crossings"] == [
        crossing(1, 5, "E", entries["ESNE"], entries["TEA"]),
        crossing(1, 8, "E", entries["ESNE"], entries["PEA"]),
        crossing(6, 0, "S", entries["SEA"], entries["PIGEONS"]),
    ]


# point 4: one object for each square, so a Down entry that two obscure Across entries cross has two
def test_a_down_entry_crossed_by_two_obscure_across_entries_gives_both_crossings(tmp_path):
    rows = grid_rows(5, across=[(0, 0, "CAT"), (2, 1, "RUG")], down=[(0, 1, "AAR")])
    found = review(tmp_path, rows, ["CAT;10", "RUG;10", "AAR;10"])
    entries = by_word(found, "CAT", "RUG", "AAR")
    assert flags(entries) == {"CAT": True, "RUG": True, "AAR": True}
    assert found["obscure_crossings"] == [
        crossing(0, 1, "A", entries["CAT"], entries["AAR"]),
        crossing(2, 1, "R", entries["RUG"], entries["AAR"]),
    ]


# Across entries only, each case of the rule once: ZZQ in no list, EEL scored by its letters, ESNE with a list's
# own 35, ATE with a list's own 90, and OAK, a theme word no list holds.
EVERY_CASE = grid_rows(7, across=[(0, 0, "EEL"), (0, 4, "ZZQ"), (2, 0, "ESNE"), (4, 0, "OAK"), (6, 0, "ATE")])
EVERY_CASE_LINES = ["EEL", "ESNE;35", "ATE;90"]
OAK = {"entries": [{"text": "OAK"}]}


# point 3
def test_every_entry_says_whether_it_is_obscure(tmp_path):
    found = review(tmp_path, EVERY_CASE, EVERY_CASE_LINES, theme=OAK)
    entries = by_word(found, "EEL", "ZZQ", "ESNE", "OAK", "ATE")
    assert all(type(entry["obscure"]) is bool for entry in entries.values())
    assert flags(entries) == {"ZZQ": True, "EEL": False, "ESNE": True, "ATE": False, "OAK": False}
    assert found["obscure_crossings"] == []


# The plan's default "the Review list's order does not change". A guard: it passes before the feature is built.
# EEL (not obscure) stays ahead of ESNE (obscure), and ZZQ first.
def test_the_order_of_entries_does_not_follow_obscurity(tmp_path):
    found = review(tmp_path, EVERY_CASE, EVERY_CASE_LINES, theme=OAK)
    assert [(e["word"], e["score"], e["scored_by"]) for e in found["entries"]] == [
        ("ZZQ", None, None),
        ("EEL", 1, "letters"),
        ("ESNE", 35, "list"),
        ("ATE", 90, "list"),
        ("OAK", None, None),
    ]
