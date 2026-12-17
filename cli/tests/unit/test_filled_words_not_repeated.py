"""A fill never repeats a word that is already complete on its starting grid.

Greptile P1 on PR 133: resuming a beam-type state starts a fresh beam search on
the saved grid with an empty used-word set, so a remaining slot could take an
answer the grid already holds. The same held for a fresh CSP (trie/regex) fill
and for any fill over entries the user typed; only iterative repair seeded its
used words from the grid.

The fixture makes the duplicate the tempting choice: row 0 holds ABC, row 2 is
the one empty slot, and the word list scores ABC above XYZ.
"""

import json
from collections import Counter
from datetime import datetime

import pytest

from cli.src.core.grid import Grid
from cli.src.fill.autofill import Autofill
from cli.src.fill.beam_search_autofill import BeamSearchAutofill
from cli.src.fill.hybrid_autofill import HybridAutofill
from cli.src.fill.iterative_repair import IterativeRepair
from cli.src.fill.pattern_matcher import PatternMatcher
from cli.src.fill.state_manager import CSPState, StateManager
from cli.src.fill.trie_pattern_matcher import TriePatternMatcher
from cli.src.fill.word_list import WordList

ROW2 = {"row": 2, "col": 0, "length": 3, "direction": "across"}


def _grid() -> Grid:
    """ABC / ### / ??? -- two across slots, no down slots of length >= 3."""
    grid = Grid(3, validate_size=False)
    for col in range(3):
        grid.set_black_square(1, col)
    grid.place_word("ABC", 0, 0, "across")
    return grid


def _words(*entries):
    wl = WordList(list(entries))
    return wl, TriePatternMatcher(wl)


ENGINES = {
    "beam": lambda g, wl, pm: BeamSearchAutofill(g, wl, pm, min_score=0),
    "trie": lambda g, wl, pm: Autofill(g, wl, pm, 10, 0, "trie"),
    # Its own matcher: Autofill uses whatever matcher it is given, whatever the algorithm.
    "regex": lambda g, wl, pm: Autofill(g, wl, PatternMatcher(wl), 10, 0, "regex"),
    "repair": lambda g, wl, pm: IterativeRepair(g, wl, pm, min_score=0),
    "hybrid": lambda g, wl, pm: HybridAutofill(g, wl, pm, min_score=0),
}


def _timeout(algorithm):
    return 30 if algorithm == "hybrid" else 10


def test_get_filled_words_lists_complete_slots_only():
    grid = Grid(3, validate_size=False)
    grid.place_word("ABC", 0, 0, "across")
    grid.place_word("AXY", 0, 0, "down")
    # Rows 1-2 and columns 1-2 are partial: none of them is a word yet.
    assert grid.get_filled_words() == {"ABC", "AXY"}
    assert Grid(3, validate_size=False).get_filled_words() == set()


@pytest.mark.parametrize("algorithm", sorted(ENGINES))
def test_fill_skips_a_word_already_on_the_grid(algorithm):
    wl, pm = _words(("ABC", 90), ("XYZ", 40))
    result = ENGINES[algorithm](_grid(), wl, pm).fill(timeout=_timeout(algorithm))

    assert result.grid.get_pattern_for_slot(ROW2) == "XYZ"
    assert result.success


@pytest.mark.parametrize("algorithm", ["beam", "trie"])
def test_fill_leaves_the_slot_open_when_only_the_duplicate_fits(algorithm):
    wl, pm = _words(("ABC", 90))
    result = ENGINES[algorithm](_grid(), wl, pm).fill(timeout=_timeout(algorithm))

    assert result.grid.get_pattern_for_slot(ROW2) != "ABC"
    assert not result.success


def _grid_11() -> Grid:
    """The same two slots on an 11x11 grid, which a saved CSP state needs:
    restore_to_autofill rebuilds the grid with a standard-size check."""
    grid = Grid(11)
    for row in range(11):
        for col in range(11):
            if not ((row == 0 and col < 3) or (row == 10 and col > 7)):
                grid.set_black_square(row, col, enforce_symmetry=False)
    grid.place_word("ABC", 0, 0, "across")
    return grid


