"""
Word verdicts in the adapter: ``My verdicts`` is the first list of every command line with word lists.

The file is ``data/wordlists/custom/my_verdicts.txt`` of the checkout, or the path in
``CROSSWORD_VERDICTS_FILE``. The subprocess layer (``CLIAdapter._run_command``) is replaced, so each test
reads the arguments the command would be run with; ``backend/tests/integration/test_verdicts_e2e.py``
runs the command.
"""

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

import backend.core.wordlist_resolver as resolver
from backend.core.cli_adapter import CLIAdapter

REPO = Path(__file__).resolve().parents[3]
LIST_FLAGS = ("-w", "--wordlists")
GRID = {"size": 3, "grid": [["."] * 3 for _ in range(3)]}
AREA = [[0, 0]]
SLOT = {"row": 0, "col": 0, "direction": "across", "length": 3}

# Every adapter method that takes lists, called with the lists handed to it.
WITH_LISTS = {
    "pattern": lambda adapter, lists, state: adapter.pattern("C?T", lists),
    "theme_find": lambda adapter, lists, state: adapter.theme_find("cat", lists),
    "check_fill": lambda adapter, lists, state: adapter.check_fill(GRID, lists),
    "grid_report": lambda adapter, lists, state: adapter.grid_report(GRID, lists),
    "grid_state": lambda adapter, lists, state: adapter.grid_state(GRID, lists),
    "theme_fit": lambda adapter, lists, state: adapter.theme_fit(GRID, lists),
    "rank_words": lambda adapter, lists, state: adapter.rank_words(GRID, lists, 0, 0, "across"),
    "search_area": lambda adapter, lists, state: adapter.search_area(GRID, lists, AREA),
    "fill_area": lambda adapter, lists, state: adapter.fill_area(GRID, lists, AREA),
    "fill_area_argv": lambda adapter, lists, state: adapter.fill_area_argv("grid.json", lists, AREA),
    "analyze_constraints": lambda adapter, lists, state: adapter.analyze_constraints(GRID, lists),
    "analyze_placement_impact": lambda adapter, lists, state: adapter.analyze_placement_impact(GRID, "CAT", SLOT, lists),
    "fill": lambda adapter, lists, state: adapter.fill(GRID, lists),
    "fill_with_resume": lambda adapter, lists, state: adapter.fill_with_resume("task", state, lists),
    "review": lambda adapter, lists, state: adapter.review(GRID, lists),
}

# Methods that take one file, or a grid and no list. The argument is a list file of another name.
WITHOUT_LISTS = {
    "parse_wordlist": lambda adapter, path: adapter.parse_wordlist(path),
    "list_scores": lambda adapter, path: adapter.list_scores(path),
    "theme_suggest": lambda adapter, path: adapter.theme_suggest(GRID, 3),
    "theme_place": lambda adapter, path: adapter.theme_place(GRID, "CAT", 0, 0, "across"),
    "theme_partner": lambda adapter, path: adapter.theme_partner(GRID, 0, 0, "across"),
    "theme_short_entries": lambda adapter, path: adapter.theme_short_entries(GRID, AREA),
}


@pytest.fixture
def ran(monkeypatch):
    """The argv of each command the adapter would have run."""
    calls = []

    def fake(self, args, timeout=None, check_success=True):
        calls.append(list(args))
        return "{}", "", 0

    monkeypatch.setattr(CLIAdapter, "_run_command", fake)
    return calls


@pytest.fixture
def verdicts(tmp_path, monkeypatch):
    """This test's verdicts file, absent until the test writes it."""
    path = tmp_path / "my_verdicts.txt"
    monkeypatch.setenv("CROSSWORD_VERDICTS_FILE", str(path))
    return path


@pytest.fixture
def lists(tmp_path):
    """Two ticked lists, in an order that is not the alphabetical one."""
    return [str(tmp_path / "zeta.txt"), str(tmp_path / "alpha.txt")]


@pytest.fixture
def argv_of(ran, tmp_path):
    """The arguments the named method runs its command with."""
    state = tmp_path / "state.json.gz"
    state.write_bytes(b"x")

    def call(name, handed):
        returned = WITH_LISTS[name](CLIAdapter(), handed, str(state))
        if name == "fill_area_argv":
            return returned
        assert len(ran) == 1, ran
        return ran.pop()

    return call


def _lists_in(argv):
    """The values of every list flag, in the order the command gets them."""
    options = argv[: argv.index("--")] if "--" in argv else argv
    return [options[i + 1] for i, arg in enumerate(options) if arg in LIST_FLAGS]


def _without(argv, path):
    """``argv`` less the list flag and value that hand it ``path``."""
    at = argv.index(path)
    assert argv[at - 1] in LIST_FLAGS, argv
    return argv[: at - 1] + argv[at + 1 :]


def _comparable(argv):
    """``argv`` with the name of each temporary file, new at every call, replaced."""
    return ["<temp>" if Path(arg).name.startswith("tmp") and arg.endswith(".json") else arg for arg in argv]


@pytest.mark.parametrize("name", WITH_LISTS)
def test_the_file_is_the_first_list_of_every_command_and_nothing_else_changes(name, argv_of, verdicts, lists):
    handed = list(lists)

    today = argv_of(name, handed)
    assert _lists_in(today) == lists
    assert str(verdicts) not in today

    verdicts.write_text("ARONI;0\n")
    argv = argv_of(name, handed)

    assert _lists_in(argv) == [str(verdicts), *lists]
    assert _comparable(_without(argv, str(verdicts))) == _comparable(today)
    # The caller's lists still pair with the ticked names.
    assert handed == lists


