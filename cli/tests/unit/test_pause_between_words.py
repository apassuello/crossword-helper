"""
A pause or a time limit that arrives while the CSP search is going through one entry's words.

Each word can be turned down by each of the three routes the word loop has: propagation,
a bad completed crossing, and a locked letter.
"""

from pathlib import Path
from types import SimpleNamespace

import pytest

from cli.src.core.grid import Grid
from cli.src.fill import autofill as autofill_module
from cli.src.fill.autofill import Autofill
from cli.src.fill.pause_controller import PauseController
from cli.src.fill.state_manager import StateManager
from cli.src.fill.word_list import WordList

# 11x11 because a saved state of a non-standard size cannot be restored; the only entries form a ring.
ROWS = ["...########", ".#.########", "...########"] + ["###########"] * 8
# Whatever the corner letters, five words fit each entry, so the ring can always be filled.
WORDS = [first + vowel + last for first in "ST" for vowel in "AEIOU" for last in "ST"]
ROUTES = ["propagation", "completed_crossing", "locked_letter"]
TARGET = 1  # second entry of the search order, so the first entry's word is already placed


def _key(slot):
    return (slot["row"], slot["col"], slot["direction"])


def _autofill(tmp_path):
    grid = Grid.from_dict({"size": len(ROWS), "grid": [list(row) for row in ROWS]})
    return Autofill(
        grid,
        WordList(WORDS),
        timeout=60,
        min_score=0,
        pause_controller=PauseController(task_id="words", pause_dir=tmp_path / "flags"),
        state_manager=StateManager(storage_dir=tmp_path / "states"),
    )


class _Probe:
    """Records every word tried, turns down words at the target entry, and fires a signal on the second."""

    def __init__(self, autofill, monkeypatch, route, limit=None, signal=None):
        self.autofill = autofill
        self.limit = limit
        self.signal = signal
        self.tries = []  # (entry key, word)
        self.rejected = []
        self.reached = None  # the search as it stood before the target entry's first word
        self.tries_at_signal = None

        real_place = autofill.grid.place_word
        real_propagate = autofill._ac3_incremental
        real_bad_completion = autofill_module.bad_completion

        def place_word(word, row, col, direction, lock=False):
            key = (row, col, direction)
            self.tries.append((key, word))
            if key == self.target and self.reached is None:
                self.reached = SimpleNamespace(
                    grid=autofill.grid.to_dict()["grid"],
                    used=set(autofill.used_words),
                    domains={slot_id: set(words) for slot_id, words in autofill.domains.items()},
                )
            if route == "locked_letter" and self._turn_down():
                raise ValueError("locked letter")
            real_place(word, row, col, direction, lock=lock)

        def propagate(slot_id):
            consistent = real_propagate(slot_id)  # run it first, so the domains really are narrowed
            if route == "propagation" and self._turn_down():
                return False
            return consistent

        def bad_completion(*args):
            if route == "completed_crossing" and self._turn_down():
                return True
            return real_bad_completion(*args)

        monkeypatch.setattr(autofill.grid, "place_word", place_word)
        monkeypatch.setattr(autofill, "_ac3_incremental", propagate)
        monkeypatch.setattr(autofill_module, "bad_completion", bad_completion)

    @property
    def target(self):
        return _key(self.autofill.slots_sorted[TARGET])

    def _turn_down(self):
        key, word = self.tries[-1]
        if key != self.target or (self.limit is not None and len(self.rejected) >= self.limit):
            return False
        self.rejected.append(word)
        if len(self.rejected) == 2 and self.signal is not None:
            self.signal()
            self.tries_at_signal = len(self.tries)
        return True

    def tried_after_signal(self):
        assert self.tries_at_signal is not None, "set-up: two words were never turned down at the target entry"
        return [word for key, word in self.tries[self.tries_at_signal :] if key == self.target]


def _assert_saved_as_reached(result, probe, manager):
    """The pause's saved state is the search as it was on reaching the target entry."""
    assert result.paused, "R2: the run did not report a pause"
    _algorithm, state, _metadata, _task_id = manager.load_state_file(result.state_path)
    reached = probe.reached
    assert len(reached.used) == 1, "set-up: the first entry's word should be placed"
    assert state.grid_dict["grid"] == reached.grid, "R2: the saved grid is not the grid on reaching the entry"
    assert set(state.used_words) == reached.used, "R2: the saved used words differ from those on reaching the entry"
    saved_domains = {slot_id: set(words) for slot_id, words in state.domains.items()}
    assert saved_domains == reached.domains, "R2: the saved domains differ from those on reaching the entry"
    assert state.current_slot_index == TARGET, "R2: the saved position is not the entry being tried"
    assert _key(state.slot_list[state.slots_sorted[TARGET]]) == probe.target, "R2: the saved search order moved the entry"
    return state


