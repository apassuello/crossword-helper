"""``clue_checks(grid, clues)`` and the three keys ``crossword clues check`` adds.

Plan 2026-12-22-clue-checks, "What must be true", points 1 to 4.
"""

import json

import pytest
from click.testing import CliRunner
from src.core.grid import Grid

from cli.src.cli import cli

MODES = [["--json-output"], []]
MODE_IDS = ["json-output", "no-flag"]


def clue_checks(grid, clues):
    from src.core.clues import clue_checks

    return clue_checks(grid, clues)


def doc(size, runs, **extra):
    """All black but the runs {(row, col, direction): letters}; "." is an empty square."""
    grid = [["#"] * size for _ in range(size)]
    for (r, c, direction), letters in runs.items():
        for i, letter in enumerate(letters):
            grid[r + i * (direction == "down")][c + i * (direction == "across")] = letter
    return {"size": size, "grid": grid, **extra}


def grid_of(size, runs):
    return Grid.from_dict(doc(size, runs), strict_size=False)


def clue(text, answer):
    return {"text": text, "answer": answer}


# Across rows 2 and 10; the down entries' column-by-column order is not their row order.
# (8,8) is a lone square.
SCATTERED = {
    (2, 0, "across"): "...",
    (2, 8, "across"): "..",
    (10, 4, "across"): "...",
    (0, 4, "down"): "..",
    (0, 10, "down"): "..",
    (4, 7, "down"): "..",
    (5, 0, "down"): "...",
    (8, 8, "across"): ".",
}
SCATTERED_ORDER = ["2,0,across", "2,8,across", "10,4,across", "0,4,down", "0,10,down", "4,7,down", "5,0,down"]

# CAT / O#O / WEB: four entries, down they read COW and TOB.
LETTERED = {(0, 0, "across"): "CAT", (2, 0, "across"): "WEB", (0, 0, "down"): "COW", (0, 2, "down"): "TOB"}


class TestClueChecks:
    def test_every_empty_entry_is_unclued_across_then_down_by_row_then_column(self):
        assert clue_checks(grid_of(11, SCATTERED), {}) == {
            "unclued": SCATTERED_ORDER,
            "contains_answer": {},
            "not_compared": [],
        }

    def test_not_compared_is_in_the_same_order_whatever_the_order_of_the_clue_map(self):
        scrambled = ["5,0,down", "10,4,across", "0,10,down", "2,8,across", "4,7,down", "2,0,across", "0,4,down"]
        clues = {key: clue("Later", "??") for key in scrambled}

        assert clue_checks(grid_of(11, SCATTERED), clues) == {
            "unclued": [],
            "contains_answer": {},
            "not_compared": SCATTERED_ORDER,
        }

    def test_an_entry_with_a_clue_is_not_unclued(self):
        clues = {"10,4,across": clue("Later", "???"), "0,10,down": clue("Later", "??")}

        assert clue_checks(grid_of(11, SCATTERED), clues)["unclued"] == [
            "2,0,across",
            "2,8,across",
            "0,4,down",
            "4,7,down",
            "5,0,down",
        ]

    def test_only_flagged_clues_are_listed_each_with_its_names(self):
        clues = {
            "0,0,across": clue("A cat, not a Cat", "CAT"),
            "2,0,across": clue("Spider home", "WEB"),
            "0,0,down": clue("Cows, singly", "COW"),
            "0,2,down": clue("Tobacco", "TOB"),
        }

        assert clue_checks(grid_of(3, LETTERED), clues) == {
            "unclued": [],
            "contains_answer": {"0,0,across": ["cat", "Cat"], "0,0,down": ["Cows"]},
            "not_compared": [],
        }

    def test_a_clue_written_for_other_letters_is_compared_with_the_letters_there_now(self):
        grid = grid_of(3, {(0, 0, "across"): "DOG", (2, 0, "across"): "CAT"})
        clues = {
            "0,0,across": clue("A cat", "CAT"),
            "2,0,across": clue("A cat or a dog", "DOG"),
        }

        assert clue_checks(grid, clues) == {
            "unclued": [],
            "contains_answer": {"2,0,across": ["cat"]},
            "not_compared": [],
        }

    def test_a_clue_written_on_empty_squares_is_compared_once_they_are_filled(self):
        clues = {"0,0,across": clue("A cat", "C??")}

        assert clue_checks(grid_of(3, {(0, 0, "across"): "CAT"}), clues)["contains_answer"] == {"0,0,across": ["cat"]}

    def test_an_entry_with_an_empty_square_is_not_compared(self):
        grid = grid_of(3, {(0, 0, "across"): "CA.", (2, 0, "across"): "..."})
        clues = {"0,0,across": clue("A cat, ca", "CAT"), "2,0,across": clue("A dog", "DOG")}

        assert clue_checks(grid, clues) == {
            "unclued": [],
            "contains_answer": {},
            "not_compared": ["0,0,across", "2,0,across"],
        }

    def test_a_clue_whose_entry_is_gone_is_in_no_list(self):
        grid = grid_of(3, {(0, 0, "across"): "CAT"})
        clues = {"0,1,across": clue("At", "AT"), "1,0,across": clue("Gone", "???")}

        assert clue_checks(grid, clues) == {
            "unclued": ["0,0,across"],
            "contains_answer": {},
            "not_compared": [],
        }


