"""
``FillResult.ended``: why a run that neither filled the grid nor paused is over.

"no_fill" is a proof that no fill exists, "timed_out" says the time limit ended the run, and "gave_up" is
everything else and proves nothing. Only the classic ``Autofill`` may say "no_fill".

The field is read with ``getattr`` and set on a stub's result after it is built. No test depends on the speed
of the machine: time is a ``Clock`` that moves only when the test says.
"""

import itertools
import string
import time

import pytest

from cli.src.core.grid import Grid
from cli.src.fill import adaptive_autofill, hybrid_autofill
from cli.src.fill.adaptive_autofill import AdaptiveAutofill
from cli.src.fill.autofill import Autofill, FillResult
from cli.src.fill.beam_search_autofill import BeamSearchAutofill
from cli.src.fill.hybrid_autofill import HybridAutofill
from cli.src.fill.iterative_repair import IterativeRepair
from cli.src.fill.pattern_matcher import PatternMatcher
from cli.src.fill.trie_pattern_matcher import TriePatternMatcher
from cli.src.fill.word_list import WordList

# 11x11: a saved state and a restart both rebuild the grid, which only a standard size survives.
BLANK_ROW = "#" * 11


def rows_of(*top):
    """The 11x11 rows that start with ``top``, each padded with black squares; the rest is black."""
    return [row.ljust(11, "#") for row in top] + [BLANK_ROW] * (11 - len(top))


# Row 0 across (3) and column 0 down (4) share their first square.
ELL = rows_of("...", ".", ".", ".")
# Each entry has a word, none of the pairs agrees on the shared square: no fill exists.
DEAD_WORDS = [("CAT", 50), ("DOGS", 50)]
# Two entries that do not cross and one word: no fill, but the domains are not empty, so only a search says so.
TWINS = rows_of("...", "", "...")
TWIN_WORDS = [("CAT", 50)]
# ELL plus an across entry of five that crosses nothing.
ELL_AND_FIVE = rows_of("...", ".", ".", ".", "", ".....")

# 120 words of three that score well and start with Q. The only words of four that start with Q are under
# min_score 30, yet they make Q look like the freest first letter, so these 120 outrank ZOO.
Q_DECOYS = ["Q" + a + b for a in "ABCDEFGHIJ" for b in "ABCDEFGHIJKL"]
PAST_THE_100 = (
    [(word, 50) for word in Q_DECOYS]
    + [("Q" + "".join(tail), 10) for tail in itertools.product("ABCDE", repeat=3)]
    + [("ZOO", 50), ("ZONE", 50)]
)
# 1352 dead words of three that score above the only good one: it is not among the 1000 the search reads.
PAST_THE_1000 = [
    (first + "".join(tail), 90) for first in "QX" for tail in itertools.product(string.ascii_uppercase, repeat=2)
] + [
    ("ZOO", 50),
    ("ZONE", 50),
]


class Clock:
    """Stands in for the clocks of ``time``. ``tick`` moves it on every reading; a test moves ``now`` itself."""

    def __init__(self, monkeypatch, tick=0.0):
        self.now = 1_000_000.0
        self.tick = tick
        for name in ("time", "monotonic", "perf_counter"):
            monkeypatch.setattr(time, name, self)

    def __call__(self):
        self.now += self.tick
        return self.now


def slowed(monkeypatch, clock, owner, name, seconds):
    """Make every call of ``owner.name`` take ``seconds`` on ``clock``."""
    real = getattr(owner, name)

    def call(*args, **kwargs):
        clock.now += seconds
        return real(*args, **kwargs)

    monkeypatch.setattr(owner, name, call)


def ended(result):
    return getattr(result, "ended", None)


def grid_of(rows):
    return Grid.from_dict({"size": len(rows), "grid": [list(row) for row in rows]})


def classic(rows, words, algorithm="trie", timeout=60, min_score=30):
    word_list = WordList(words)
    matcher = TriePatternMatcher(word_list) if algorithm == "trie" else PatternMatcher(word_list)
    return Autofill(grid_of(rows), word_list, matcher, timeout=timeout, min_score=min_score, algorithm=algorithm)


