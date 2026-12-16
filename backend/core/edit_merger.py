"""
Edit merger for pause/resume functionality.

Merges user edits into saved autofill state while maintaining consistency
and detecting unsolvable configurations.
"""

import logging
from dataclasses import dataclass
from typing import Dict, List, Set

logger = logging.getLogger(__name__)


@dataclass
class GridChanges:
    """Tracks changes between saved and edited grids."""

    filled_slots: List[int]  # Slot IDs that were completely filled by user
    emptied_slots: List[int]  # Slot IDs that were emptied by user
    modified_slots: List[int]  # Slot IDs where a complete word changed
    partial_slots: List[int]  # Slot IDs with letter-level (partial) edits
    new_words: Set[str]  # New words added by user
    removed_words: Set[str]  # Words removed by user
    cells_filled: int = 0  # Individual cells that went empty -> letter
    cells_emptied: int = 0  # Individual cells that went letter -> empty
    cells_changed: int = 0  # Individual cells that changed letter


class EditMerger:
    """
    Merges user edits into saved autofill state.

    Ensures that user edits are:
    1. Marked as locked (unchangeable during resume): the slots in the state's
       ``locked_slots`` and, when the state records its lock set, the cells in
       the grid's ``"locked"`` list
    2. Incorporated into constraint propagation
    3. Validated for solvability
    """

    def __init__(self):
        """Initialize edit merger."""
        self.logger = logging.getLogger(__name__)

    def merge_edits(
        self,
        saved_state,  # CSPState from state_manager
        edited_grid_dict: Dict,
        word_list=None,  # Optional: for validating new words
    ):
        """
        Merge user edits into saved state.

        Process:
        1. Detect changes (cells filled/emptied/modified)
        2. Mark new filled cells as locked
        3. Update domains to reflect new constraints
        4. Re-run AC-3 to prune incompatible words
        5. Validate: ensure domains not empty

        Args:
            saved_state: CSPState from StateManager
            edited_grid_dict: Grid.to_dict() result with user edits
            word_list: Optional WordList for validation

        Returns:
            Updated CSPState ready for resume

        Raises:
            ValueError: If edits create unsolvable state
        """
        from cli.src.core.grid import Grid
        from cli.src.fill.state_manager import CSPState

        # Load grids (allow non-standard sizes — the web fill always passes
        # --allow-nonstandard, so states can hold e.g. 5x5 grids)
        saved_grid = Grid.from_dict(saved_state.grid_dict, strict_size=False)
        edited_grid = Grid.from_dict(edited_grid_dict, strict_size=False)

        # Detect changes
        changes = self._detect_changes(saved_grid, edited_grid, saved_state.slot_list, saved_state.slot_id_map)

        self.logger.info(
            f"Detected changes: {len(changes.filled_slots)} filled, "
            f"{len(changes.emptied_slots)} emptied, "
            f"{len(changes.modified_slots)} modified, "
            f"{len(changes.partial_slots)} partially edited"
        )

        # Lock every complete word the user wrote: a newly filled slot and a replaced
        # word alike (audit ledger S4-7: replaced words were left out). The locked set
        # pins those slots' domains in _update_domains_with_edits; the resumed solver
        # only stores it (Autofill._resume_fill), so it does not decide what gets
        # filled. An emptied slot is not removed from it, and keeps its saved domain
        # there rather than getting fresh candidates. The review of #157 (2026-12-12,
        # finding 3) reports that this can leave a hole on resume; not reproduced,
        # and recorded as a gap, not a design choice.
        updated_locked = set(saved_state.locked_slots)
        updated_locked.update(changes.filled_slots)
        updated_locked.update(changes.modified_slots)

        # Update used words
        updated_used_words = set(saved_state.used_words)
        updated_used_words.update(changes.new_words)
        updated_used_words.difference_update(changes.removed_words)

        # Update domains based on new constraints
        updated_domains = self._update_domains_with_edits(saved_state, edited_grid, changes, updated_locked)

        # Validate solvability (only if we actually have domains to validate)
        has_domains = any(len(domain) > 0 for domain in updated_domains.values())

        if has_domains:
            validation_result = self._validate_state(updated_domains, saved_state.constraints, saved_state.slot_list)

            if not validation_result["is_valid"]:
                error_msg = "User edits create unsolvable configuration: " f"{validation_result['reason']}"
                self.logger.error(error_msg)
                raise ValueError(error_msg)

        # The edited grid arrives without locks. A state that records its locks (the
        # "locked" key) keeps them through the edit; one saved before that key existed
        # stays as it was, so nothing adds the key to it.
        updated_grid_dict = edited_grid_dict
        if "locked" in saved_state.grid_dict:
            updated_grid_dict = dict(edited_grid_dict)
            updated_grid_dict["locked"] = self._merged_locked_cells(saved_grid, edited_grid)

        # Create updated state
        updated_state = CSPState(
            grid_dict=updated_grid_dict,
            domains={k: list(v) for k, v in updated_domains.items()},
            constraints=saved_state.constraints,
            used_words=list(updated_used_words),
            slot_id_map=saved_state.slot_id_map,
            slot_list=saved_state.slot_list,
            slots_sorted=saved_state.slots_sorted,
            current_slot_index=saved_state.current_slot_index,
            iteration_count=saved_state.iteration_count,
            locked_slots=list(updated_locked),
            timestamp=saved_state.timestamp,
            random_seed=saved_state.random_seed,
            letter_frequency_table=saved_state.letter_frequency_table,
        )

        return updated_state

    @staticmethod
    def _merged_locked_cells(saved_grid, edited_grid) -> List[List[int]]:
        """
        The lock list the edited grid carries, as sorted ``[row, col]`` pairs.

        Saved locked cells that still hold a letter (the letter may have changed),
        plus every cell whose edited letter is non-empty and differs from the saved
        one (the user typed it); a letter outside the saved grid's size counts as
        typed. A black or empty cell is never listed: ``Grid.from_dict`` refuses a
        locked cell with no letter.
        """
        locked = set()
        for row in range(edited_grid.size):
            for col in range(edited_grid.size):
                if not edited_grid.has_letter(row, col):
                    continue
                if row >= saved_grid.size or col >= saved_grid.size:
                    locked.add((row, col))
                elif (row, col) in saved_grid.locked_cells or edited_grid.get_cell(row, col) != saved_grid.get_cell(row, col):
                    locked.add((row, col))
        return [[row, col] for row, col in sorted(locked)]

    def _detect_changes(self, saved_grid, edited_grid, slot_list: List[Dict], slot_id_map: Dict) -> GridChanges:
        """
        Detect what changed between grids.

        Args:
            saved_grid: Original grid
            edited_grid: Grid with user edits
            slot_list: List of all slots
            slot_id_map: Mapping of (row, col, direction) to slot_id

        Returns:
            GridChanges object
        """
        import json

        filled_slots = []
        emptied_slots = []
        modified_slots = []
        partial_slots = []
        new_words = set()
        removed_words = set()

        # Check each slot for changes
        for slot in slot_list:
            row, col, direction = slot["row"], slot["col"], slot["direction"]

            # Get patterns from both grids
            saved_pattern = saved_grid.get_pattern_for_slot(slot)
            edited_pattern = edited_grid.get_pattern_for_slot(slot)

            # Get slot ID
            slot_key = json.dumps([row, col, direction])
            slot_id = slot_id_map.get(slot_key)

            if slot_id is None:
                continue

            # Detect changes
            saved_has_gaps = "?" in saved_pattern
            edited_has_gaps = "?" in edited_pattern

            if saved_has_gaps and not edited_has_gaps:
                # Slot was filled
                filled_slots.append(slot_id)
                new_words.add(edited_pattern)

            elif not saved_has_gaps and edited_has_gaps:
                # Slot was emptied
                emptied_slots.append(slot_id)
                removed_words.add(saved_pattern)

            elif not saved_has_gaps and not edited_has_gaps and saved_pattern != edited_pattern:
                # Slot content was modified
                modified_slots.append(slot_id)
                removed_words.add(saved_pattern)
                new_words.add(edited_pattern)

            elif saved_has_gaps and edited_has_gaps and saved_pattern != edited_pattern:
                # Letter-level edit: the slot still has gaps but individual
                # cells changed (e.g. '.' -> 'Q' inside an unfinished word).
                # These used to be silently dropped, so edit summaries
                # reported zero changes for partial-word edits.
                partial_slots.append(slot_id)

        # Cell-level diff (counts each changed cell exactly once)
        cells_filled = 0
        cells_emptied = 0
        cells_changed = 0
        saved_cells = saved_grid.to_dict()["grid"]
        edited_cells = edited_grid.to_dict()["grid"]
        for saved_row, edited_row in zip(saved_cells, edited_cells):
            for saved_cell, edited_cell in zip(saved_row, edited_row):
                saved_letter = saved_cell if saved_cell not in (".", "#", "") else ""
                edited_letter = edited_cell if edited_cell not in (".", "#", "") else ""
                if saved_letter == edited_letter:
                    continue
                if not saved_letter and edited_letter:
                    cells_filled += 1
                elif saved_letter and not edited_letter:
                    cells_emptied += 1
                else:
                    cells_changed += 1

        return GridChanges(
            filled_slots=filled_slots,
            emptied_slots=emptied_slots,
            modified_slots=modified_slots,
            partial_slots=partial_slots,
            new_words=new_words,
            removed_words=removed_words,
            cells_filled=cells_filled,
            cells_emptied=cells_emptied,
            cells_changed=cells_changed,
        )

    def _update_domains_with_edits(
        self, saved_state, edited_grid, changes: GridChanges, locked_slots: Set[int]
    ) -> Dict[int, Set[str]]:
        """
        Update domains based on new constraints from edits.

        Args:
            saved_state: Original CSPState
            edited_grid: Grid with user edits
            changes: Detected changes
            locked_slots: Slots that are now locked

        Returns:
            Updated domains (slot_id -> set of valid words)
        """
        # Start with saved domains (convert lists to sets)
        updated_domains = {int(slot_id): set(words) for slot_id, words in saved_state.domains.items()}

        # For filled/modified slots, set domain to single word
        for slot_id in changes.filled_slots + changes.modified_slots:
            if slot_id in locked_slots:
                slot = saved_state.slot_list[slot_id]
                pattern = edited_grid.get_pattern_for_slot(slot)
                if "?" not in pattern:
                    # Set domain to just this word
                    updated_domains[slot_id] = {pattern}

        # For partially edited slots, prune the domain to words compatible
        # with the edited letters (pattern letters must match, '?' is a gap)
        for slot_id in changes.partial_slots:
            if slot_id not in updated_domains:
                continue
            slot = saved_state.slot_list[slot_id]
            pattern = edited_grid.get_pattern_for_slot(slot)
            updated_domains[slot_id] = {
                word
                for word in updated_domains[slot_id]
                if len(word) == len(pattern) and all(p == "?" or p == w for p, w in zip(pattern, word))
            }

        # For emptied slots, keep original domain
        # (will be recomputed during AC-3 if needed)

        # Run constraint propagation to update dependent domains
        updated_domains = self._propagate_constraints(
            updated_domains, saved_state.constraints, edited_grid, saved_state.slot_list
        )

        return updated_domains

    def _propagate_constraints(
        self,
        domains: Dict[int, Set[str]],
        constraints: Dict[int, List],
        grid,
        slot_list: List[Dict],
    ) -> Dict[int, Set[str]]:
        """
        Propagate constraints using AC-3 algorithm.

        Prunes domains based on arc consistency.

        Args:
            domains: Current domains
            constraints: Constraint graph
            grid: Current grid state
            slot_list: List of all slots

        Returns:
            Updated domains after constraint propagation
        """
        from collections import deque

        # Initialize queue with all arcs
        queue = deque()
        for slot_id in domains:
            if slot_id in constraints:
                for other_slot, pos1, pos2 in constraints[slot_id]:
                    queue.append((slot_id, other_slot, pos1, pos2))

        # AC-3 algorithm
        while queue:
            slot_id, other_slot, pos1, pos2 = queue.popleft()

            if self._revise(domains, slot_id, other_slot, pos1, pos2):
                # Domain was revised, re-check neighbors
                if slot_id in constraints:
                    for neighbor_slot, n_pos1, n_pos2 in constraints[slot_id]:
                        if neighbor_slot != other_slot:
                            queue.append((neighbor_slot, slot_id, n_pos2, n_pos1))

        return domains

    def _revise(
        self,
        domains: Dict[int, Set[str]],
        slot_id: int,
        other_slot: int,
        pos1: int,
        pos2: int,
    ) -> bool:
        """
        Revise domain of slot_id based on constraint with other_slot.

        Args:
            domains: Current domains
            slot_id: Slot to revise
            other_slot: Constraining slot
            pos1: Position in slot_id
            pos2: Position in other_slot

        Returns:
            True if domain was revised, False otherwise
        """
        revised = False

        if slot_id not in domains or other_slot not in domains:
            return False

        words_to_remove = set()

        for word in domains[slot_id]:
            # Check if this word is compatible with any word in other_slot
            compatible = False

            for other_word in domains[other_slot]:
                # Check if letters match at intersection
                if len(word) > pos1 and len(other_word) > pos2:
                    if word[pos1] == other_word[pos2]:
                        compatible = True
                        break

            if not compatible:
                words_to_remove.add(word)
                revised = True

        # Remove incompatible words
        domains[slot_id] -= words_to_remove

        return revised

    def _validate_state(
        self,
        domains: Dict[int, Set[str]],
        constraints: Dict[int, List],
        slot_list: List[Dict],
    ) -> Dict[str, any]:
        """
        Validate that state is still solvable.

        Args:
            domains: Updated domains
            constraints: Constraint graph
            slot_list: List of all slots

        Returns:
            Dictionary with:
            - is_valid: bool
            - reason: str (if not valid)
            - empty_domains: list of slot IDs with empty domains
        """
        empty_domains = []

        for slot_id, domain in domains.items():
            if len(domain) == 0:
                empty_domains.append(slot_id)

        if empty_domains:
            # Get slot info for error message
            slot_info = []
            for slot_id in empty_domains[:3]:  # Show first 3
                if slot_id < len(slot_list):
                    slot = slot_list[slot_id]
                    slot_info.append(f"({slot['row']},{slot['col']}) {slot['direction']}")

            return {
                "is_valid": False,
                "reason": f"Empty domains for slots: {', '.join(slot_info)}",
                "empty_domains": empty_domains,
            }

        return {"is_valid": True, "reason": None, "empty_domains": []}

    def get_edit_summary(
        self,
        saved_grid_dict: Dict,
        edited_grid_dict: Dict,
        slot_list: List[Dict],
        slot_id_map: Dict,
    ) -> Dict:
        """
        Get summary of edits without full merge.

        Useful for showing user what changes were made.

        Args:
            saved_grid_dict: Original grid
            edited_grid_dict: Edited grid
            slot_list: List of slots
            slot_id_map: Slot ID mapping

        Returns:
            Dictionary with edit summary
        """
        from cli.src.core.grid import Grid

        saved_grid = Grid.from_dict(saved_grid_dict, strict_size=False)
        edited_grid = Grid.from_dict(edited_grid_dict, strict_size=False)

        changes = self._detect_changes(saved_grid, edited_grid, slot_list, slot_id_map)

        return {
            "filled_count": len(changes.filled_slots),
            "emptied_count": len(changes.emptied_slots),
            # Letter-level (partial-word) edits count as modifications too —
            # they used to be invisible, reporting zero changes.
            "modified_count": len(changes.modified_slots) + len(changes.partial_slots),
            "partial_count": len(changes.partial_slots),
            "cells_filled": changes.cells_filled,
            "cells_emptied": changes.cells_emptied,
            "cells_changed": changes.cells_changed,
            "new_words": list(changes.new_words),
            "removed_words": list(changes.removed_words),
        }
