"""
Canonical solver-state and pause-flag directories (DD1, M1 Phase 3 / Task 15).

Single owner for BOTH the saved-state dir and the pause-flag dir. Every backend
route AND every CLI invocation the backend spawns must pass these explicitly — the
split between StateManager's default (/tmp/crossword_states) and PauseController's
default (/tmp) is what made web pause a silent no-op before this landed.

Defaults: both come from the CLI's own default functions, read once at import, so the
backend and every bare CLI run share one store and one fallback rather than two copies:
- STATE_DIR is the CLI's default_state_dir() (cli/src/fill/state_manager.py):
  $CROSSWORD_STATE_DIR, else /tmp/crossword_states. The backend sees the states a bare
  CLI fill saved without the web API.
- PAUSE_FLAG_DIR is the CLI's default_pause_flag_dir() (cli/src/fill/pause_controller.py):
  $CROSSWORD_PAUSE_FLAG_DIR, else /tmp.
An empty variable counts as unset. The test suite's root conftest.py sets both variables
to a per-run temp dir (audit S6-8).
"""

import re

from cli.src.fill.pause_controller import default_pause_flag_dir
from cli.src.fill.state_manager import default_state_dir

STATE_DIR = default_state_dir()
PAUSE_FLAG_DIR = default_pause_flag_dir()


def ensure_dirs() -> None:
    """Create STATE_DIR and PAUSE_FLAG_DIR. Called once from the Flask app factory
    at startup, not at import time and not per request."""
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    PAUSE_FLAG_DIR.mkdir(parents=True, exist_ok=True)


# A task id is interpolated straight into a state-file or pause-flag name, so it
# must not be able to express a path. Ids arriving as a URL segment are already
# safe (Flask's default converter cannot match "/"); ids read from a JSON request
# body are not, and those are the callers of this check. See #21.3.
TASK_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


def is_valid_task_id(task_id) -> bool:
    """True if task_id is safe to interpolate into a state/flag filename."""
    return isinstance(task_id, str) and bool(TASK_ID_RE.match(task_id))
