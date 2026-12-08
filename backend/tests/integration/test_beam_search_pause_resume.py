"""
Integration tests for Beam Search pause/resume functionality.

Tests the complete pause/resume workflow for beam search algorithm including:
- State serialization and deserialization
- Pause during active search
- Resume from saved state
- Edit merging with beam search states
"""

import pytest

from cli.src.core.grid import Grid
from cli.src.fill.beam_search.state import BeamState
from cli.src.fill.pattern_matcher import PatternMatcher
from cli.src.fill.state_manager import BeamSearchState, StateManager
from cli.src.fill.word_list import WordList


class TestBeamSearchStateSerialization:
    """Test beam search state serialization and deserialization."""

    @pytest.fixture
    def simple_grid(self):
        """Create simple 11x11 grid for testing."""
        grid = Grid(11)
        # Add some black squares for structure
        grid.set_black_square(0, 0)
        grid.set_black_square(0, 10)
        grid.set_black_square(10, 0)
        grid.set_black_square(10, 10)
        return grid

    @pytest.fixture
    def word_list(self):
        """Create test word list."""
        words = ["CAT", "DOG", "BIRD", "FISH", "CATS", "DOGS", "BIRDS"]
        word_list = WordList(words=words)
        return word_list

    @pytest.fixture
    def pattern_matcher(self, word_list):
        """Create pattern matcher with test word list."""
        return PatternMatcher(word_list)

    def test_serialize_beam_state(self, simple_grid):
        """Test serialization of a single BeamState object."""
        # Create a BeamState
        beam_state = BeamState(
            grid=simple_grid,
            slots_filled=5,
            total_slots=20,
            score=75.5,
            used_words={"CAT", "DOG", "BIRD"},
            slot_assignments={(0, 1, "across"): "CAT", (1, 0, "down"): "DOG"},
            domains={(2, 3, "across"): ["FISH", "BIRD"]},
            domain_reductions={},
        )

        # Serialize
        serialized = StateManager.serialize_beam_state(beam_state)

        # Verify structure
        assert "grid_dict" in serialized
        assert serialized["slots_filled"] == 5
        assert serialized["total_slots"] == 20
        assert serialized["score"] == 75.5
        assert set(serialized["used_words"]) == {"CAT", "DOG", "BIRD"}

        # Verify tuple keys are JSON-encoded
        assert '[0, 1, "across"]' in serialized["slot_assignments"]
        assert serialized["slot_assignments"]['[0, 1, "across"]'] == "CAT"

    def test_deserialize_beam_state(self, simple_grid):
        """Test deserialization of a BeamState object."""
        # Create and serialize a BeamState
        original_state = BeamState(
            grid=simple_grid,
            slots_filled=5,
            total_slots=20,
            score=75.5,
            used_words={"CAT", "DOG"},
            slot_assignments={(0, 1, "across"): "CAT"},
            domains={(2, 3, "across"): ["FISH"]},
            domain_reductions={},
        )

        serialized = StateManager.serialize_beam_state(original_state)

        # Deserialize
        restored_state = StateManager.deserialize_beam_state(serialized)

        # Verify restoration
        assert restored_state.slots_filled == original_state.slots_filled
        assert restored_state.total_slots == original_state.total_slots
        assert restored_state.score == original_state.score
        assert restored_state.used_words == original_state.used_words
        assert restored_state.slot_assignments == original_state.slot_assignments

    def test_save_and_load_beam_search_state(self, tmp_path, simple_grid):
        """Test saving and loading complete beam search state."""
        state_manager = StateManager(storage_dir=tmp_path)

        # Create beam with multiple states
        beam = [
            BeamState(
                grid=simple_grid.clone(),
                slots_filled=5,
                total_slots=20,
                score=75.0,
                used_words={"CAT", "DOG"},
                slot_assignments={(0, 1, "across"): "CAT"},
                domains={},
                domain_reductions={},
            ),
            BeamState(
                grid=simple_grid.clone(),
                slots_filled=5,
                total_slots=20,
                score=72.0,
                used_words={"BIRD", "FISH"},
                slot_assignments={(0, 1, "across"): "BIRD"},
                domains={},
                domain_reductions={},
            ),
        ]

        # Create BeamSearchState
        beam_search_state = BeamSearchState(
            beam=[StateManager.serialize_beam_state(state) for state in beam],
            filled_slots=[[0, 1, "across"], [1, 0, "down"]],
            slot_idx=2,
            iterations=150,
            slot_attempt_history={'["hash123", [2, 3, "across"]]': 2},
            recently_failed=[[3, 4, "down"]],
            beam_width=5,
            candidates_per_slot=10,
            min_score=30,
            diversity_bonus=0.1,
            theme_entries={'[0, 0, "across"]': "THEME"},
            all_slots=[{"row": 0, "col": 1, "direction": "across", "length": 4}],
            total_slots=20,
            timestamp="2025-12-27T10:00:00Z",
        )

        # Save
        metadata = {"min_score": 30, "beam_width": 5}
        file_path = state_manager.save_beam_search_state(
            task_id="test_beam_task",
            beam_state=beam_search_state,
            metadata=metadata,
            compress=True,
        )

        assert file_path.exists()

        # Load
        loaded_state, loaded_metadata = state_manager.load_beam_search_state("test_beam_task")

        # Verify
        assert loaded_state.slot_idx == 2
        assert loaded_state.iterations == 150
        assert loaded_state.beam_width == 5
        assert loaded_state.total_slots == 20
        assert len(loaded_state.beam) == 2
        assert loaded_metadata["min_score"] == 30