def test_csp_resume_counts_grid_words_missing_from_an_old_state(tmp_path):
    """A state saved before this fix lists only the words the search placed.

    The state carries a search order, so _resume_fill continues the search from
    it instead of starting a fresh fill (which would reseed used_words itself):
    only the union in _resume_fill keeps ABC out of the remaining slot.
    """
    wl, pm = _words(("ABC", 90), ("XYZ", 40))
    autofill = Autofill(_grid_11(), wl, pm, 10, 0, "trie", state_manager=StateManager(storage_dir=tmp_path))
    remaining = {"row": 10, "col": 8, "length": 3, "direction": "across"}
    old_state = CSPState(
        grid_dict=_grid_11().to_dict(),
        domains={0: ["ABC", "XYZ"]},
        constraints={},
        used_words=[],
        slot_id_map={json.dumps([10, 8, "across"]): 0},
        slot_list=[remaining],
        slots_sorted=[0],
        current_slot_index=0,
        iteration_count=0,
        locked_slots=[],
        timestamp=datetime.now().isoformat(),
    )
    result = autofill.fill(timeout=10, resume_state=old_state)

    assert result.success
    assert autofill.grid.get_pattern_for_slot(remaining) == "XYZ"


# --- words completed by crossings (Greptile P1 on PR 141) ---------------------
#
# ABC stands alone in row 0; DEF / GHI / ??? is a 3x3 block whose bottom row is
# completed only by its three downs. DGA, EHB and FIC outscore DGX, EHY and FIZ,
# so a fill that places the downs first completes the bottom row as ABC unless it
# checks the words its crossings complete.
BLOCK = ["ABC#DEF", "####GHI", "####...", "#######", "#######", "#######", "#######"]
BLOCK_WORDS = [("ABC", 90), ("XYZ", 30), ("DEF", 50), ("GHI", 50)]
BLOCK_WORDS += [("DGA", 90), ("EHB", 90), ("FIC", 90), ("DGX", 30), ("EHY", 30), ("FIZ", 30)]


def _block() -> Grid:
    return Grid.from_dict({"size": 7, "grid": [list(r) for r in BLOCK]}, strict_size=False)


def _all_words(grid: Grid):
    return [grid.get_pattern_for_slot(s) for s in grid.get_word_slots()]


def test_get_crossing_slots_finds_each_perpendicular_run():
    grid = _block()
    bottom = {"row": 2, "col": 4, "length": 3, "direction": "across"}
    assert grid.get_crossing_slots(bottom) == [{"direction": "down", "row": 0, "col": c, "length": 3} for c in (4, 5, 6)]
    # ABC's cells sit on 1-cell down runs: nothing of length >= 3 crosses it
    assert grid.get_crossing_slots({"row": 0, "col": 0, "length": 3, "direction": "across"}) == []


@pytest.mark.parametrize("algorithm", sorted(ENGINES))
def test_a_crossing_completed_word_is_never_a_repeat(algorithm):
    wl, pm = _words(*BLOCK_WORDS)
    result = ENGINES[algorithm](_block(), wl, pm).fill(timeout=_timeout(algorithm))

    words = _all_words(result.grid)
    assert words[3] == "XYZ"  # the bottom row of the block, completed by its downs
    assert [w for w, n in Counter(words).items() if n > 1] == []


@pytest.mark.parametrize("use_mac", [True, False], ids=["mac", "plain-backtrack"])
@pytest.mark.parametrize("algorithm", ["trie", "regex"])
def test_csp_downs_first_rejects_the_completing_word_and_its_non_word(algorithm, use_mac):
    """CSP orders the three downs before the row, so the row is only ever
    completed by a crossing: FIC would repeat ABC, FIZ after DGA/EHB spells ABZ.
    Both search loops carry the check: _backtrack_with_mac and plain _backtrack."""
    wl, pm = _words(*BLOCK_WORDS)
    autofill = ENGINES[algorithm](_block(), wl, pm)
    result = autofill.fill(timeout=10, use_mac=use_mac)

    assert result.success
    assert _all_words(result.grid)[3] == "XYZ"


