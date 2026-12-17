"""
Integration tests for hybrid autofill (beam search + iterative repair).
"""

import random
import time

import pytest
from src.core.grid import Grid
from src.fill.beam_search_autofill import BeamSearchAutofill
from src.fill.hybrid_autofill import HybridAutofill
from src.fill.iterative_repair import IterativeRepair
from src.fill.trie_pattern_matcher import TriePatternMatcher
from src.fill.word_list import WordList

# Fixed seed for the hybrid-vs-beam comparison below. Any value works; it is
# pinned only so both solvers start from the same RNG position.
_COMPARISON_SEED = 20260817

# The fixture word list both test classes fill from.
_WORDS = [
    # 3-letter words
    "CAT",
    "COT",
    "CUT",
    "BAT",
    "BOT",
    "BUT",
    "RAT",
    "ROT",
    "RUT",
    "MAT",
    "MOT",
    "MUT",
    "ACE",
    "ACT",
    "ART",
    "ARC",
    "ARM",
    "ARE",
    "TEA",
    "TEN",
    "TAN",
    "TAR",
    "TAX",
    "TUB",
    # 4-letter words
    "CATS",
    "BATS",
    "RATS",
    "MATS",
    "ARTS",
    "TEAR",
    "BEAR",
    "DEAR",
    "FEAR",
    "HEAR",
    "CART",
    "DART",
    "PART",
    "TART",
    "WART",
    # 5-letter words
    "APPLE",
    "AMPLE",
    "MAPLE",
    "TABLE",
    "CABLE",
    "CABIN",
    "CAPER",
    "TAPER",
    "PAPER",
    # 7-letter words
    "CABBAGE",
    "BAGGAGE",
    "PACKAGE",
    # 11-letter words
    "ABRACADABRA",
    "HOCUSPOCUS",
]