def solver(kind, rows, words, min_score=30):
    word_list = WordList(words)
    matcher = TriePatternMatcher(word_list)
    return kind(grid_of(rows), word_list, matcher, min_score=min_score)


def a_result(grid, ending=None, success=False, slots_filled=0, total_slots=2, problematic_slots=()):
    result = FillResult(
        success=success,
        grid=grid,
        time_elapsed=0.0,
        slots_filled=slots_filled,
        total_slots=total_slots,
        problematic_slots=list(problematic_slots),
        iterations=1,
    )
    result.ended = ending
    return result


def test_fill_result_has_an_ended_field_that_defaults_to_none():
    fields = getattr(FillResult, "__dataclass_fields__", {})

    assert "ended" in fields, sorted(fields)
    assert fields["ended"].default is None


# --- Classic -----------------------------------------------------------------


@pytest.mark.parametrize("algorithm", ["trie", "regex"])
def test_classic_entry_left_without_a_word_by_its_crossing_is_no_fill(algorithm):
    result = classic(ELL, DEAD_WORDS, algorithm).fill()

    assert (result.success, result.slots_filled, result.iterations) == (False, 0, 0)  # set-up: no search ran
    assert ended(result) == "no_fill"


def test_classic_entry_with_no_word_at_the_minimum_score_is_no_fill():
    result = classic(rows_of("..."), [("CAT", 10)], min_score=30).fill()

    assert result.iterations == 0
    assert ended(result) == "no_fill"


@pytest.mark.parametrize("algorithm", ["trie", "regex"])
def test_classic_search_that_comes_back_empty_is_gave_up_not_no_fill(algorithm):
    result = classic(TWINS, TWIN_WORDS, algorithm).fill()

    assert result.iterations > 0  # set-up: the domains were not empty, the search ran
    assert ended(result) == "gave_up"


@pytest.mark.parametrize("algorithm", ["trie", "regex"])
@pytest.mark.parametrize(
    "words, decoys", [(PAST_THE_100, len(Q_DECOYS)), (PAST_THE_1000, 1352)], ids=["past-the-100", "past-the-1000"]
)
def test_classic_that_misses_a_fill_outside_the_words_it_tries_is_gave_up(algorithm, words, decoys):
    autofill = classic(ELL, words, algorithm)

    result = autofill.fill()

    assert len(autofill.pattern_matcher.find("???", min_score=30, max_results=None)) == decoys + 1
    assert (result.success, result.slots_filled) == (False, 0)  # set-up: the search missed it
    assert result.iterations > 0
    assert ended(result) == "gave_up"


@pytest.mark.parametrize(
    "words, keep",
    [(PAST_THE_100, set(Q_DECOYS[:50])), (PAST_THE_1000, set())],
    ids=["past-the-100", "past-the-1000"],
)
def test_guard_the_fill_the_search_misses_does_exist(words, keep):
    """The same grid with fewer decoys in front of ZOO is filled, so "no_fill" would have been false above."""
    fewer = [(word, score) for word, score in words if score < 30 or word in keep or word in ("ZOO", "ZONE")]

    result = classic(ELL, fewer).fill()

    assert result.success is True
    assert result.grid.get_pattern_for_slot(result.grid.get_word_slots()[0]) == "ZOO"


def fives(count):
    """``count`` words of five letters."""
    tails = itertools.islice(itertools.product(string.ascii_uppercase, repeat=3), count)
    return [("AA" + "".join(tail), 50) for tail in tails]


@pytest.mark.parametrize("count, ending", [(10000, "no_fill"), (10001, "gave_up")], ids=["all-read", "sampled"])
def test_classic_dead_entry_beside_an_entry_is_a_proof_only_while_no_words_were_sampled(count, ending):
    autofill = classic(ELL_AND_FIVE, DEAD_WORDS + fives(count))
    assert len(autofill.pattern_matcher.find("?????", min_score=30, max_results=None)) == count

    result = autofill.fill()

    assert (result.success, result.iterations) == (False, 0)  # set-up: the empty-entry return
    assert ended(result) == ending