@pytest.mark.parametrize("name", WITH_LISTS)
def test_a_file_already_among_the_lists_is_moved_to_the_front_and_not_repeated(name, argv_of, verdicts, lists):
    verdicts.write_text("ARONI;0\n")
    zeta, alpha = lists

    argv = argv_of(name, [zeta, str(verdicts), alpha])

    assert _lists_in(argv) == [str(verdicts), zeta, alpha]


@pytest.mark.parametrize("name", ["fill", "analyze_constraints"])
def test_a_method_that_refuses_no_lists_still_refuses_them_with_the_file_there(name, ran, verdicts):
    verdicts.write_text("PRETTY;95\n")

    with pytest.raises(ValueError):
        WITH_LISTS[name](CLIAdapter(), [], None)

    assert ran == []


@pytest.mark.parametrize("handed", [None, []], ids=["none", "empty"])
def test_pattern_given_no_list_is_not_given_the_file(handed, ran, verdicts):
    verdicts.write_text("PRETTY;95\n")

    CLIAdapter().pattern("C?T", handed)

    assert _lists_in(ran[0]) == []
    assert str(verdicts) not in ran[0]


@pytest.mark.parametrize("name", WITHOUT_LISTS)
def test_a_command_that_takes_no_lists_does_not_get_the_file(name, ran, verdicts, tmp_path):
    verdicts.write_text("PRETTY;95\n")

    WITHOUT_LISTS[name](CLIAdapter(), str(tmp_path / "upload.txt"))

    assert _lists_in(ran[0]) == []
    assert str(verdicts) not in ran[0]


def test_the_variables_file_is_looked_for_at_each_call(argv_of, lists, tmp_path, monkeypatch):
    first, second = tmp_path / "first.txt", tmp_path / "second.txt"
    second.write_text("ARONI;0\n")
    monkeypatch.setenv("CROSSWORD_VERDICTS_FILE", str(first))
    assert _lists_in(argv_of("check_fill", lists)) == lists

    first.write_text("ARONI;0\n")
    assert _lists_in(argv_of("check_fill", lists)) == [str(first), *lists]

    monkeypatch.setenv("CROSSWORD_VERDICTS_FILE", str(second))
    assert _lists_in(argv_of("check_fill", lists)) == [str(second), *lists]


def test_the_resolver_answers_the_ticked_lists_alone(tmp_path, monkeypatch):
    # The file is where a checkout keeps it. Callers pair these paths with the ticked names; the theme list is the first.
    for path in ("zeta.txt", "alpha.txt", "custom/my_verdicts.txt"):
        (tmp_path / path).parent.mkdir(exist_ok=True)
        (tmp_path / path).write_text("CAT;50\n")
    monkeypatch.setenv("CROSSWORD_VERDICTS_FILE", str(tmp_path / "custom" / "my_verdicts.txt"))
    names = ["zeta", "alpha"]
    ticked = [str(tmp_path / f"{name}.txt") for name in names]

    assert resolver.resolve_wordlist_paths_strict(names, data_dir=tmp_path) == (ticked, [])
    assert resolver.resolve_wordlist_paths(["alpha"], data_dir=tmp_path) == ticked[1:]
    assert resolver.theme_search_lists(names, data_dir=tmp_path) == (dict(zip(ticked, names)), [])


# Run in a copy of the backend: what "the checkout" is can only be told apart from this one by moving the code.
IN_A_COPY = """
import json, sys
from backend.core import cli_adapter

seen = []

def fake(self, args, timeout=None, check_success=True):
    seen.append(list(args))
    return "{}", "", 0

cli_adapter.CLIAdapter._run_command = fake
cli_adapter.CLIAdapter().check_fill({"size": 3, "grid": []}, [sys.argv[1]])
print(json.dumps({"module": cli_adapter.__file__, "argv": seen[0]}))
"""


@pytest.mark.parametrize("value", [None, ""], ids=["unset", "empty"])
def test_without_the_variable_the_file_is_the_checkouts_own(value, tmp_path):
    checkout = tmp_path / "checkout"
    shutil.copytree(REPO / "backend", checkout / "backend", ignore=shutil.ignore_patterns("__pycache__", "tests"))
    (checkout / "cli").mkdir()
    (checkout / "cli" / "crossword").write_text("")
    own = checkout / "data" / "wordlists" / "custom" / "my_verdicts.txt"
    own.parent.mkdir(parents=True)
    own.write_text("ARONI;0\n")
    elsewhere = tmp_path / "elsewhere"
    elsewhere.mkdir()
    ticked = str(tmp_path / "zeta.txt")

    env = {key: kept for key, kept in os.environ.items() if key != "CROSSWORD_VERDICTS_FILE"}
    if value is not None:
        env["CROSSWORD_VERDICTS_FILE"] = value
    env["PYTHONPATH"] = os.pathsep.join([str(checkout), str(REPO)])
    done = subprocess.run(
        [sys.executable, "-c", IN_A_COPY, ticked], cwd=elsewhere, env=env, capture_output=True, text=True, timeout=60
    )

    assert done.returncode == 0, done.stderr
    seen = json.loads(done.stdout)
    assert os.path.realpath(seen["module"]).startswith(os.path.realpath(checkout))
    assert [os.path.realpath(path) for path in _lists_in(seen["argv"])] == [
        os.path.realpath(own),
        os.path.realpath(ticked),
    ]