class TestHybridIntegration:
    """Test HybridAutofill integration."""

    @pytest.fixture
    def word_list(self):
        """Create a sample word list for testing."""
        return WordList(_WORDS)

    @pytest.fixture
    def small_grid(self):
        """Create a small grid for testing."""
        grid = Grid(11)
        grid.set_black_square(5, 5)
        return grid

    @pytest.fixture
    def pattern_matcher_trie(self, word_list):
        """Create a trie pattern matcher."""
        return TriePatternMatcher(word_list)

    def test_init(self, small_grid, word_list, pattern_matcher_trie):
        """Test creating HybridAutofill solver."""
        hybrid = HybridAutofill(small_grid, word_list, pattern_matcher_trie)

        assert hybrid.grid == small_grid
        assert hybrid.word_list == word_list
        assert hybrid.min_score == 0
        assert hybrid.beam_width == 5
        assert hybrid.max_repair_iterations == 500

    def test_init_custom_params(self, small_grid, word_list, pattern_matcher_trie):
        """Test creating solver with custom parameters."""
        hybrid = HybridAutofill(
            small_grid,
            word_list,
            pattern_matcher_trie,
            min_score=20,
            beam_width=3,
            max_repair_iterations=100,
        )

        assert hybrid.min_score == 20
        assert hybrid.beam_width == 3
        assert hybrid.max_repair_iterations == 100

    def test_fill_invalid_timeout(self, small_grid, word_list, pattern_matcher_trie):
        """Test that timeout < 30 raises ValueError."""
        hybrid = HybridAutofill(small_grid, word_list, pattern_matcher_trie)

        with pytest.raises(ValueError, match="timeout must be ≥30 seconds"):
            hybrid.fill(timeout=20)

    def test_fill_invalid_timeout_ratios(self, small_grid, word_list, pattern_matcher_trie):
        """Test that invalid timeout ratios raise ValueError."""
        hybrid = HybridAutofill(small_grid, word_list, pattern_matcher_trie)

        with pytest.raises(ValueError, match="must be ≤1.0"):
            hybrid.fill(timeout=60, beam_timeout_ratio=0.8, repair_timeout_ratio=0.5)

    def test_fill_already_complete_grid(self):
        """A complete grid of list words, none repeated, is returned as it is."""
        words = ["CAT", "ORE", "WED", "COW", "ARE", "TED"]
        grid = Grid.from_dict({"size": 3, "grid": [list(w) for w in words[:3]]}, strict_size=False)
        word_list = WordList([(w, 50) for w in words])
        result = HybridAutofill(grid, word_list, TriePatternMatcher(word_list), min_score=0).fill(timeout=30)

        assert result.success is True
        assert (result.slots_filled, result.total_slots) == (6, 6)
        assert result.grid.to_dict()["grid"] == [list(w) for w in words[:3]]

    def test_hybrid_vs_beam_alone(self, word_list, pattern_matcher_trie):
        """Test that hybrid performs at least as well as beam alone."""
        # Create simple grid
        grid = Grid(11)
        # Make most of it black to simplify
        for row in range(11):
            for col in range(11):
                if row < 3 and col < 3:
                    pass  # Leave white
                elif row == 1 and col == 1:
                    grid.set_black_square(row, col, enforce_symmetry=False)
                else:
                    grid.set_black_square(row, col, enforce_symmetry=False)

        # Both solvers draw from the module-level RNG unseeded
        # (`iterative_repair.py` and `beam_search/selection/value_ordering.py`
        # both call random.shuffle), so running them back to back samples two
        # INDEPENDENT searches. Hybrid ≥ an independent beam run is not a
        # property the code guarantees, and asserting it is a coin flip.
        #
        # Seeding both identically makes hybrid's own phase-1 beam reproduce the
        # standalone beam run, so what this asserts is hybrid's actual contract:
        # it returns the better of its beam and repair phases
        # (`hybrid_autofill.py:200-215`), never worse than the beam it ran.
        #
        # Restore the RNG afterwards — a leaked seed would silently make every
        # later stochastic test in this process deterministic.
        rng_state = random.getstate()
        try:
            # Run beam search alone
            random.seed(_COMPARISON_SEED)
            beam = BeamSearchAutofill(grid.clone(), word_list, pattern_matcher_trie, beam_width=3)
            beam_result = beam.fill(timeout=20)

            # Run hybrid (beam + repair) from the same RNG position
            random.seed(_COMPARISON_SEED)
            hybrid = HybridAutofill(grid.clone(), word_list, pattern_matcher_trie, beam_width=3)
            hybrid_result = hybrid.fill(timeout=30)
        finally:
            random.setstate(rng_state)

        # Hybrid should be at least as good as the beam phase it ran
        assert (
            hybrid_result.slots_filled >= beam_result.slots_filled
        ), f"Hybrid ({hybrid_result.slots_filled}) should be ≥ beam ({beam_result.slots_filled})"

    def test_timeout_allocation(self, small_grid, word_list, pattern_matcher_trie):
        """Test that timeout is allocated correctly between phases."""
        hybrid = HybridAutofill(small_grid, word_list, pattern_matcher_trie, beam_width=2)

        # beam_timeout is capped at min(beam_cap, int(timeout * beam_timeout_ratio)) = 21s here;
        # repair_timeout is whatever remains of the 30s budget after beam actually finishes
        # (beam typically returns well before its cap, so repair gets most of the 30s -- see
        # hybrid_autofill.py:_compute_beam_cap and the repair_timeout calculation in fill()).
        result = hybrid.fill(timeout=30, beam_timeout_ratio=0.7, repair_timeout_ratio=0.3)

        # Just verify it completes without error
        assert isinstance(result.time_elapsed, float)
        assert result.time_elapsed <= 30 * 1.2  # Within 20% tolerance

    def test_fill_simple_grid(self, word_list, pattern_matcher_trie):
        """Test filling a simple grid end-to-end."""
        # Create very simple grid (3x3 with one black square)
        grid = Grid(11)
        # Make most of it black to simplify
        for row in range(11):
            for col in range(11):
                if row < 3 and col < 3:
                    pass  # Leave white
                elif row == 1 and col == 1:
                    grid.set_black_square(row, col, enforce_symmetry=False)
                else:
                    grid.set_black_square(row, col, enforce_symmetry=False)

        hybrid = HybridAutofill(
            grid,
            word_list,
            pattern_matcher_trie,
            beam_width=3,
            max_repair_iterations=50,
        )

        result = hybrid.fill(timeout=30)

        # Should make some progress
        assert result.slots_filled > 0, f"Expected some slots filled, got {result.slots_filled}"
        assert result.time_elapsed < 30.0