def test_classic_dead_entry_whose_own_words_were_sampled_is_gave_up():
    letters = string.ascii_uppercase
    threes = [("".join(word), 50) for word in itertools.product(letters, repeat=3) if word[0] != "D"]
    autofill = classic(ELL, threes + [("DOGS", 50)])
    assert len(autofill.pattern_matcher.find("???", min_score=30, max_results=None)) > 10000

    result = autofill.fill()

    assert (result.success, result.iterations) == (False, 0)
    assert ended(result) == "gave_up"


def test_classic_reused_after_a_sampled_run_can_still_prove_no_fill():
    """The adaptive wrapper fills again on the same object: the sampling of one run says nothing of the next."""
    autofill = classic(ELL_AND_FIVE, DEAD_WORDS + fives(10001))
    first = autofill.fill()
    autofill.grid = grid_of(ELL)

    second = autofill.fill()

    assert (ended(first), ended(second)) == ("gave_up", "no_fill")


@pytest.mark.parametrize("algorithm", ["trie", "regex"])
def test_classic_stopped_by_its_time_limit_is_timed_out(monkeypatch, algorithm):
    clock = Clock(monkeypatch)
    autofill = classic(TWINS, TWIN_WORDS, algorithm, timeout=60)
    slowed(monkeypatch, clock, autofill, "_get_candidates", 61)

    result = autofill.fill()

    assert result.success is False
    assert ended(result) == "timed_out"


# --- Classic with --attempts -------------------------------------------------


@pytest.mark.parametrize("rows, words, ending", [(ELL, DEAD_WORDS, "no_fill"), (TWINS, TWIN_WORDS, "gave_up")])
def test_restarts_carry_the_ending_of_their_attempts(rows, words, ending):
    result = classic(rows, words).fill_with_restarts(attempts=3, timeout_per_attempt=60)

    assert result.success is False
    assert ended(result) == ending


def test_restarts_whose_attempts_run_out_of_time_are_timed_out(monkeypatch):
    clock = Clock(monkeypatch)
    autofill = classic(TWINS, TWIN_WORDS)
    slowed(monkeypatch, clock, autofill, "_get_candidates", 61)

    result = autofill.fill_with_restarts(attempts=3, timeout_per_attempt=60)

    assert ended(result) == "timed_out"


@pytest.mark.parametrize("filled, ending", [((1, 0), "gave_up"), ((0, 1), "timed_out")])
def test_guard_restarts_return_the_ending_of_the_attempt_they_keep(monkeypatch, filled, ending):
    autofill = classic(TWINS, TWIN_WORDS)
    attempts = iter(zip(filled, ("gave_up", "timed_out")))

    def fill(**_kwargs):
        slots_filled, attempt_ending = next(attempts)
        return a_result(autofill.grid, attempt_ending, slots_filled=slots_filled)

    monkeypatch.setattr(autofill, "fill", fill)

    result = autofill.fill_with_restarts(attempts=2, timeout_per_attempt=60)

    assert ended(result) == ending


# --- Classic resumed from a saved search --------------------------------------


def saved_search(rows, words):
    """The state of a classic search saved before its first word, as a pause takes it."""
    autofill = classic(rows, words)
    slots = autofill.grid.get_empty_slots()
    autofill._initialize_csp(slots)
    autofill._ac3()
    autofill.slots_sorted = autofill._sort_slots_by_constraint(slots)
    return autofill.state_manager.capture_csp_state(autofill, current_slot_index=0, locked_slots=set())


def watched_unwinding(monkeypatch, autofill):
    calls = []
    real = autofill._resume_by_unwinding

    def unwind(*args):
        calls.append(1)
        return real(*args)

    monkeypatch.setattr(autofill, "_resume_by_unwinding", unwind)
    return calls


