"""
CLI Adapter — subprocess interface for calling the crossword CLI from Flask routes.

Every command line with word lists gets ``My verdicts`` as its first list (``with_verdicts``), and what a
command prints reaches the caller with that file's path read as ``my_verdicts``.
"""

import json
import subprocess
import threading
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

# Solver-state + pause-flag dirs for the resume argv, single-sourced from state_paths
# (DD5) so routes, the pause route, and this adapter all agree. Re-exported here so the
# resume argv and its tests import one canonical source.
from backend.core.state_paths import PAUSE_FLAG_DIR, STATE_DIR
from backend.core.verdicts import hide_verdicts_path, with_verdicts

# The CLI's --timeout bounds SOLVER time only; wall time additionally
# includes interpreter startup, loading the default wordlist, building the
# trie, and (for resume) inflating the gzipped state.
#
# The subprocess ceiling applied at the _run_command() call sites in
# fill() and fill_with_resume(), and by routes.py's fill_with_progress
# (thread arg and 202 "ceiling_seconds"), is an ADDEND, not a multiplier:
#     ceiling = timeout_seconds + CLI_STARTUP_BUDGET_SECONDS
# A run that goes to exhaustion has wall = startup + timeout_seconds.
# timeout_seconds cancels out of "does wall stay under ceiling" — the run
# survives only if startup < CLI_STARTUP_BUDGET_SECONDS. The available
# margin IS the startup budget.
#
# Measured in CI run 32003100530 on the Python 3.12 runner (same runner,
# same commit): test_resume_without_edits (--timeout 3, ceiling 93s) took
# 93.4s and got a 504; test_resume_with_edits (--timeout 300, ceiling 390s)
# took 92.3s and passed. Both subprocesses took ~92s wall time; only the
# ceiling differed. The identical subprocess took 8.1s on the Python 3.11
# runner in the same run — startup is runner-dependent and can approach 90s.
CLI_STARTUP_BUDGET_SECONDS = 180


class ClueCheckOutputError(RuntimeError):
    """`clues check` produced non-JSON output. Not a ValueError, by design."""


class GridFileOutputError(RuntimeError):
    """`import-grid` produced output that is not one JSON object. Not a ValueError, as above."""


class ThemeReportOutputError(RuntimeError):
    """`theme report` produced output that is not one JSON object. Not a ValueError, as above."""


class ThemeFindOutputError(RuntimeError):
    """`theme find` produced output that is not one JSON object. Not a ValueError, as above."""


class FillCheckOutputError(RuntimeError):
    """`check-fill` or another command on a grid and lists produced output that is not one JSON object. Not a ValueError."""


class SearchReplaced(Exception):
    """A newer search took this one's place, and its process was ended."""


# Seconds `fill-area` may run: its six starting words at the thirty seconds the hybrid engine takes
# at least for one fill, and a minute to read the lists before the first.
AREA_FILL_TIMEOUT = 6 * 30 + 60

# ``theme fit`` tries the places within 8 seconds in all (``BUDGET_SECONDS``, ``cli/src/core/theme_fit.py``), the second
# round at any score included, after reading or building the index of the lists.
THEME_FIT_TIMEOUT = 60

# A search for a word (``theme fit --word``) has the same trials and then searches corners, four to a grid and 2 seconds
# each at most (``CORNER_SECONDS``, ``cli/src/core/area_search.py``): of the grid as it stands, then of the places, which
# start within 10 seconds (``CORNERS_BUDGET_SECONDS``, ``cli/src/core/theme_fit.py``), the last of them still having its
# four corners to go. That is 8 + 4 * 2 + 10 + 4 * 2 = 34 seconds of budgets. The rest is for reading or building the
# index of the lists, and for the checks and the last trial, which no budget cuts short.
THEME_FIT_WORD_TIMEOUT = 90

# ``search-area --ways-out`` searches for 10 seconds, then tries four parts of 12 seconds each (``SECONDS`` and
# ``WAY_SECONDS``, ``cli/src/core/area_search.py``). The rest is for reading the lists.
WAYS_OUT_TIMEOUT = 90


def _min_score_option(min_score: Optional[int]) -> List[str]:
    return [] if min_score is None else ["--min-score", str(min_score)]


def _any_score_up_to_option(any_score_up_to: Optional[int]) -> List[str]:
    return [] if any_score_up_to is None else ["--any-score-up-to", str(any_score_up_to)]


