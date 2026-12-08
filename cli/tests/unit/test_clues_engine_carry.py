"""
Unit tests for engine_clues / store_carried_clues (clue-authoring spec 0.1.4,
section 3.5): how a grid file's `clues` reach a pause state's metadata.

The beam orchestrator's own pause save, and HybridAutofill's forwarding of
``carried_clues`` to it, were removed with the orchestrator's unreachable
beam-state writer (#36); every repair/beam/hybrid pause state is the CLI's
degenerate save, whose clue carry the integration tests cover.
"""

from cli.src.core.clues import NULL_CLUES, engine_clues, store_carried_clues

CLUES = {
    "0,0,across": {"text": "Opening entry", "answer": "???"},
    "5,5,down": {"text": "Orphaned", "answer": "XY"},
}
# --- engine_clues / store_carried_clues: absent, null, map -------------------


def stored(carry):
    metadata = {}
    store_carried_clues(metadata, engine_clues(carry))
    return metadata


def test_engine_clues_is_none_for_an_absent_key():
    assert engine_clues({}) is None


def test_engine_clues_is_the_null_sentinel_for_a_null_value():
    assert engine_clues({"clues": None}) is NULL_CLUES


def test_engine_clues_passes_a_map_through():
    assert engine_clues({"clues": CLUES}) == CLUES


def test_absent_clues_reach_the_metadata_as_no_key():
    assert "clues" not in stored({})


def test_null_clues_reach_the_metadata_as_a_null_value():
    assert stored({"clues": None}).get("clues", "ABSENT") is None


def test_a_clues_map_reaches_the_metadata_unchanged():
    assert stored({"clues": CLUES}).get("clues", "ABSENT") == CLUES


def test_an_empty_clues_map_reaches_the_metadata_as_an_empty_map():
    assert stored({"clues": {}}).get("clues", "ABSENT") == {}