@pytest.mark.parametrize("rows, words", [(ELL, DEAD_WORDS), (TWINS, TWIN_WORDS)], ids=["dead-entry", "twins"])
def test_resume_that_finds_nothing_is_gave_up_never_no_fill(monkeypatch, rows, words):
    state = saved_search(rows, words)
    autofill = classic(rows, words)
    unwound = watched_unwinding(monkeypatch, autofill)

    result = autofill.fill(resume_state=state)

    assert unwound == [1]  # set-up: the saved position led nowhere
    assert result.success is False
    assert ended(result) == "gave_up"


def test_resume_of_a_state_saved_during_setup_is_never_no_fill():
    """Such a state has no search order, so the resume starts over, and the fresh run meets the dead entry."""
    state = saved_search(ELL, DEAD_WORDS)
    state.slots_sorted, state.domains, state.constraints = [], {}, {}

    result = classic(ELL, DEAD_WORDS).fill(resume_state=state)

    assert result.success is False
    assert ended(result) == "gave_up"


def test_resume_out_of_time_at_its_saved_position_is_timed_out(monkeypatch):
    state = saved_search(TWINS, TWIN_WORDS)
    clock = Clock(monkeypatch)
    autofill = classic(TWINS, TWIN_WORDS, timeout=60)
    slowed(monkeypatch, clock, autofill, "_get_candidates", 61)
    unwound = watched_unwinding(monkeypatch, autofill)

    result = autofill.fill(resume_state=state)

    assert unwound == []
    assert ended(result) == "timed_out"


@pytest.mark.parametrize("rows, words", [(TWINS, TWIN_WORDS), (ELL, DEAD_WORDS)], ids=["searching", "between-rounds"])
def test_resume_out_of_time_while_unwinding_is_timed_out(monkeypatch, rows, words):
    """The unwinding stops on its own two checks: in its search, and before another round."""
    state = saved_search(rows, words)
    clock = Clock(monkeypatch)
    autofill = classic(rows, words, timeout=60)
    slowed(monkeypatch, clock, autofill, "_unwind_dead_ends", 61)
    unwound = watched_unwinding(monkeypatch, autofill)

    result = autofill.fill(resume_state=state)

    assert unwound == [1]
    assert ended(result) == "timed_out"


# --- Beam --------------------------------------------------------------------


@pytest.mark.parametrize("rows, words", [(ELL, DEAD_WORDS), (TWINS, TWIN_WORDS)], ids=["dead-entry", "twins"])
def test_beam_that_stops_by_itself_is_gave_up(monkeypatch, rows, words):
    Clock(monkeypatch)

    result = solver(BeamSearchAutofill, rows, words).fill(timeout=10)

    assert result.success is False
    assert ended(result) == "gave_up"


@pytest.mark.parametrize("part, name", [("slot_selector", "select_next_slot"), ("beam_manager", "expand_beam")])
@pytest.mark.parametrize("rows, words", [(ELL, DEAD_WORDS), (TWINS, TWIN_WORDS)], ids=["dead-entry", "twins"])
def test_beam_whose_deadline_passed_is_timed_out(monkeypatch, rows, words, part, name):
    clock = Clock(monkeypatch)
    beam = solver(BeamSearchAutofill, rows, words)
    slowed(monkeypatch, clock, getattr(beam, part), name, 11)

    result = beam.fill(timeout=10)

    assert result.success is False
    assert ended(result) == "timed_out"


# --- Repair ------------------------------------------------------------------


@pytest.mark.parametrize(
    "timeout, seconds, ending",
    [
        (10, 2.0, "gave_up"),
        (10, 9.4, "gave_up"),
        (10, 9.5, "timed_out"),  # exactly 95 %
        (10, 9.6, "timed_out"),
        (10, 25.0, "timed_out"),
        (60, 2.0, "gave_up"),  # all four restarts, 8 s
        (60, 14.5, "timed_out"),  # all four restarts, 58 s
        (60, 19.5, "timed_out"),  # cut off after three
    ],
)
def test_repair_is_timed_out_once_95_percent_of_its_time_is_used(monkeypatch, timeout, seconds, ending):
    clock = Clock(monkeypatch)
    repair = solver(IterativeRepair, ELL, DEAD_WORDS)

    def attempt(all_slots, total_slots, *_args, **_kwargs):
        clock.now += seconds
        unfilled = [{"slot": (0, 0, "across"), "pattern": "???", "reason": "unfilled"}]
        return a_result(repair.grid, total_slots=total_slots, problematic_slots=unfilled)

    monkeypatch.setattr(repair, "_region_fill_attempt", attempt)

    result = repair.fill(timeout=timeout)

    assert ended(result) == ending