def test_beam_expansion_drops_a_candidate_whose_crossing_repeats_a_word():
    wl, pm = _words(*BLOCK_WORDS)
    engine = BeamSearchAutofill(_block(), wl, pm, min_score=0)
    orch = engine.orchestrator if hasattr(engine, "orchestrator") else engine
    grid = _block()
    grid.place_word("DGA", 0, 4, "down")
    grid.place_word("EHB", 0, 5, "down")
    from cli.src.fill.beam_search.state import BeamState

    state = BeamState(grid=grid, slots_filled=2, total_slots=4, score=0.0, used_words={"ABC", "DEF", "GHI", "DGA", "EHB"})
    last_down = {"row": 0, "col": 6, "length": 3, "direction": "down"}

    expanded = orch.beam_manager.expand_beam([state], last_down, 10)

    placed = sorted(s.grid.get_pattern_for_slot(last_down) for s in expanded)
    assert "FIC" not in placed  # completes the bottom row as ABC, already on the grid
    assert "FIZ" not in placed  # completes it as ABZ, not a word


def _beam_state_after_two_downs():
    from cli.src.fill.beam_search.state import BeamState

    wl, pm = _words(*BLOCK_WORDS)
    orch = BeamSearchAutofill(_block(), wl, pm, min_score=0)
    grid = _block()
    grid.place_word("DGX", 0, 4, "down")
    grid.place_word("EHY", 0, 5, "down")
    used = {"ABC", "DEF", "GHI", "DGX", "EHY"}
    return orch.beam_manager, BeamState(grid=grid, slots_filled=2, total_slots=3, score=0.0, used_words=used)


LAST_DOWN = {"row": 0, "col": 6, "length": 3, "direction": "down"}
BOTTOM_ROW = (2, 4, "across")


def test_beam_records_the_crossing_a_placement_completes_as_filled():
    """FIZ completes the bottom row as XYZ. That row is recorded as filled, so
    slots_filled reaches total_slots, and recorded before FIZ, so a depth-1
    chronological backtrack undoes FIZ. Left unrecorded, XYZ sat in used_words
    and selecting the row later read its own word as a repeat."""
    manager, state = _beam_state_after_two_downs()
    manager.fill_slot_ids = {BOTTOM_ROW, (0, 4, "down"), (0, 5, "down"), (0, 6, "down")}

    [placed] = manager.expand_beam([state], LAST_DOWN, 10)

    assert list(placed.slot_assignments.items()) == [(BOTTOM_ROW, "XYZ"), ((0, 6, "down"), "FIZ")]
    assert placed.slots_filled == 4
    assert {"XYZ", "FIZ"} <= placed.used_words
    # Selecting the row afterwards passes the state through, not kills it
    row = {"row": 2, "col": 4, "length": 3, "direction": "across"}
    assert manager.expand_beam([placed], row, 10) == [placed]


def test_beam_does_not_count_a_completed_crossing_outside_the_fill_set():
    """A slot the orchestrator left out of all_slots (one overlapping a theme
    entry) is not in total_slots, so counting it would end the run early."""
    manager, state = _beam_state_after_two_downs()
    manager.fill_slot_ids = {(0, 6, "down")}

    [placed] = manager.expand_beam([state], LAST_DOWN, 10)

    assert list(placed.slot_assignments) == [(0, 6, "down")]
    assert placed.slots_filled == 3
    assert "XYZ" in placed.used_words  # still taken: no other slot may repeat it


def test_beam_theme_entries_never_complete_a_repeat_of_a_grid_word():
    """Greptile P1 on PR 141: theme downs DGA/EHB/FIC complete the bottom row as
    ABC, already on the grid. The slots the themes complete are recorded before
    the search, which skips the repeat check for a recorded slot, so that record
    must check the starting grid's words too, not only the theme entries."""
    from cli.src.fill.beam_search.orchestrator import BeamSearchOrchestrator

    wl, pm = _words(*BLOCK_WORDS)
    themes = {(0, 4, "down"): "DGA", (0, 5, "down"): "EHB", (0, 6, "down"): "FIC"}
    result = BeamSearchOrchestrator(_block(), wl, pm, beam_width=2, min_score=0, theme_entries=themes).fill(timeout=10)

    assert not result.success, result.grid.to_dict()
    # The completed row is the slot reported as not filled
    assert [(s["row"], s["col"], s["direction"]) for s in result.problematic_slots] == [(2, 4, "across")]


