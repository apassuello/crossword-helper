"""
Tests for ``crossword review``: the finished entries of a grid, worst first, and the words it repeats.

Every test drives the command through ``CliRunner`` on files it writes in ``tmp_path``. ``ROWS`` is a 7x7 grid
of eight three-letter Across entries: the black rows between them leave every Down run one square long, so
no Down entry exists. Its entries hold, by construction, each case the answer tells apart: a repeat (SEA,
1 and 5 Across), a word in no list (ZZQ), an open entry (6 Across), a theme entry (OAK), a tie (EAR and PEA,
both 40, and the two SEAs) and a score order that is not reading order (TAR, 10, is last to read).
"""

import json

from click.testing import CliRunner

from cli.src.cli import cli
from cli.tests.unit.test_check_fill_command import write_list

ROWS = [
    "SEA#EAR",
    "#######",
    "ZZQ#PEA",
    "#######",
    "SEA#...",
    "#######",
    "OAK#TAR",
]
WORDS = [("SEA", 35), ("EAR", 40), ("PEA", 40), ("TAR", 10), ("TEA", 60)]
OAK = {"entries": [{"text": "oak"}]}


def square(*rows):
    """``rows`` with black rows under them, to a square grid as wide as they are."""
    return [*rows, *["#" * len(rows[0])] * (len(rows[0]) - len(rows))]


def review(tmp_path, rows=ROWS, words=WORDS, lists=None, exit_code=0, **document):
    path = tmp_path / "grid.json"
    path.write_text(json.dumps({"size": len(rows), "grid": [list(row) for row in rows], **document}))
    if lists is None:
        lists = [write_list(tmp_path, "list.txt", words)]
    args = ["review", str(path)]
    for name in lists:
        args += ["-w", name]
    args += ["--index-dir", str(tmp_path / "index")]
    result = CliRunner().invoke(cli, args)
    assert result.exit_code == exit_code, result.output
    return json.loads(result.stdout)


def entry(number, row, col, word, score, theme=False):
    return {
        "number": number,
        "direction": "across",
        "row": row,
        "col": col,
        "word": word,
        "score": score,
        "in_lists": score is not None,
        "theme": theme,
        # every list here is written WORD;SCORE (plan 1, point 8)
        "scored_by": None if score is None else "list",
        # plan 5, point 5: "never" is a score of 0 or less; a word in no list is not
        "rejected": score is not None and score <= 0,
    }


