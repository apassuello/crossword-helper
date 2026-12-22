"""
``crossword rank-words --drop-blocking`` lists only words that were tried, and says how many were not
(plan 2 of milestone 3, "the list shows only words that were tried"; milestone-3 design, section 7 (a)).

Time is the test's: ``TrialClock`` moves only when a proof is run (``propagate`` as
``cli.src.domain.ranking`` calls it), so "the time passes after three trials" does not depend on when or
how often the clock is read. The budget is the four seconds of a request.
"""

import json

import pytest
from click.testing import CliRunner

from cli.src.cli import cli
from cli.src.core.fill_check import grid_of
from cli.src.core.rank_words import ranked
from cli.src.domain import ranking
from cli.src.domain.letter_bitset import LetterBitsetIndex
from cli.src.fill.word_list import WordList

# A ring of four entries: rows 0 and 2 across, columns 0 and 2 down. Row 2 has five letters, so that no
# word of it can stand in a three-letter entry.
RING = ["...##", ".#.##", ".....", "#####", "#####"]

# Ten words fit row 0 of the ring. All score 50 and leave each crossing one word, so they are tried in the
# order of the alphabet. BOQ and HOZ are dead ends: each has both its columns, but no word joins their ends.
ROW_0 = "AOZ BOQ COZ DOZ EOZ FOZ GOZ HOZ IOZ JOZ".split()
DEAD = ["BOQ", "HOZ"]
KEPT = [word for word in ROW_0 if word not in DEAD]
COLUMN_0 = "AAS BAS CAS DAS EAS FAS GAS HAW IAS JAS".split()
COLUMN_2 = "ZAT QAV".split()
ROW_2 = "SOTOO WOVOO".split()
TEN = ROW_0 + COLUMN_0 + COLUMN_2 + ROW_2

# (word, score): the words of row 0 in the order of trying, one for each thing that decides it.
# MOZ is a step of ten above the rest; KOY leaves two words where the others leave one (KAS and KES, YAT and
# YET); HOZ scores more than BOZ and DOZ; those two are left to the alphabet.
BY_RULE = [("MOZ", 61), ("KOY", 55), ("HOZ", 59), ("BOZ", 52), ("DOZ", 52)]
RULE_CROSSERS = "ZAT YAT YET SOTOO BAS DAS HAS KAS KES MAS".split()

SLOW = 1.5  # seconds a trial: three fit before the four seconds have passed, a fourth does not
VERY_SLOW = 5.0  # one trial spends the four seconds


class TrialClock:
    def __init__(self, monkeypatch, seconds_per_trial):
        self.now = 0.0
        proof = ranking.propagate

        def timed(*args, **kwargs):
            self.now += seconds_per_trial
            return proof(*args, **kwargs)

        monkeypatch.setattr(ranking, "propagate", timed)

    def __call__(self):
        return self.now


def index_of(words):
    return LetterBitsetIndex.from_word_list(WordList([(word, 50) for word in words]))


def grid(rows):
    return grid_of({"size": len(rows), "grid": [list(row) for row in rows]})


def texts(answer):
    return [word["word"] for word in answer["words"]]


def figures(answer):
    return {key: answer.get(key) for key in ("timed_out", "left_out", "not_tried", "next")}


@pytest.fixture(scope="module")
def index():
    return index_of(TEN)


def row_0(index, **options):
    return ranked(grid(RING), index, 0, 0, "across", drop_blocking=True, **options)


@pytest.fixture
def command(tmp_path):
    """``rank-words`` on files of the test's own; returns the printed answer."""

    def run(*args, rows=RING, lines=None, row=0, col=0, theme=None):
        document = {"size": len(rows), "grid": [list(r) for r in rows]}
        if theme:
            document["theme"] = {"entries": [{"text": text} for text in theme]}
        path = tmp_path / "grid.json"
        path.write_text(json.dumps(document))
        listed = tmp_path / "words.txt"
        listed.write_text("".join(f"{line}\n" for line in (lines or [f"{word};50" for word in TEN])))
        where = ["--row", str(row), "--col", str(col), "--direction", "across"]
        result = CliRunner().invoke(cli, ["rank-words", str(path), "-w", str(listed), *where, *args])
        assert result.exit_code == 0, result.output
        return json.loads(result.stdout)

    return run


def test_the_fixture_has_ten_words_and_two_of_them_are_dead_ends(command):
    assert texts(command()) == ROW_0
    assert texts(command("--drop-blocking")) == KEPT