def test_mac_propagates_from_the_placed_word_not_the_slot_s_whole_domain(monkeypatch):
    """MAC narrows the assigned slot's domain to the placed word before AC-3 runs.

    Without it _revise pruned each crossing against every candidate the slot could have
    taken, so the crossings were barely constrained and trie returned a "complete" 7x7
    holding SEOAPES and STIRELE (backend test_all_beam_scenarios::test_trie_standard_grid).
    """
    wl, pm = _words(*BLOCK_WORDS)
    autofill = Autofill(_block(), wl, pm, 10, 0, "trie")
    seen = []
    real = autofill._ac3_incremental

    def spy(slot_id):
        seen.append(set(autofill.domains[slot_id]))
        return real(slot_id)

    monkeypatch.setattr(autofill, "_ac3_incremental", spy)
    autofill.fill(timeout=10)

    assert seen, "MAC never ran"
    assert all(len(domain) == 1 for domain in seen), seen


# --- repair and hybrid (#146) --------------------------------------------------
#
# BAT / ARE / TEN is a symmetric word square: its downs spell its acrosses, so on
# an open 3x3 every fill from these three words repeats all three. Repair's greedy
# pass placed the acrosses (each new to its used set) and completed the downs as
# repeats; nothing in the repair loop counted a repeat as a conflict, so the run
# reported success. Hybrid's repair phase returned the same grid.
SQUARE_WORDS = [("BAT", 50), ("ARE", 50), ("TEN", 50)]


def _repeats(grid: Grid):
    words = [w for w in _all_words(grid) if "?" not in w]
    return sorted(w for w, n in Counter(words).items() if n > 1)


@pytest.mark.parametrize("algorithm", sorted(ENGINES))
def test_a_fill_that_can_only_repeat_is_left_unfinished(algorithm):
    wl, pm = _words(*SQUARE_WORDS)
    result = ENGINES[algorithm](Grid(3, validate_size=False), wl, pm).fill(timeout=_timeout(algorithm))

    assert _repeats(result.grid) == []
    assert not result.success


def _repair_solver(grid: Grid, *entries) -> IterativeRepair:
    wl, pm = _words(*entries)
    return IterativeRepair(grid, wl, pm, min_score=0)


def test_repair_greedy_pass_never_completes_a_repeat():
    """_multi_pass_greedy_fill is the fallback when repair's CSP phase fails,
    which it always does on the square."""
    grid = Grid(3, validate_size=False)
    solver = _repair_solver(grid, *SQUARE_WORDS)

    solver._multi_pass_greedy_fill(grid.get_word_slots(), timeout=5, randomize=False)

    assert any("?" not in w for w in _all_words(grid)), "the pass must place something"
    assert _repeats(grid) == []


def _two_rows(top: str, bottom: str, lock_top=False, lock_bottom=False) -> Grid:
    """``top`` / ### / ``bottom``: two across slots that share no cell."""
    grid = Grid(3, validate_size=False)
    for col in range(3):
        grid.set_black_square(1, col)
    grid.place_word(top, 0, 0, "across", lock=lock_top)
    grid.place_word(bottom, 2, 0, "across", lock=lock_bottom)
    return grid


def _flagged(grid: Grid, solver: IterativeRepair):
    conflicts = solver._find_conflicts(grid, grid.get_word_slots())
    return sorted(c.slot1_id for c in conflicts if c.slot1_id == c.slot2_id)


TOP, BOTTOM = (0, 0, "across"), (2, 0, "across")


@pytest.mark.parametrize(
    "lock_top, lock_bottom, expected",
    [
        (False, False, [TOP, BOTTOM]),
        (True, False, [BOTTOM]),
        (False, True, [TOP]),
        (True, True, []),  # both copies are the user's (B1): nothing to repair
    ],
    ids=["both-free", "top-locked", "bottom-locked", "both-locked"],
)
def test_find_conflicts_flags_each_changeable_copy_of_a_repeat(lock_top, lock_bottom, expected):
    grid = _two_rows("CAT", "CAT", lock_top, lock_bottom)
    solver = _repair_solver(grid, ("CAT", 50), ("DOG", 50))

    assert _flagged(grid, solver) == expected


