"""
Flask API routes for pattern matching, grid numbering, and autofill.
"""

import json
import logging
import re
import subprocess
import threading
from pathlib import Path

from flask import Blueprint, jsonify, request

from backend.api.errors import handle_error
from backend.api.progress_routes import cleanup_process, create_progress_tracker, send_progress
from backend.api.validators import (
    normalize_grid_to_cli,
    validate_fill_request,
    validate_grid_request,
    validate_normalize_request,
    validate_pattern_request,
)
from backend.core.cli_adapter import CLI_STARTUP_BUDGET_SECONDS, get_adapter
from backend.core.state_paths import PAUSE_FLAG_DIR, STATE_DIR, is_valid_task_id
from backend.core.verdicts import hide_verdicts_path, with_verdicts
from backend.core.wordlist_reader import read_wordlist_words
from backend.core.wordlist_resolver import (
    get_default_wordlist_paths,
    resolve_wordlist_paths,
    resolve_wordlist_paths_strict,
)

logger = logging.getLogger(__name__)

api = Blueprint("api", __name__)

# Get CLI adapter (single source of truth for crossword operations)
cli_adapter = get_adapter()


@api.route("/health", methods=["GET"])
def health_check():
    """GET /api/health - Health check endpoint."""
    cli_healthy = cli_adapter.health_check()

    return jsonify(
        {
            "status": "healthy" if cli_healthy else "degraded",
            "version": "2.0.0",
            "architecture": "cli-backend",
            "components": {
                "cli_adapter": "ok" if cli_healthy else "error",
                "api_server": "ok",
            },
        }
    ), (200 if cli_healthy else 503)


@api.route("/pattern", methods=["POST"])
def pattern_search():
    """POST /api/pattern - Pattern search endpoint."""
    try:
        # Check Content-Type
        if not request.is_json:
            return handle_error("INVALID_CONTENT_TYPE", "Content-Type must be application/json", 400)

        # Parse JSON with error handling
        try:
            data = request.get_json()
        except Exception as e:
            return handle_error("INVALID_JSON", f"Failed to parse JSON: {str(e)}", 400)

        # Check for empty body
        if data is None:
            return handle_error("EMPTY_BODY", "Request body cannot be empty", 400)

        # Validate request
        data = validate_pattern_request(data)

        # Resolve wordlist paths — unknown names are a client error, never a
        # silent fallback to the CLI's builtin demo list (see the
        # default_words fallback in cli/src/cli.py's pattern command). The same
        # goes for an explicit empty list (NO_WORDLIST); only an absent key
        # means ["comprehensive"]. novice-readiness spec 0.2.12 §4 (SR4).
        wordlist_names = data.get("wordlists", ["comprehensive"])
        if not wordlist_names:
            return handle_error(
                "NO_WORDLIST",
                "No wordlist selected: 'wordlists' must name at least one list (omit the field for the default)",
                400,
            )
        wordlist_paths, missing = resolve_wordlist_paths_strict(wordlist_names)
        if missing:
            return handle_error(
                "UNKNOWN_WORDLIST",
                f"Unknown wordlist(s): {', '.join(missing)}",
                400,
                details={"unknown_wordlists": missing},
            )

        # Delegate to CLI via adapter
        result = cli_adapter.pattern(
            pattern=data["pattern"],
            wordlist_paths=wordlist_paths if wordlist_paths else None,
            max_results=data.get("max_results", 20),
            algorithm=data.get("algorithm", "regex"),
        )

        # CLI output is already in correct format!
        return jsonify(result), 200

    except ValueError as e:
        return handle_error("INVALID_PATTERN", str(e), 400)
    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "Pattern search timed out", 504)
    except Exception as e:
        return handle_error("INTERNAL_ERROR", str(e), 500)


@api.route("/number", methods=["POST"])
def number_grid():
    """POST /api/number - Grid numbering validation endpoint."""
    try:
        # Check Content-Type
        if not request.is_json:
            return handle_error("INVALID_CONTENT_TYPE", "Content-Type must be application/json", 400)

        # Parse JSON with error handling
        try:
            data = request.get_json()
        except Exception as e:
            return handle_error("INVALID_JSON", f"Failed to parse JSON: {str(e)}", 400)

        # Check for empty body
        if data is None:
            return handle_error("EMPTY_BODY", "Request body cannot be empty", 400)

        # Validate request
        data = validate_grid_request(data)

        # Check if grid size is non-standard
        grid_size = data.get("size", len(data.get("grid", [])))
        allow_nonstandard = grid_size not in [11, 15, 21]

        # Delegate to CLI via adapter
        result = cli_adapter.number(grid_data=data, allow_nonstandard=allow_nonstandard)

        # CLI is the single source of truth for auto-numbering.

        # CLI output is already in correct format!
        return jsonify(result), 200

    except ValueError as e:
        return handle_error("INVALID_GRID", str(e), 400)
    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "Grid numbering timed out", 504)
    except Exception as e:
        return handle_error("INTERNAL_ERROR", str(e), 500)