class TestTheReview:
    def test_the_whole_answer(self, tmp_path):
        assert review(tmp_path, theme=OAK) == {
            "success": True,
            "open": 1,
            "entries": [
                {**entry(3, 2, 0, "ZZQ", None), "obscure": True},
                {**entry(8, 6, 4, "TAR", 10), "obscure": True},
                {**entry(1, 0, 0, "SEA", 35), "obscure": True},
                {**entry(5, 4, 0, "SEA", 35), "obscure": True},
                {**entry(2, 0, 4, "EAR", 40), "obscure": False},
                {**entry(4, 2, 4, "PEA", 40), "obscure": False},
                {**entry(7, 6, 0, "OAK", None, theme=True), "obscure": False},
            ],
            # the black rows leave no Down entry, so nothing crosses
            "obscure_crossings": [],
            "repeats": [
                {
                    "word": "SEA",
                    "entries": [
                        {"number": 1, "direction": "across", "row": 0, "col": 0},
                        {"number": 5, "direction": "across", "row": 4, "col": 0},
                    ],
                }
            ],
        }

    def test_without_a_theme_set_no_entry_is_a_theme_entry(self, tmp_path):
        found = review(tmp_path)
        assert [e["word"] for e in found["entries"]] == ["ZZQ", "OAK", "TAR", "SEA", "SEA", "EAR", "PEA"]
        assert not any(e["theme"] for e in found["entries"])

    def test_a_theme_entry_in_a_list_still_comes_last(self, tmp_path):
        found = review(tmp_path, theme={"entries": [{"text": "TAR"}]})
        assert [e["word"] for e in found["entries"]] == ["ZZQ", "OAK", "SEA", "SEA", "EAR", "PEA", "TAR"]
        assert found["entries"][-1]["theme"] is True and found["entries"][-1]["score"] == 10

    def test_a_theme_entry_set_aside_is_not_one(self, tmp_path):
        found = review(tmp_path, theme={"entries": [{"text": "OAK", "aside": True}]})
        assert not any(e["theme"] for e in found["entries"])

    def test_the_first_list_given_holding_a_word_gives_its_score(self, tmp_path):
        first = write_list(tmp_path, "first.txt", [("SEA", 20)])
        second = write_list(tmp_path, "second.txt", WORDS)
        found = review(tmp_path, lists=[first, second])
        assert [e["score"] for e in found["entries"] if e["word"] == "SEA"] == [20, 20]

    def test_a_word_of_any_score_has_its_score(self, tmp_path):
        found = review(tmp_path, words=[("SEA", 0), *WORDS[1:]])
        assert [e["score"] for e in found["entries"] if e["word"] == "SEA"] == [0, 0]
        assert [e["word"] for e in found["entries"]][:4] == ["ZZQ", "OAK", "SEA", "SEA"]

    def test_a_word_of_negative_score_is_in_the_list_with_that_score(self, tmp_path):
        found = review(tmp_path, words=[("SEA", -5), *WORDS[1:]])
        sea = [e for e in found["entries"] if e["word"] == "SEA"]
        assert [(e["score"], e["in_lists"]) for e in sea] == [(-5, True), (-5, True)]

    def test_an_empty_grid_has_only_open_entries(self, tmp_path):
        rows = square("...#...", "#######", "...#...")
        expected = {"success": True, "open": 4, "entries": [], "repeats": [], "obscure_crossings": []}
        assert review(tmp_path, rows=rows) == expected

    def test_a_word_in_three_entries_is_one_repeat_listing_all_three(self, tmp_path):
        rows = square("SEA#SEA", "#######", "SEA#...")
        assert review(tmp_path, rows=rows)["repeats"] == [
            {
                "word": "SEA",
                "entries": [
                    {"number": 1, "direction": "across", "row": 0, "col": 0},
                    {"number": 2, "direction": "across", "row": 0, "col": 4},
                    {"number": 3, "direction": "across", "row": 2, "col": 0},
                ],
            }
        ]

    def test_repeats_come_in_the_reading_order_of_their_first_entry(self, tmp_path):
        rows = square("TAR#SEA", "#######", "SEA#TAR")
        assert [r["word"] for r in review(tmp_path, rows=rows)["repeats"]] == ["TAR", "SEA"]

    def test_an_across_and_a_down_entry_repeating_a_word(self, tmp_path):
        rows = ["SEA", "E##", "A##"]
        found = review(tmp_path, rows=rows)
        assert found["repeats"] == [
            {
                "word": "SEA",
                "entries": [
                    {"number": 1, "direction": "across", "row": 0, "col": 0},
                    {"number": 1, "direction": "down", "row": 0, "col": 0},
                ],
            }
        ]


class TestRefusals:
    def test_no_list(self, tmp_path):
        found = review(tmp_path, lists=[], exit_code=1)
        assert found["success"] is False and found["code"] == "NO_WORDLIST"

    def test_a_list_that_cannot_be_read(self, tmp_path):
        found = review(tmp_path, lists=[str(tmp_path / "missing.txt")], exit_code=1)
        assert found["success"] is False and found["code"] == "INVALID_WORDLIST"

    def test_a_theme_that_cannot_be_read(self, tmp_path):
        found = review(tmp_path, theme={"entries": "SEA"}, exit_code=1)
        assert found["success"] is False and found["code"] == "INVALID_THEME"

    def test_a_grid_that_cannot_be_read(self, tmp_path):
        path = tmp_path / "grid.json"
        path.write_text(json.dumps({"size": 3}))
        result = CliRunner().invoke(cli, ["review", str(path), "-w", write_list(tmp_path, "list.txt", WORDS)])
        assert result.exit_code == 1, result.output
        assert json.loads(result.stdout)["code"] == "INVALID_GRID"