# One hybrid fill shared by the five tests below.
#
# HybridAutofill.fill refuses a timeout under 30s, and this grid (11x11, one
# black square) can never be completed from a three-word list, so every fill
# on it runs the full 30s. These five tests each ran their own identical fill,
# which made this file 3 of the default suite's 7 serial minutes and kept the
# pre-push gate past the point where pushes got skipped. They only read the
# result, so one fill serves all of them.
#
# xdist_group keeps the class on one worker under `--dist loadgroup` (the
# pre-push hook and CI's unit step), so the fill runs once per run there too.
# Under plain `--dist load` each worker that draws one of these tests builds
# its own copy: correct, just slower.
@pytest.mark.xdist_group("hybrid_unfillable_fill")
class TestHybridUnfillableFill:
    """Properties of one 30s hybrid fill on a grid that cannot be completed."""

    @pytest.fixture(scope="class")
    def fill_run(self):
        """Run the fill once, timing it and capturing the phase-1/phase-2 handoff.

        Intercepts the boundary two ways, since `beam_result` is never exposed by
        `HybridAutofill.fill()`:
        - wraps `BeamSearchAutofill.fill` to capture the `FillResult.grid` phase 1 produced
          (and a snapshot of its cells taken right after phase 1 finishes)
        - wraps `IterativeRepair.__init__` to capture the grid object phase 2 receives

        Both wrappers delegate to the originals, so the fill itself is unchanged.
        """
        word_list = WordList(_WORDS)
        grid = Grid(11)
        grid.set_black_square(5, 5)
        captured = {}

        original_beam_fill = BeamSearchAutofill.fill
        original_repair_init = IterativeRepair.__init__

        def capturing_beam_fill(self, *args, **kwargs):
            result = original_beam_fill(self, *args, **kwargs)
            captured["beam_grid"] = result.grid
            captured["beam_cells_snapshot"] = result.grid.cells.copy()
            return result

        def capturing_repair_init(self, grid_arg, *args, **kwargs):
            captured["repair_grid"] = grid_arg
            original_repair_init(self, grid_arg, *args, **kwargs)

        with pytest.MonkeyPatch.context() as mp:
            mp.setattr(BeamSearchAutofill, "fill", capturing_beam_fill)
            mp.setattr(IterativeRepair, "__init__", capturing_repair_init)
            hybrid = HybridAutofill(
                grid,
                word_list,
                TriePatternMatcher(word_list),
                beam_width=2,
                max_repair_iterations=50,
            )
            start = time.time()
            captured["result"] = hybrid.fill(timeout=30)
            captured["elapsed"] = time.time() - start
        return captured

    def test_fill_result_structure(self, fill_run):
        """Test that fill returns proper FillResult."""
        result = fill_run["result"]

        assert isinstance(result.success, bool)
        assert isinstance(result.grid, Grid)
        assert isinstance(result.time_elapsed, float)
        assert isinstance(result.slots_filled, int)
        assert isinstance(result.total_slots, int)
        assert isinstance(result.problematic_slots, list)
        assert isinstance(result.iterations, int)

    def test_fill_respects_timeout(self, fill_run):
        """Should not exceed the 30s timeout by more than 20% (some overhead expected)."""
        assert fill_run["elapsed"] <= 30 * 1.2

    def test_fill_no_duplicate_words(self, fill_run):
        """Test that fill doesn't use duplicate words."""
        result_grid = fill_run["result"].grid
        words_in_grid = []
        for slot in result_grid.get_word_slots():
            pattern = result_grid.get_pattern_for_slot(slot)
            if "?" not in pattern:  # Only filled slots
                words_in_grid.append(pattern)

        assert len(words_in_grid) == len(set(words_in_grid)), f"Found duplicate words: {words_in_grid}"

    def test_repair_receives_cloned_grid_not_beam_grid(self, fill_run):
        """Phase 2 (IterativeRepair) must be handed an independently-owned clone of the
        phase-1 beam grid, not the beam grid object itself.

        Beam search alone can't complete this grid, so phase 2 is guaranteed to run.
        If phase 2 is holding the same object beam search returned, mutating it in place
        (as `IterativeRepair.fill` does) changes `beam_grid.cells` out from under phase 1's
        result -- exactly the aliasing bug in #13.
        """
        assert "beam_grid" in fill_run, "beam search never ran -- test setup invalid"
        assert "repair_grid" in fill_run, "phase 2 (repair) never ran -- test setup invalid, beam must have succeeded outright"

        assert fill_run["repair_grid"] is not fill_run["beam_grid"], (
            "IterativeRepair received the SAME grid object BeamSearchAutofill returned; "
            "phase 2 must receive an independently-owned clone (see Grid.clone())"
        )
        assert (fill_run["beam_grid"].cells == fill_run["beam_cells_snapshot"]).all(), (
            "beam_result.grid was mutated by phase 2 -- the grid handed to IterativeRepair "
            "aliases the beam-phase grid instead of being an independent clone"
        )

    def test_fill_result_slots_filled_matches_grid_state(self, fill_run):
        """Self-consistency guard: `slots_filled` must agree with what the returned grid
        actually contains, i.e. it can't be a stale count from a phase whose grid was later
        mutated by the other phase (the aliasing bug in #13).
        """
        result = fill_run["result"]
        assert result.slots_filled == len(result.grid.get_word_slots()) - len(result.grid.get_empty_slots())