def test_find_conflicts_flags_no_slot_when_nothing_repeats():
    grid = _two_rows("CAT", "DOG")
    assert _flagged(grid, _repair_solver(grid, ("CAT", 50), ("DOG", 50))) == []


def test_repair_loop_swaps_out_a_repeat():
    grid = _two_rows("CAT", "CAT")
    solver = _repair_solver(grid, ("CAT", 50), ("DOG", 50))
    slots = grid.get_word_slots()

    solver._repair_invalid_words(slots, timeout=5, randomize=False)

    assert sorted(_all_words(grid)) == ["CAT", "DOG"]
    assert solver._find_conflicts(grid, slots) == []


def test_repair_result_reports_a_kept_repeat_as_a_problem():
    """A repeat the loop cannot remove is not a success: _build_result names
    each copy, with the reason it gives a non-word."""
    grid = _two_rows("CAT", "CAT")
    solver = _repair_solver(grid, ("CAT", 50))
    slots = grid.get_word_slots()

    result = solver._build_result(slots, len(slots))

    assert not result.success
    assert result.problematic_slots == [
        {"slot": TOP, "pattern": "CAT", "reason": "invalid_word"},
        {"slot": BOTTOM, "pattern": "CAT", "reason": "invalid_word"},
    ]


# --- a grid that is already full --------------------------------------------------
#
# A fill paused in repair's swap loop is full, with a repeat or a non-word left in it. Every
# engine reads "no open slot" as "nothing to do", so nothing ever went on repairing it.


def _three_rows(rows, locked=()) -> Grid:
    """Three 3-letter across slots on rows 0, 2 and 4 of a 5x5; no slot crosses another."""
    full = [list(r) + ["#", "#"] for r in (rows[0], "###", rows[1], "###", rows[2])]
    grid = Grid.from_dict({"size": 5, "grid": full}, strict_size=False)
    grid.locked_cells = {(row, col) for row in locked for col in range(3)}
    return grid


SPARE = [("CAT", 50), ("DOG", 50), ("PIG", 50)]


@pytest.mark.parametrize("algorithm", ["repair", "hybrid"])
@pytest.mark.parametrize("first", ["CAT", "XQZ"], ids=["repeat", "non-word"])
def test_a_full_grid_is_repaired_when_a_spare_word_fits(algorithm, first):
    wl, pm = _words(*SPARE)
    result = ENGINES[algorithm](_three_rows([first, "CAT", "DOG"]), wl, pm).fill(timeout=_timeout(algorithm))

    assert result.success
    assert (result.slots_filled, result.total_slots) == (3, 3)
    assert sorted(_all_words(result.grid)) == ["CAT", "DOG", "PIG"]


def test_repairing_a_full_grid_changes_only_the_copy_that_is_not_locked():
    wl, pm = _words(*SPARE)
    result = ENGINES["repair"](_three_rows(["CAT", "CAT", "DOG"], locked=[0]), wl, pm).fill(timeout=10)

    assert _all_words(result.grid) == ["CAT", "PIG", "DOG"]


def test_a_full_grid_whose_two_copies_are_locked_is_left_alone():
    wl, pm = _words(*SPARE)
    result = ENGINES["repair"](_three_rows(["CAT", "CAT", "DOG"], locked=[0, 2]), wl, pm).fill(timeout=10)

    assert result.success
    assert _all_words(result.grid) == ["CAT", "CAT", "DOG"]


def test_a_restart_from_a_full_grid_still_returns_at_once(monkeypatch):
    """Only a grid that was full when the run began is repaired. A restart from a best grid that is full
    returns as before: going on would make every fill with a problem left run to its whole timeout."""
    solver = _repair_solver(_three_rows(["CAT", "CAT", "DOG"]), ("CAT", 50), ("DOG", 50))
    ran = []
    monkeypatch.setattr(solver, "_repair_invalid_words", lambda *a: ran.append(1))
    slots = solver.grid.get_word_slots()

    solver._region_fill_attempt(slots, 3, timeout=5, restart_num=1)
    assert ran == []
    solver._region_fill_attempt(slots, 3, timeout=5, restart_num=0)
    assert ran == [1]


