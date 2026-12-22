"""
``area_fills`` when the time of a ranked page runs out (plan 2 of milestone 3, "Defaults": ``fill-area``
answers as today). It is still given, after the words tried and kept, the words not tried, in the order of
trying, and its own fill tries them; it still stops at ``count`` fills found, ``tries`` fills run and
``READ_PER_TRY * tries`` words read.

The fill is a stand-in, as in ``test_fill_area.py``, and notes the starting word of each grid it is handed.
Time is the test's: ``TrialClock`` moves only when a proof is run (``propagate`` as
``cli.src.domain.ranking`` calls it), and is put in place of the default clock of ``drop_blocking`` and of
``ranked``.
"""

import pytest

from cli.src.core import rank_words
from cli.src.core.fill_area import READ_PER_TRY, area_fills
from cli.src.core.grid import Grid
from cli.src.domain import ranking
from cli.src.domain.letter_bitset import LetterBitsetIndex
from cli.src.fill.word_list import WordList

# A ring of four entries: rows 0 and 2 across, columns 0 and 2 down. The area is row 0, so its words start the
# fills.
RING = ["...##", ".#.##", ".....", "#####", "#####"]
AREA = [(0, 0), (0, 1), (0, 2)]

# Column 0 ends in S, or in W under H; column 2 ends in T, or in V under Q. Row 2 (SOTOO, WOVOO) joins S to T
# and W to V only, so a row-0 word xOQ is a dead end, and so is HOZ. All score 50 and, one word to a crossing,
# leave it one word: they are tried in the order of the alphabet.
TEN = "AOZ BOQ COZ DOZ EOZ FOZ GOZ HOZ IOZ JOZ".split()
TEN_CROSSERS = "AAS BAS CAS DAS EAS FAS GAS HAW IAS JAS ZAT QAV SOTOO WOVOO".split()

SLOW = 1.5  # seconds a trial: three fit before the four seconds have passed, a fourth does not
VERY_SLOW = 5.0  # one trial spends the four seconds


class TrialClock:
    def __init__(self, monkeypatch, seconds_per_trial):
        self.now = 0.0
        self.trials = 0
        proof = ranking.propagate

        def timed(*args, **kwargs):
            self.now += seconds_per_trial
            self.trials += 1
            return proof(*args, **kwargs)

        monkeypatch.setattr(ranking, "propagate", timed)
        for function in (ranking.drop_blocking, rank_words.ranked):
            monkeypatch.setitem(function.__kwdefaults__, "clock", self)

    def __call__(self):
        return self.now


def index_of(row_0, crossers):
    words = [(word, 50) for word in crossers] + [word if isinstance(word, tuple) else (word, 50) for word in row_0]
    return LetterBitsetIndex.from_word_list(WordList(words))


def fills_of(index, clock, wins=(), **caps):
    """``area_fills`` on the ring; its answer and the starting words handed to the fill, which finds a fill
    for those in ``wins``."""
    handed = []

    def fill(grid):
        word = "".join(grid.get_cell(0, col) for col in range(3))
        handed.append(word)
        return grid if word in wins else None

    grid = Grid.from_dict({"size": len(RING), "grid": [list(row) for row in RING]}, strict_size=False)
    answer = area_fills(grid, index, AREA, fill, clock=clock, **caps)
    return answer, handed


@pytest.fixture(scope="module")
def ten():
    return index_of(TEN, TEN_CROSSERS)


def test_the_words_not_tried_follow_those_kept_and_are_filled(ten, monkeypatch):
    """The plan's example: three trials, AOZ and COZ kept, BOQ refuted, then the seven not tried. HOZ, a dead
    end the trials did not reach, is among them."""
    clock = TrialClock(monkeypatch, SLOW)

    answer, handed = fills_of(ten, clock, tries=10)

    assert handed == ["AOZ", "COZ", "DOZ", "EOZ", "FOZ", "GOZ", "HOZ", "IOZ", "JOZ"]
    assert (answer["tried"], answer["alternatives"]) == (9, [])
    assert clock.trials == 3  # one page


def test_a_page_with_none_kept_still_gives_the_words_not_tried(monkeypatch):
    """The one trial there is time for is BOQ, a dead end; the fills run on what follows it."""
    index = index_of("BOQ COQ DOZ EOZ HOZ".split(), "BAS CAS DAS EAS HAW ZAT QAV SOTOO WOVOO".split())
    clock = TrialClock(monkeypatch, VERY_SLOW)

    answer, handed = fills_of(index, clock)

    assert handed == ["COQ", "DOZ", "EOZ", "HOZ"]
    assert (answer["tried"], clock.trials) == (4, 1)


def test_it_stops_at_the_fills_found_among_words_not_tried(ten, monkeypatch):
    """``count``: the third fill is IOZ's, and JOZ, still on the page, is not filled."""
    clock = TrialClock(monkeypatch, SLOW)

    answer, handed = fills_of(ten, clock, wins={"COZ", "DOZ", "IOZ"}, tries=10)

    assert handed == ["AOZ", "COZ", "DOZ", "EOZ", "FOZ", "GOZ", "HOZ", "IOZ"]
    assert [found["word"] for found in answer["alternatives"]] == ["COZ", "DOZ", "IOZ"]
    assert answer["tried"] == 8


def test_it_stops_at_the_fills_run_on_words_not_tried(ten, monkeypatch):
    """``tries``: eight fills, six of them on words not tried; JOZ is left."""
    clock = TrialClock(monkeypatch, SLOW)

    answer, handed = fills_of(ten, clock, tries=8)

    assert handed == ["AOZ", "COZ", "DOZ", "EOZ", "FOZ", "GOZ", "HOZ", "IOZ"]
    assert answer["tried"] == 8


def test_a_word_not_tried_counts_as_read(monkeypatch):
    """
    ``READ_PER_TRY * tries``, ten words here. Eleven words score 50, under the minimum of 55, and are read
    without a fill; KOY, at 59, has one word to a crossing where they have two, so it comes after them.
    COQ, a dead end not tried, is one of the ten read, so reading stops at MOZ, one word short of KOY.
    """
    passed_over = "AOZ BOQ COQ DOZ EOZ FOZ GOZ HOZ IOZ JOZ LOZ MOZ".split()
    two_each = [word[0] + "ES" for word in passed_over if word != "HOZ"] + [word[0] + "AS" for word in passed_over]
    two_each = [word for word in two_each if word not in ("HAS", "HES")] + "HAW HEW ZAT ZET QAV QEV".split()
    index = index_of(passed_over + [("KOY", 59)], two_each + "KAS YAT SOTOO WOVOO".split())

    answer, handed = fills_of(index, TrialClock(monkeypatch, VERY_SLOW), tries=1, min_score=55)
    assert READ_PER_TRY == 10
    assert (handed, answer["tried"]) == ([], 0)

    # With room to read further, KOY is the one word filled.
    monkeypatch.undo()
    _, handed = fills_of(index, TrialClock(monkeypatch, VERY_SLOW), tries=2, min_score=55)
    assert handed == ["KOY"]
