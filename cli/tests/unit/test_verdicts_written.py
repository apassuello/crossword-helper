"""
Tests for word verdicts (plan 5 of milestone 3): a "never" word that is the user's own choice, written in the grid
(point 5, statements G and H) or in the puzzle's theme set (statement F).
"""

import json

import pytest
from click.testing import CliRunner

from cli.src.cli import cli
from cli.tests.unit.test_score_rule import FIVE, answer, lists_of, write, write_grid


@pytest.fixture(autouse=True)
def own_index_dir(tmp_path, monkeypatch):
    """No test reads or writes the shared index folder."""
    monkeypatch.setenv("CROSSWORD_INDEX_DIR", str(tmp_path / "index"))


# point 5; H
def test_review_marks_each_never_entry_rejected_and_sorts_it_by_its_score(tmp_path):
    lists = [
        write(tmp_path, "mine.txt", ["ARONI;0", "OAK;0"]),
        write(tmp_path, "big.txt", ["ARONI;90", "SELES;-5", "ARONS;50", "OAK;90"]),
    ]
    rows = ["ARONI#OAK", "#########", "SELES#ZZQ", "#########", "ARONS####", *["#########"] * 4]
    grid = write_grid(tmp_path, rows, theme={"entries": [{"text": "OAK"}]})
    found = answer(["review", grid, *lists_of(*lists), "--index-dir", str(tmp_path / "index")])

    def entry(number, row, col, word, score, *, rejected, obscure, theme=False):
        return {
            "number": number,
            "direction": "across",
            "row": row,
            "col": col,
            "word": word,
            "score": score,
            "in_lists": score is not None,
            "scored_by": None if score is None else "list",
            "theme": theme,
            "obscure": obscure,
            "rejected": rejected,
        }

    assert found == {
        "success": True,
        "open": 0,
        "entries": [
            entry(4, 2, 6, "ZZQ", None, rejected=False, obscure=True),
            entry(3, 2, 0, "SELES", -5, rejected=True, obscure=True),
            entry(1, 0, 0, "ARONI", 0, rejected=True, obscure=True),
            entry(5, 4, 0, "ARONS", 50, rejected=False, obscure=False),
            entry(2, 0, 6, "OAK", 0, rejected=True, obscure=False, theme=True),
        ],
        "repeats": [],
        "obscure_crossings": [],
    }


# --- point 5: a finished "never" entry is still accepted by the checks ----------------------------------------------

# ARONI across the top, and one open entry: the three-letter Down that starts with its A.
ARONI_WRITTEN = ["ARONI", ".####", ".####", "#####", "#####"]


def checks_of_check_fill(run):
    for floor in ([], ["--min-score", "50"]):
        found = run("check-fill", *floor)
        assert (found["refuted"], found["entry"]) == (False, None)
        assert [(c["row"], c["col"], c["direction"], c["count"]) for c in found["counts"]] == [(0, 0, "down", 1)]


def checks_of_grid_report(run):
    found = run("grid-report")
    assert found["refuted"] is False
    across, down = sorted(found["entries"], key=lambda e: e["direction"])
    assert (across["pattern"], across["in_lists"]) == ("ARONI", True)
    assert (down["fits"], down["left"]) == (1, 1)


def checks_of_rank_words(run):
    found = run("rank-words", "--row", "0", "--col", "0", "--direction", "down")
    assert found["refuted"] is False
    assert [word["word"] for word in found["words"]] == ["ACE"]


def checks_of_search_area(run):
    found = run("search-area", "--cells", "[[1, 0]]")
    assert (found["ended"], found["dead_entry"]) == ("exhausted", None)
    assert [[word["word"] for word in fill["words"]] for fill in found["fills"]] == [["ACE"]]


def checks_of_fill_area(run):
    found = run("fill-area", "--cells", "[[1, 0], [2, 0]]")
    assert found["refuted"] is False
    assert [alternative["word"] for alternative in found["alternatives"]] == ["ACE"]


# Passes before the feature is built: it holds what must stay.
@pytest.mark.parametrize(
    "checks",
    [checks_of_check_fill, checks_of_grid_report, checks_of_rank_words, checks_of_search_area, checks_of_fill_area],
    ids=lambda f: f.__name__,
)
def test_a_never_word_written_in_the_grid_is_no_dead_end(tmp_path, checks):
    lists = [write(tmp_path, "mine.txt", ["ARONI;0"]), write(tmp_path, "big.txt", ["ARONI;90", "ACE;50"])]
    grid = write_grid(tmp_path, ARONI_WRITTEN)

    def run(command, *args):
        return answer([command, grid, *lists_of(*lists), "--index-dir", str(tmp_path / "index"), *args])

    checks(run)


# G. Passes before the feature is built: it holds what must stay.
@pytest.mark.parametrize("algorithm", ["repair", "trie", "regex", "beam", "hybrid"])
def test_fill_keeps_a_never_word_written_whole_and_is_not_refused_for_it(tmp_path, algorithm):
    lists = [write(tmp_path, "mine.txt", ["ARONI;0"]), write(tmp_path, "big.txt", ["ARONI;90", "ARONS;50"])]
    grid = write_grid(tmp_path, ["ARONI", "#####", ".....", "#####", "#####"])
    for floor in ([], ["--min-score", "0"]):
        out = tmp_path / f"out{len(floor)}.json"
        args = ["fill", grid, *lists_of(*lists), "--lock-filled", "-a", algorithm, "--allow-nonstandard", *floor]
        result = CliRunner().invoke(cli, [*args, "-t", "30", "-o", str(out)])
        assert result.exit_code == 0, result.output
        rows = ["".join(row) for row in json.loads(out.read_text())["grid"]]
        assert (rows[0], rows[2]) == ("ARONI", "ARONS"), floor


# F: the theme set's word comes first with its score; a "never" word of no set is not listed beside it
def test_rank_words_still_puts_a_never_theme_word_first(tmp_path):
    lists = [
        write(tmp_path, "mine.txt", ["ARONI;0", "ARONA;0"]),
        write(tmp_path, "big.txt", ["ARONI;90", "ARONA;90", "ARONS;50"]),
    ]
    grid = write_grid(tmp_path, FIVE, theme={"entries": [{"text": "ARONI"}]})
    args = ["rank-words", grid, *lists_of(*lists), "--row", "0", "--col", "0", "--direction", "across"]
    for floor in ([], ["--min-score", "50"]):
        found = answer([*args, *floor, "--index-dir", str(tmp_path / "index")])
        assert [(w["word"], w["score"], w.get("theme", False)) for w in found["words"]] == [
            ("ARONI", 0, True),
            ("ARONS", 50, False),
        ], floor
        assert found["total"] == 2