# --- cleanup ------------------------------------------------------------------------


def _cleaned(grid: Grid, *entries):
    wl, pm = _words(*entries)
    return IterativeRepair(grid, wl, pm, all_valid_words={w for w, _ in entries}).cleanup_grid()


def test_cleanup_removes_the_second_copy_of_a_repeat():
    result = _cleaned(_three_rows(["CAT", "CAT", "DOG"]), ("CAT", 50), ("DOG", 50))

    assert _all_words(result.grid) == ["CAT", "???", "DOG"]
    assert not result.success
    assert (result.slots_filled, result.total_slots) == (2, 3)


@pytest.mark.parametrize("locked_row, expected", [(0, ["CAT", "???", "DOG"]), (2, ["???", "CAT", "DOG"])])
def test_cleanup_never_removes_the_typed_copy(locked_row, expected):
    result = _cleaned(_three_rows(["CAT", "CAT", "DOG"], locked=[locked_row]), ("CAT", 50), ("DOG", 50))

    assert _all_words(result.grid) == expected


def test_cleanup_leaves_two_typed_copies_and_reports_success():
    result = _cleaned(_three_rows(["CAT", "CAT", "DOG"], locked=[0, 2]), ("CAT", 50), ("DOG", 50))

    assert _all_words(result.grid) == ["CAT", "CAT", "DOG"]
    assert result.success


def test_cleanup_keeps_the_typed_letters_of_the_copy_it_removes():
    grid = _three_rows(["CAT", "CAT", "DOG"], locked=[0])
    grid.locked_cells.add((2, 1))

    assert _all_words(_cleaned(grid, ("CAT", 50), ("DOG", 50)).grid) == ["CAT", "?A?", "DOG"]


def test_cleanup_removes_a_copy_whose_every_letter_is_crossed_by_a_valid_word():
    """In a real grid every letter is crossed. Keeping the crossed letters, as for a non-word, would leave
    the whole repeat standing."""
    grid = Grid.from_dict({"size": 3, "grid": [list("CAT"), list("OXO"), list("CAT")]}, strict_size=False)
    result = _cleaned(grid, *((word, 50) for word in ("CAT", "OXO", "COC", "AXA", "TOT")))

    assert _all_words(result.grid) == ["CAT", "OXO", "???", "CO?", "AX?", "TO?"]
    assert not result.success


def test_cleanup_clears_a_non_word_whose_valid_crossings_lost_a_letter_to_a_removed_copy():
    """CQC, AZA and TXT are valid until the second CAT goes; what is left of them protects nothing."""
    grid = Grid.from_dict({"size": 3, "grid": [list("CAT"), list("QZX"), list("CAT")]}, strict_size=False)
    result = _cleaned(grid, *((word, 50) for word in ("CAT", "CQC", "AZA", "TXT")))

    assert _all_words(result.grid) == ["CAT", "???", "???", "C??", "A??", "T??"]
    assert not result.success


def test_cleanup_reports_a_non_word_its_crossings_kept_whole():
    """XAT crosses three valid downs, so cleanup keeps every letter of it: not a success."""
    grid = Grid.from_dict({"size": 3, "grid": [list("XAT"), list("ORE"), list("XED")]}, strict_size=False)
    result = _cleaned(grid, ("ORE", 50), ("XED", 50), ("XOX", 50), ("ARE", 50), ("TED", 50))

    assert _all_words(result.grid)[0] == "XAT"
    assert not result.success
    assert {"slot": (0, 0, "across"), "pattern": "XAT", "reason": "invalid_word"} in result.problematic_slots


def test_cleanup_still_accepts_a_typed_word_that_is_in_no_list():
    result = _cleaned(_three_rows(["XQZ", "CAT", "DOG"], locked=[0]), ("CAT", 50), ("DOG", 50))

    assert _all_words(result.grid) == ["XQZ", "CAT", "DOG"]
    assert result.success