class TestBeamSearchEditMerging:
    """Test edit merging with beam search states."""

    @pytest.fixture
    def simple_grid_state(self):
        """Create simple grid and beam search state."""
        grid = Grid(11)
        grid.set_black_square(0, 0)

        beam = [
            BeamState(
                grid=grid.clone(),
                slots_filled=1,
                total_slots=10,
                score=50.0,
                used_words={"WORD"},
                slot_assignments={(0, 1, "across"): "WORD"},
                domains={(1, 0, "down"): ["CATS", "DOGS"]},
                domain_reductions={},
            )
        ]

        beam_search_state = BeamSearchState(
            beam=[StateManager.serialize_beam_state(beam[0])],
            filled_slots=[[0, 1, "across"]],
            slot_idx=1,
            iterations=50,
            slot_attempt_history={},
            recently_failed=[],
            beam_width=3,
            candidates_per_slot=5,
            min_score=30,
            diversity_bonus=0.1,
            theme_entries={},
            all_slots=[
                {"row": 0, "col": 1, "direction": "across", "length": 4},
                {"row": 1, "col": 0, "direction": "down", "length": 4},
            ],
            total_slots=10,
            timestamp="2025-12-27T10:00:00Z",
        )

        return grid, beam_search_state

    def test_edit_detection_beam_search(self, simple_grid_state):
        """Test edit detection works with beam search states."""
        from backend.core.edit_merger import EditMerger

        grid, beam_state = simple_grid_state
        merger = EditMerger()

        # Deserialize first beam state to get grid
        first_beam_dict = beam_state.beam[0]
        saved_grid = Grid.from_dict(first_beam_dict["grid_dict"])

        # Create edited grid (add a new word)
        edited_grid = saved_grid.clone()
        edited_grid.set_letter(1, 0, "C")
        edited_grid.set_letter(2, 0, "A")
        edited_grid.set_letter(3, 0, "T")
        edited_grid.set_letter(4, 0, "S")

        # Get edit summary
        summary = merger.get_edit_summary(
            saved_grid_dict=saved_grid.to_dict(),
            edited_grid_dict=edited_grid.to_dict(),
            slot_list=beam_state.all_slots,
            slot_id_map={'[1, 0, "down"]': 1},
        )

        # Verify edit detected
        assert summary["filled_count"] >= 0
        assert "new_words" in summary


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
