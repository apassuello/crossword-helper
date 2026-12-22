"""
Tests for word verdicts (plan 5 of milestone 3) and the saved index of ``check-fill``: a change of a short first
list, given before other lists, builds no index again (statement A), and the answer is that of the lists read
whole (statement B). Points 2 and 6 and statement D are held here too, where the verdicts meet the saved index.

"Builds no index again" is shown on the files of the index folder: the same names with the same bytes. Each answer
is compared with the words worked out from the lists, with the answer from an empty index folder, and, where every
line of the first list has a score, with the answer for one list holding the first list's lines and then the other's.
"""

import json
import os

import pytest

from cli.src.core import fill_index
from cli.src.domain.letter_bitset import LetterBitsetIndex
from cli.src.fill.word_list import WordList
from cli.tests.unit.test_score_rule import BY_LETTERS, FIVE, answer, filled, lists_of, rank, write, write_grid


@pytest.fixture(autouse=True)
def own_index_dir(tmp_path, monkeypatch):
    """No test reads or writes the shared index folder."""
    monkeypatch.setenv("CROSSWORD_INDEX_DIR", str(tmp_path / "index"))


# The page puts no number on a "short" first list. Each list behind the verdicts holds these words of nine letters,
# which no grid here asks for, so that the first list is the short one however that is judged.
FILLER = [f"QUARTERL{letter};50" for letter in "ABCDEFGHIJKLMNOPQRSTUVWXYZ"]


def ticked(tmp_path, name, lines):
    return write(tmp_path, name, [*lines, *FILLER])


def saved_files(folder):
    return {path.name: path.read_bytes() for path in folder.iterdir()} if folder.exists() else {}


def change(path, lines):
    """Rewrite a list, its modification time moved on so that no clock's grain can hide the change."""
    later = os.stat(path).st_mtime + 10
    with open(path, "w") as handle:
        handle.write("".join(f"{line}\n" for line in lines))
    os.utime(path, (later, later))


# --- A: every command that reads the saved index ------------------------------------------------------------------

# ARONI is rejected. Commands with a minimum count from 60: ARONI and AROMA before, AROMA after.
BIG = ["ARONI;90", "AROMA;80", "ARONS;50", "ARE;90"]
FROM_60 = ["--min-score", "60"]


def checked(command, grid, lists, index, *args):
    return answer([*command, grid, *lists_of(*lists), "--index-dir", str(index), *args])


def by_check_fill(tmp_path, lists, index):
    found = checked(["check-fill"], write_grid(tmp_path, FIVE), lists, index, *FROM_60)
    return found, [count["count"] for count in found["counts"]]


def by_rank_words(tmp_path, lists, index):
    at = ["--row", "0", "--col", "0", "--direction", "across"]
    found = checked(["rank-words"], write_grid(tmp_path, FIVE), lists, index, *at, *FROM_60)
    return found, [word["word"] for word in found["words"]]


def by_grid_report(tmp_path, lists, index):
    found = checked(["grid-report"], write_grid(tmp_path, FIVE), lists, index, *FROM_60)
    return found, [(entry["fits"], entry["left"]) for entry in found["entries"]]


def by_theme_fit(tmp_path, lists, index):
    grid = write_grid(tmp_path, ["...##", ".####", ".####", ".####", ".####"], theme={"entries": [{"text": "AXE"}]})
    found = checked(["theme", "fit"], grid, lists, index, *FROM_60)
    return found, [crossing["count"] for crossing in found["entries"][0]["places"][0]["crossings"]]


def by_search_area(tmp_path, lists, index):
    grid = write_grid(tmp_path, FIVE)
    found = checked(["search-area"], grid, lists, index, "--cells", "[[0, 0]]", "--count", "10", *FROM_60)
    return found, [fill["words"][0]["word"] for fill in found["fills"]]


def by_review(tmp_path, lists, index):
    found = checked(["review"], write_grid(tmp_path, filled("ARONI", "AROMA")), lists, index)
    return found, {e["word"]: (e["score"], e.get("rejected")) for e in found["entries"]}


