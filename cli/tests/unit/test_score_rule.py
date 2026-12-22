"""
Tests for plan 1 of milestone 3, "which list's score a word gets": a word takes the score of the first list given
with ``-w`` that carries a score of its own for it, else the letter formula's figure.

Every test drives a real command through ``CliRunner`` on list and grid files written in ``tmp_path``.
``PLAIN`` holds words with no score, ``SCORED`` the same words with one. CAT scores 31 by its letters, so its
list score of 80 counts at a minimum of 50 where the formula's does not; STARE scores 60 by its letters, so its
list score of 20 does not count where the formula's would.
"""

import datetime
import json
import os
import pickle
import subprocess
import sys
from pathlib import Path

import pytest
from click.testing import CliRunner

from cli.src.cli import cli
from cli.src.core import fill_index
from cli.src.core.grid import Grid
from cli.src.domain.letter_bitset import LetterBitsetIndex
from cli.src.fill.state_manager import CSPState, StateManager
from cli.src.fill.word_list import WordList

REPO_ROOT = Path(__file__).resolve().parents[3]
BY_LETTERS = WordList()._score_word

PLAIN = ["CAT", "STARE"]
SCORED = ["CAT;80", "STARE;20"]

# Across entries only: the black rows leave every Down run one square long.
THREE = ["...", "###", "###"]
FIVE = [".....", "#####", "#####", "#####", "#####"]
TWO = ["...##", "#####", ".....", "#####", "#####"]


@pytest.fixture(autouse=True)
def own_index_dir(tmp_path, monkeypatch):
    """No test reads or writes the shared index folder, whichever command loads through it."""
    monkeypatch.setenv("CROSSWORD_INDEX_DIR", str(tmp_path / "index"))


def write(tmp_path, name, lines):
    path = tmp_path / name
    path.write_text("".join(f"{line}\n" for line in lines))
    return str(path)


def write_grid(tmp_path, rows, **document):
    path = tmp_path / "grid.json"
    path.write_text(json.dumps({"size": len(rows), "grid": [list(row) for row in rows], **document}))
    return str(path)


def filled(*words):
    """A square grid with ``words`` written across, one on every other row."""
    size = max(3, 2 * len(words) - 1, *(len(word) for word in words))
    rows = ["#" * size for _ in range(size)]
    for i, word in enumerate(words):
        rows[2 * i] = word.ljust(size, "#")
    return rows


def lists_of(*paths):
    return [arg for path in paths for arg in ("-w", path)]


def answer(args, exit_code=0):
    result = CliRunner().invoke(cli, args)
    assert result.exit_code == exit_code, result.output
    return json.loads(result.stdout)


def review(tmp_path, lists, *words, **document):
    grid = write_grid(tmp_path, filled(*words), **document)
    return answer(["review", grid, *lists_of(*lists), "--index-dir", str(tmp_path / "index")])


def review_scores(tmp_path, lists, *words):
    return {entry["word"]: entry["score"] for entry in review(tmp_path, lists, *words)["entries"]}


def rank(tmp_path, lists, rows=THREE, row=0, *args):
    grid = write_grid(tmp_path, rows)
    found = answer(
        ["rank-words", grid, *lists_of(*lists), "--row", str(row), "--col", "0", "--direction", "across"]
        + ["--index-dir", str(tmp_path / "index"), *args]
    )
    return {word["word"]: word["score"] for word in found["words"]}


def pattern(lists, text, *args):
    # A subprocess, as in test_pattern_command.py: the command writes its progress to stderr.
    command = [sys.executable, "-m", "cli.src.cli", "pattern", text, *lists_of(*lists), "--json-output", *args]
    result = subprocess.run(command, capture_output=True, text=True, cwd=REPO_ROOT)
    assert result.returncode == 0, result.stderr
    found = json.loads(result.stdout)
    assert found["errors"] == []
    return {result["word"]: result for result in found["results"]}


def pattern_scores(lists, text, *args):
    return {word: result["score"] for word, result in pattern(lists, text, *args).items()}


