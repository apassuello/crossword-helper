"""
Tests for word verdicts (plan 5 of milestone 3): a word whose score under the rule is 0 or less is "never", and no
command counts it, lists it, searches with it or proposes it.

``never_lists`` writes two lists for the three ways a word comes to be "never". The command is not told which of
them holds the verdicts. Beside each "never" word stands a word that fits the same entry and stays.

Two shapes of fixture. ARONI beside ARONS, one five-letter entry, for the commands that count or list words. A 3x3
square of words for those that fill: the letters A to I make two squares (rows ABC, DEF, GHI, and its transpose)
and J to R two more (JKL, MNO, PQR, and its transpose). With DEF "never" only the J to R squares are fills, since
both A to I squares need DEF, as a row or as a column.
"""

import datetime
import json

import pytest
from click.testing import CliRunner

from cli.src.cli import cli
from cli.src.core.grid import Grid
from cli.src.fill.state_manager import CSPState, StateManager
from cli.tests.unit.test_score_rule import (
    FIVE,
    answer,
    filled,
    lists_of,
    pattern_scores,
    paused_state,
    rank,
    write,
    write_grid,
)


@pytest.fixture(autouse=True)
def own_index_dir(tmp_path, monkeypatch):
    """No test reads or writes the shared index folder."""
    monkeypatch.setenv("CROSSWORD_INDEX_DIR", str(tmp_path / "index"))


# The first list's lines, then the second list's lines for the "never" word.
LAYOUTS = {
    # points 2 and 3: a 0 in My verdicts, given first, beats the ticked list's 90
    "verdict-0": lambda word: ([f"{word};0"], [f"{word};90"]),
    # point 4: a ticked list scores it 0 and no earlier list scores it higher (the earlier one holds it unscored)
    "ticked-list-0": lambda word: ([word], [f"{word};0"]),
    # Defaults: a score under 0 means "never" too
    "under-0": lambda word: ([f"{word};-5"], [f"{word};90"]),
}


def never_lists(tmp_path, layout, word, others):
    first, of_the_word = LAYOUTS[layout](word)
    return [write(tmp_path, "mine.txt", first), write(tmp_path, "big.txt", [*of_the_word, *others])]


AT_ANY_MINIMUM = ([], ["--min-score", "0"])
NEVER_5, OTHERS_5 = "ARONI", ["ARONS;50"]
NEVER_3 = "DEF"
OTHERS_3 = [f"{w};90" for w in "ABC GHI ADG BEH CFI".split()] + [f"{w};50" for w in "JKL MNO PQR JMP KNQ LOR".split()]
SQUARE = ["...", "...", "..."]
FILLS_WITHOUT_DEF = (["JKL", "MNO", "PQR"], ["JMP", "KNQ", "LOR"])
ALL_9 = json.dumps([[row, col] for row in range(3) for col in range(3)])


def index_args(tmp_path):
    return ["--index-dir", str(tmp_path / "index")]


# --- the commands that count or list: ARONI is absent, ARONS stays ------------------------------------------------


def of_pattern(algorithm):
    def check(tmp_path, lists):
        assert pattern_scores(lists, "ARON?", "-a", algorithm) == {"ARONS": 50}

    return check


def of_analyze(tmp_path, lists):
    found = answer(["analyze", write_grid(tmp_path, FIVE), *lists_of(*lists), "--json-output"])
    assert {cell["across_options"] for cell in found["constraints"].values()} == {1}


def of_analyze_placement(tmp_path, lists):
    """ABC in row 0: of the eleven words that are not DEF, two start with A, one with B and one with C."""
    args = ["analyze", write_grid(tmp_path, SQUARE), *lists_of(*lists), "--word", "ABC", "--slot", "0,0,across,3"]
    found = answer([*args, "--json-output"])
    assert {slot: (impact["before"], impact["after"]) for slot, impact in found["impacts"].items()} == {
        "0,0,down": (11, 2),
        "0,1,down": (11, 1),
        "0,2,down": (11, 1),
    }