@api.route("/normalize", methods=["POST"])
def normalize_entry():
    """POST /api/normalize - Convention normalization endpoint."""
    try:
        # Check Content-Type
        if not request.is_json:
            return handle_error("INVALID_CONTENT_TYPE", "Content-Type must be application/json", 400)

        # Parse JSON with error handling
        try:
            data = request.get_json()
        except Exception as e:
            return handle_error("INVALID_JSON", f"Failed to parse JSON: {str(e)}", 400)

        # Check for empty body
        if data is None:
            return handle_error("EMPTY_BODY", "Request body cannot be empty", 400)

        # Validate request
        data = validate_normalize_request(data)

        # Delegate to CLI via adapter
        result = cli_adapter.normalize(data["text"])

        # Crossword entries never contain spaces. Some CLI rules (e.g. the
        # apostrophe rule) only strip their own punctuation, leaving interior
        # spaces behind — contradicting the documented examples
        # ("driver's license" -> DRIVERSLICENSE). Enforce the convention here.
        if isinstance(result.get("normalized"), str):
            result["normalized"] = result["normalized"].replace(" ", "")

        # CLI output is already in correct format!
        return jsonify(result), 200

    except ValueError as e:
        return handle_error("INVALID_TEXT", str(e), 400)
    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "Normalization timed out", 504)
    except Exception as e:
        return handle_error("INTERNAL_ERROR", str(e), 500)


@api.route("/fill", methods=["POST"])
def fill_grid():
    """POST /api/fill - Autofill crossword grid endpoint."""
    try:
        # Check Content-Type
        if not request.is_json:
            return handle_error("INVALID_CONTENT_TYPE", "Content-Type must be application/json", 400)

        # Parse JSON with error handling
        try:
            data = request.get_json()
        except Exception as e:
            return handle_error("INVALID_JSON", f"Failed to parse JSON: {str(e)}", 400)

        # Check for empty body
        if data is None:
            return handle_error("EMPTY_BODY", "Request body cannot be empty", 400)

        # Validate request
        data = validate_fill_request(data)

        # Resolve wordlist paths using shared resolver
        wordlist_names = data.get("wordlists", ["comprehensive"])
        wordlist_paths, missing = resolve_wordlist_paths_strict(wordlist_names)
        if missing:
            return handle_error(
                "UNKNOWN_WORDLIST",
                f"Unknown wordlist(s): {', '.join(missing)}",
                400,
                details={"unknown_wordlists": missing},
            )

        if not wordlist_paths:
            return handle_error("INVALID_WORDLISTS", "No valid wordlists found", 400)

        # Convert frontend grid format to CLI format
        # Frontend: [{"letter": "A", "isBlack": false}, ...]
        # CLI: ["A", "#", ".", ...]
        cli_grid = normalize_grid_to_cli(data["grid"])

        # Prepare grid data
        grid_data = {"size": data["size"], "grid": cli_grid}

        # Delegate to CLI via adapter
        result = cli_adapter.fill(
            grid_data=grid_data,
            wordlist_paths=wordlist_paths,
            timeout_seconds=data.get("timeout", 300),
            min_score=data.get("min_score", 30),
            algorithm=data.get("algorithm", "trie"),  # 'regex' or 'trie'
        )

        # CLI returns filled grid with metadata
        return jsonify(result), 200

    except ValueError as e:
        return handle_error("INVALID_REQUEST", str(e), 400)
    except subprocess.TimeoutExpired:
        return handle_error("TIMEOUT", "Grid fill timed out", 504)
    except Exception as e:
        return handle_error("INTERNAL_ERROR", str(e), 500)


# ==================================================
# SSE-enabled routes for real-time progress tracking
# ==================================================


def _pump_stderr(process: subprocess.Popen, stderr_lines: list, task_id: str, stderr_stream=None) -> None:
    """Thread target: read the child's stderr line-by-line and forward parsed
    progress events, exactly as `run_cli_with_progress` used to do on the
    calling thread. Runs on its own thread so a hung or silent child cannot
    block `communicate(timeout=...)` in the caller — see issue #22. `readline()`
    only returns "" at EOF, which fires when the child exits or its stderr is
    otherwise closed (e.g. by `terminate()`/`kill()` in the caller's
    `except TimeoutExpired` handler), so this thread always exits once the
    child is gone.

    `stderr_stream` is the caller's own captured reference to `process.stderr`,
    taken before the caller nulls out that attribute (so `communicate()` won't
    also drain it — see the comment at the call site). Read from the passed-in
    stream rather than `process.stderr` here: this thread is started, then the
    attribute is nulled, with no synchronization between the two: re-reading
    `process.stderr` from inside this thread would race the caller for which
    happens first, and could see None.
    """
    stream = stderr_stream if stderr_stream is not None else process.stderr
    while True:
        line = stream.readline()
        if not line:
            break

        stderr_lines.append(line.rstrip())
        logger.info(f"[CLI STDERR] {line.rstrip()}")

        # Parse progress JSON from stderr
        try:
            progress_data = json.loads(line.strip())
            # A line that parses as a JSON scalar or array (`null`, `1`) is not a
            # progress event. Calling .get on it raised AttributeError, which ended
            # this thread and left the child blocked on a pipe nobody read.
            if isinstance(progress_data, dict) and progress_data.get("type") == "progress":
                # CRITICAL: Never forward 'complete'/'error'/'paused' from
                # stderr. The CLI sends these progress events to stderr
                # BEFORE writing the actual result (with grid data) to
                # stdout. If we forward a terminal status here, the SSE
                # generator breaks before the real result arrives,
                # causing "No solution found".
                stderr_status = progress_data.get("status", "running")
                if stderr_status in ("complete", "error", "paused"):
                    stderr_status = "running"

                send_progress(
                    task_id,
                    progress_data.get("progress", 0),
                    progress_data.get("message", "Processing..."),
                    stderr_status,
                    progress_data.get("data"),
                )
        except json.JSONDecodeError:
            pass