@pytest.mark.parametrize("kind, timeout", [(IterativeRepair, 10), (HybridAutofill, 30)], ids=["repair", "hybrid"])
def test_repair_and_hybrid_never_say_no_fill(monkeypatch, kind, timeout):
    """On the grid classic proves dead. Every reading of the clock moves it, so their time limits end."""
    Clock(monkeypatch, tick=0.01)

    result = solver(kind, ELL, DEAD_WORDS).fill(timeout=timeout)

    assert result.success is False
    assert ended(result) in ("timed_out", "gave_up")


# --- Hybrid ------------------------------------------------------------------


def stub_phases(monkeypatch, *, better, beam_ending, repair_ending):
    """Beam and repair stand-ins. The phase named ``better`` returns the grid with row 0 filled."""

    def phase(name, ending):
        class Phase:
            def __init__(self, grid, *args, **kwargs):
                self.grid = grid

            def fill(self, timeout):
                grid = grid_of(TWINS)
                if better == name:
                    grid.place_word("CAT", 0, 0, "across")
                return a_result(grid, ending, slots_filled=int(better == name))

        return Phase

    monkeypatch.setattr(hybrid_autofill, "BeamSearchAutofill", phase("beam", beam_ending))
    monkeypatch.setattr(hybrid_autofill, "IterativeRepair", phase("repair", repair_ending))


@pytest.mark.parametrize("beam_ending, repair_ending", [("timed_out", "gave_up"), ("gave_up", "timed_out")])
def test_hybrid_that_keeps_the_beam_grid_ends_as_its_repair_did(monkeypatch, beam_ending, repair_ending):
    stub_phases(monkeypatch, better="beam", beam_ending=beam_ending, repair_ending=repair_ending)

    result = solver(HybridAutofill, TWINS, TWIN_WORDS).fill(timeout=30)

    assert result.slots_filled == 1  # set-up: the beam grid was kept
    assert ended(result) == repair_ending


@pytest.mark.parametrize("repair_ending", ["gave_up", "timed_out"])
def test_guard_hybrid_that_keeps_the_repair_grid_ends_as_its_repair_did(monkeypatch, repair_ending):
    stub_phases(monkeypatch, better="repair", beam_ending="no_such_ending", repair_ending=repair_ending)

    result = solver(HybridAutofill, TWINS, TWIN_WORDS).fill(timeout=30)

    assert result.slots_filled == 1
    assert ended(result) == repair_ending


# --- Adaptive ----------------------------------------------------------------


class Base:
    """The wrapped solver: each attempt takes ``seconds`` on the clock and ends as the next of ``endings``."""

    def __init__(self, clock, endings, seconds):
        self.clock, self.endings, self.seconds = clock, list(endings), seconds
        self.grid = None
        self.attempts = 0

    def fill(self, timeout):
        self.attempts += 1
        self.clock.now += self.seconds
        entry = {"row": 0, "col": 0, "direction": "across", "length": 11}
        return a_result(self.grid, self.endings.pop(0), problematic_slots=[entry])


class HybridBase(Base, HybridAutofill):
    """``Base`` as the wrapper knows a hybrid solver: no attempt under 30 s, where the others take 10."""


