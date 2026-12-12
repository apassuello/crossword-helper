"""
Pause control mechanism for autofill operations.

Uses file-based signaling to request pause during long-running algorithms.
Simple, reliable, and cross-platform compatible.
"""

import os
import time
from pathlib import Path
from typing import Optional

from .state_manager import check_task_id

# Where pause flags and pid files go when no directory is passed. backend/core/state_paths.py
# reads this function too, so the web API's pause reaches a bare CLI fill.
DEFAULT_PAUSE_FLAG_DIR = Path("/tmp")


def default_pause_flag_dir() -> Path:
    """$CROSSWORD_PAUSE_FLAG_DIR, else DEFAULT_PAUSE_FLAG_DIR. An empty variable counts as
    unset: ``Path("")`` is the working directory, so flags would land wherever the CLI ran."""
    return Path(os.environ.get("CROSSWORD_PAUSE_FLAG_DIR") or DEFAULT_PAUSE_FLAG_DIR)


class PauseController:
    """
    Manages pause signaling for autofill algorithms.

    Uses a simple flag file system:
    - Backend creates pause flag file to request pause
    - CLI checks flag file periodically during execution
    - When detected, CLI saves state and exits gracefully
    - Flag file is cleaned up after pause
    """

    def __init__(self, task_id: str, pause_dir: Optional[Path] = None):
        """
        Initialize pause controller.

        Args:
            task_id: Unique task identifier
            pause_dir: Directory for pause flag files. Defaults to default_pause_flag_dir(),
                which backend/core/state_paths.py reads too.
        """
        self.task_id = task_id

        if pause_dir is None:
            pause_dir = default_pause_flag_dir()

        self.pause_dir = Path(pause_dir)
        self.pause_dir.mkdir(parents=True, exist_ok=True)

        check_task_id(task_id)  # it is interpolated into the three file names below
        self.pause_file = self.pause_dir / f"crossword_pause_{task_id}.flag"
        self.running_file = self.pause_dir / f"crossword_running_{task_id}.pid"
        self.searching_file = self.pause_dir / f"crossword_searching_{task_id}.flag"
        self._last_check_time = 0.0
        self._check_interval = 0.1
        self._last_result = False

    def _invalidate_check_cache(self) -> None:
        """Force the next should_pause() to hit the filesystem.

        Called by the local mutators. A pause requested by *another* process is
        picked up within _check_interval instead; this only shortcuts the case
        where the same object just changed the flag itself.
        """
        self._last_check_time = 0.0

    def should_pause(self) -> bool:
        """
        Check if pause has been requested.

        Called from solver inner loops, so the filesystem check is rate limited
        to once per _check_interval (0.1s) and the result is cached in between.
        A pause requested by another process is therefore observed within
        _check_interval, not instantly. Callers needing the current on-disk
        state with no caching should use is_paused().

        Returns:
            True if pause requested, False otherwise
        """
        now = time.monotonic()
        if self._last_check_time and now - self._last_check_time < self._check_interval:
            return self._last_result

        self._last_check_time = now
        self._last_result = self.pause_file.exists()
        return self._last_result

    def request_pause(self) -> None:
        """
        Request algorithm to pause.

        Called by backend to signal CLI to pause.
        Creates a flag file that CLI will detect.
        """
        self.pause_file.touch()
        self._invalidate_check_cache()

    def clear_pause(self) -> None:
        """
        Clear pause flag.

        Called after pause is acknowledged or on completion.
        """
        if self.pause_file.exists():
            try:
                self.pause_file.unlink()
            except FileNotFoundError:
                # Already deleted, that's fine
                pass
        self._invalidate_check_cache()

    def cleanup(self) -> None:
        """
        Clean up pause flag on completion.

        Should be called when algorithm completes (success or failure).
        """
        self.clear_pause()

    def mark_running(self) -> None:
        """
        Record that a fill process for this task id is running.

        Writes a pid file so `crossword pause` can tell whether a pause
        request will actually be seen by a live process.
        """
        try:
            self.running_file.write_text(str(os.getpid()))
        except OSError:
            pass  # Non-fatal: pause will just report "not running"

    def mark_searching(self) -> None:
        """
        Record that an initial fill finished CSP setup and entered its search loop.

        A pause observed during setup is saved without a search order or domains,
        so a caller that needs a pause to produce a real CSPState must wait for
        this rather than guess at a duration -- the pause/resume seam tests are
        its only reader today. Written after mark_running(), so its presence
        implies the running marker's guarantees as well.

        Not written by the resume paths: they restore a state that is already
        past setup, and no caller distinguishes phases there.
        """
        try:
            self.searching_file.write_text(str(os.getpid()))
        except OSError:
            pass  # Non-fatal: callers fall back to treating the phase as unknown

    def clear_running(self) -> None:
        """Remove the running markers (call on process exit, pause, or completion).

        Clears the searching marker too: both describe the same live process, and
        a stale searching marker would claim a search loop that is no longer there.
        """
        for marker in (self.running_file, self.searching_file):
            try:
                marker.unlink()
            except FileNotFoundError:
                pass
            except OSError:
                pass

    def is_task_running(self) -> bool:
        """
        Check whether a live fill process is registered for this task id.

        Returns:
            True if the pid file exists and the recorded process is alive.
            A stale pid file (dead process) is cleaned up and reported False.
        """
        if not self.running_file.exists():
            return False
        try:
            pid = int(self.running_file.read_text().strip())
        except (ValueError, OSError):
            self.clear_running()
            return False
        try:
            os.kill(pid, 0)  # Signal 0: existence check only
            return True
        except ProcessLookupError:
            # Stale marker from a dead process — clean it up
            self.clear_running()
            return False
        except PermissionError:
            return True  # Process exists but owned by someone else
        except OSError:
            return False

    def is_paused(self) -> bool:
        """
        Check if currently in paused state.

        Returns:
            True if pause flag exists
        """
        return self.pause_file.exists()

    def __enter__(self):
        """Context manager entry: clear any existing pause flag."""
        self.clear_pause()
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        """Context manager exit: clean up pause flag."""
        self.cleanup()
        return False

    def __repr__(self) -> str:
        return f"PauseController(task_id='{self.task_id}', paused={self.is_paused()})"


class PausedException(Exception):
    """
    Exception raised when algorithm is paused.

    Signals that execution should stop gracefully and save state.
    """

    def __init__(self, message: str = "Autofill paused by user"):
        self.message = message
        super().__init__(self.message)