def run_cli_with_progress(task_id, cmd_args, timeout=300, temp_files=None, reword=None):
    """
    Run CLI command and send progress updates via SSE.

    Args:
        task_id: Progress tracker task ID
        cmd_args: CLI command arguments
        timeout: Command timeout in seconds
        temp_files: List of temp file paths to clean up when done
        reword: Applied to the message of a failed command before it is sent, for a caller whose
            command can name in it something the browser never sent (a list's path)
    """

    try:
        # Build full command
        cli_path = cli_adapter.cli_path
        cmd = [str(cli_path)] + cmd_args

        # Log the full CLI command for debugging
        logger.info(f"Executing CLI command: {' '.join(cmd)}")
        logger.debug(f"CLI working directory: {cli_path.parent}")

        send_progress(task_id, 5, "Starting CLI process...", "running")

        # Start process with stderr capture
        process = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            cwd=cli_path.parent,
            bufsize=1,  # Line buffered
        )

        # Register process for cleanup on client disconnect
        from .progress_routes import register_process

        register_process(task_id, process)

        logger.info(f"[CLI DEBUG] PID={process.pid}, cmd={' '.join(cmd)}")
        send_progress(task_id, 10, "CLI process running...", "running")

        # Read stderr in real-time for progress updates, off the calling
        # thread — see #22 and `_pump_stderr`'s docstring. `communicate`
        # below is what actually enforces `timeout`.
        #
        # Capture the stream and hand it to the thread explicitly, then null
        # out `process.stderr` before calling `communicate()`: left with a
        # stderr pipe of its own, `communicate()` drains it internally in
        # parallel with this thread's reads on the very same pipe, and the
        # two silently race for each line — verified empirically (a
        # standalone probe, 5 runs): 2-4 of 20 progress lines per run landed
        # in communicate()'s own buffer instead of reaching send_progress.
        # Nulling the attribute (rather than leaving communicate() to find
        # it) means there is exactly one reader on the pipe; `communicate()`
        # skips a stream it sees as None entirely. stdout is untouched and
        # still drained by `communicate()` as before.
        stderr_lines = []
        stderr_stream = process.stderr
        stderr_thread = threading.Thread(
            target=_pump_stderr,
            args=(process, stderr_lines, task_id, stderr_stream),
            daemon=True,
        )
        stderr_thread.start()
        process.stderr = None

        # Wait for completion
        stdout, stderr = process.communicate(timeout=timeout)
        stderr_thread.join(timeout=5)
        stderr = ""  # fully consumed by _pump_stderr into stderr_lines above
        stdout = hide_verdicts_path(stdout)

        logger.info(f"[CLI DEBUG] Process exited with code {process.returncode}")
        logger.info(f"[CLI DEBUG] stdout length: {len(stdout)} chars")
        logger.info(f"[CLI DEBUG] remaining stderr length: {len(stderr)} chars")
        if stdout:
            logger.info(f"[CLI STDOUT] {stdout[:1000]}")
        if stderr:
            logger.info(f"[CLI STDERR remaining] {stderr[:500]}")

        # Exit 3 is a blocked fill (novice-readiness spec 0.2.5 section 2.2, B3): the
        # result is the product, so it is a `complete` event with `blocked` in its
        # data. There is no `blocked` status. Anything else on exit 3 is an error.
        blocked_result = None
        if process.returncode == 3:
            try:
                parsed = json.loads(stdout.strip())
                if isinstance(parsed, dict) and parsed.get("blocked") is True:
                    blocked_result = parsed
            except json.JSONDecodeError:
                pass

        if blocked_result is not None:
            send_progress(task_id, 100, "Complete", "complete", blocked_result)
        elif process.returncode == 0:
            # Parse filled grid from stdout JSON
            try:
                result_data = json.loads(stdout.strip())
                logger.info(
                    f"[CLI DEBUG] Parsed result: success={result_data.get('success')}, "
                    f"filled={result_data.get('slots_filled')}/{result_data.get('total_slots')}"
                )
                # DD4: a paused stdout (exit 0, Task 13 protocol) is a terminal PAUSED,
                # not complete — emit `paused` so no spurious `complete` follows and
                # clients can offer resume.
                if result_data.get("paused"):
                    slots_filled = result_data.get("slots_filled", 0)
                    total_slots = result_data.get("total_slots", 0)
                    pct = int((slots_filled / total_slots) * 100) if total_slots else 0
                    send_progress(
                        task_id,
                        pct,
                        f"Paused: {slots_filled}/{total_slots} slots filled, state saved",
                        "paused",
                        result_data,
                    )
                else:
                    # Send completion with grid data
                    send_progress(task_id, 100, "Complete", "complete", result_data)
            except (json.JSONDecodeError, Exception) as e:
                logger.error(f"[CLI DEBUG] Failed to parse stdout JSON: {e}")
                logger.error(f"[CLI DEBUG] Raw stdout: {repr(stdout[:500])}")
                send_progress(task_id, 100, "Complete", "complete")
        else:
            # Log full error for debugging
            logger.error(f"CLI process failed with return code {process.returncode}")
            logger.error(f"CLI command: {' '.join(cmd)}")
            logger.error("STDOUT (first 200 lines):")
            for i, line in enumerate(stdout.split("\n")[:200]):
                logger.error(f"  {i+1}: {line}")
            logger.error("STDERR (first 200 lines):")
            for i, line in enumerate(stderr.split("\n")[:200]):
                logger.error(f"  {i+1}: {line}")

            # Send user-friendly error message — combine all stderr sources
            all_stderr = "\n".join(stderr_lines) + "\n" + stderr if stderr else "\n".join(stderr_lines)
            all_stderr = all_stderr.strip()
            # Filter out progress JSON lines to find actual errors
            error_lines = [line for line in all_stderr.split("\n") if line and not line.startswith("{")]
            error_preview = "\n".join(error_lines[-10:]) if error_lines else (stdout[:500] if stdout else "Unknown error")
            message = f"CLI Error (code {process.returncode}): {error_preview}"
            # PD-3-KILL: a string `error` in the CLI's stdout JSON is the message,
            # verbatim -- except for a signal death (negative code), which keeps
            # the generic text whatever stdout holds.
            if process.returncode > 0:
                try:
                    parsed = json.loads(stdout.strip())
                    if isinstance(parsed, dict) and isinstance(parsed.get("error"), str):
                        message = parsed["error"]
                except json.JSONDecodeError:
                    pass
            # The lines of stderr can name the verdicts file as stdout can.
            message = hide_verdicts_path(message)
            if reword is not None:
                message = reword(message)
            send_progress(task_id, 0, message, "error")

    except subprocess.TimeoutExpired:
        try:
            process.terminate()
            process.wait(timeout=5)
        except (subprocess.TimeoutExpired, OSError):
            process.kill()
        # Termination above closes the child's end of the stderr pipe, so
        # the reader thread has already seen (or is about to see) EOF —
        # bound the join rather than skip it, so a timed-out run doesn't
        # return with it still unjoined.
        if "stderr_thread" in locals():
            stderr_thread.join(timeout=5)
        send_progress(task_id, 0, "Operation timed out", "error")
    except Exception as e:
        import traceback

        traceback.print_exc()
        send_progress(task_id, 0, f"Error: {str(e)}", "error")
    finally:
        # Clean up temp files
        if temp_files:
            for temp_file in temp_files:
                try:
                    Path(temp_file).unlink(missing_ok=True)
                except Exception:
                    pass
        # #21 sub-item 1: register_process() above has no matching removal
        # on this path — before this, only the cancel path popped the
        # registry (it now goes through request_cancel, which pops itself),
        # so a completed or paused fill left a dead
        # Popen in running_processes forever. cleanup_process is idempotent
        # (pop(task_id, None), then a poll-and-terminate that no-ops on an
        # already-dead process), so this is safe unconditionally — no need
        # to special-case paused/cancelled/errored. Best-effort like the
        # temp-file cleanup above: a cleanup step in `finally` must never be
        # able to mask whatever result was already sent above.
        try:
            cleanup_process(task_id)
        except Exception:
            logger.debug(f"[CLI DEBUG] cleanup_process raised for task {task_id}", exc_info=True)