def by_fill_area(tmp_path, lists, index):
    cells = json.dumps([[0, col] for col in range(5)])
    grid = write_grid(tmp_path, FIVE)
    found = checked(["fill-area"], grid, lists, index, "--cells", cells, "--count", "10", "--tries", "10", *FROM_60)
    for alternative in found["alternatives"]:
        del alternative["seconds"]
    return found, [alternative["word"] for alternative in found["alternatives"]]


READERS = {
    "check-fill": (by_check_fill, [2], [1]),
    "rank-words": (by_rank_words, ["ARONI", "AROMA"], ["AROMA"]),
    "grid-report": (by_grid_report, [(2, 2)], [(1, 1)]),
    "theme-fit": (by_theme_fit, [2], [1]),
    "search-area": (by_search_area, ["ARONI", "AROMA"], ["AROMA"]),
    "review": (by_review, {"ARONI": (90, False), "AROMA": (80, False)}, {"ARONI": (0, True), "AROMA": (80, False)}),
    "fill-area": (by_fill_area, ["ARONI", "AROMA"], ["AROMA"]),
}


@pytest.mark.parametrize("command", READERS)
def test_a_new_verdict_builds_no_index_again_and_changes_the_answer(tmp_path, command):
    ask, before, after = READERS[command]
    mine = write(tmp_path, "mine.txt", ["ZEBRA;10"])
    lists = [mine, ticked(tmp_path, "big.txt", BIG)]
    index = tmp_path / "index"

    told_before = ask(tmp_path, lists, index)[1]
    saved = saved_files(index)
    assert saved, "no index was saved"

    change(mine, ["ZEBRA;10", "ARONI;0"])
    found, told_after = ask(tmp_path, lists, index)

    assert saved_files(index) == saved, "an index was built again"
    assert (told_before, told_after) == (before, after)
    assert ask(tmp_path, lists, tmp_path / "empty")[0] == found
    whole = write(tmp_path, "whole.txt", ["ZEBRA;10", "ARONI;0", *BIG, *FILLER])
    assert ask(tmp_path, [whole], tmp_path / "of-whole")[0] == found


# --- A: every kind of change of the verdicts ----------------------------------------------------------------------

# ARISE and SELES are "never" in the big list itself.
FIVES = ["ARONI;90", "AROMA;80", "ARONS;50", "ARISE;0", "SELES;-5"]
BASE = {"ARONI": 90, "AROMA": 80, "ARONS": 50}
NEUTRAL = {"ZEBRA": 10}
CHANGES = {
    "a-word-rejected": (["ZEBRA;10"], ["ZEBRA;10", "ARONI;0"], BASE | NEUTRAL, {"AROMA": 80, "ARONS": 50} | NEUTRAL),
    "a-higher-score": (["ZEBRA;10"], ["ZEBRA;10", "ARONS;99"], BASE | NEUTRAL, BASE | NEUTRAL | {"ARONS": 99}),
    "a-word-of-no-other-list": (["ZEBRA;10"], ["ZEBRA;10", "ARBOR;95"], BASE | NEUTRAL, BASE | NEUTRAL | {"ARBOR": 95}),
    "a-zero-overruled": (["ZEBRA;10"], ["ZEBRA;10", "ARISE;75"], BASE | NEUTRAL, BASE | NEUTRAL | {"ARISE": 75}),
    "a-line-taken-away": (["ZEBRA;10", "ARONI;0"], ["ZEBRA;10"], {"AROMA": 80, "ARONS": 50} | NEUTRAL, BASE | NEUTRAL),
    "the-last-line-taken-away": (["ARONI;0"], [], {"AROMA": 80, "ARONS": 50}, BASE),
}