def check_fill(tmp_path, lists, rows, floor):
    grid = write_grid(tmp_path, rows)
    found = answer(["check-fill", grid, *lists_of(*lists), "--min-score", str(floor), "--index-dir", str(tmp_path / "index")])
    return found, [(count["row"], count["count"]) for count in found["counts"]]


def test_premise_the_letter_scores_differ_from_the_list_scores():
    assert {word: BY_LETTERS(word) for word in ("CAT", "DOG", "STARE")} == {"CAT": 31, "DOG": 26, "STARE": 60}


class TestAScoredListBeatsAPlainOne:
    # plan 1, point 1
    @pytest.mark.parametrize("line", ["CAT;80", "cat,80"])
    def test_review_takes_the_score_of_the_later_scored_list(self, tmp_path, line):
        lists = [write(tmp_path, "plain.txt", ["CAT"]), write(tmp_path, "scored.txt", [line])]
        assert review_scores(tmp_path, lists, "CAT") == {"CAT": 80}

    # plan 1, points 1 and 7
    def test_rank_words(self, tmp_path):
        lists = [write(tmp_path, "plain.txt", PLAIN), write(tmp_path, "scored.txt", SCORED)]
        assert rank(tmp_path, lists) == {"CAT": 80}
        assert rank(tmp_path, lists, FIVE) == {"STARE": 20}

    # plan 1, points 1 and 7
    @pytest.mark.parametrize("algorithm", ["regex", "trie"])
    def test_pattern(self, tmp_path, algorithm):
        lists = [write(tmp_path, "plain.txt", PLAIN), write(tmp_path, "scored.txt", SCORED)]
        assert pattern_scores(lists, "C?T", "-a", algorithm) == {"CAT": 80}
        assert pattern_scores(lists, "S???E", "-a", algorithm) == {"STARE": 20}

    # plan 1, point 2
    def test_in_the_other_order_it_is_the_same_score(self, tmp_path):
        lists = [write(tmp_path, "scored.txt", SCORED), write(tmp_path, "plain.txt", PLAIN)]
        assert review_scores(tmp_path, lists, "CAT", "STARE") == {"CAT": 80, "STARE": 20}
        assert rank(tmp_path, lists) == {"CAT": 80}
        assert pattern_scores(lists, "C?T") == {"CAT": 80}

    # plan 1, points 1 and 7: the review's order follows the scores the rule gives
    def test_review_sorts_by_the_score_of_the_rule(self, tmp_path):
        lists = [write(tmp_path, "plain.txt", PLAIN), write(tmp_path, "scored.txt", SCORED)]
        found = review(tmp_path, lists, "CAT", "STARE")
        assert [(e["word"], e["score"]) for e in found["entries"]] == [("STARE", 20), ("CAT", 80)]


class TestTheFirstListThatScoresTheWordDecides:
    # plan 1, point 3
    @pytest.mark.parametrize("first, second", [(80, 20), (20, 80)])
    def test_of_two_scored_lists_the_first(self, tmp_path, first, second):
        lists = [write(tmp_path, "one.txt", [f"CAT;{first}"]), write(tmp_path, "two.txt", [f"CAT;{second}"])]
        assert review_scores(tmp_path, lists, "CAT") == {"CAT": first}
        assert rank(tmp_path, lists) == {"CAT": first}
        assert pattern_scores(lists, "C?T") == {"CAT": first}

    # plan 1, point 3: a plain list in front is passed over
    @pytest.mark.parametrize("first, second", [(80, 20), (20, 80)])
    def test_behind_a_plain_list_the_first_scored_one(self, tmp_path, first, second):
        lists = [
            write(tmp_path, "plain.txt", ["CAT"]),
            write(tmp_path, "one.txt", [f"CAT;{first}"]),
            write(tmp_path, "two.txt", [f"CAT;{second}"]),
        ]
        assert review_scores(tmp_path, lists, "CAT") == {"CAT": first}
        assert rank(tmp_path, lists) == {"CAT": first}
        assert pattern_scores(lists, "C?T") == {"CAT": first}