@api.route("/pattern/with-progress", methods=["POST"])
def pattern_search_with_progress():
    """POST /api/pattern/with-progress - Pattern search with SSE progress tracking."""
    try:
        # Validate request
        data = validate_pattern_request(request.json)

        # Resolve wordlist paths — reject unknown names, and an explicit empty
        # list (NO_WORDLIST, never the CLI's builtin demo list), before starting
        # work; only an absent key means ["comprehensive"].
        # novice-readiness spec 0.2.12 §4 (SR4).
        wordlist_names = data.get("wordlists", ["comprehensive"])
        if not wordlist_names:
            return handle_error(
                "NO_WORDLIST",
                "No wordlist selected: 'wordlists' must name at least one list (omit the field for the default)",
                400,
            )
        wordlist_paths, missing = resolve_wordlist_paths_strict(wordlist_names)
        if missing:
            return handle_error(
                "UNKNOWN_WORDLIST",
                f"Unknown wordlist(s): {', '.join(missing)}",
                400,
                details={"unknown_wordlists": missing},
            )

        # Create progress tracker
        task_id = create_progress_tracker()

        # Build CLI command
        cmd_args = [
            "pattern",
            data["pattern"],
            "--json-output",
            "--max-results",
            str(data.get("max_results", 20)),
            "--algorithm",
            data.get("algorithm", "regex"),
        ]

        for wp in with_verdicts(wordlist_paths):
            cmd_args.extend(["--wordlists", wp])

        # Start background task
        thread = threading.Thread(target=run_cli_with_progress, args=(task_id, cmd_args, 60), daemon=True)
        thread.start()

        # Return task ID for SSE connection
        return (
            jsonify({"task_id": task_id, "progress_url": f"/api/progress/{task_id}"}),
            202,
        )

    except ValueError as e:
        return handle_error("INVALID_REQUEST", str(e), 400)
    except Exception as e:
        return handle_error("INTERNAL_ERROR", str(e), 500)