def run_check(tmp_path, document, mode):
    path = tmp_path / "grid.json"
    path.write_text(json.dumps(document))
    result = CliRunner().invoke(cli, ["clues", "check", str(path), "--allow-nonstandard", *mode])
    return result.exit_code, json.loads(result.stdout)


# CAT / .#. / ... : 0,0 across and down, 2,0 across, 0,2 down.
SMALL = [["C", "A", "T"], [".", "#", "."], [".", ".", "."]]
SMALL_ENTRIES = ["0,0,across", "2,0,across", "0,0,down", "0,2,down"]


@pytest.mark.parametrize("mode", MODES, ids=MODE_IDS)
class TestCommand:
    def test_the_three_keys_come_beside_the_statuses(self, tmp_path, mode):
        clues = {
            "0,0,across": clue("A cat", "COW"),
            "0,0,down": clue("Sea", "C??"),
            "0,1,down": clue("Axe", "AXE"),
        }

        assert run_check(tmp_path, {"size": 3, "grid": SMALL, "clues": clues}, mode) == (
            0,
            {
                "success": True,
                "statuses": {"0,0,across": "stale", "0,0,down": "ok", "0,1,down": "orphaned"},
                "unclued": ["2,0,across", "0,2,down"],
                "contains_answer": {"0,0,across": ["cat"]},
                "not_compared": ["0,0,down"],
            },
        )

    @pytest.mark.parametrize("extra", [{}, {"clues": {}}], ids=["no-clues-key", "empty-clues"])
    def test_without_clues_every_entry_is_unclued(self, tmp_path, mode, extra):
        assert run_check(tmp_path, {"size": 3, "grid": SMALL, **extra}, mode) == (
            0,
            {
                "success": True,
                "statuses": {},
                "unclued": SMALL_ENTRIES,
                "contains_answer": {},
                "not_compared": [],
            },
        )

    def test_a_refusal_has_none_of_the_new_keys(self, tmp_path, mode):
        _, accepted = run_check(tmp_path, {"size": 3, "grid": SMALL, "clues": {}}, mode)
        assert {"unclued", "contains_answer", "not_compared"} <= set(accepted)

        code, refused = run_check(tmp_path, {"size": 3, "grid": SMALL, "clues": {"0,0,across": "Cat"}}, mode)

        assert code == 1
        assert set(refused) == {"success", "code", "error"}

    def test_the_title_is_not_compared_and_a_revealer_is_an_entry_like_any_other(self, tmp_path, mode):
        theme = {"title": "Cat cow show", "entries": [{"text": "CAT", "revealer": True}]}
        bare = {"size": 3, "grid": SMALL, "theme": theme}
        clued = {**bare, "clues": {"0,0,across": clue("A cat", "CAT")}}

        _, without = run_check(tmp_path, bare, mode)
        _, with_clue = run_check(tmp_path, clued, mode)

        assert (without["unclued"], without["contains_answer"]) == (SMALL_ENTRIES, {})
        assert with_clue["unclued"] == SMALL_ENTRIES[1:]
        assert with_clue["contains_answer"] == {"0,0,across": ["cat"]}