def of_check_fill(tmp_path, lists):
    grid = write_grid(tmp_path, FIVE)
    for floor in AT_ANY_MINIMUM:
        found = answer(["check-fill", grid, *lists_of(*lists), *floor, *index_args(tmp_path)])
        assert (found["refuted"], [count["count"] for count in found["counts"]]) == (False, [1]), floor


def of_grid_report(tmp_path, lists):
    grid = write_grid(tmp_path, FIVE)
    for floor in AT_ANY_MINIMUM:
        found = answer(["grid-report", grid, *lists_of(*lists), *floor, *index_args(tmp_path)])
        assert [(entry["fits"], entry["left"]) for entry in found["entries"]] == [(1, 1)], floor


def of_rank_words(tmp_path, lists):
    for floor in AT_ANY_MINIMUM:
        assert rank(tmp_path, lists, FIVE, 0, *floor) == {"ARONS": 50}, floor


def of_search_area(tmp_path, lists):
    grid = write_grid(tmp_path, FIVE)
    for floor in AT_ANY_MINIMUM:
        found = answer(["search-area", grid, *lists_of(*lists), "--cells", "[[0, 0]]", *floor, *index_args(tmp_path)])
        assert [[word["word"] for word in fill["words"]] for fill in found["fills"]] == [["ARONS"]], floor
        assert found["ended"] == "exhausted"


def of_theme_fit(tmp_path, lists):
    """AXE fits row 0, and the five-letter Down entry it starts then takes the words that start with A: ARONS alone.
    ARE, added to the second list, keeps the grid as it stands from being a dead end."""
    with open(lists[1], "a") as handle:
        handle.write("ARE;50\n")
    grid = write_grid(tmp_path, ["...##", ".####", ".####", ".####", ".####"], theme={"entries": [{"text": "AXE"}]})
    for floor in AT_ANY_MINIMUM:
        found = answer(["theme", "fit", grid, *lists_of(*lists), *floor, *index_args(tmp_path)])
        (place,) = found["entries"][0]["places"]
        (crossing,) = place["crossings"]
        assert (place["dead_end"], crossing["count"], crossing["count_any"]) == (False, 1, 1), floor


def of_theme_find(tmp_path, lists):
    found = answer(["theme", "find", "aron", *lists_of(*lists)])
    assert ([row["normalized"] for row in found["results"]], found["total"]) == (["ARONS"], 1)


# --- the commands that fill: DEF is in no fill, the J to R squares are found --------------------------------------


def of_fill(algorithm):
    def check(tmp_path, lists):
        grid = write_grid(tmp_path, SQUARE)
        for floor in AT_ANY_MINIMUM:
            out = tmp_path / f"out{len(floor)}.json"
            args = ["fill", grid, *lists_of(*lists), "-a", algorithm, "--allow-nonstandard", *floor]
            # hybrid refuses less than 30 seconds
            result = CliRunner().invoke(cli, [*args, "-t", "30", "-o", str(out)])
            assert result.exit_code == 0, result.output
            assert ["".join(row) for row in json.loads(out.read_text())["grid"]] in FILLS_WITHOUT_DEF, floor

    return check


def of_fill_area(tmp_path, lists):
    grid = write_grid(tmp_path, SQUARE)
    for floor in AT_ANY_MINIMUM:
        args = ["fill-area", grid, *lists_of(*lists), "--cells", ALL_9, "--tries", "12", *floor]
        found = answer([*args, *index_args(tmp_path)])
        assert [alternative["word"] for alternative in found["alternatives"]] == ["JKL", "JMP"], floor