@api.route("/fill/with-progress", methods=["POST"])
def fill_with_progress():
    """POST /api/fill/with-progress - Grid fill with SSE progress tracking."""
    try:
        # Validate request
        data = validate_fill_request(request.json)

        # Resolve wordlist paths — reject unknown names before starting work
        wordlist_names = data.get("wordlists", ["comprehensive"])
        wordlist_paths, missing = resolve_wordlist_paths_strict(wordlist_names)
        if missing:
            return handle_error(
                "UNKNOWN_WORDLIST",
                f"Unknown wordlist(s): {', '.join(missing)}",
                400,
                details={"unknown_wordlists": missing},
            )

        # DD3: two-step resume. The /api/fill/resume route already prepared merged state
        # under resume_task_id (= "resume_<8hex>") in STATE_DIR; here we only target it.
        # Resolve + 404 BEFORE any temp file is written — this early return is not covered
        # by run_cli_with_progress's finally, so it must not orphan a temp file.
        # Wordlists are already resolved strictly above; do not re-resolve here.
        resume_task_id = data.get("resume_task_id")
        resume_state_path = None
        if resume_task_id:
            # #21.3: body-sourced, and interpolated into a path on the next line.
            if not is_valid_task_id(resume_task_id):
                return handle_error(
                    "INVALID_TASK_ID",
                    "Field 'resume_task_id' must match ^[A-Za-z0-9_-]{1,64}$",
                    400,
                )
            resume_state_path = STATE_DIR / f"{resume_task_id}.json.gz"
            if not resume_state_path.exists():
                return handle_error("TASK_NOT_FOUND", f"No saved state for task {resume_task_id}", 404)

        # Resolve theme wordlist if specified
        theme_wordlist_path = None
        if "themeList" in data and data["themeList"]:
            theme_paths = resolve_wordlist_paths([data["themeList"]])
            if theme_paths:
                theme_wordlist_path = theme_paths[0]

        # Save grid to temp file
        # Convert frontend grid format to CLI format
        # Frontend: [{"letter": "A", "isBlack": false}, ...]
        # CLI: ["A", "#", ".", ...]
        import tempfile

        cli_grid = normalize_grid_to_cli(data["grid"])

        with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False) as f:
            grid_data = {"size": data["size"], "grid": cli_grid}
            # Lock channel (novice-readiness spec 0.2.5 section 2.2): `is not None`,
            # never truthiness, so [] is written as "locked": [].
            locked_cells = data.get("locked_cells")
            if locked_cells is not None:
                grid_data["locked"] = locked_cells
            json.dump(grid_data, f)
            grid_file = f.name

        # Save theme entries to temp file if provided
        theme_entries_file = None
        if "theme_entries" in data and data["theme_entries"]:
            with tempfile.NamedTemporaryFile(mode="w", suffix=".json", delete=False) as f:
                json.dump(data["theme_entries"], f)
                theme_entries_file = f.name

        # Debug: log what we're sending to CLI
        logger.info(f"[AUTOFILL DEBUG] Grid size: {data['size']}x{data['size']}")
        logger.info(f"[AUTOFILL DEBUG] Grid file: {grid_file}")
        logger.info(f"[AUTOFILL DEBUG] Wordlist names requested: {wordlist_names}")
        logger.info(f"[AUTOFILL DEBUG] Wordlist paths resolved: {wordlist_paths}")
        logger.info(f"[AUTOFILL DEBUG] Algorithm: {data.get('algorithm', 'repair')}")
        logger.info(f"[AUTOFILL DEBUG] Timeout: {data.get('timeout', 300)}")
        logger.info(f"[AUTOFILL DEBUG] Min score: {data.get('min_score', 30)}")
        logger.info(f"[AUTOFILL DEBUG] Theme entries: {bool(data.get('theme_entries'))}")

        # Count non-empty cells in grid
        filled_cells = sum(1 for row in cli_grid for c in row if c not in (".", "#", ""))
        black_cells = sum(1 for row in cli_grid for c in row if c == "#")
        total_cells = data["size"] * data["size"]
        empty_cells = total_cells - filled_cells - black_cells
        logger.info(f"[AUTOFILL DEBUG] Grid cells: {filled_cells} filled, " f"{black_cells} black, {empty_cells} empty")

        # Create the progress tracker only now, after every early return above
        # (INVALID_TASK_ID, TASK_NOT_FOUND, a ValueError from the grid): a tracker
        # created before them never gets a terminal event, so the sweep never
        # frees it, and a cancel sent to its id answered 200 for a task that
        # would never run.
        task_id = create_progress_tracker()

        # Build CLI command. --task-id wires the web pause button through to
        # the CLI's PauseController: POST /api/fill/pause/<task_id> writes a
        # pause flag keyed by this id, and the CLI checkpoints + saves state
        # to /tmp/crossword_states/<task_id>.json.gz when it sees the flag.
        cmd_args = [
            "fill",
            grid_file,
            "--task-id",
            task_id,
            "--timeout",
            str(data.get("timeout", 300)),
            "--min-score",
            str(data.get("min_score", 30)),
            "--algorithm",
            data.get("algorithm", "repair"),
            "--allow-nonstandard",
            "--lock-filled",  # pre-placed letters are fixed (spec 0.2.5 section 2.2)
            "--json-output",  # Enable progress reporting via stderr
        ]

        for wp in with_verdicts(wordlist_paths):
            cmd_args.extend(["--wordlists", wp])

        # Add theme entries flag if provided
        if theme_entries_file:
            cmd_args.extend(["--theme-entries", theme_entries_file])

        # Add theme wordlist flag if specified
        if theme_wordlist_path:
            cmd_args.extend(["--theme-wordlist", theme_wordlist_path])

        # Add adaptive mode flag if enabled (auto black square placement)
        if data.get("adaptive_mode", False):
            cmd_args.append("--adaptive")
            if "max_adaptations" in data:
                cmd_args.extend(["--max-adaptations", str(data["max_adaptations"])])

        # Add partial fill flag if enabled (collaborative mode)
        if data.get("partial_fill", False):
            cmd_args.append("--partial-fill")

        # Add cleanup flag (remove invalid words, keep valid crossing letters)
        if data.get("cleanup", False):
            cmd_args.append("--cleanup")

        # DD2: every web fill is pausable — thread the SSE task-id + both single-sourced
        # dirs onto the argv (never the CLI's split defaults). DD3: a resumed fill also
        # carries --resume <state>; the CLI reads the grid from the state file.
        cmd_args.extend(
            [
                "--task-id",
                task_id,
                "--state-dir",
                str(STATE_DIR),
                "--pause-flag-dir",
                str(PAUSE_FLAG_DIR),
            ]
        )
        if resume_state_path is not None:
            cmd_args.extend(["--resume", str(resume_state_path)])

        # Start background task
        temp_files = [grid_file]
        if theme_entries_file:
            temp_files.append(theme_entries_file)

        # The CLI's --timeout excludes startup, so the ceiling is an addend
        # (novice-readiness spec 0.2.5 section 2.2 B4, P7).
        ceiling_seconds = data.get("timeout", 300) + CLI_STARTUP_BUDGET_SECONDS
        thread = threading.Thread(
            target=run_cli_with_progress,
            args=(task_id, cmd_args, ceiling_seconds, temp_files),
            daemon=True,
        )
        thread.start()

        # Return task ID for SSE connection; ceiling_seconds feeds the
        # frontend watchdog (novice-readiness spec 0.2.5 section 2.2).
        return (
            jsonify(
                {
                    "task_id": task_id,
                    "progress_url": f"/api/progress/{task_id}",
                    "ceiling_seconds": ceiling_seconds,
                }
            ),
            202,
        )

    except ValueError as e:
        return handle_error("INVALID_REQUEST", str(e), 400)
    except Exception as e:
        return handle_error("INTERNAL_ERROR", str(e), 500)