class TestAScoreOfItsOwnIsJudgedWordByWord:
    # plan 1, point 5
    def test_a_word_without_one_takes_a_later_lists(self, tmp_path):
        lists = [write(tmp_path, "mixed.txt", ["CAT;80", "DOG"]), write(tmp_path, "later.txt", ["DOG;35", "CAT;20"])]
        assert review_scores(tmp_path, lists, "CAT", "DOG") == {"CAT": 80, "DOG": 35}
        assert rank(tmp_path, lists) == {"CAT": 80, "DOG": 35}
        assert pattern_scores(lists, "???") == {"CAT": 80, "DOG": 35}

    # plan 1, point 5, through --min-score: DOG is 26 by its letters and 35 in the later list
    def test_the_later_lists_score_is_the_one_counted(self, tmp_path):
        lists = [write(tmp_path, "mixed.txt", ["CAT;80", "DOG"]), write(tmp_path, "later.txt", ["DOG;35"])]
        found, counts = check_fill(tmp_path, lists, THREE, 30)
        assert (found["refuted"], counts) == (False, [(0, 2)])


def plain_and_scored_zero(tmp_path):
    return [write(tmp_path, "plain.txt", ["CAT", "EEL"]), write(tmp_path, "scored.txt", ["CAT;0", "OWL;20"])]


class TestTheWordsInPlay:
    # plan 1, point 6, and plan 5, point 4: a word any list holds is in play, unless the rule scores it 0 or less
    def test_every_word_any_list_holds_is_listed_but_one_scored_0(self, tmp_path):
        lists = plain_and_scored_zero(tmp_path)
        assert set(rank(tmp_path, lists)) == {"EEL", "OWL"}
        assert set(pattern_scores(lists, "???")) == {"EEL", "OWL"}

    # plan 1, points 4 and 6, and plan 5, point 4: only scores move, and a score of 0 is a score of the list's own
    def test_only_the_scores_move(self, tmp_path):
        lists = plain_and_scored_zero(tmp_path)
        assert rank(tmp_path, lists) == {"EEL": BY_LETTERS("EEL"), "OWL": 20}
        assert pattern_scores(lists, "???") == {"EEL": BY_LETTERS("EEL"), "OWL": 20}


