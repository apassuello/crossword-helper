"""Root conftest: test-wide fixtures that must apply before anything spawns a child."""

import atexit
import os
import shutil
import sys
import tempfile

import pytest

# No compiled files from a test run, here or in its children (CLI subprocesses, xdist workers). Python
# reuses a module's .pyc when the source has the same size and the same mtime to the second, so a
# same-length mutation restored within that second leaves the mutant's .pyc in use: the restored
# source then fails as the mutant did (CONTRIBUTING, "Keep the mutant out of the bytecode cache").
sys.dont_write_bytecode = True
os.environ["PYTHONDONTWRITEBYTECODE"] = "1"

# Solver states and pause flags go to a directory of this run's own, set before anything imports
# backend.core.state_paths (which reads these once, at import). The defaults are machine-wide
# (/tmp/crossword_states, /tmp), so a test run left states where a running dev server lists them,
# and a state-cleanup test could delete a real paused fill (audit S6-8). A value preset in the
# shell is replaced, not kept: it is most likely the real store a dev server was started with.
# CROSSWORD_TESTS_RUN_DIR marks values this file set. pytest-xdist's controller imports this file
# before it starts its workers, which inherit the marker and these variables, so every worker of
# one run shares the controller's directory rather than getting its own.
if "CROSSWORD_TESTS_RUN_DIR" not in os.environ:
    _run_dir = tempfile.mkdtemp(prefix="crossword-tests-")
    atexit.register(shutil.rmtree, _run_dir, ignore_errors=True)
    os.environ["CROSSWORD_TESTS_RUN_DIR"] = _run_dir
    os.environ["CROSSWORD_STATE_DIR"] = os.path.join(_run_dir, "states")
    os.environ["CROSSWORD_PAUSE_FLAG_DIR"] = os.path.join(_run_dir, "pause_flags")
    # check-fill's saved indexes, likewise: the default folder is machine-wide too.
    os.environ["CROSSWORD_INDEX_DIR"] = os.path.join(_run_dir, "fill_index")

# pytest-cov bootstraps coverage inside subprocesses through these variables: its
# .pth file runs at interpreter startup and activates only when COV_CORE_SOURCE is
# set. The parent's own measurement is started by the plugin in-process and does
# not read them, so clearing them disables child instrumentation only.
_SUBPROCESS_COVERAGE_VARS = (
    "COV_CORE_SOURCE",
    "COV_CORE_CONFIG",
    "COV_CORE_DATAFILE",
    "COV_CORE_CONTEXT",
    "COVERAGE_PROCESS_START",
)


@pytest.fixture(scope="session", autouse=True)
def _disable_subprocess_coverage():
    """Stop coverage from instrumenting the CLI subprocesses these tests spawn.

    Only the 3.12 matrix job passes --cov, and pytest-cov propagates that into
    every child. Measured on the 5x5 fill in cli/tests/integration/
    test_fill_pause_resume.py: 0.96s of solver time and 1.92s wall uninstrumented,
    4.35s and 34.16s under coverage -- roughly a 17x tax on a process the tests
    then bound with wall-clock budgets. That combination made 3.12 the only job
    where those budgets could expire, twice, for reasons unrelated to the code
    under test.

    Children are spawned by product code as well (backend/core/cli_adapter.py,
    backend/api/routes.py), not only by tests, so this clears the environment for
    the whole session rather than passing env= at each of the call sites.

    The cost is deliberate: lines executed only inside a spawned CLI stop counting
    toward the coverage total. That is not only double-counting. Most of it is
    ``cli/src/cli.py`` command bodies that no in-process test reaches, plus fill paths
    (adaptive, iterative repair, the beam orchestrator) that only a CLI run drives
    (audit S0-9, docs/dev/audit/ledger.md). To see what is lost, run
    ``pytest --cov=cli/src --cov-report=json`` once as is and once with ``saved``
    below set to ``{}``, then diff each file's ``executed_lines``. A CLI path that
    needs to count for Codecov needs an in-process ``CliRunner`` test.
    """
    saved = {var: os.environ.pop(var) for var in _SUBPROCESS_COVERAGE_VARS if var in os.environ}
    yield
    os.environ.update(saved)