def state_with_domains(tmp_path):
    """A classic (trie) fill of a 3x3 block, paused before its first word, every word still in every slot's domain,
    DEF too: what a state saved before the word was rejected holds. Such a state goes on at its saved position."""
    rows = [["." if row < 3 and col < 3 else "#" for col in range(11)] for row in range(11)]
    slots = [{"row": row, "col": 0, "direction": "across", "length": 3} for row in range(3)]
    slots += [{"row": 0, "col": col, "direction": "down", "length": 3} for col in range(3)]
    constraints = {row: [[3 + col, col, row] for col in range(3)] for row in range(3)}
    constraints.update({3 + col: [[row, row, col] for row in range(3)] for col in range(3)})
    words = [NEVER_3, *(line.split(";")[0] for line in OTHERS_3)]
    state = CSPState(
        grid_dict=Grid.from_dict({"size": 11, "grid": rows}).to_dict(),
        domains={slot: list(words) for slot in range(len(slots))},
        constraints=constraints,
        used_words=[],
        slot_id_map={json.dumps([s["row"], s["col"], s["direction"]]): i for i, s in enumerate(slots)},
        slot_list=slots,
        slots_sorted=list(range(len(slots))),
        current_slot_index=0,
        iteration_count=0,
        locked_slots=[],
        timestamp=datetime.datetime.now().isoformat(),
    )
    manager = StateManager(storage_dir=tmp_path / "paused")
    return str(manager.save_csp_state(task_id="verdicts", csp_state=state, metadata={"algorithm": "trie"}))


def of_resume(command, saved_state):
    def check(tmp_path, lists):
        state = state_with_domains(tmp_path) if saved_state == "domains" else paused_state(tmp_path, SQUARE)
        args = ["fill", "--resume", state, "--allow-nonstandard"] if command == "fill --resume" else ["resume", state]
        args += ["--state-dir", str(tmp_path / "state"), "--pause-flag-dir", str(tmp_path / "flags")]
        for floor in AT_ANY_MINIMUM:
            out = tmp_path / f"out{len(floor)}.json"
            result = CliRunner().invoke(cli, [*args, *lists_of(*lists), *floor, "-t", "20", "-o", str(out)])
            assert result.exit_code == 0, result.output
            block = ["".join(row[:3]) for row in json.loads(out.read_text())["grid"][:3]]
            assert block in FILLS_WITHOUT_DEF, floor

    return check


FIVE_LETTERS = (NEVER_5, OTHERS_5)
THREE_LETTERS = (NEVER_3, OTHERS_3)

# Statement E: every command that takes -w. ``review`` lists finished entries only, so it marks the word instead
# of leaving it out (``test_verdicts_written.py``). ``resume`` is not named by E and takes -w too.
COMMANDS = {
    "pattern-regex": (of_pattern("regex"), FIVE_LETTERS),
    "pattern-trie": (of_pattern("trie"), FIVE_LETTERS),
    "analyze": (of_analyze, FIVE_LETTERS),
    "analyze-placement": (of_analyze_placement, THREE_LETTERS),
    "check-fill": (of_check_fill, FIVE_LETTERS),
    "grid-report": (of_grid_report, FIVE_LETTERS),
    "rank-words": (of_rank_words, FIVE_LETTERS),
    "search-area": (of_search_area, FIVE_LETTERS),
    "theme-fit": (of_theme_fit, FIVE_LETTERS),
    "theme-find": (of_theme_find, FIVE_LETTERS),
    "fill-repair": (of_fill("repair"), THREE_LETTERS),
    "fill-trie": (of_fill("trie"), THREE_LETTERS),
    "fill-regex": (of_fill("regex"), THREE_LETTERS),
    "fill-beam": (of_fill("beam"), THREE_LETTERS),
    "fill-hybrid": (of_fill("hybrid"), THREE_LETTERS),
    "fill-area": (of_fill_area, THREE_LETTERS),
    "fill-resume": (of_resume("fill --resume", "no-domains"), THREE_LETTERS),
    "fill-resume-with-domains": (of_resume("fill --resume", "domains"), THREE_LETTERS),
    "resume": (of_resume("resume", "no-domains"), THREE_LETTERS),
    "resume-with-domains": (of_resume("resume", "domains"), THREE_LETTERS),
}


# A floor of 0 already leaves a score under 0 out of the other commands, so only these three can tell.
SHOWS_UNDER_0 = ("pattern-regex", "theme-find", "fill-regex")
CASES = [(command, layout) for command in COMMANDS for layout in ("verdict-0", "ticked-list-0")]
CASES += [(command, "under-0") for command in SHOWS_UNDER_0]