class TestMinScore:
    # plan 1, points 1, 2 and 7. DOG and BREAD are words that count whichever way CAT and STARE are scored.
    @pytest.mark.parametrize("order", [("plain", "scored"), ("scored", "plain")], ids="-".join)
    def test_check_fill_counts_by_the_score_of_the_rule(self, tmp_path, order):
        paths = {
            "plain": write(tmp_path, "plain.txt", PLAIN),
            "scored": write(tmp_path, "scored.txt", SCORED + ["DOG;90", "BREAD;90"]),
        }
        found, counts = check_fill(tmp_path, [paths[name] for name in order], TWO, 50)
        # Across row 0: CAT and DOG. Across row 2: BREAD, and not STARE.
        assert (found["refuted"], counts) == (False, [(0, 2), (2, 1)])

    # plan 1, point 7
    def test_rank_words_lists_by_the_score_of_the_rule(self, tmp_path):
        lists = [
            write(tmp_path, "plain.txt", PLAIN),
            write(tmp_path, "scored.txt", SCORED + ["BREAD;90"]),
        ]
        assert rank(tmp_path, lists, TWO, 0, "--min-score", "50") == {"CAT": 80}
        assert rank(tmp_path, lists, TWO, 2, "--min-score", "50") == {"BREAD": 90}

    # plan 1, point 7
    def test_search_area(self, tmp_path):
        lists = [write(tmp_path, "plain.txt", PLAIN), write(tmp_path, "scored.txt", SCORED + ["BREAD;90"])]
        found = answer(
            ["search-area", write_grid(tmp_path, TWO), *lists_of(*lists), "--cells", "[[0, 0], [2, 0]]"]
            + ["--min-score", "50", "--index-dir", str(tmp_path / "index")]
        )
        assert [[(w["word"], w["score"]) for w in fill["words"]] for fill in found["fills"]] == [[("CAT", 80), ("BREAD", 90)]]
        assert found["ended"] == "exhausted"

    # plan 1, point 7
    def test_fill_area(self, tmp_path):
        lists = [write(tmp_path, "plain.txt", PLAIN), write(tmp_path, "scored.txt", SCORED + ["BREAD;90"])]
        cells = [[0, col] for col in range(3)] + [[2, col] for col in range(5)]
        found = answer(
            ["fill-area", write_grid(tmp_path, TWO), *lists_of(*lists), "--cells", json.dumps(cells)]
            + ["--min-score", "50", "--index-dir", str(tmp_path / "index")]
        )
        assert found["refuted"] is False
        assert [(a["word"], "".join(c["letter"] for c in a["letters"])) for a in found["alternatives"]] == [
            ("BREAD", "CATBREAD")
        ]

    # plan 1, point 7: a word scored 80 counts
    def test_theme_fit_counts_a_word_the_rule_scores_80(self, tmp_path):
        lists = [write(tmp_path, "plain.txt", ["CAT"]), write(tmp_path, "scored.txt", ["CAT;80", "BREAD;90"])]
        grid = write_grid(tmp_path, TWO, theme={"entries": [{"text": "VIXEN"}]})
        found = answer(["theme", "fit", grid, *lists_of(*lists), "--min-score", "50", "--index-dir", str(tmp_path / "index")])
        assert found["refuted"] is False
        assert [(p["row"], p["dead_end"]) for p in found["entries"][0]["places"]] == [(2, False)]

    # plan 1, point 7: a word scored 20 does not
    def test_theme_fit_does_not_count_a_word_the_rule_scores_20(self, tmp_path):
        lists = [write(tmp_path, "plain.txt", ["STARE"]), write(tmp_path, "scored.txt", ["STARE;20", "DOG;90"])]
        grid = write_grid(tmp_path, TWO, theme={"entries": [{"text": "OWL"}]})
        found = answer(["theme", "fit", grid, *lists_of(*lists), "--min-score", "50", "--index-dir", str(tmp_path / "index")])
        assert found["refuted"] is True
        assert found["dead_entry"]["row"] == 2
        assert [(p["row"], p["dead_end"], p["dead_end_any"]) for p in found["entries"][0]["places"]] == [(0, True, False)]


# One word each: a list score of 80 puts CAT in, one of 20 keeps STARE out.
FILLS = [
    pytest.param(THREE, ["CAT"], ["CAT;80"], "CAT", id="scored-80-is-used"),
    pytest.param(FIVE, ["STARE"], ["STARE;20"], ".....", id="scored-20-is-not"),
]


def paused_state(tmp_path, rows):
    """A saved state of an unfilled grid, as a paused repair fill leaves one (no domains)."""
    grid = Grid.from_dict({"size": len(rows), "grid": [list(row) for row in rows]}, strict_size=False)
    state = CSPState(
        grid_dict=grid.to_dict(),
        domains={},
        constraints={},
        used_words=[],
        slot_id_map={},
        slot_list=[],
        slots_sorted=[],
        current_slot_index=0,
        iteration_count=0,
        locked_slots=[],
        timestamp=datetime.datetime.now().isoformat(),
    )
    manager = StateManager(storage_dir=tmp_path / "paused")
    return str(manager.save_csp_state(task_id="score-rule", csp_state=state, metadata={"algorithm": "repair"}))


def first_row_after(tmp_path, args, lists):
    out = tmp_path / "out.json"
    result = CliRunner().invoke(cli, [*args, *lists_of(*lists), "--min-score", "50", "-t", "20", "-o", str(out)])
    assert result.exit_code == 0, result.output
    return "".join(json.loads(out.read_text())["grid"][0])