def _slot_regex(pattern: str) -> "re.Pattern[str]":
    """Compile a slot pattern, where `?` is any letter, into an anchored regex.

    Every other character is escaped. Cell text reaches here unvalidated, so a cell
    holding `(` used to make re.compile raise (a 500), and one holding `*` or `+`
    silently changed what the pattern matched. verify_words and clean_grid share
    this so they keep agreeing on which slots are unfillable.
    """
    return re.compile("^" + "".join("[A-Z]" if ch == "?" else re.escape(ch) for ch in pattern) + "$")


@api.route("/grid/verify-words", methods=["POST"])
def verify_words():
    """POST /api/grid/verify-words - Check all slots against wordlist.

    Fully-filled slots: checks exact word exists in wordlist.
    Partially-filled slots (has letters + empty cells): checks if any matching
    word exists using '?' wildcards for empty cells. If no match, slot is unfillable.
    Fully-empty slots are skipped.
    """
    try:
        data = request.get_json()
        if not data or "grid" not in data:
            return handle_error("INVALID_REQUEST", "Missing 'grid' field", 400)

        grid_data = data["grid"]
        size = data.get("size", len(grid_data))
        wordlist_names = data.get("wordlists")

        # Honor the requested wordlist selection. Only when the client sends
        # no selection do we fall back to the default list (`comprehensive`).
        if wordlist_names:
            wordlist_paths, missing = resolve_wordlist_paths_strict(wordlist_names)
            if missing:
                return handle_error(
                    "UNKNOWN_WORDLIST",
                    f"Unknown wordlist(s): {', '.join(missing)}",
                    400,
                    details={"unknown_wordlists": missing},
                )
            all_wl_paths = [Path(wp) for wp in wordlist_paths]
        else:
            all_wl_paths = [Path(wp) for wp in get_default_wordlist_paths()]

        words_set = set()
        words_by_length = {}  # length -> set of words

        # novice-readiness spec 0.2.12 section 4 (L11, P5): the list is read by
        # the solver's own parser, so verify accepts exactly what fill accepts.
        for wp in all_wl_paths:
            for w in read_wordlist_words(wp):
                words_set.add(w)
                words_by_length.setdefault(len(w), set()).add(w)

        def get_cell(cell):
            """Returns (letter_or_empty, is_black)."""
            if isinstance(cell, dict):
                if cell.get("isBlack"):
                    return "", True
                letter = (cell.get("letter") or "").strip().upper()
                return letter, False
            if cell == "#":
                return "", True
            if not cell or cell == "." or cell == "":
                return "", False
            return cell.upper(), False

        invalid_words = []
        checked_count = [0]  # mutable for closure

        def check_slot(cells_in_slot, direction):
            """Check a slot against wordlist.

            Fully filled: exact lookup.
            Partially filled: pattern match with regex (? = any letter).
            Fully empty: skip.
            """
            pattern = ""
            positions = []
            has_empty = False
            has_letter = False
            for r, c in cells_in_slot:
                letter, is_black = get_cell(grid_data[r][c])
                if is_black:
                    return
                positions.append([r, c])
                if letter:
                    pattern += letter
                    has_letter = True
                else:
                    pattern += "?"
                    has_empty = True

            # Skip slots shorter than 3 — the loader above only keeps
            # words with 3 <= len(w) <= 21, so a shorter slot can never match
            if len(pattern) < 3:
                return

            # Skip fully empty slots — nothing to validate
            if not has_letter:
                return

            checked_count[0] += 1

            if not has_empty:
                # Fully filled — exact lookup
                if pattern not in words_set:
                    invalid_words.append(
                        {
                            "word": pattern,
                            "direction": direction,
                            "cells": positions,
                            "status": "invalid",
                        }
                    )
            else:
                # Partially filled — check if any word matches the pattern
                candidates = words_by_length.get(len(pattern))
                if not candidates:
                    # No words of this length at all
                    invalid_words.append(
                        {
                            "word": pattern,
                            "direction": direction,
                            "cells": positions,
                            "status": "unfillable",
                        }
                    )
                    return
                # Build regex: replace ? with [A-Z]
                regex = _slot_regex(pattern)
                if not any(regex.match(w) for w in candidates):
                    invalid_words.append(
                        {
                            "word": pattern,
                            "direction": direction,
                            "cells": positions,
                            "status": "unfillable",
                        }
                    )

        # Find all across slots (boundary to boundary)
        for r in range(size):
            c = 0
            while c < size:
                _, is_black = get_cell(grid_data[r][c])
                if is_black:
                    c += 1
                    continue
                # Start of a slot — collect until next black/edge
                slot_cells = []
                while c < size:
                    _, is_black = get_cell(grid_data[r][c])
                    if is_black:
                        break
                    slot_cells.append((r, c))
                    c += 1
                if len(slot_cells) >= 3:
                    check_slot(slot_cells, "across")

        # Find all down slots (boundary to boundary)
        for c in range(size):
            r = 0
            while r < size:
                _, is_black = get_cell(grid_data[r][c])
                if is_black:
                    r += 1
                    continue
                slot_cells = []
                while r < size:
                    _, is_black = get_cell(grid_data[r][c])
                    if is_black:
                        break
                    slot_cells.append((r, c))
                    r += 1
                if len(slot_cells) >= 3:
                    check_slot(slot_cells, "down")

        return (
            jsonify(
                {
                    "invalid_words": invalid_words,
                    "invalid_count": len(invalid_words),
                    "total_checked": checked_count[0],
                    "wordlist_size": len(words_set),
                }
            ),
            200,
        )

    except Exception as e:
        logger.error(f"Error verifying words: {e}")
        return handle_error("INTERNAL_ERROR", str(e), 500)


