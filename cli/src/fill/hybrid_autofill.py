"""
Hybrid autofill combining beam search and iterative repair.

Two-phase approach: beam search (20% of timeout, capped per grid size)
then iterative repair (remaining time). Returns best result from either phase.
"""

from __future__ import annotations

import time
from typing import TYPE_CHECKING, Optional

if TYPE_CHECKING:
    from .autofill import FillResult

from ..core.grid import Grid
from .beam_search_autofill import BeamSearchAutofill
from .iterative_repair import IterativeRepair
from .pattern_matcher import PatternMatcher
from .word_list import WordList


class HybridAutofill:
    """
    Hybrid solver: beam search then iterative repair.

    Phase 1: Beam search with 20% of timeout (capped by grid size).
    Phase 2: Iterative repair with remaining time.
    Returns best result from either phase.
    """

    def __init__(
        self,
        grid: Grid,
        word_list: WordList,
        pattern_matcher: PatternMatcher,
        min_score: int = 0,
        beam_width: int = 5,
        max_repair_iterations: int = 500,
        progress_reporter=None,
        theme_entries=None,
        theme_words=None,
        all_valid_words: set = None,
        pause_controller=None,
        task_id=None,
    ):
        """
        Initialize hybrid autofill solver.

        Args:
            grid: Grid to fill
            word_list: Available words
            pattern_matcher: Pattern matching engine
            min_score: Minimum word quality score (default: 0)
            beam_width: Beam search parameter (default: 5)
            max_repair_iterations: Repair parameter (default: 500)
            progress_reporter: Optional progress reporting
            theme_entries: Dict of theme entries {(row, col, direction): word} (optional)
            theme_words: Set of words from theme wordlist to prioritize (optional)
            all_valid_words: Set of valid words from the loaded wordlists (for validation only)
            pause_controller: Optional PauseController — forwarded to both phases so a
                pause in either beam (Phase 1) or repair (Phase 2) stops the hybrid run
        """
        self.grid = grid
        self.word_list = word_list
        self.pattern_matcher = pattern_matcher
        self.min_score = min_score
        self.beam_width = beam_width
        self.max_repair_iterations = max_repair_iterations
        self.progress_reporter = progress_reporter
        self.theme_entries = theme_entries
        self.all_valid_words = all_valid_words or set()
        self.theme_words = theme_words or set()
        self.pause_controller = pause_controller
        self.task_id = task_id

    @staticmethod
    def _compute_beam_cap(size: int) -> int:
        """Compute beam timeout cap for a given grid size.

        Linear scale: 30s at size 11, +9s per size step, max 120s (see the
        formula in the return statement below).
        """
        return min(120, max(30, (size - 11) * 9 + 30))

    def fill(
        self,
        timeout: int = 300,
        beam_timeout_ratio: float = 0.2,
        repair_timeout_ratio: float = 0.8,
    ) -> FillResult:
        """
        Fill grid using hybrid approach.

        Args:
            timeout: Total time budget in seconds (minimum 30)
            beam_timeout_ratio: Fraction of time for beam search (default: 0.2)
            repair_timeout_ratio: Fraction of time for repair (default: 0.8)

        Returns:
            FillResult with best solution found

        Raises:
            ValueError: If timeout < 30 or beam_timeout_ratio + repair_timeout_ratio > 1.0
        """

        # Validate parameters
        if timeout < 30:
            raise ValueError(f"timeout must be ≥30 seconds for hybrid, got {timeout}")
        if beam_timeout_ratio + repair_timeout_ratio > 1.0:
            raise ValueError(
                "beam_timeout_ratio + repair_timeout_ratio must be ≤1.0, "
                f"got {beam_timeout_ratio} + {repair_timeout_ratio} = "
                f"{beam_timeout_ratio + repair_timeout_ratio}"
            )

        overall_start = time.time()

        if not self.grid.get_empty_slots():
            # A full grid (a run paused in its repair phase) leaves beam nothing to place,
            # and beam would report 0 of 0 slots as a success, whatever the grid holds.
            return self._repair(self.grid, timeout)

        # Scale beam timeout cap with grid size (linear: 30s at size 11, +9s per size step, max 120s)
        beam_cap = self._compute_beam_cap(self.grid.size)
        beam_timeout = min(beam_cap, max(10, int(timeout * beam_timeout_ratio)))

        # Phase 1: Beam Search
        if self.progress_reporter:
            self.progress_reporter.update(0, "Phase 1: Beam search")

        beam_search = BeamSearchAutofill(
            self.grid.clone(),  # Clone to avoid modifying original
            self.word_list,
            self.pattern_matcher,
            beam_width=self.beam_width,
            min_score=self.min_score,
            progress_reporter=self.progress_reporter,
            theme_entries=self.theme_entries,
            theme_words=self.theme_words,
            pause_controller=self.pause_controller,
            task_id=self.task_id,
        )

        beam_result = beam_search.fill(timeout=beam_timeout)

        # Phase-1 pause: stop here, don't proceed to repair.
        if beam_result.paused:
            return beam_result

        # Early exit if beam search succeeded
        if beam_result.success:
            if self.progress_reporter:
                self.progress_reporter.update(
                    100,
                    f"Beam search complete: {beam_result.slots_filled}/{beam_result.total_slots}",
                )
            beam_result.time_elapsed = time.time() - overall_start
            return beam_result

        # Phase 2 budget: whatever remains of the OVERALL budget after the
        # beam phase actually finished (the beam phase used to be able to
        # overrun massively while repair still claimed its full share)
        repair_timeout = max(10, int(timeout - (time.time() - overall_start)))

        # Phase 2: Iterative Repair (start from beam result)
        if self.progress_reporter:
            self.progress_reporter.update(
                70,
                f"Phase 2: Repair ({beam_result.slots_filled}/{beam_result.total_slots} filled)",
            )

        # Use beam result grid as starting point. Clone: IterativeRepair mutates
        # its grid in place (restart paths + final best-grid writeback), and
        # beam_result.grid must stay intact in case the caller's best-of compare
        # below picks the beam result over the repair result.
        repair_result = self._repair(beam_result.grid.clone(), repair_timeout)

        # Phase-2 pause: return it directly so the slot-count best-of compare below
        # doesn't mask the paused flag.
        #
        # None is repair's "paused before restart 0" signal -- its restart-loop pause
        # hook breaks with best_result never populated. cli.py's own None-guard
        # documents that convention, but it sits BELOW this call: dereferencing
        # repair_result here raised AttributeError and the CLI exited 1 (CI run
        # 32241543802). Reachable whenever the beam phase ends on its wall-clock cap
        # before observing a pause, leaving the flag set when phase 2 starts -- which
        # is machine-speed dependent, so it never fired locally.
        #
        # Report the pause on the beam result rather than passing None down: the CLI's
        # None fallback resets to the pre-fill grid, discarding every slot phase 1
        # filled.
        if repair_result is None:
            beam_result.paused = True
            beam_result.time_elapsed = time.time() - overall_start
            return beam_result

        if repair_result.paused:
            return repair_result

        # Return best result
        if repair_result.success:
            # Repair succeeded - use it
            if self.progress_reporter:
                self.progress_reporter.update(
                    100,
                    f"Repair complete: {repair_result.slots_filled}/{repair_result.total_slots}",
                )
            best = repair_result
        elif _unfilled_slots(repair_result.grid) <= _unfilled_slots(beam_result.grid):
            # Repair improved or maintained - use it
            if self.progress_reporter:
                self.progress_reporter.update(
                    100,
                    f"Repair improved: {repair_result.slots_filled}/{repair_result.total_slots}",
                )
            best = repair_result
        else:
            # Beam was better - use beam result
            if self.progress_reporter:
                self.progress_reporter.update(
                    100,
                    f"Beam best: {beam_result.slots_filled}/{beam_result.total_slots}",
                )
            best = beam_result

        # The beam phase has a share of the time only: how the run ended is how repair ended.
        best.ended = repair_result.ended

        # Report the TOTAL wall time (beam + repair), not just the last phase
        best.time_elapsed = time.time() - overall_start
        return best

    def _repair(self, grid, timeout: int) -> Optional[FillResult]:
        """Run the repair phase on ``grid``, in place; None is repair's early-pause signal."""
        repair = IterativeRepair(
            grid,
            self.word_list,
            self.pattern_matcher,
            min_score=self.min_score,
            max_iterations=self.max_repair_iterations,
            progress_reporter=self.progress_reporter,
            theme_entries=self.theme_entries,
            theme_words=self.theme_words,
            all_valid_words=self.all_valid_words,
            pause_controller=self.pause_controller,
        )
        return repair.fill(timeout=timeout)


def _unfilled_slots(grid) -> int:
    """Word slots in `grid` that still hold an empty cell.

    The best-of compare uses this rather than the two results' slots_filled,
    which count over different slot sets: beam's over the slots empty when it
    started (theme slots excluded), repair's over every word slot. Comparing
    those picked repair whenever the grid was partly prefilled, even when it had
    stripped words and ended with more empty slots than beam.
    """
    return sum(1 for slot in grid.get_word_slots() if "?" in grid.get_pattern_for_slot(slot))