class TestFill:
    # plan 1, point 7
    @pytest.mark.parametrize("rows, plain, scored, row_0", FILLS)
    def test_fill(self, tmp_path, rows, plain, scored, row_0):
        lists = [write(tmp_path, "plain.txt", plain), write(tmp_path, "scored.txt", scored)]
        args = ["fill", write_grid(tmp_path, rows), "--allow-nonstandard", "-a", "trie"]
        assert first_row_after(tmp_path, args, lists) == row_0

    # plan 1, point 7
    @pytest.mark.parametrize("command", ["fill --resume", "resume"])
    @pytest.mark.parametrize("rows, plain, scored, row_0", FILLS)
    def test_resumed(self, tmp_path, command, rows, plain, scored, row_0):
        lists = [write(tmp_path, "plain.txt", plain), write(tmp_path, "scored.txt", scored)]
        state = paused_state(tmp_path, rows)
        args = ["fill", "--resume", state, "--allow-nonstandard"] if command == "fill --resume" else ["resume", state]
        args += ["--state-dir", str(tmp_path / "state"), "--pause-flag-dir", str(tmp_path / "flags")]
        assert first_row_after(tmp_path, args, lists) == row_0


class TestThemeFindIsNotOneOfThem:
    # plan 1, point 7: it reports each list's own score under that list's label, and stays as it is
    @pytest.mark.parametrize("scored_first, score", [(False, None), (True, 80)])
    def test_it_reports_the_score_of_the_list_it_names(self, tmp_path, scored_first, score):
        paths = [write(tmp_path, "plain.txt", ["CATTLE"]), write(tmp_path, "scored.txt", ["CATTLE;80"])]
        if scored_first:
            paths.reverse()
        found = answer(["theme", "find", "cat", *lists_of(*paths)])
        assert [(r["normalized"], r["score"], r["list"]) for r in found["results"]] == [("CATTLE", score, paths[0])]


class TestScoredBy:
    # plan 1, points 4 and 8
    def test_a_lists_own_score_the_letters_and_no_list(self, tmp_path):
        lists = [
            write(tmp_path, "plain.txt", ["CAT", "EEL", "OWL"]),
            write(tmp_path, "scored.txt", ["CAT;80", "OWL;0", "STARE;60"]),
        ]
        found = review(tmp_path, lists, "CAT", "EEL", "OWL", "STARE", "ZZQ")
        assert all("scored_by" in entry for entry in found["entries"]), "an entry has no 'scored_by' key"
        keys = {"number", "direction", "row", "col", "word", "score", "in_lists", "theme", "scored_by", "obscure", "rejected"}
        assert all(set(entry) == keys for entry in found["entries"])
        assert {e["word"]: (e["score"], e["scored_by"]) for e in found["entries"]} == {
            "CAT": (80, "list"),
            "EEL": (BY_LETTERS("EEL"), "letters"),
            "OWL": (0, "list"),
            # the list's score equals the letter formula's figure: it is still the list's own
            "STARE": (60, "list"),
            "ZZQ": (None, None),
        }

    # plan 1, point 8
    def test_a_theme_word_is_told_the_same_way(self, tmp_path):
        lists = [write(tmp_path, "plain.txt", ["EEL"]), write(tmp_path, "scored.txt", ["CAT;80"])]
        theme = {"entries": [{"text": "CAT"}, {"text": "EEL"}, {"text": "OWL"}]}
        found = review(tmp_path, lists, "CAT", "EEL", "OWL", theme=theme)
        assert {e["word"]: (e["theme"], e.get("scored_by", "absent")) for e in found["entries"]} == {
            "CAT": (True, "list"),
            "EEL": (True, "letters"),
            "OWL": (True, None),
        }

    # plan 1, points 8 and 9: every review after the first reads the saved index
    def test_a_review_from_the_saved_index_tells_it_the_same_way(self, tmp_path):
        lists = [
            write(tmp_path, "plain.txt", ["CAT", "EEL", "STARE", "BREAD"]),
            write(tmp_path, "scored.txt", ["CAT;80", "STARE;20"]),
        ]
        grid = write_grid(tmp_path, filled("CAT", "EEL", "STARE", "BREAD", "ZZQ"))
        index_dir = tmp_path / "index"
        args = ["review", grid, *lists_of(*lists), "--index-dir", str(index_dir)]

        def told(found):
            return {e["word"]: (e["score"], e["scored_by"]) for e in found["entries"]}

        first = told(answer(args))
        assert first == {
            "CAT": (80, "list"),
            "EEL": (BY_LETTERS("EEL"), "letters"),
            "STARE": (20, "list"),
            "BREAD": (BY_LETTERS("BREAD"), "letters"),
            "ZZQ": (None, None),
        }
        (saved,) = index_dir.glob("*.npz")
        inode = saved.stat().st_ino

        second = CliRunner().invoke(cli, args)
        assert second.exit_code == 0, f"the second review failed: {second.exception!r} {second.output}"
        assert told(json.loads(second.stdout)) == first
        # A rebuild renames a new file over the saved one, so the same inode means the second run read it.
        assert [(path, path.stat().st_ino) for path in index_dir.glob("*.npz")] == [(saved, inode)]