@pytest.mark.parametrize("route", ROUTES)
def test_no_further_word_is_tried_after_a_pause_request(tmp_path, monkeypatch, route):
    autofill = _autofill(tmp_path)
    probe = _Probe(autofill, monkeypatch, route, signal=autofill.pause_controller.request_pause)

    result = autofill.fill()

    later = probe.tried_after_signal()
    assert later == [], f"R1: {len(later)} more words tried for the entry after the pause request"
    assert result.paused, "R1: the run did not report a pause"
    assert not result.success, "R1: a paused run reported success"
    assert result.state_path and Path(result.state_path).exists(), "R1: no saved state on disk"


@pytest.mark.parametrize("route", ROUTES)
def test_the_paused_state_is_the_search_on_reaching_the_entry(tmp_path, monkeypatch, route):
    autofill = _autofill(tmp_path)
    probe = _Probe(autofill, monkeypatch, route, signal=autofill.pause_controller.request_pause)

    result = autofill.fill()

    _assert_saved_as_reached(result, probe, autofill.state_manager)


def test_a_state_paused_between_words_resumes_to_a_full_grid(tmp_path, monkeypatch):
    autofill = _autofill(tmp_path)
    probe = _Probe(autofill, monkeypatch, "propagation", signal=autofill.pause_controller.request_pause)
    result = autofill.fill()
    state = _assert_saved_as_reached(result, probe, autofill.state_manager)
    monkeypatch.undo()

    resumed_autofill = _autofill(tmp_path)
    assert not resumed_autofill.pause_controller.is_paused(), "set-up: the pause request should be gone"
    resumed = resumed_autofill.fill(resume_state=state)

    assert resumed.success and not resumed.paused, "R3: the resumed run did not fill the grid"
    words = [resumed.grid.get_pattern_for_slot(slot) for slot in resumed.grid.get_word_slots()]
    assert len(words) == 4 and set(words) <= set(WORDS), f"R3: not a full fill from the list: {words}"
    assert len(set(words)) == len(words), f"R3: a word is repeated: {words}"
    assert probe.reached.used <= set(words), "R3: the word placed before the pause was not kept"


@pytest.mark.parametrize("route", ROUTES)
def test_no_further_word_is_tried_after_the_time_limit(tmp_path, monkeypatch, route):
    now = [1000.0]

    def read_clock():
        return now[0]

    clock = SimpleNamespace(time=read_clock, monotonic=read_clock, perf_counter=read_clock)
    monkeypatch.setattr(autofill_module, "time", clock)
    autofill = _autofill(tmp_path)
    probe = _Probe(autofill, monkeypatch, route, signal=lambda: now.__setitem__(0, now[0] + 3600))

    result = autofill.fill()

    later = probe.tried_after_signal()
    assert later == [], f"R4: {len(later)} more words tried for the entry after the time limit passed"
    assert not result.success, "R4: a timed-out run reported success"
    assert not result.paused, "R4: a timed-out run reported a pause"


@pytest.mark.parametrize("route", ROUTES)
def test_an_entry_goes_on_to_its_later_words(tmp_path, monkeypatch, route):
    autofill = _autofill(tmp_path)
    probe = _Probe(autofill, monkeypatch, route, limit=2)

    result = autofill.fill()

    assert result.success and not result.paused, "R5: the grid was not filled"
    assert not result.grid.get_empty_slots(), "R5: an entry is left empty"
    assert len(probe.rejected) == 2, "set-up: two words should have been turned down"
    first_entry = _key(autofill.slots_sorted[0])
    first_at_target = next(i for i, (key, _word) in enumerate(probe.tries) if key == probe.target)
    assert all(
        key != first_entry for key, _word in probe.tries[first_at_target:]
    ), "R5: the search went back to the earlier entry instead of trying the later words"
    at_target = [word for key, word in probe.tries if key == probe.target]
    assert at_target[:2] == probe.rejected and len(at_target) > 2, f"R5: later words were not tried: {at_target}"