class TestBeamTimeoutScaling:
    """Test that beam timeout scales with grid size."""

    def test_small_grid_gets_short_beam_timeout(self):
        """11x11 grid should get beam_cap=30."""
        assert HybridAutofill._compute_beam_cap(11) == 30

    def test_large_grid_gets_long_beam_timeout(self):
        """21x21 grid should get beam_cap=120."""
        assert HybridAutofill._compute_beam_cap(21) == 120

    def test_standard_grid_beam_timeout(self):
        """15x15 grid should get beam_cap=66."""
        assert HybridAutofill._compute_beam_cap(15) == 66

    def test_nonstandard_grid_beam_timeout(self):
        """19x19 grid should get beam_cap=102 (linear interpolation)."""
        assert HybridAutofill._compute_beam_cap(19) == 102


class TestHybridRepairReturnsNone:
    """
    Regression: hybrid must survive `IterativeRepair.fill()` returning None.

    Repair returns None when its restart-loop pause hook fires before restart 0,
    with `best_result` never populated — the convention `cli/src/cli.py` documents
    at its own None-guard ("treat it as a paused outcome ... so nothing below
    dereferences None"). Hybrid sits above the CLI in the call chain and had no
    such guard, so `repair_result.paused` raised AttributeError and the CLI exited 1.

    Reachable whenever the pause flag is still set when phase 2 starts, i.e. when
    the beam phase ends on its wall-clock cap before observing the pause. That is
    machine-speed dependent: it never fired locally and failed both `[hybrid]`
    parametrisations of the pause-resume seam gate on CI (run 32241543802).
    """

    @pytest.fixture
    def grid(self):
        grid = Grid(11)
        grid.set_black_square(5, 5)
        return grid

    @pytest.fixture
    def hybrid_with_stubbed_phases(self, monkeypatch, grid):
        """HybridAutofill whose beam phase makes progress and whose repair pauses at once."""
        from src.fill import hybrid_autofill as hybrid_module
        from src.fill.autofill import FillResult

        beam_output = FillResult(
            success=False,
            grid=grid,
            time_elapsed=1.0,
            slots_filled=7,
            total_slots=20,
            problematic_slots=[],
            iterations=3,
        )

        class _BeamStub:
            def __init__(self, *args, **kwargs):
                pass

            def fill(self, timeout=None):
                return beam_output

        class _RepairPausesBeforeFirstRestart:
            def __init__(self, *args, **kwargs):
                pass

            def fill(self, timeout=None):
                return None

        monkeypatch.setattr(hybrid_module, "BeamSearchAutofill", _BeamStub)
        monkeypatch.setattr(hybrid_module, "IterativeRepair", _RepairPausesBeforeFirstRestart)
        return HybridAutofill(grid, WordList(["CAT"]), None), beam_output

    def test_returns_a_paused_result_instead_of_raising(self, hybrid_with_stubbed_phases):
        hybrid, _ = hybrid_with_stubbed_phases

        result = hybrid.fill(timeout=30)

        assert result is not None, "hybrid dropped the pause instead of reporting it"
        assert result.paused is True

    def test_keeps_phase_one_progress(self, hybrid_with_stubbed_phases):
        """
        The beam grid must survive the pause. Returning None would reach the CLI's
        None-guard, which falls back to the pre-fill grid and silently discards
        every slot phase 1 filled.
        """
        hybrid, beam_output = hybrid_with_stubbed_phases

        result = hybrid.fill(timeout=30)

        assert result.slots_filled == beam_output.slots_filled
        assert result.grid is beam_output.grid