class TestTheSavedIndex:
    # plan 1, point 9
    def test_the_index_version_goes_up(self):
        assert fill_index.INDEX_VERSION > 1

    # plan 1, point 9. The planted index gives CAT a score no list holds, so reading it shows.
    def test_an_index_saved_before_the_change_is_not_read(self, tmp_path, monkeypatch):
        listed = write(tmp_path, "scored.txt", ["CAT;80"])
        index_dir = tmp_path / "index"
        with monkeypatch.context() as before_the_change:
            before_the_change.setattr(fill_index, "INDEX_VERSION", 1)
            fill_index.saved_index([listed], lambda: LetterBitsetIndex.from_word_list(WordList([("CAT", 7)])), index_dir)
        (old,) = [path.name for path in index_dir.glob("*.npz")]

        assert review_scores(tmp_path, [listed], "CAT") == {"CAT": 80}
        assert [path.name for path in index_dir.glob("*.npz") if path.name != old], "no new index was built"


def make_newer_than(path, source):
    later = os.stat(source).st_mtime + 10
    os.utime(path, (later, later))


class TestACacheBesideAList:
    # plan 1, Defaults: a .pkl holds no word on whether a score is the file's own
    def test_a_cache_built_now_does_not_pass_a_letter_score_for_the_lists_own(self, tmp_path):
        plain = write(tmp_path, "plain.txt", ["CAT"])
        scored = write(tmp_path, "scored.txt", ["CAT;80"])
        built = CliRunner().invoke(cli, ["build-cache", plain])
        assert built.exit_code == 0, built.output
        make_newer_than(tmp_path / "plain.pkl", plain)

        assert pattern_scores([plain, scored], "C?T") == {"CAT": 80}

    # plan 1, Defaults: no cache written before the change is used
    def test_a_cache_written_before_the_change_is_not_used(self, tmp_path):
        scored = write(tmp_path, "scored.txt", ["CAT;80"])
        cache = tmp_path / "scored.pkl"
        # The layout of CACHE_VERSION 3, with a score the list does not hold, so reading it shows.
        old = {"words": [("CAT", 7)], "length_index": {3: [0]}, "first_letter_index": {"C": [0]}, "version": 3}
        cache.write_bytes(pickle.dumps(old))
        make_newer_than(cache, scored)

        assert pattern_scores([scored], "C?T") == {"CAT": 80}