# points 3 and 4, and the default for a score under 0; E
@pytest.mark.parametrize("command, layout", CASES, ids=[f"{command}-{layout}" for command, layout in CASES])
def test_a_never_word_is_left_out_and_the_other_word_stays(tmp_path, command, layout):
    check, (never, others) = COMMANDS[command]
    check(tmp_path, never_lists(tmp_path, layout, never, others))


# --- C: the first list that scores the word decides, and only then is its score asked about -------------------------


def both_five(tmp_path, lists):
    return rank(tmp_path, lists, FIVE)


def by_pattern(tmp_path, lists):
    return pattern_scores(lists, "ARON?")


def by_review(tmp_path, lists):
    grid = write_grid(tmp_path, filled("ARONI", "ARONS"))
    found = answer(["review", grid, *lists_of(*lists), *index_args(tmp_path)])
    return {e["word"]: e["score"] for e in found["entries"] if e.get("rejected") is False}


def by_theme_find(tmp_path, lists):
    found = answer(["theme", "find", "aron", *lists_of(*lists)])
    return {row["normalized"]: row["score"] for row in found["results"]}


def the_two_lists(tmp_path):
    return write(tmp_path, "sixty.txt", ["ARONI;60", "ARONS;50"]), write(tmp_path, "zero.txt", ["ARONI;0"])


@pytest.mark.parametrize("ask", [both_five, by_pattern, by_review, by_theme_find], ids=lambda f: f.__name__)
def test_the_first_list_that_scores_a_word_decides_whether_it_is_never(tmp_path, ask):
    sixty, zero = the_two_lists(tmp_path)
    assert ask(tmp_path, [zero, sixty]) == {"ARONS": 50}
    assert ask(tmp_path, [sixty, zero]) == {"ARONI": 60, "ARONS": 50}


def test_fill_too_goes_by_the_first_list_that_scores_the_word(tmp_path):
    """Two five-letter entries. With ARONI in play both words are written. With ARONI "never" no fill is complete,
    and what a fill then leaves in the grid is not the page's to say: only that ARONI is not there."""
    sixty, zero = the_two_lists(tmp_path)
    grid = write_grid(tmp_path, [".....", "#####", ".....", "#####", "#####"])

    def written(lists):
        out = tmp_path / "out.json"
        args = ["fill", grid, *lists_of(*lists), "--min-score", "0", "--allow-nonstandard", "-t", "20", "-o", str(out)]
        result = CliRunner().invoke(cli, args)
        assert result.exit_code == 0, result.output
        return {"".join(row) for row in json.loads(out.read_text())["grid"]}

    assert "ARONI" not in written([zero, sixty])
    assert {"ARONI", "ARONS"} <= written([sixty, zero])


def test_a_word_no_list_scores_is_never_never(tmp_path):
    # QQQQQ has the worst letters there are, and the letter formula still gives it 1 or more (C).
    lists = [write(tmp_path, "plain.txt", ["QQQQQ"]), write(tmp_path, "scored.txt", ["ARONS;50"])]
    found = answer(["review", write_grid(tmp_path, filled("QQQQQ")), *lists_of(*lists), *index_args(tmp_path)])
    (entry,) = found["entries"]
    assert entry["score"] >= 1
    assert entry.get("rejected") is False
    assert set(rank(tmp_path, lists, FIVE, 0, "--min-score", "1")) == {"QQQQQ", "ARONS"}


# B and point 11: no command reads a verdicts file of its own accord. Passes before the feature is built.
def test_a_command_knows_of_no_verdicts_list_but_those_given(tmp_path, monkeypatch):
    monkeypatch.setenv("CROSSWORD_VERDICTS_FILE", write(tmp_path, "my_verdicts.txt", ["ARONI;0"]))
    lists = [write(tmp_path, "big.txt", ["ARONI;90", "ARONS;50"])]
    assert rank(tmp_path, lists, FIVE) == {"ARONI": 90, "ARONS": 50}
    assert pattern_scores(lists, "ARON?") == {"ARONI": 90, "ARONS": 50}