def adaptive(monkeypatch, endings, *, seconds=1, max_adaptations=3, squares=3, kind=Base):
    """An adaptive run over ``kind``; ``squares`` is how many black squares can be placed before none can."""
    assert adaptive_autofill.SUGGESTER_AVAILABLE
    clock = Clock(monkeypatch)
    base = kind(clock, endings, seconds)
    wrapper = AdaptiveAutofill(Grid(11), [], {"max_adaptations": max_adaptations}, base_autofill=base)
    columns = list(range(3, 3 + squares))

    def suggest(**_kwargs):
        if not columns:
            return []
        col = columns.pop(0)
        other = {"row": 10, "col": 10 - col}
        return [{"row": 0, "col": col, "symmetric_position": other, "score": 1, "reasoning": "split"}]

    monkeypatch.setattr(wrapper.suggester, "suggest_placements", suggest)
    return wrapper, base


def ending_with_no_time_for_another_attempt(monkeypatch, kind, timeout, used, last):
    """The ending when the first attempt takes ``used`` of ``timeout`` and leaves too little for a second."""
    wrapper, base = adaptive(monkeypatch, [last], seconds=used, kind=kind)

    result = wrapper.fill(timeout=timeout)

    assert base.attempts == 1  # set-up: what was left is under the solver's minimum for an attempt
    return ended(result)


@pytest.mark.parametrize(
    "kind, timeout, used, last",
    [
        (HybridBase, 60, 35, "gave_up"),  # 25 s left, under hybrid's 30
        (HybridBase, 120, 95, "gave_up"),
        (Base, 60, 52, "gave_up"),  # 8 s left, under 10
        (Base, 60, 52, "no_fill"),  # a black square was added by then
    ],
    ids=["hybrid-35-of-60", "hybrid-95-of-120", "52-of-60", "52-of-60-after-no-fill"],
)
def test_adaptive_with_no_time_for_another_attempt_and_under_95_percent_used_is_gave_up(
    monkeypatch, kind, timeout, used, last
):
    assert ending_with_no_time_for_another_attempt(monkeypatch, kind, timeout, used, last) == "gave_up"


@pytest.mark.parametrize(
    "used, last",
    [(52, "timed_out"), (57, "gave_up"), (70, "gave_up")],
    ids=["52-of-60-after-timed-out", "exactly-95-percent", "past-the-limit"],
)
def test_guard_adaptive_with_no_time_for_another_attempt_is_timed_out(monkeypatch, used, last):
    assert ending_with_no_time_for_another_attempt(monkeypatch, Base, 60, used, last) == "timed_out"


@pytest.mark.parametrize("max_adaptations, squares", [(1, 3), (3, 1)], ids=["cap-reached", "no-further-square-to-place"])
def test_adaptive_no_fill_after_a_black_square_is_gave_up(monkeypatch, max_adaptations, squares):
    wrapper, base = adaptive(monkeypatch, ["gave_up", "no_fill"], max_adaptations=max_adaptations, squares=squares)

    result = wrapper.fill(timeout=300)

    assert (base.attempts, result.adaptations_applied) == (2, 1)
    assert ended(result) == "gave_up"


@pytest.mark.parametrize("max_adaptations, squares", [(0, 3), (3, 0)], ids=["cap-is-zero", "nothing-to-place"])
def test_guard_adaptive_keeps_no_fill_while_no_black_square_was_added(monkeypatch, max_adaptations, squares):
    wrapper, _ = adaptive(monkeypatch, ["no_fill"], max_adaptations=max_adaptations, squares=squares)

    result = wrapper.fill(timeout=300)

    assert result.adaptations_applied == 0
    assert ended(result) == "no_fill"


@pytest.mark.parametrize("last", ["gave_up", "timed_out"])
def test_guard_adaptive_ends_as_its_last_attempt_did(monkeypatch, last):
    first = "timed_out" if last == "gave_up" else "gave_up"
    wrapper, _ = adaptive(monkeypatch, [first, last], max_adaptations=1)

    result = wrapper.fill(timeout=300)

    assert ended(result) == last


def test_adaptive_around_classic_with_nothing_to_adapt_keeps_no_fill():
    base = classic(ELL, DEAD_WORDS)
    wrapper = AdaptiveAutofill(base.grid, [base.word_list], {}, base_autofill=base)

    result = wrapper.fill(timeout=300)

    assert result.adaptations_applied == 0
    assert ended(result) == "no_fill"