class TestListScores:
    def list_scores(self, path, exit_code=0):
        result = CliRunner().invoke(cli, ["list-scores", path])
        assert result.exit_code == exit_code, result.output
        return json.loads(result.stdout)

    # plan 1, point 10
    def test_words_counted_once_and_those_with_a_score_and_no_word_printed(self, tmp_path):
        path = write(tmp_path, "mixed.txt", ["# a comment", "CAT;80", "dog,35", "", "EEL", "OWL", "cat;20", "Eel"])
        result = CliRunner().invoke(cli, ["list-scores", path])
        assert result.exit_code == 0, result.output
        assert json.loads(result.stdout) == {"success": True, "words": 4, "scored": 2}
        assert not [word for word in ("CAT", "DOG", "EEL", "OWL") if word in result.output.upper()]

    # plan 1, points 5 and 10: judged word by word, a score of 0 is one
    @pytest.mark.parametrize(
        "lines, words, scored",
        [
            (["CAT", "DOG"], 2, 0),
            (["CAT;0", "DOG"], 2, 1),
            (["CAT;80", "DOG;35"], 2, 2),
            ([], 0, 0),
        ],
        ids=["plain", "a-zero", "all-scored", "empty"],
    )
    def test_the_count(self, tmp_path, lines, words, scored):
        assert self.list_scores(write(tmp_path, "list.txt", lines)) == {
            "success": True,
            "words": words,
            "scored": scored,
        }

    # plan 1, point 10: the words are those the loader takes
    def test_a_line_that_gives_no_word_is_not_counted(self, tmp_path):
        path = write(tmp_path, "list.txt", ["word,score", "AB;50", "R2D2;50", "CAT;high", "DOG;35"])
        assert self.list_scores(path) == {"success": True, "words": 1, "scored": 1}

    # plan 1, point 10 and Defaults: the first line of a word written twice is the one kept
    def test_a_word_written_first_without_a_score_has_none(self, tmp_path):
        path = write(tmp_path, "list.txt", ["CAT", "CAT;80"])
        assert self.list_scores(path) == {"success": True, "words": 1, "scored": 0}

    # plan 1, point 10
    @pytest.mark.parametrize("what", ["absent", "a folder", "not UTF-8"])
    def test_a_file_that_cannot_be_read(self, tmp_path, what):
        path = tmp_path / "list.txt"
        if what == "a folder":
            path.mkdir()
        elif what == "not UTF-8":
            path.write_bytes(b"CAT;80\n\xff\xfe\n")
        found = self.list_scores(str(path), exit_code=1)
        assert set(found) == {"success", "code", "error"}
        assert (found["success"], found["code"]) == (False, "INVALID_WORDLIST")
        assert found["error"]


class TestInsideOneList:
    # plan 1, Defaults: a word written twice keeps its first line
    @pytest.mark.parametrize("first, second", [("CAT;80", "CAT;20"), ("CAT;20", "CAT;80"), ("CAT;80", "CAT")])
    def test_a_word_written_twice_keeps_its_first_line(self, tmp_path, first, second):
        lists = [write(tmp_path, "list.txt", [first, second])]
        score = int(first.split(";")[1])
        assert review_scores(tmp_path, lists, "CAT") == {"CAT": score}
        assert pattern_scores(lists, "C?T") == {"CAT": score}

    # plan 1, Defaults with point 5: the first line has no score, so this list has none for the word
    def test_a_first_line_without_a_score_leaves_the_word_to_a_later_list(self, tmp_path):
        lists = [write(tmp_path, "list.txt", ["CAT", "CAT;80"]), write(tmp_path, "later.txt", ["CAT;20"])]
        assert review_scores(tmp_path, lists, "CAT") == {"CAT": 20}
        assert pattern_scores(lists, "C?T") == {"CAT": 20}


class TestWhatDoesNotChange:
    # plan 1, Defaults: pattern names as a word's source the first list that holds it
    @pytest.mark.parametrize("order", [("plain", "scored"), ("scored", "plain")], ids="-".join)
    def test_patterns_source_is_the_first_list_that_holds_the_word(self, tmp_path, order):
        paths = {
            "plain": write(tmp_path, "plain.txt", ["CAT"]),
            "scored": write(tmp_path, "scored.txt", ["CAT;80"]),
        }
        assert pattern([paths[name] for name in order], "C?T")["CAT"]["source"] == order[0]

    # plan 1, point 4 and Defaults: with no scored list every score is the formula's
    def test_without_a_scored_list_every_score_is_the_letters(self, tmp_path):
        lists = [write(tmp_path, "one.txt", ["CAT", "STARE"]), write(tmp_path, "two.txt", ["DOG", "CAT"])]
        expected = {word: BY_LETTERS(word) for word in ("CAT", "DOG", "STARE")}
        assert review_scores(tmp_path, lists, "CAT", "DOG", "STARE") == expected
        assert pattern_scores(lists, "???") == {"CAT": expected["CAT"], "DOG": expected["DOG"]}