@api.route("/grid/clean", methods=["POST"])
def clean_grid():
    """POST /api/grid/clean - Clear every cell the grid flags as invalid.

    Slots are classified exactly as verify_words() classifies them, so this
    clears precisely the cells the editor paints red:
    - Full slot whose word is not in the wordlist -> cleared
    - Partial slot no word of that length can complete -> cleared
    - Anything else -> left alone

    A crossing word that shares a cleared cell is left partially filled;
    autofill is what puts letters back.
    """
    try:
        data = request.get_json()
        if not data or "grid" not in data:
            return handle_error("INVALID_REQUEST", "Missing 'grid' field", 400)

        grid_data = data["grid"]
        size = data.get("size", len(grid_data))
        wordlist_names = data.get("wordlists")

        # Honor the requested wordlist selection; fall back to the default
        # list (`comprehensive`) only when no selection was given.
        if wordlist_names:
            wordlist_paths, missing = resolve_wordlist_paths_strict(wordlist_names)
            if missing:
                return handle_error(
                    "UNKNOWN_WORDLIST",
                    f"Unknown wordlist(s): {', '.join(missing)}",
                    400,
                    details={"unknown_wordlists": missing},
                )
            wl_paths = [Path(wp) for wp in wordlist_paths]
        else:
            wl_paths = [Path(wp) for wp in get_default_wordlist_paths()]

        # Load selected wordlists
        words_set = set()
        # novice-readiness spec 0.2.12 section 4 (L11, P5): same parser as the
        # solver and verify_words(), so clean flags exactly what verify paints.
        for wp in wl_paths:
            words_set.update(read_wordlist_words(wp))

        def get_letter(r, c):
            """Extract letter from cell at (r,c). Returns None for black, '' for empty."""
            cell = grid_data[r][c]
            if isinstance(cell, dict):
                if cell.get("isBlack"):
                    return None  # black square
                return (cell.get("letter") or "").strip().upper() or ""
            if cell == "#":
                return None
            if not cell or cell == ".":
                return ""
            return cell.upper()

        def set_letter(r, c, letter):
            """Set letter in grid cell, preserving format."""
            if isinstance(grid_data[r][c], dict):
                grid_data[r][c] = {**grid_data[r][c], "letter": letter}
            else:
                grid_data[r][c] = letter if letter else "."

        def slot_pattern(cells_in_slot):
            """'?' for empty cells, so partial slots keep their true length.

            Joining raw letters would collapse a partial slot to a shorter
            string and hide it from the length-based checks below.
            """
            return "".join(get_letter(r, c) or "?" for r, c in cells_in_slot)

        # Mirrors verify_words(): the unfillable check needs candidates by length
        words_by_length = {}
        for w in words_set:
            words_by_length.setdefault(len(w), []).append(w)

        # Step 1: Extract all slots and their words
        slots = []  # [(cells_list, direction, pattern)]

        # Across slots
        for r in range(size):
            c = 0
            while c < size:
                if get_letter(r, c) is None:
                    c += 1
                    continue
                slot_cells = []
                while c < size and get_letter(r, c) is not None:
                    slot_cells.append((r, c))
                    c += 1
                if len(slot_cells) >= 3:
                    slots.append((slot_cells, "across", slot_pattern(slot_cells)))

        # Down slots
        for c in range(size):
            r = 0
            while r < size:
                if get_letter(r, c) is None:
                    r += 1
                    continue
                slot_cells = []
                while r < size and get_letter(r, c) is not None:
                    slot_cells.append((r, c))
                    r += 1
                if len(slot_cells) >= 3:
                    slots.append((slot_cells, "down", slot_pattern(slot_cells)))

        # Step 2: Classify each slot.
        #
        # This must agree cell-for-cell with verify_words(), because the grid
        # paints exactly its invalid_words red and "clean" is the button that
        # clears what the user sees highlighted. Same two rules: a full slot is
        # invalid when the word is unknown, a partial slot is unfillable when
        # no word of that length matches it.
        valid_slots = set()  # indices into slots[]
        invalid_slots = set()

        for i, (cells, direction, pattern) in enumerate(slots):
            has_empty = "?" in pattern
            if pattern == "?" * len(pattern):
                continue  # fully empty — nothing to validate

            if not has_empty:
                if pattern in words_set:
                    valid_slots.add(i)
                else:
                    invalid_slots.add(i)
                continue

            candidates = words_by_length.get(len(pattern))
            if not candidates:
                invalid_slots.add(i)
                continue
            regex = _slot_regex(pattern)
            if not any(regex.match(w) for w in candidates):
                invalid_slots.add(i)

        if not invalid_slots:
            return (
                jsonify(
                    {
                        "grid": grid_data,
                        "removed_count": 0,
                        "valid_count": len(valid_slots),
                        "message": "All words are valid, nothing to clean",
                    }
                ),
                200,
            )

        # Step 3: Clear every cell of every flagged slot.
        #
        # These are exactly the cells the grid paints red, and clearing all of
        # them is the point of the button. An earlier version spared cells
        # shared with a valid crossing word; on a fully-crossed grid that meant
        # every cell was spared, so nothing was cleared and the invalid entry
        # survived a "successful" clean. Crossing words that lose a letter here
        # are left partially filled for autofill to complete.
        cleared_cells = 0
        for i in invalid_slots:
            cells, _, _ = slots[i]
            for r, c in cells:
                if get_letter(r, c):
                    set_letter(r, c, "")
                    cleared_cells += 1
        removed_count = len(invalid_slots)

        return (
            jsonify(
                {
                    "grid": grid_data,
                    "removed_count": removed_count,
                    "valid_count": len(valid_slots),
                    "cleared_cells": cleared_cells,
                    "message": (
                        f"Removed {removed_count} invalid "
                        f"{'word' if removed_count == 1 else 'words'} "
                        f"({cleared_cells} cells cleared), "
                        f"kept {len(valid_slots)} valid words"
                    ),
                }
            ),
            200,
        )

    except Exception as e:
        logger.error(f"Error cleaning grid: {e}")
        return handle_error("INTERNAL_ERROR", str(e), 500)