@pytest.mark.parametrize("name", CHANGES)
def test_the_answer_from_the_saved_index_follows_the_change(tmp_path, name):
    lines_before, lines_after, before, after = CHANGES[name]
    mine = write(tmp_path, "mine.txt", lines_before)
    lists = [mine, ticked(tmp_path, "big.txt", FIVES)]
    index = tmp_path / "index"

    told_before = rank(tmp_path, lists, FIVE)
    saved = saved_files(index)
    assert saved, "no index was saved"

    change(mine, lines_after)
    told_after = rank(tmp_path, lists, FIVE)
    assert saved_files(index) == saved, "an index was built again"
    assert (told_before, told_after) == (before, after)

    for where, given in (("empty", lists), ("of-whole", [write(tmp_path, "whole.txt", [*lines_after, *FIVES, *FILLER])])):
        (tmp_path / where).mkdir()
        assert rank(tmp_path / where, given, FIVE) == after, where


# D: a line without a score puts the word in play and gives it no score
def test_a_line_without_a_score_puts_the_word_in_play_and_gives_it_none(tmp_path):
    mine = write(tmp_path, "mine.txt", ["ZEBRA;10"])
    lists = [mine, ticked(tmp_path, "big.txt", FIVES)]
    index = tmp_path / "index"
    told_before = rank(tmp_path, lists, FIVE)
    saved = saved_files(index)

    # ARBOR is in no other list; ARONS has the big list's 50; ARISE has its 0 and stays "never".
    change(mine, ["ZEBRA;10", "ARBOR", "ARONS", "ARISE"])
    told_after = rank(tmp_path, lists, FIVE)
    assert saved_files(index) == saved, "an index was built again"
    assert (told_before, told_after) == (BASE | NEUTRAL, BASE | NEUTRAL | {"ARBOR": BY_LETTERS("ARBOR")})


SIX = ["......", *["######"] * 5]


# point 2
def test_a_verdicts_score_beats_every_lists_in_either_order_of_the_ticks(tmp_path):
    mine = write(tmp_path, "mine.txt", ["ZEBRAS;10"])
    one = ticked(tmp_path, "one.txt", ["PRETTY;40", "PRETTO;50"])
    two = ticked(tmp_path, "two.txt", ["PRETTY;70"])
    orders = ([mine, one, two], [mine, two, one])
    index = tmp_path / "index"
    assert [rank(tmp_path, lists, SIX)["PRETTY"] for lists in orders] == [40, 70]
    saved = saved_files(index)

    change(mine, ["ZEBRAS;10", "PRETTY;95"])
    for lists in orders:
        assert rank(tmp_path, lists, SIX) == {"PRETTY": 95, "PRETTO": 50, "ZEBRAS": 10}
    assert saved_files(index) == saved, "an index was built again"


# point 6
def test_a_verdict_keeps_a_word_in_play_after_its_list_is_unticked_until_the_line_goes(tmp_path):
    mine = write(tmp_path, "mine.txt", ["PRETTY;95"])
    holds_it = ticked(tmp_path, "holds.txt", ["PRETTY;40"])
    other = ticked(tmp_path, "other.txt", ["PRETTO;50"])
    index = tmp_path / "index"
    assert rank(tmp_path, [mine, holds_it], SIX) == {"PRETTY": 95}
    assert rank(tmp_path, [mine, other], SIX) == {"PRETTY": 95, "PRETTO": 50}
    saved = saved_files(index)

    change(mine, [])
    assert rank(tmp_path, [mine, other], SIX) == {"PRETTO": 50}
    assert saved_files(index) == saved, "an index was built again"


# Build 1: INDEX_VERSION goes up again. The planted index gives both words a score no list holds, so reading it shows.
def test_an_index_saved_under_the_former_version_is_not_read(tmp_path, monkeypatch):
    listed = write(tmp_path, "scored.txt", ["ARONI;0", "ARONS;50"])
    with monkeypatch.context() as before_the_change:
        before_the_change.setattr(fill_index, "INDEX_VERSION", 2)
        planted = WordList([("ARONI", 7), ("ARONS", 7)])
        fill_index.saved_index([listed], lambda: LetterBitsetIndex.from_word_list(planted), tmp_path / "index")

    assert rank(tmp_path, [listed], FIVE) == {"ARONS": 50}