class TestOutOfTime:
    def test_only_the_words_tried_and_kept_are_listed(self, index, monkeypatch):
        """Plan 2, point 1: the plan's example."""
        answer = row_0(index, clock=TrialClock(monkeypatch, SLOW))
        assert answer["total"] == 10
        assert figures(answer) == {"timed_out": True, "left_out": 1, "not_tried": 7, "next": 3}
        assert texts(answer) == ["AOZ", "COZ"]

    def test_with_none_kept_the_list_is_empty(self, index, monkeypatch):
        """Plan 2, point 2: from position 1 the one trial there is time for is BOQ, a dead end."""
        answer = row_0(index, offset=1, clock=TrialClock(monkeypatch, VERY_SLOW))
        assert texts(answer) == []
        assert figures(answer) == {"timed_out": True, "left_out": 1, "not_tried": 8, "next": 2}

    def test_the_next_requests_go_on_where_the_last_stopped(self, index, monkeypatch):
        """Plan 2, points 3 and 5: every word is tried once, over as many requests as it takes."""
        seen, offset = [], 0
        while offset is not None and len(seen) < len(ROW_0):
            answer = row_0(index, offset=offset, clock=TrialClock(monkeypatch, SLOW))
            monkeypatch.undo()
            offset = answer["next"]
            seen.append((texts(answer), answer["left_out"], answer.get("not_tried"), offset, answer["timed_out"]))
        assert seen == [
            (["AOZ", "COZ"], 1, 7, 3, True),
            (["DOZ", "EOZ", "FOZ"], 0, 4, 6, True),
            (["GOZ", "IOZ"], 1, 1, 9, True),
            (["JOZ"], 0, 0, None, False),
        ]

    def test_the_set_word_comes_first_and_was_tried(self, index, monkeypatch):
        """Plan 2, points 1 and 7: IOZ, the set's word, is pulled to the front; no untried word follows it."""
        answer = row_0(index, theme_words=["IOZ"], clock=TrialClock(monkeypatch, SLOW))
        order = ["IOZ"] + [word for word in ROW_0 if word != "IOZ"]
        assert answer["timed_out"] is True
        assert 0 < answer["next"] < len(order)
        tried = order[: answer["next"]]
        assert texts(answer) == [word for word in tried if word not in DEAD]
        assert answer["words"][0]["theme"] is True
        assert answer["left_out"] == len([word for word in tried if word in DEAD])
        assert answer.get("not_tried") == len(order) - answer["next"]


class TestWithinTheTime:
    def test_within_four_seconds_every_word_is_tried(self, index, monkeypatch):
        """Plan 2, point 4: ten trials of 0.39 s end inside the budget."""
        answer = row_0(index, clock=TrialClock(monkeypatch, 0.39))
        assert texts(answer) == KEPT
        assert figures(answer) == {"timed_out": False, "left_out": 2, "not_tried": 0, "next": None}

    def test_the_answer_is_as_before_with_not_tried_added(self, command):
        """Plan 2, points 3 and 4."""
        assert command("--drop-blocking") == {
            "success": True,
            "entry": {
                "row": 0,
                "col": 0,
                "direction": "across",
                "length": 3,
                "pattern": "???",
                "cells": [[0, 0], [0, 1], [0, 2]],
            },
            "refuted": False,
            "dead_entry": None,
            "total": 10,
            "words": [{"word": word, "score": 50, "room": 1} for word in KEPT],
            "next": None,
            "left_out": 2,
            "timed_out": False,
            "not_tried": 0,
        }


class TestNotTried:
    """Plan 2, point 3: the words of the order from ``next`` on."""

    def test_it_counts_the_words_after_a_full_page(self, command):
        answer = command("--drop-blocking", "--limit", "2")
        assert texts(answer) == ["AOZ", "COZ"]
        assert figures(answer) == {"timed_out": False, "left_out": 1, "not_tried": 7, "next": 3}

    def test_it_counts_the_words_after_the_forty_of_a_page(self, command):
        many = [f"{a}{b}A;50" for a in "BCDFGHJ" for b in "AEIOUYR"]
        rows = ["...", "###", "###"]
        first = command("--drop-blocking", rows=rows, lines=many)
        assert (len(first["words"]), first["next"], first.get("not_tried")) == (40, 40, 9)
        rest = command("--drop-blocking", "--offset", "40", rows=rows, lines=many)
        assert (len(rest["words"]), rest["next"], rest.get("not_tried")) == (9, None, 0)
        assert len(set(texts(first) + texts(rest))) == 49

    @pytest.mark.parametrize(
        "args, rows, total",
        [
            (["--offset", "20"], RING, 10),
            ([], ["...##", ".#.##", ".Q...", "#####", "#####"], 0),  # no word of row 2 has a Q: a dead end
            ([], ["AOZ##", ".#.##", ".....", "#####", "#####"], 0),  # the entry is full
        ],
        ids=["past the end", "a dead grid", "a finished entry"],
    )
    def test_it_is_zero_when_there_is_no_next(self, command, args, rows, total):
        answer = command("--drop-blocking", *args, rows=rows)
        assert (answer["total"], answer["words"], answer["next"]) == (total, [], None)
        assert answer.get("not_tried") == 0


@pytest.fixture
def by_rule(command):
    lines = [f"{word};50" for word in RULE_CROSSERS] + [f"{word};{score}" for word, score in sorted(BY_RULE)]

    def run(*args):
        return command("--drop-blocking", *args, lines=lines)

    return run


class TestTheOrder:
    """The order of trying is the order before this plan, so these pass before it is built too."""

    def test_words_are_tried_by_score_step_then_room_then_score_then_alphabet(self, by_rule):
        """Plan 2, point 6: one word a request shows the order of trying."""
        tried, offset = [], 0
        while offset is not None:
            answer = by_rule("--limit", "1", "--offset", str(offset))
            tried += texts(answer)
            assert answer["next"] is None or answer["next"] == offset + 1
            offset = answer["next"]
        assert tried == [word for word, _ in BY_RULE]

    def test_the_order_is_the_same_on_every_request(self, by_rule):
        """Plan 2, point 6."""
        assert by_rule() == by_rule()

    def test_the_words_of_one_answer_are_listed_in_that_order(self, by_rule):
        """Plan 2, point 7."""
        answer = by_rule()
        assert [(word["word"], word["score"]) for word in answer["words"]] == BY_RULE
        assert [word["room"] for word in answer["words"]] == [1, 2, 1, 1, 1]
