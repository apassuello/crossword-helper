"""
Tests for word verdicts (plan 5 of milestone 3), the statements settled after the review: AC, AG and AI.
"""

import datetime
import json

import pytest
from click.testing import CliRunner

from cli.src.cli import cli
from cli.src.core.grid import Grid
from cli.src.fill.state_manager import CSPState, StateManager
from cli.tests.unit.test_score_rule import answer, lists_of, write, write_grid

# ARONI written whole across the top, unlocked, and one open entry: the three-letter Down that starts with its A.
# ARONS would fit ARONI's place as well, so an engine that does not accept the written word can swap it.
ARONI_WRITTEN = ["ARONI", ".####", ".####", "#####", "#####"]
ARONI_KEPT = ["ARONI", "C####", "E####"]
RESUMES = ["fill --resume", "resume"]


def aroni_lists(tmp_path):
    return [write(tmp_path, "mine.txt", ["ARONI;0"]), write(tmp_path, "big.txt", ["ARONI;90", "ARONS;50", "ACE;50"])]


def save(tmp_path, grid, algorithm, **solver):
    """A saved state of ``grid``; with no ``solver`` fields, one with no domains, as a paused repair fill leaves."""
    fields = dict(domains={}, constraints={}, used_words=[], slot_id_map={}, slot_list=[], slots_sorted=[])
    fields.update(solver)
    state = CSPState(
        grid_dict=grid.to_dict(include_locks=True),
        current_slot_index=0,
        iteration_count=0,
        locked_slots=[],
        timestamp=datetime.datetime.now().isoformat(),
        **fields,
    )
    manager = StateManager(storage_dir=tmp_path / "paused")
    return str(manager.save_csp_state(task_id="verdicts", csp_state=state, metadata={"algorithm": algorithm}))


def resumed_rows(tmp_path, command, state, lists, *floor):
    args = ["fill", "--resume", state, "--allow-nonstandard"] if command == "fill --resume" else ["resume", state]
    args += ["--state-dir", str(tmp_path / "state"), "--pause-flag-dir", str(tmp_path / "flags")]
    out = tmp_path / "out.json"
    out.unlink(missing_ok=True)
    result = CliRunner().invoke(cli, [*args, *lists_of(*lists), *floor, "-t", "20", "-o", str(out)])
    assert result.exit_code == 0, f"{command}: {result.output}"
    return ["".join(row) for row in json.loads(out.read_text())["grid"]]


# AC
def test_a_resumed_repair_keeps_a_never_word_written_whole_and_not_locked(tmp_path):
    grid = Grid.from_dict({"size": 5, "grid": [list(row) for row in ARONI_WRITTEN]}, strict_size=False)
    state, lists = save(tmp_path, grid, "repair"), aroni_lists(tmp_path)
    for command in RESUMES:
        for floor in ([], ["--min-score", "0"]):
            assert resumed_rows(tmp_path, command, state, lists, *floor)[:3] == ARONI_KEPT, (command, floor)


# AG: G without the lock
@pytest.mark.parametrize("algorithm", ["repair", "trie", "regex", "beam", "hybrid"])
def test_fill_without_locks_keeps_a_never_word_written_whole(tmp_path, algorithm):
    grid = write_grid(tmp_path, ARONI_WRITTEN)
    out = tmp_path / "out.json"
    args = ["fill", grid, *lists_of(*aroni_lists(tmp_path)), "--no-lock-filled", "-a", algorithm, "--allow-nonstandard"]
    for floor in ([], ["--min-score", "0"]):
        result = CliRunner().invoke(cli, [*args, *floor, "-t", "30", "-o", str(out)])
        assert result.exit_code == 0, result.output
        assert ["".join(row) for row in json.loads(out.read_text())["grid"]][:3] == ARONI_KEPT, floor


WORDS_3 = "ABC DEF GHI ADG BEH CFI".split()


def block_state(tmp_path):
    """A classic fill paused before its first word: a 3x3 block in an 11x11 grid (the size a saved position needs),
    every word, BEH too, still in every entry's domain."""
    rows = [["." if row < 3 and col < 3 else "#" for col in range(11)] for row in range(11)]
    slots = [{"row": row, "col": 0, "direction": "across", "length": 3} for row in range(3)]
    slots += [{"row": 0, "col": col, "direction": "down", "length": 3} for col in range(3)]
    constraints = {row: [[3 + col, col, row] for col in range(3)] for row in range(3)}
    constraints.update({3 + col: [[row, row, col] for row in range(3)] for col in range(3)})
    return save(
        tmp_path,
        Grid.from_dict({"size": 11, "grid": rows}),
        "trie",
        domains={slot: list(WORDS_3) for slot in range(6)},
        constraints=constraints,
        slot_id_map={json.dumps([s["row"], s["col"], s["direction"]]): i for i, s in enumerate(slots)},
        slot_list=slots,
        slots_sorted=list(range(6)),
    )


# AG: the path that goes on at the saved position. The two complete fills of these six words both need BEH, as the
# middle Across or the middle Down, where the crossing entries can also finish it.
@pytest.mark.parametrize("command", RESUMES)
def test_a_saved_position_places_no_never_word_its_domains_still_hold(tmp_path, command):
    state = block_state(tmp_path)
    big = write(tmp_path, "big.txt", [f"{word};90" for word in WORDS_3])

    def entries(lists):
        rows = [row[:3] for row in resumed_rows(tmp_path, command, state, lists, "--min-score", "0")[:3]]
        return rows + ["".join(column) for column in zip(*rows)]

    assert "BEH" in entries([big]), "the control: without the verdict the saved position places BEH"
    assert "BEH" not in entries([write(tmp_path, "mine.txt", ["BEH;0"]), big])


# AI
@pytest.mark.parametrize(
    "lines, found",
    [
        (["CATTLE;0", "CATTLE;80"], ["CATNIP"]),
        (["CATTLE;80", "CATTLE;0"], ["CATNIP", "CATTLE"]),
        # the first line has no score, so the list has none for the word
        (["CATTLE", "CATTLE;0"], ["CATNIP", "CATTLE"]),
    ],
    ids=["0-first", "80-first", "unscored-first"],
)
def test_theme_find_goes_by_the_first_line_of_a_word_written_twice(tmp_path, lines, found):
    path = write(tmp_path, "list.txt", [*lines, "CATNIP;50"])
    report = answer(["theme", "find", "cat", *lists_of(path)])
    assert (sorted(row["normalized"] for row in report["results"]), report["total"]) == (found, len(found))