class CLIAdapter:
    """
    Adapter for calling crossword CLI commands from web API.

    Provides methods that wrap CLI commands and return parsed JSON results.
    Handles errors, timeouts, and caching.
    """

    def __init__(self, cli_path: Optional[str] = None, timeout: int = 30):
        """
        Initialize CLI adapter.

        Args:
            cli_path: Path to crossword CLI executable (auto-detected if None)
            timeout: Default timeout for CLI commands in seconds
        """
        if cli_path is None:
            # Auto-detect CLI path (relative to backend directory)
            backend_dir = Path(__file__).parent.parent
            project_root = backend_dir.parent
            cli_path = project_root / "cli" / "crossword"

        self.cli_path = Path(cli_path)
        self.timeout = timeout

        if not self.cli_path.exists():
            raise FileNotFoundError(f"CLI executable not found at {self.cli_path}")

        if not self.cli_path.is_file():
            raise ValueError(f"CLI path is not a file: {self.cli_path}")

        self._newest: Dict[str, subprocess.Popen] = {}  # by command, the running one that a newer one replaces
        self._newest_lock = threading.Lock()

    def _run_command(
        self,
        args: List[str],
        timeout: Optional[int] = None,
        check_success: bool = True,
        replaces_previous: bool = False,
    ) -> Tuple[str, str, int]:
        """
        Run a CLI command and return stdout, stderr, and return code.

        Args:
            args: Command arguments (e.g., ['pattern', 'C?T', '--json-output'])
            timeout: Timeout in seconds (uses default if None)
            check_success: Raise error if return code is non-zero
            replaces_previous: End the same command run with this before it, if it is still running

        Returns:
            Tuple of (stdout, stderr, return_code), the verdicts file's path read as its name in both

        Raises:
            subprocess.TimeoutExpired: If command times out
            subprocess.CalledProcessError: If command fails and check_success=True
            SearchReplaced: If a newer command ended this one (only with ``replaces_previous``)
        """
        timeout = timeout or self.timeout

        # Build full command
        cmd = [str(self.cli_path)] + args

        try:
            if replaces_previous:
                result = self._run_as_newest(args[0], cmd, timeout)
            else:
                result = subprocess.run(
                    cmd,
                    capture_output=True,
                    text=True,
                    timeout=timeout,
                    cwd=self.cli_path.parent,  # Run from CLI directory
                )

            if check_success and result.returncode != 0:
                raise subprocess.CalledProcessError(result.returncode, cmd, result.stdout, result.stderr)

            return hide_verdicts_path(result.stdout), hide_verdicts_path(result.stderr), result.returncode

        except subprocess.TimeoutExpired as e:
            raise subprocess.TimeoutExpired(
                cmd,
                timeout,
                output=getattr(e, "output", None),
                stderr=getattr(e, "stderr", None),
            )

    def _run_as_newest(self, command: str, cmd: List[str], timeout: int) -> "subprocess.CompletedProcess[str]":
        """``subprocess.run`` for ``cmd``, which ends the ``command`` this method ran before, if it is still running."""
        with self._newest_lock:
            older = self._newest.pop(command, None)
            if older is not None:
                older.kill()
            process = subprocess.Popen(
                cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, cwd=self.cli_path.parent
            )
            self._newest[command] = process

        # Waiting is outside the lock, or a newer command would wait for the one it is to end.
        try:
            with process:
                try:
                    stdout, stderr = process.communicate(timeout=timeout)
                except BaseException:
                    process.kill()
                    raise
        finally:
            with self._newest_lock:
                replaced = self._newest.get(command) is not process
                if not replaced:
                    del self._newest[command]
        if replaced:
            raise SearchReplaced()
        return subprocess.CompletedProcess(cmd, process.returncode, stdout, stderr)

    def pattern(
        self,
        pattern: str,
        wordlist_paths: Optional[List[str]] = None,
        max_results: int = 20,
        algorithm: str = "regex",
    ) -> Dict[str, Any]:
        """
        Find words matching a pattern.

        Args:
            pattern: Pattern to search (e.g., "C?T")
            wordlist_paths: List of paths to word list files
            max_results: Maximum number of results to return
            algorithm: Pattern matching algorithm ("regex" or "trie")

        Returns:
            Dict with 'results' and 'meta' keys

        Raises:
            ValueError: If pattern is invalid
            subprocess.TimeoutExpired: If command times out
        """
        if not pattern or not pattern.strip():
            raise ValueError("Pattern cannot be empty")

        # Build command args
        args = [
            "pattern",
            pattern,
            "--json-output",
            "--max-results",
            str(max_results),
            "--algorithm",
            algorithm,
        ]

        for wordlist_path in with_verdicts(wordlist_paths or ()):
            args.extend(["--wordlists", wordlist_path])

        # Run command. The CLI validates patterns itself and exits 1 with a
        # JSON error object for invalid input — surface that as ValueError so
        # routes can return a 400 instead of a generic 500.
        stdout, stderr, returncode = self._run_command(args, timeout=300, check_success=False)

        if returncode != 0:
            try:
                error_data = json.loads(stdout)
                message = error_data.get("error", "Pattern search failed")
            except json.JSONDecodeError:
                message = "Pattern search failed"
            raise ValueError(message)

        # Parse JSON output
        try:
            result = json.loads(stdout)
            return result
        except json.JSONDecodeError as e:
            raise ValueError(f"Failed to parse CLI output as JSON: {e}\nOutput: {stdout}")

    def normalize(self, text: str) -> Dict[str, Any]:
        """
        Normalize a crossword entry according to conventions.

        Args:
            text: Text to normalize (e.g., "Tina Fey")

        Returns:
            Dict with 'original', 'normalized', 'rule', and 'alternatives' keys

        Raises:
            ValueError: If text is invalid
            subprocess.TimeoutExpired: If command times out
        """
        if not text or not text.strip():
            raise ValueError("Text cannot be empty")

        # Build command args. "--" ends the options, so a text that starts with
        # "-" is the entry and not an option ("---" was a usage error, a 500;
        # audit S4, ledger S1-P1).
        args = ["normalize", "--json-output", "--", text]

        # Run command (use very short timeout for this simple operation)
        stdout, stderr, _ = self._run_command(args, timeout=5)

        # Parse JSON output
        try:
            result = json.loads(stdout)
            return result
        except json.JSONDecodeError as e:
            raise ValueError(f"Failed to parse CLI output as JSON: {e}\nOutput: {stdout}")

    def parse_wordlist(self, path: str) -> Dict[str, Any]:
        """
        Parse a word list file via the CLI.

        Returns:
            The CLI's JSON object: {"words": [{"word", "score"}],
            "skipped": [{"line", "text", "reason"}]}

        Raises:
            ValueError: If path is empty or the output is not JSON
            subprocess.CalledProcessError: If the CLI fails (e.g. missing file)
        """
        if not path or not path.strip():
            raise ValueError("Path cannot be empty")

        stdout, _, _ = self._run_command(["parse-wordlist", path, "--json-output"], timeout=30)

        try:
            return json.loads(stdout)
        except json.JSONDecodeError as e:
            raise ValueError(f"Failed to parse CLI output as JSON: {e}\nOutput: {stdout}")

    def list_scores(self, path: str) -> Dict[str, Any]:
        """
        How many words a list file holds and how many have a score of their own, via ``crossword list-scores``.

        Args:
            path: The list file; absolute, since the command runs in the CLI's folder

        Returns:
            ``{"success": True, "words", "scored"}``, or ``{"success": False, "code", "error"}``.

        Raises:
            ValueError: If stdout is not JSON
            subprocess.TimeoutExpired: If command times out
        """
        stdout, _, _ = self._run_command(["list-scores", path], check_success=False)
        return json.loads(stdout)

    def number(self, grid_data: Dict[str, Any], allow_nonstandard: bool = False) -> Dict[str, Any]:
        """
        Auto-number a crossword grid.

        Args:
            grid_data: Grid data dictionary (will be written to temp file)
            allow_nonstandard: Allow non-standard grid sizes (not 11/15/21)

        Returns:
            Dict with 'numbering' and 'grid_info' keys

        Raises:
            ValueError: If grid data is invalid
            subprocess.TimeoutExpired: If command times out
        """
        if not grid_data:
            raise ValueError("Grid data cannot be empty")

        # Write grid to temporary file
        import tempfile

        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False) as f:
            json.dump(grid_data, f)
            temp_path = f.name

        try:
            # Build command args
            args = ["number", temp_path, "--json-output"]

            if allow_nonstandard:
                args.append("--allow-nonstandard")

            # Run command (allow more time for large grids). The CLI reports an
            # invalid grid as a JSON error with exit 1; surface its message as
            # ValueError, as pattern() does, so the route answers 400 rather than a
            # 500 carrying the subprocess command line and temp path.
            stdout, stderr, returncode = self._run_command(args, timeout=60, check_success=False)

            if returncode != 0:
                error_json = self._last_json_object(stdout)
                message = error_json.get("error") if error_json else None
                raise ValueError(message or self._stderr_message(stderr) or "Grid numbering failed")

            # Parse JSON output
            try:
                result = json.loads(stdout)
                return result
            except json.JSONDecodeError as e:
                raise ValueError(f"Failed to parse CLI output as JSON: {e}\nOutput: {stdout}")
        finally:
            # Clean up temp file
            Path(temp_path).unlink(missing_ok=True)

    def import_grid(self, text: str) -> Dict[str, Any]:
        """
        Check an imported grid file via ``crossword import-grid`` (#114).

        ``text`` is the file exactly as the user gave it: the CLI parses it, so the
        browser holds no grid-file validator. Exit 0 and exit 1 both carry one JSON
        object, so both are returned parsed rather than raised, as ``clues_check`` does.

        Returns:
            The CLI's parsed JSON: ``{"success": True, "size", "grid", ["clues"],
            ["theme"], ["theme_cells"]}`` or ``{"success": False, "error"}``. ``theme`` is
            present when the file has the key; the CLI refuses a non-object (Decision 5,
            milestone-1 spec, section 3). So is ``theme_cells``, the theme marks
            (novice-readiness spec 0.2.35, section 3.10).

        Raises:
            GridFileOutputError: If stdout is not one JSON object. Its message carries
                none of the CLI's output.
            subprocess.TimeoutExpired: If command times out
        """
        import tempfile

        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False, encoding="utf-8") as f:
            f.write(text)
            temp_path = f.name

        try:
            stdout, _, _ = self._run_command(["import-grid", temp_path], timeout=60, check_success=False)
            try:
                result = json.loads(stdout)
            except json.JSONDecodeError:
                raise GridFileOutputError("Grid import returned unreadable output") from None
            if not isinstance(result, dict):
                raise GridFileOutputError("Grid import returned unreadable output")
            return result
        finally:
            Path(temp_path).unlink(missing_ok=True)

    def export_grid_json(self, grid_data: Dict[str, Any], allow_nonstandard: bool = False) -> Dict[str, Any]:
        """
        Write the web app's grid file via ``crossword export --format json -o -`` (#114).

        Args:
            grid_data: ``{"size", "grid", ["clues"], ["theme"], ["theme_cells"]}`` (written to
                a temp file). ``theme`` and ``theme_cells`` are written as given; the CLI
                refuses what they may not hold (Decision 5, milestone-1 spec, section 3;
                novice-readiness spec 0.2.35, section 3.10)
            allow_nonstandard: Allow non-standard grid sizes (not 11/15/21)

        Returns:
            ``{"success": True, "content": <the file's text>}``, or
            ``{"success": False, "error": <the CLI's message>}`` when it exits non-zero

        Raises:
            subprocess.TimeoutExpired: If command times out
        """
        result = self._export_grid(grid_data, ["--format", "json", "-o", "-"], allow_nonstandard)
        result.pop("warnings", None)
        return result

    def export_grid_html(
        self, grid_data: Dict[str, Any], solution: bool = False, allow_nonstandard: bool = False
    ) -> Dict[str, Any]:
        """
        One printable page via ``crossword export --format html -o -``.

        Args:
            grid_data: As for ``export_grid_json``; the CLI takes the heading from the
                theme set's title
            solution: True for the solution page, False for the puzzle page
            allow_nonstandard: Allow non-standard grid sizes (not 11/15/21)

        Returns:
            ``{"success": True, "content": <the page>, "warnings": [<sentence>, ...]}``, the
            warnings naming the entries whose clue is missing, outdated or contains its
            answer and the clues whose entry is gone, or
            ``{"success": False, "error": <the CLI's message>}`` when it exits non-zero

        Raises:
            subprocess.TimeoutExpired: If command times out
        """
        options = ["--format", "html", "-o", "-"] + (["--solution"] if solution else [])
        return self._export_grid(grid_data, options, allow_nonstandard)

    def _export_grid(self, grid_data: Dict[str, Any], options: List[str], allow_nonstandard: bool) -> Dict[str, Any]:
        """Run ``crossword export`` on a temp file holding ``grid_data`` and read its exit."""
        import tempfile

        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False) as f:
            json.dump(grid_data, f)
            temp_path = f.name

        def lines_after(prefix: str, text: str) -> List[str]:
            return [line[len(prefix) :] for line in text.strip().splitlines() if line.startswith(prefix)]

        try:
            args = ["export", temp_path, *options]
            if allow_nonstandard:
                args.append("--allow-nonstandard")
            stdout, stderr, returncode = self._run_command(args, timeout=60, check_success=False)
            if returncode != 0:
                errors = lines_after("Error: ", stderr)
                return {"success": False, "error": errors[-1] if errors else "Export failed"}
            return {"success": True, "content": stdout, "warnings": lines_after("Warning: ", stderr)}
        finally:
            Path(temp_path).unlink(missing_ok=True)

    def clues_check(self, grid_data: Dict[str, Any], allow_nonstandard: bool = False) -> Dict[str, Any]:
        """
        Check a grid's clues via ``crossword clues check``.

        Decision 6 (clue-authoring spec 0.1.4, section 1): the CLI is the only
        clue validator. Spec section 3.6: exit 0 and exit 1 both carry a JSON
        document, so both are returned parsed rather than raised.

        Args:
            grid_data: Grid data dictionary (written to a temp file)
            allow_nonstandard: Allow non-standard grid sizes (not 11/15/21)

        Returns:
            The CLI's parsed JSON ({"success": ...}), for exit 0 and exit 1 alike

        Raises:
            ClueCheckOutputError: If stdout is not JSON. Deliberately not a
                ValueError (JSONDecodeError is one), and its message carries
                none of the CLI's output.
            subprocess.TimeoutExpired: If command times out
        """
        import tempfile

        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False) as f:
            json.dump(grid_data, f)
            temp_path = f.name

        try:
            args = ["clues", "check", temp_path, "--json-output"]
            if allow_nonstandard:
                args.append("--allow-nonstandard")

            stdout, _, _ = self._run_command(args, timeout=60, check_success=False)

            try:
                return json.loads(stdout)
            except json.JSONDecodeError:
                raise ClueCheckOutputError("Clue check returned unreadable output") from None
        finally:
            Path(temp_path).unlink(missing_ok=True)

    def theme_report(self, document: Dict[str, Any]) -> Dict[str, Any]:
        """
        Report on a theme set via ``crossword theme report``.

        Decision 14 (milestone-1 spec, section 4): the backend passes the CLI's
        report through. ``document`` is written to a temp file as given; the
        adapter picks no keys and inspects no value. Exit 0 and exit 1 both carry
        one JSON object, so both are returned parsed rather than raised.

        Args:
            document: The JSON object to report on (normally ``size`` and ``theme``)

        Returns:
            The CLI's parsed JSON: ``{"success": True, "size", "title", "entries",
            "lengths", "orphans", "centre", "theme_size"}`` or ``{"success": False, ["code"],
            "error"}``, for exit 0 and exit 1 alike

        Raises:
            ThemeReportOutputError: If stdout is not one JSON object. Its message
                carries none of the CLI's output.
            subprocess.TimeoutExpired: If command times out
        """
        import tempfile

        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False, encoding="utf-8") as f:
            json.dump(document, f)
            temp_path = f.name

        try:
            stdout, _, _ = self._run_command(["theme", "report", temp_path, "--json-output"], timeout=60, check_success=False)
            try:
                result = json.loads(stdout)
            except json.JSONDecodeError:
                raise ThemeReportOutputError("Theme report returned unreadable output") from None
            if not isinstance(result, dict):
                raise ThemeReportOutputError("Theme report returned unreadable output")
            return result
        finally:
            Path(temp_path).unlink(missing_ok=True)

    def theme_find(
        self,
        word: str,
        wordlist_paths: Iterable[str],
        *,
        at: Any = "any",
        lengths: Iterable[Any] = (),
        max_results: Any = None,
    ) -> Dict[str, Any]:
        """
        Search word lists for theme entries via ``crossword theme find``.

        Theme-assistant spec, section 3.5. Decision 44: ``at``, each of ``lengths`` and
        ``max_results`` go to the command as text, whatever their type, and the command
        judges them. Exit 0 and exit 1 both carry one JSON object, so both are returned
        parsed rather than raised.

        Args:
            word: The word to look for; one that starts with a hyphen is still a word
            wordlist_paths: The list files, in order of preference
            at: ``start``, ``end`` or ``any``
            lengths: The entry lengths to keep; none keeps every length
            max_results: Most rows to return; None leaves the command's default

        Returns:
            The CLI's parsed JSON, for exit 0 and exit 1 alike. Its ``list`` and ``lists``
            values, and a refusal's message, hold paths (``my_verdicts`` for the verdicts file): see
            ``wordlist_resolver.name_lists``

        Raises:
            ThemeFindOutputError: If stdout is not one JSON object. Its message
                carries none of the CLI's output.
            subprocess.TimeoutExpired: If command times out
        """
        args = ["theme", "find", "--json-output", "--at", str(at)]
        for path in with_verdicts(wordlist_paths):
            args.extend(["-w", path])
        for length in lengths:
            args.extend(["--length", str(length)])
        if max_results is not None:
            args.extend(["--max-results", str(max_results)])
        args.extend(["--", word])

        stdout, _, _ = self._run_command(args, timeout=60, check_success=False)
        try:
            result = json.loads(stdout)
        except json.JSONDecodeError:
            raise ThemeFindOutputError("Theme find returned unreadable output") from None
        if not isinstance(result, dict):
            raise ThemeFindOutputError("Theme find returned unreadable output")
        return result

    def check_fill(
        self,
        grid_data: Dict[str, Any],
        wordlist_paths: Iterable[str],
        take_back: bool = False,
        min_score: Optional[int] = None,
        any_score_up_to: Optional[int] = None,
        written: Optional[List[List[Any]]] = None,
        free_squares: bool = False,
        letters_at: Optional[List[int]] = None,
        corners: bool = False,
    ) -> Dict[str, Any]:
        """
        Check whether a grid can still be filled, via ``crossword check-fill``.

        Milestone 2 core plan (``docs/superpowers/plans/2026-12-17-milestone-2-core.md``).
        ``grid_data`` is written to a temp file as given; the command judges it. Exit 0 and
        exit 1 both carry one JSON object, so both are returned parsed rather than raised.

        The timeout is far above the five seconds the editor waits for an answer: the first
        check of a set of lists builds their saved index, and a process killed before it
        finished would leave none, so every later check would be killed the same way. The
        editor drops the late answer; the index stays.

        Args:
            grid_data: The JSON object to check (``size`` and ``grid``)
            wordlist_paths: The list files whose words may fill the grid
            take_back: Also ask for the placed words whose removal would free the grid
                (``--take-back``)
            min_score: Count only the words of this score or more (``None``: the command's default, every word)
            any_score_up_to: Entries of this many letters or fewer count every word, whatever ``min_score``
                (``None``: the command's default, none)
            written: The squares written since the grid last had no dead end, as ``[row, col, letter before]``
                (``--written``), to be told which one made it (``None``: not asked)
            free_squares: Also ask for the squares that would free the grid if they were black
                (``--free-squares``)
            letters_at: The empty square, as ``[row, col]``, whose letters are wanted (``--letters-at``;
                ``None``: not asked)
            corners: Also search each corner for a fill of its own (``--corners``), and end the check before it
                that was asked for this too, if it is still running

        Returns:
            The CLI's parsed JSON: ``{"success": True, "refuted", "entry", "counts", "tightest"}``, with
            ``take_back`` and ``take_back_timed_out`` when ``take_back`` was asked, ``went_dead_at`` and
            ``went_dead_timed_out`` when ``written`` was given, ``free_squares`` and
            ``free_squares_timed_out`` when ``free_squares`` was asked, ``letters`` and
            ``letters_timed_out`` when ``letters_at`` was given, and ``corners`` when ``corners`` was asked, or
            ``{"success": False, "code", "error"}``. A refusal's message can hold a list path.

        Raises:
            FillCheckOutputError: If stdout is not one JSON object. Its message
                carries none of the CLI's output.
            subprocess.TimeoutExpired: If command times out
            SearchReplaced: If a newer check ended this one (only with ``corners``)
        """
        options = (
            (["--take-back"] if take_back else [])
            + ([] if written is None else ["--written", json.dumps(written)])
            + (["--free-squares"] if free_squares else [])
            + ([] if letters_at is None else ["--letters-at", json.dumps(letters_at)])
            + (["--corners"] if corners else [])
            + _min_score_option(min_score)
            + _any_score_up_to_option(any_score_up_to)
        )
        run_options: Dict[str, Any] = {"replaces_previous": True} if corners else {}
        return self._ask_about_grid("check-fill", grid_data, wordlist_paths, options, **run_options)

    def grid_report(
        self,
        document: Dict[str, Any],
        wordlist_paths: Iterable[str],
        squares: Optional[List[List[int]]] = None,
        remove: Optional[List[List[int]]] = None,
        min_score: Optional[int] = None,
        any_score_up_to: Optional[int] = None,
        swap: Optional[List[List[Any]]] = None,
    ) -> Dict[str, Any]:
        """
        Describe a grid entry by entry, and with squares or a swap tried in it, via ``crossword grid-report``.

        The exits and the timeout are as in ``check_fill``, whose saved index this reads.

        Args:
            document: The JSON object to read (``size``, ``grid``, ``theme`` when there is a set and, for a swap,
                ``locked``, the squares marked as theme words)
            wordlist_paths: The list files whose words may fill the grid
            squares: The black squares to try, as ``[row, col]`` pairs counted from 0; none tries nothing
            remove: The black squares to open first, in the same form (``--remove``); none opens nothing
            min_score: Count only the words of this score or more (``None``: the command's default, every word)
            any_score_up_to: Entries of this many letters or fewer count every word, whatever ``min_score``
                (``None``: the command's default, none)
            swap: The two theme words to change places, each ``[row, col, direction]`` counted from 0 (``--swap``);
                none swaps nothing. It does not go together with ``squares`` or ``remove``

        Returns:
            The CLI's parsed JSON, or ``{"success": False, "code", "error"}``. A refusal's message can hold
            a list path.

        Raises:
            FillCheckOutputError: If stdout is not one JSON object.
            subprocess.TimeoutExpired: If command times out
        """
        options = ["--add", json.dumps(squares)] if squares else []
        if remove:
            options += ["--remove", json.dumps(remove)]
        if swap:
            options += ["--swap", json.dumps(swap)]
        options += _min_score_option(min_score) + _any_score_up_to_option(any_score_up_to)
        return self._ask_about_grid("grid-report", document, wordlist_paths, options)

    def theme_fit(
        self,
        document: Dict[str, Any],
        wordlist_paths: Iterable[str],
        min_score: Optional[int] = None,
        any_score_up_to: Optional[int] = None,
        word: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        List the theme entries that are not on the grid, each with its places, or the places of one word, via
        ``crossword theme fit``.

        The exits are as in ``check_fill``, whose saved index this reads. The command's trials stop at its
        own budget, both rounds of a minimum score included, and its corner searches for a word at theirs. The
        list of the whole set gets ``THEME_FIT_TIMEOUT`` seconds, a search for a word ``THEME_FIT_WORD_TIMEOUT``.

        Plan page of 2026-12-25, "the places that work for one word": a search for a word ends the one before
        it, if that is still running. The list of the whole set ends nothing and is ended by nothing.

        Args:
            document: The JSON object to read (``size``, ``grid`` and, when there is a set, ``theme``)
            wordlist_paths: The list files whose words may fill the grid
            min_score: Count and flag with the words of this score or more (``None``: the command's default)
            any_score_up_to: Entries of this many letters or fewer count every word, whatever ``min_score``
                (``None``: the command's default, none)
            word: The word whose places are wanted, with their corners, in the theme set or not (``--word``;
                ``None``: the entries of the set)

        Returns:
            The CLI's parsed JSON, or ``{"success": False, "code", "error"}``. A refusal's message can hold
            a list path.

        Raises:
            FillCheckOutputError: If stdout is not one JSON object.
            subprocess.TimeoutExpired: If command times out
            SearchReplaced: If a newer search for a word ended this one (only with ``word``)
        """
        options = [] if word is None else ["--word", word]
        options += _min_score_option(min_score) + _any_score_up_to_option(any_score_up_to)
        run_options: Dict[str, Any] = {"timeout": THEME_FIT_TIMEOUT}
        if word is not None:
            run_options = {"timeout": THEME_FIT_WORD_TIMEOUT, "replaces_previous": True}
        return self._ask_about_grid("theme fit", document, wordlist_paths, options, **run_options)

    def theme_suggest(self, document: Dict[str, Any], max_suggestions: int) -> Dict[str, Any]:
        """
        Places for the entries of a theme set, via ``crossword theme suggest``.

        Args:
            document: The JSON object to read (``size``, ``grid`` and, when there is a set, ``theme``)
            max_suggestions: The most places to give each entry, from 1

        Returns:
            The CLI's parsed JSON: ``{"success": True, "suggestions"}`` or ``{"success": False, "code", "error"}``

        Raises:
            FillCheckOutputError: If stdout is not one JSON object.
            subprocess.TimeoutExpired: If command times out
        """
        return self._ask_about_grid("theme suggest", document, (), ["--max-suggestions", str(max_suggestions)])

    def theme_place(
        self, document: Dict[str, Any], word: str, row: int, col: int, direction: str, mirror_ends: bool = False
    ) -> Dict[str, Any]:
        """
        What writing ``word`` at a place of the grid changes, via ``crossword theme place``.

        Args:
            document: The JSON object to read; only its ``grid``, in text cells, matters
            word: The word to write
            row, col: Where its first letter goes, counted from 0; outside the grid is one of the conflicts
            direction: ``across`` or ``down``
            mirror_ends: Whether the black squares that stand at the word's ends get their mirror squares too

        Returns:
            The CLI's parsed JSON: ``{"success": True, "letters", "black_squares"}``, or ``{"success": False,
            "code", "error"}``, with ``conflicts`` when the code is ``PLACEMENT_CONFLICT``

        Raises:
            FillCheckOutputError: If stdout is not one JSON object.
            subprocess.TimeoutExpired: If command times out
        """
        # One argument each: a value of its own that starts with a hyphen could be read as an option.
        options = [f"--word={word}", f"--row={row}", f"--col={col}", f"--direction={direction}"]
        if mirror_ends:
            options.append("--mirror-ends")
        return self._ask_about_grid("theme place", document, (), options)

    def theme_try(
        self,
        document: Dict[str, Any],
        wordlist_paths: Iterable[str],
        places: List[List[Any]],
        min_score: Optional[int] = None,
        any_score_up_to: Optional[int] = None,
    ) -> Dict[str, Any]:
        """
        What several words written together leave of a grid, via ``crossword theme try``.

        The exits and the timeout are as in ``check_fill``, whose saved index this reads.

        Args:
            document: The JSON object to read (``size`` and ``grid``)
            wordlist_paths: The list files whose words may fill the grid
            places: The words, as ``[row, col, direction, word]`` counted from 0, in the order they go in
            min_score: Count and flag with the words of this score or more (``None``: the command's default)
            any_score_up_to: Entries of this many letters or fewer count every word, whatever ``min_score``
                (``None``: the command's default, none)

        Returns:
            The CLI's parsed JSON, or ``{"success": False, "code", "error"}``, with ``refused`` when the code is
            ``PLACEMENT_CONFLICT``. A refusal's message can hold a list path.

        Raises:
            FillCheckOutputError: If stdout is not one JSON object.
            subprocess.TimeoutExpired: If command times out
        """
        options = ["--places", json.dumps(places)] + _min_score_option(min_score) + _any_score_up_to_option(any_score_up_to)
        return self._ask_about_grid("theme try", document, wordlist_paths, options)

    def theme_partner(self, document: Dict[str, Any], row: int, col: int, direction: str) -> Dict[str, Any]:
        """
        The place that faces a word of the grid and the entries of the set that fit there, via
        ``crossword theme partner``.

        Args:
            document: The JSON object to read (``size``, ``grid`` and, when there is a set, ``theme``)
            row, col: Where the word starts, counted from 0
            direction: ``across`` or ``down``

        Returns:
            The CLI's parsed JSON: ``{"success": True, "word", "place", "entries"}`` or ``{"success": False,
            "code", "error"}``

        Raises:
            FillCheckOutputError: If stdout is not one JSON object.
            subprocess.TimeoutExpired: If command times out
        """
        options = [f"--row={row}", f"--col={col}", f"--direction={direction}"]
        return self._ask_about_grid("theme partner", document, (), options)

    def theme_placed(self, document: Dict[str, Any]) -> Dict[str, Any]:
        """
        Which entries of the theme set are on the grid, via ``crossword theme placed``.

        Args:
            document: The JSON object to read (``size``, ``grid`` and, when there is a set, ``theme``)

        Returns:
            The CLI's parsed JSON: ``{"success": True, "on_grid"}`` or ``{"success": False, "code", "error"}``

        Raises:
            FillCheckOutputError: If stdout is not one JSON object.
            subprocess.TimeoutExpired: If command times out
        """
        return self._ask_about_grid("theme placed", document, (), [])

    def theme_list_file(self, document: Dict[str, Any], out: Path) -> Dict[str, Any]:
        """
        Write the words of the theme set as a word list file, via ``crossword theme list-file``.

        Args:
            document: The JSON object to read; only its ``size`` and ``theme`` matter
            out: The file to write, absolute: the command runs in the CLI's folder

        Returns:
            The CLI's parsed JSON: ``{"success": True, "words"}`` or ``{"success": False, "code", "error"}``

        Raises:
            FillCheckOutputError: If stdout is not one JSON object.
            subprocess.TimeoutExpired: If command times out
        """
        return self._ask_about_grid("theme list-file", document, (), ["--out", str(out)])

    def theme_short_entries(self, document: Dict[str, Any], squares: List[List[int]]) -> Dict[str, Any]:
        """
        The empty entries of one or two squares beside ``squares``, via ``crossword theme short-entries``.

        Args:
            document: The JSON object to read; only its ``grid``, in text cells, matters
            squares: The black squares to look beside, as ``[row, col]`` pairs counted from 0

        Returns:
            The CLI's parsed JSON: ``{"success": True, "short_entries"}`` or ``{"success": False, "code", "error"}``

        Raises:
            FillCheckOutputError: If stdout is not one JSON object.
            subprocess.TimeoutExpired: If command times out
        """
        return self._ask_about_grid("theme short-entries", document, (), ["--squares", json.dumps(squares)])

    def grid_state(
        self,
        document: Dict[str, Any],
        wordlist_paths: Iterable[str],
        min_score: Optional[int] = None,
        any_score_up_to: Optional[int] = None,
    ) -> Dict[str, Any]:
        """
        The compact state of a grid, via ``crossword grid-report --state``: the report without its entries.

        It is what the assistant is given with every message, and the same object the report would give for the
        keys they share. The exits and the timeout are as in ``check_fill``, whose saved index this reads.

        Args:
            document: The JSON object to read (``size``, ``grid`` and, when there is one, ``theme`` and ``locked``:
                the marked squares as ``[row, col]`` pairs counted from 0)
            wordlist_paths: The list files whose words may fill the grid
            min_score: Count only the words of this score or more (``None``: the command's default, every word)
            any_score_up_to: Entries of this many letters or fewer count every word, whatever ``min_score``
                (``None``: the command's default, none)

        Returns:
            The CLI's parsed JSON, or ``{"success": False, "code", "error"}``. A refusal's message can hold
            a list path.

        Raises:
            FillCheckOutputError: If stdout is not one JSON object.
            subprocess.TimeoutExpired: If command times out
        """
        options = ["--state"] + _min_score_option(min_score) + _any_score_up_to_option(any_score_up_to)
        return self._ask_about_grid("grid-report", document, wordlist_paths, options)

    def rank_words(
        self,
        grid_data: Dict[str, Any],
        wordlist_paths: Iterable[str],
        row: int,
        col: int,
        direction: str,
        offset: int = 0,
        drop_blocking: bool = False,
        min_score: Optional[int] = None,
        any_score_up_to: Optional[int] = None,
    ) -> Dict[str, Any]:
        """
        List the words that fit one entry, best first, via ``crossword rank-words``.

        Milestone 3 core plan (``docs/superpowers/plans/2026-12-17-milestone-3-core.md``). The grid,
        the exits and the timeout are as in ``check_fill``, whose saved index this reads.

        Args:
            grid_data: The JSON object to read (``size`` and ``grid``)
            wordlist_paths: The list files whose words may fill the grid
            row, col: Any cell of the entry, counted from 0
            direction: ``"across"`` or ``"down"``
            offset: Where in the ranked order the page starts (``next`` of the page before)
            drop_blocking: Also try each word and leave out those that would block the grid
            min_score: List and count only the words of this score or more (``None``: every word)
            any_score_up_to: Entries of this many letters or fewer count every word, whatever ``min_score``
                (``None``: none)

        Returns:
            The CLI's parsed JSON, or ``{"success": False, "code", "error"}``.

        Raises:
            FillCheckOutputError: If stdout is not one JSON object.
            subprocess.TimeoutExpired: If command times out
        """
        options = ["--row", str(row), "--col", str(col), "--direction", direction, "--offset", str(offset)]
        if drop_blocking:
            options.append("--drop-blocking")
        options += _min_score_option(min_score) + _any_score_up_to_option(any_score_up_to)
        return self._ask_about_grid("rank-words", grid_data, wordlist_paths, options)

    def search_area(
        self,
        grid_data: Dict[str, Any],
        wordlist_paths: Iterable[str],
        cells: List[List[int]],
        keep: Sequence[List[Any]] = (),
        without: Sequence[str] = (),
        min_score: Optional[int] = None,
        any_score_up_to: Optional[int] = None,
        ways_out: bool = False,
        differ_in: Optional[Sequence[Any]] = None,
        count: Optional[int] = None,
        replaces_previous: bool = False,
    ) -> Dict[str, Any]:
        """
        Search for whole fills of the entries through one area of the grid, via ``crossword search-area``.

        The grid, the exits and the saved index are as in ``check_fill``. The command searches ten seconds at most,
        and with ``ways_out`` up to twelve more for each of its four parts, so it then gets ``WAYS_OUT_TIMEOUT``.

        Args:
            grid_data: The JSON object to read (``size`` and ``grid``; ``ways_out`` also reads ``theme``)
            wordlist_paths: The list files whose words may fill the area
            cells: The area, as ``[row, col]`` pairs counted from 0
            keep: Words to hold in every fill, each ``[row, col, direction, word]`` with its entry's start counted from 0
            without: Words to leave out
            min_score: Use only the words of that score or more (``None``: every word)
            any_score_up_to: Entries of that many letters or fewer take every word (``None``: none does)
            ways_out: When no fill exists, also try what would free the area
            differ_in: The entry the fills differ in, ``[row, col, direction]`` with its start counted from 0
                (``None``: the longest)
            count: Most fills to look for (``None``: the command's default)
            replaces_previous: End the search before it that was asked for with this too, if it is still running

        Returns:
            The CLI's parsed JSON, or ``{"success": False, "code", "error"}``.

        Raises:
            FillCheckOutputError: If stdout is not one JSON object.
            subprocess.TimeoutExpired: If command times out
            SearchReplaced: If a newer search ended this one (only with ``replaces_previous``)
        """
        options = ["--cells", json.dumps(cells)]
        if keep:
            options += ["--keep", json.dumps(list(keep))]
        if without:
            options += ["--without", json.dumps(list(without))]
        if differ_in is not None:
            options += ["--differ-in", json.dumps(list(differ_in))]
        if count is not None:
            options += ["--count", str(count)]
        options += _min_score_option(min_score) + _any_score_up_to_option(any_score_up_to)
        run_options: Dict[str, Any] = {"replaces_previous": True} if replaces_previous else {}
        if ways_out:
            options.append("--ways-out")
            run_options["timeout"] = WAYS_OUT_TIMEOUT
        return self._ask_about_grid("search-area", grid_data, wordlist_paths, options, **run_options)

    def fill_area(
        self,
        grid_data: Dict[str, Any],
        wordlist_paths: Iterable[str],
        cells: List[List[int]],
        min_score: Optional[int] = None,
        algorithm: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Fill one area of the grid a few ways, via ``crossword fill-area``.

        Item B of the plan page (``docs/superpowers/plans/2026-12-18-counts-area-fill-placement.md``).
        The grid and the exits are as in ``check_fill``, whose saved index this reads. The command runs
        a whole-grid fill for each starting word, so it gets ``AREA_FILL_TIMEOUT`` seconds.

        Args:
            grid_data: The JSON object to read (``size`` and ``grid``)
            wordlist_paths: The list files whose words may fill the grid
            cells: The area, as ``[row, col]`` pairs counted from 0
            min_score: The fills' minimum word score (``None``: the command's default)
            algorithm: The fill algorithm (``None``: the command's default)

        Returns:
            The CLI's parsed JSON, or ``{"success": False, "code", "error"}``.

        Raises:
            FillCheckOutputError: If stdout is not one JSON object.
            subprocess.TimeoutExpired: If command times out
        """
        options = self._fill_area_options(cells, min_score, algorithm)
        return self._ask_about_grid("fill-area", grid_data, wordlist_paths, options, timeout=AREA_FILL_TIMEOUT)

    def fill_area_argv(
        self,
        grid_path: str,
        wordlist_paths: Iterable[str],
        cells: List[List[int]],
        min_score: Optional[int] = None,
        algorithm: Optional[str] = None,
    ) -> List[str]:
        """
        The arguments ``fill_area`` runs ``crossword fill-area`` with, for a grid file already written.

        For a caller that runs the command itself to read its stderr while it runs (the streamed
        route): with ``--json-output`` the command writes each alternative there as it is found.
        """
        return self._grid_argv("fill-area", grid_path, wordlist_paths, self._fill_area_options(cells, min_score, algorithm))

    @staticmethod
    def _fill_area_options(cells: List[List[int]], min_score: Optional[int], algorithm: Optional[str]) -> List[str]:
        options = ["--cells", json.dumps(cells)]
        if min_score is not None:
            options.extend(["--min-score", str(min_score)])
        if algorithm is not None:
            options.extend(["--algorithm", algorithm])
        return options

    @staticmethod
    def _grid_argv(command: str, grid_path: str, wordlist_paths: Iterable[str], options: List[str]) -> List[str]:
        args = [*command.split(), grid_path, "--json-output"]
        for path in with_verdicts(wordlist_paths):
            args.extend(["-w", path])
        args.extend(options)
        return args

    def _ask_about_grid(
        self,
        command: str,
        grid_data: Dict[str, Any],
        wordlist_paths: Iterable[str],
        options: List[str],
        timeout: int = 60,
        **run_options: Any,
    ) -> Dict[str, Any]:
        """Run ``command`` on a temp file holding ``grid_data`` and return the one JSON object it prints.

        ``run_options`` go to ``_run_command``.
        """
        import tempfile

        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False, encoding="utf-8") as f:
            json.dump(grid_data, f)
            temp_path = f.name

        try:
            args = self._grid_argv(command, temp_path, wordlist_paths, options)
            stdout, _, _ = self._run_command(args, timeout=timeout, check_success=False, **run_options)
            try:
                result = json.loads(stdout)
            except json.JSONDecodeError:
                raise FillCheckOutputError(f"{command} returned unreadable output") from None
            if not isinstance(result, dict):
                raise FillCheckOutputError(f"{command} returned unreadable output")
            return result
        finally:
            Path(temp_path).unlink(missing_ok=True)

    def analyze_constraints(
        self,
        grid_data: Dict[str, Any],
        wordlist_paths: List[str],
    ) -> Dict[str, Any]:
        """
        Analyze grid constraints (per-cell option counts).

        Args:
            grid_data: Grid data dictionary
            wordlist_paths: List of wordlist file paths

        Returns:
            Dict with 'constraints' and 'summary' keys
        """
        if not grid_data:
            raise ValueError("Grid data cannot be empty")
        if not wordlist_paths:
            raise ValueError("At least one wordlist path is required")

        import tempfile

        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False) as f:
            json.dump(grid_data, f)
            temp_path = f.name

        try:
            args = ["analyze", temp_path, "--json-output"]
            for wl in with_verdicts(wordlist_paths):
                args.extend(["-w", wl])

            return self._analyze_result(*self._run_command(args, timeout=30, check_success=False), args)
        finally:
            Path(temp_path).unlink(missing_ok=True)

    def analyze_placement_impact(
        self,
        grid_data: Dict[str, Any],
        word: str,
        slot: Dict[str, Any],
        wordlist_paths: List[str],
    ) -> Dict[str, Any]:
        """
        Analyze how placing a word affects crossing slots.

        Args:
            grid_data: Grid data dictionary
            word: Word to place
            slot: Slot dict with row, col, direction, length
            wordlist_paths: List of wordlist file paths

        Returns:
            Dict with 'impacts' and 'summary' keys
        """
        if not grid_data:
            raise ValueError("Grid data cannot be empty")
        if not word:
            raise ValueError("Word cannot be empty")

        import tempfile

        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False) as f:
            json.dump(grid_data, f)
            temp_path = f.name

        try:
            slot_str = f"{slot['row']},{slot['col']},{slot['direction']},{slot['length']}"
            args = [
                "analyze",
                temp_path,
                "--json-output",
                "--word",
                word,
                "--slot",
                slot_str,
            ]
            for wl in with_verdicts(wordlist_paths):
                args.extend(["-w", wl])

            return self._analyze_result(*self._run_command(args, timeout=30, check_success=False), args)
        finally:
            Path(temp_path).unlink(missing_ok=True)

    def _analyze_result(self, stdout: str, stderr: str, returncode: int, args: List[str]) -> Dict[str, Any]:
        """
        The result of an ``analyze`` run.

        Exit 1 with ``{"success": false, "error": ...}`` on stdout is the CLI
        rejecting the request (a bad grid, slot or word): ValueError with its
        message, which the routes answer as 400. Any other failure is
        ``CalledProcessError`` (500). Before audit S4 every failure was
        ``CalledProcessError`` (ledger S1-P1).
        """
        if returncode != 0:
            rejected = self._last_json_object(stdout)
            if returncode == 1 and rejected is not None and rejected.get("success") is False and rejected.get("error"):
                raise ValueError(str(rejected["error"]))
            raise subprocess.CalledProcessError(returncode, args, stdout, stderr)
        try:
            return json.loads(stdout)
        except json.JSONDecodeError as e:
            raise RuntimeError(f"Failed to parse CLI output: {e}\nOutput: {stdout}")

    @staticmethod
    def _last_json_object(text: Optional[str]) -> Optional[Dict[str, Any]]:
        """Return the last line of ``text`` that parses as a JSON object, else None."""
        for line in reversed((text or "").splitlines()):
            line = line.strip()
            if not line:
                continue
            try:
                value = json.loads(line)
            except json.JSONDecodeError:
                continue
            if isinstance(value, dict):
                return value
        return None

    @staticmethod
    def _blocked_message(blocked: Dict[str, Any]) -> str:
        """
        Text lines of a blocked result, joined by newline.

        Mirrors ``blocked_text_lines`` in ``cli/src/fill/locked_letters.py``; the backend
        imports nothing from ``cli/``, so keep the two formats in step by hand.
        """
        slots = blocked.get("blocked_slots") or []
        if blocked.get("reason") == "no_word_fits":
            lines = [f"Blocked: no word fits {s['pattern']} at {s['row']},{s['col']} {s['direction']}" for s in slots]
        elif blocked.get("reason") == "no_word_of_length":
            lengths = sorted({int(s["length"]) for s in slots})
            lines = [f"Blocked: the selected word lists have no words of length {n}" for n in lengths]
        else:
            lines = []
        return "\n".join(lines) or "Blocked"

    def fill(
        self,
        grid_data: Dict[str, Any],
        wordlist_paths: List[str],
        timeout_seconds: int = 300,
        min_score: int = 30,
        algorithm: str = "trie",
        allow_nonstandard: bool = None,
        partial_fill: bool = False,
    ) -> Dict[str, Any]:
        """
        Auto-fill a crossword grid using CSP solver.

        Args:
            grid_data: Grid data dictionary
            wordlist_paths: List of paths to word list files
            timeout_seconds: Maximum time to spend filling
            min_score: Minimum word quality score
            algorithm: Pattern matching algorithm ('regex' or 'trie')
            allow_nonstandard: Allow non-standard grid sizes (auto-detected if None)
            partial_fill: Enable collaborative partial fill mode (stops when stuck, preserves valid words)

        Returns:
            Dict with filled grid and metadata

        Raises:
            ValueError: If grid data is invalid
            subprocess.TimeoutExpired: If command times out
        """
        if not grid_data:
            raise ValueError("Grid data cannot be empty")

        if not wordlist_paths:
            raise ValueError("At least one wordlist path required")

        # Auto-detect if grid size is non-standard
        if allow_nonstandard is None:
            grid_size = grid_data.get("size", len(grid_data.get("grid", [])))
            allow_nonstandard = grid_size not in [11, 15, 21]

        # Write grid to temporary file
        import tempfile

        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False) as f:
            json.dump(grid_data, f)
            grid_path = f.name

        # Create temp output file
        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False) as f:
            output_path = f.name

        try:
            # Build command args
            args = [
                "fill",
                grid_path,
                "--output",
                output_path,
                "--timeout",
                str(timeout_seconds),
                "--min-score",
                str(min_score),
                "--algorithm",
                algorithm,
                "--json-output",
            ]

            if allow_nonstandard:
                args.append("--allow-nonstandard")

            if partial_fill:
                args.append("--partial-fill")

            for wordlist_path in with_verdicts(wordlist_paths):
                args.extend(["--wordlists", wordlist_path])

            # Run command (with extended timeout)
            stdout, stderr, returncode = self._run_command(
                args,
                timeout=timeout_seconds + CLI_STARTUP_BUDGET_SECONDS,
                check_success=False,  # Partial fills are OK
            )

            # novice-readiness spec 0.2.5 §2.2: exit 3 is a blocked run (PD-3-MSG).
            stdout_json = self._last_json_object(stdout)
            if returncode == 3 and stdout_json is not None and stdout_json.get("blocked") is True:
                return {
                    "success": False,
                    "error": self._blocked_message(stdout_json),
                    **{k: v for k, v in stdout_json.items() if k not in ("success", "error")},
                }

            # Read filled grid from output file
            if not Path(output_path).exists() or Path(output_path).stat().st_size == 0:
                # PD-3-ERR: the CLI's own message, else stderr's non-JSON lines.
                message = stdout_json.get("error") if stdout_json else None
                if not message:
                    message = self._stderr_message(stderr)
                return {"success": False, "error": message or "CLI produced no output"}

            try:
                with open(output_path, "r") as f:
                    result = json.load(f)
            except json.JSONDecodeError as e:
                return {"success": False, "error": f"CLI produced invalid JSON: {e}"}

            return result
        finally:
            # Clean up temp files
            Path(grid_path).unlink(missing_ok=True)
            Path(output_path).unlink(missing_ok=True)

    def fill_with_resume(
        self,
        task_id: str,
        state_file_path: str,
        wordlist_paths: List[str],
        timeout_seconds: int = 300,
        min_score: int = 30,
        algorithm: str = "trie",
        state_dir: Optional[str] = None,
        pause_flag_dir: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Resume auto-fill from saved state.

        Args:
            task_id: Task ID for pause control
            state_file_path: Path to saved CSP state file
            wordlist_paths: List of paths to word list files
            timeout_seconds: Maximum time to spend filling
            min_score: Minimum word quality score
            algorithm: Pattern matching algorithm ('regex' or 'trie')
            state_dir: Dir for the resumed run's re-pause state (defaults to STATE_DIR)
            pause_flag_dir: Dir watched for the re-pause flag (defaults to PAUSE_FLAG_DIR)

        Returns:
            Dict with filled grid and metadata. When the CLI exits non-zero,
            instead ``{"success": False, "error": ..., "exit_code": N,
            "cli_reported": bool}`` -- ``cli_reported`` is True when the message
            is the CLI's own (_fail_fill), False when it is scraped from stderr.

        Raises:
            ValueError: If state file is invalid, or the CLI rejected an option
                value (click's usage error, exit 2)
            FileNotFoundError: If state file not found
            subprocess.TimeoutExpired: If command times out
        """
        state_path = Path(state_file_path)
        if not state_path.exists():
            raise FileNotFoundError(f"State file not found: {state_file_path}")

        # Create temp output file
        import tempfile

        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False) as f:
            output_path = f.name

        try:
            # Build command args. DD5: always thread --state-dir/--pause-flag-dir so the
            # resumed run is itself re-pausable and both dirs are single-sourced (never
            # left to the CLI's split defaults). --json-output puts the full result object
            # on stdout — the contract `docs/specs/CLI_SPEC.md` ratifies — with the
            # --output file kept as a fallback for readers that only need the grid.
            args = [
                "fill",
                "--resume",
                str(state_path),
                "--task-id",
                task_id,
                "--state-dir",
                str(state_dir or STATE_DIR),
                "--pause-flag-dir",
                str(pause_flag_dir or PAUSE_FLAG_DIR),
                "--output",
                output_path,
                "--timeout",
                str(timeout_seconds),
                "--min-score",
                str(min_score),
                "--algorithm",
                algorithm,
                "--json-output",
            ]

            for wordlist_path in with_verdicts(wordlist_paths):
                args.extend(["--wordlists", wordlist_path])

            # Run command (with extended timeout). check_success=False because a
            # partial fill is a normal outcome -- but it exits 0. A non-zero exit
            # is a CLI failure (_fail_fill: `{"success": false, "error": ...}`,
            # exit 1), and must reach the route as one, not as a result (#38).
            stdout, stderr, returncode = self._run_command(
                args,
                timeout=timeout_seconds + CLI_STARTUP_BUDGET_SECONDS,
                check_success=False,
            )
            stdout_json = self._last_json_object(stdout)

            if returncode == 2:
                # Exit 2 is click's usage error (an option value it rejected, such as
                # an unknown --algorithm); the CLI itself never exits 2. That is a
                # bad request, not a CLI failure, so it surfaces as ValueError for
                # the route's 400. Click writes the message to stderr only.
                raise ValueError(self._stderr_message(stderr) or "Invalid fill options")

            if returncode != 0:
                # The CLI's own message when it gave one (cli_reported), else the
                # non-JSON stderr lines (a crash, e.g. a traceback).
                message = stdout_json.get("error") if stdout_json else None
                cli_reported = bool(message)
                if not message:
                    message = self._stderr_message(stderr)
                return {
                    "success": False,
                    "error": message or f"CLI exited with code {returncode}",
                    "exit_code": returncode,
                    "cli_reported": cli_reported,
                }

            # Prefer the full result object from stdout (--json-output):
            # success, grid, slots_filled, total_slots, paused, ...
            if stdout_json is not None:
                return stdout_json

            # Fallback: read the saved grid from the output file
            with open(output_path, "r") as f:
                result = json.load(f)

            return result
        finally:
            # Clean up temp output file
            Path(output_path).unlink(missing_ok=True)

    def _stderr_message(self, stderr: Optional[str]) -> str:
        """The non-JSON lines of the CLI's stderr: its human message or traceback,
        without the JSON progress events it also writes there."""
        return "\n".join(
            line.strip() for line in (stderr or "").splitlines() if line.strip() and self._last_json_object(line) is None
        )

    def health_check(self) -> bool:
        """
        Check if CLI is accessible and working.

        Returns:
            True if CLI is healthy, False otherwise
        """
        try:
            # Try running a simple command
            stdout, stderr, code = self._run_command(["normalize", "TEST", "--json-output"], timeout=5, check_success=False)
            return code == 0
        except Exception:
            return False

    def review(self, document: Dict[str, Any], wordlist_paths: Iterable[str]) -> Dict[str, Any]:
        """
        The grid's finished entries, worst first, the words it repeats and the squares where two obscure
        entries cross, via ``crossword review``.

        ``docs/specs/CLI_SPEC.md``, ``review``. ``document`` (``size``, ``grid`` and, when the grid has a theme
        set, ``theme``) is written to a temp file as given. Exit 0 and exit 1 both carry one JSON object, so
        both are returned parsed; the timeout and the exits are as in ``check_fill``, whose saved index
        this reads. No ``--obscure-under`` is passed, so the command's default holds.

        Returns:
            ``{"success": True, "open", "entries", "repeats", "obscure_crossings"}``, or
            ``{"success": False, "code", "error"}``.

        Raises:
            FillCheckOutputError: If stdout is not one JSON object. Its message carries none of the CLI's output.
            subprocess.TimeoutExpired: If command times out
        """
        return self._ask_about_grid("review", document, wordlist_paths, [])


# Global adapter instance (initialized on first import)
_adapter = None


def get_adapter() -> CLIAdapter:
    """
    Get the global CLI adapter instance.

    Returns:
        CLIAdapter instance
    """
    global _adapter
    if _adapter is None:
        _adapter = CLIAdapter()
    return _adapter


# Cached wrapper functions for better performance
@lru_cache(maxsize=128)
def cached_normalize(text: str) -> str:
    """
    Cached version of normalize (returns JSON string for caching).

    Args:
        text: Text to normalize

    Returns:
        JSON string of normalized result
    """
    adapter = get_adapter()
    result = adapter.normalize(text)
    return json.dumps(result)


def normalize_cached(text: str) -> Dict[str, Any]:
    """
    Normalize text with caching.

    Args:
        text: Text to normalize

    Returns:
        Normalized result dictionary
    """
    result_json = cached_normalize(text)
    return json.loads(result_json)
