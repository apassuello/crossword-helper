"""
Command-line interface for crossword builder.

Provides commands for creating, filling, validating, and exporting crossword grids.
"""

import json
import math
import os
import sys
import time
from pathlib import Path
from typing import Optional

import click
from click.core import ParameterSource

from .core.area_search import SECONDS as SEARCH_SECONDS
from .core.area_search import TRIAL_SECONDS, WAY_SECONDS, corner_states, read_differ_in, read_keep, read_without
from .core.area_search import search_area as search_grid_area
from .core.area_search import ways_out as ways_out_of_area
from .core.clues import CluesError, carry_clues, clue_checks, clue_statuses, engine_carry, validate_clues
from .core.fill_area import ALTERNATIVES, TRIES, area_fills, read_cells
from .core.fill_check import FillCheckError
from .core.fill_check import check as check_grid_fill
from .core.fill_check import grid_of, read_document, read_empty_square
from .core.fill_check import read_grid as read_fill_check_grid
from .core.fill_check import read_written, score_floor
from .core.fill_index import saved_index
from .core.grid import Grid
from .core.grid_file import (
    NO_THEME,
    NO_THEME_CELLS,
    GridFileError,
    check_size,
    check_theme,
    check_theme_cells,
    read_grid_document,
    write_grid_document,
)
from .core.grid_report import change_squares, grid_pattern_in, locked_cells, read_squares
from .core.grid_report import report as report_on_grid
from .core.grid_report import state as state_of_grid
from .core.grid_report import theme_forms
from .core.numbering import GridNumbering
from .core.profile import limits_summary
from .core.rank_words import PAGE, ranked
from .core.theme_find import ThemeFindError
from .core.theme_find import find as find_theme_entries
from .core.theme_fit import fit as fit_theme_entries
from .core.theme_fit import listed_entries as listed_theme_entries
from .core.theme_list import theme_list_text, theme_list_words, write_theme_list
from .core.theme_partner import partner as partner_of_theme_word
from .core.theme_place import PlacementConflict
from .core.theme_place import place as place_theme_word
from .core.theme_place import short_entries_left
from .core.theme_placed import places as theme_entry_places
from .core.theme_report import ThemeReportError, build_report
from .core.theme_suggest import suggest as suggest_theme_places
from .core.theme_swap import read_swap, swap_words
from .core.theme_try import PlacesRefused, read_places
from .core.theme_try import try_places as try_theme_places
from .core.validator import GridValidator
from .domain.letter_bitset import LetterBitsetIndex
from .export.html_exporter import DEFAULT_TITLE, HTMLExporter, clue_warnings
from .fill.autofill import Autofill
from .fill.locked_letters import (
    POSTCONDITION_MESSAGE,
    apply_lock_mode,
    blocked_text_lines,
    candidate_index,
    changed_locked_cells,
    input_lock_letters,
    input_unlocked_letters,
    off_list_warning,
    preflight,
    stuck_cells,
)
from .fill.pattern_matcher import PatternMatcher
from .fill.word_list import WordList, merge_lists

# The engines `fill` and `resume` accept for -a/--algorithm.
FILL_ALGORITHMS = ("regex", "trie", "beam", "repair", "hybrid")


@click.group()
@click.version_option(version="2.0.0", prog_name="crossword")
def cli():
    """Crossword Builder CLI — create, fill, validate, and export crossword puzzles."""


def _load_grid_or_exit(grid_file: str, allow_nonstandard: bool = False, json_output: bool = False):
    """
    Load a grid JSON file, exiting cleanly (no traceback) on invalid grids.

    Args:
        grid_file: Path to grid JSON file
        allow_nonstandard: If True, allow non-standard grid sizes (not 11/15/21)
        json_output: If True, emit a JSON error object instead of human text

    Returns:
        (data, grid) tuple on success; exits with code 1 on failure
    """
    try:
        # #68: the read and parse sit inside the try, so an unreadable file
        # (OSError) or malformed JSON (JSONDecodeError, a ValueError) gets the
        # same clean exit as an invalid grid.
        with open(grid_file, "r") as f:
            data = json.load(f)
        if not isinstance(data, dict):
            raise ValueError(f"Grid file must contain a JSON object, got {type(data).__name__}")
        grid = Grid.from_dict(data, strict_size=not allow_nonstandard)
    except (OSError, ValueError) as e:
        if isinstance(e, json.JSONDecodeError):
            message = f"{grid_file} is not valid JSON: {e}"
        elif isinstance(e, OSError):
            message = f"Cannot read {grid_file}: {e.strerror or e}"
        else:
            message = str(e)
        hint = None
        if "strict_size" in message:
            # Non-standard size error — point at the CLI flag, not the internal API
            message = message.split(". Set strict_size")[0]
            hint = "Use --allow-nonstandard to work with non-standard grid sizes (e.g. 5x5, 9x9)."

        if json_output:
            error_obj = {"success": False, "error": message}
            if hint:
                error_obj["hint"] = hint
            click.echo(json.dumps(error_obj))
        else:
            click.echo(click.style(f"Error: {message}", fg="red"), err=True)
            if hint:
                click.echo(f"Hint: {hint}", err=True)
        sys.exit(1)

    return data, grid


def _refuse_json_constant(name: str):
    """``parse_constant`` hook: ``NaN``, ``Infinity`` and ``-Infinity`` are Python's extensions, not JSON."""
    raise ValueError(f"{name} is not a JSON value")


_NUMBER_SHOWN = 20  # characters of a refused number that its message quotes


def _json_float(text: str) -> float:
    """
    ``parse_float`` hook: refuse a number too large for a float (``1e400``), which Python reads as infinity.

    The message quotes the number, cut to ``_NUMBER_SHOWN`` characters: a float has no digit limit, so the
    text can be as long as the file, and the backend hands the message to the browser.
    """
    value = float(text)
    if math.isinf(value):
        shown = text if len(text) <= _NUMBER_SHOWN else text[:_NUMBER_SHOWN] + "..."
        raise ValueError(f"the number {shown} is out of range")
    return value


def _json_int(text: str) -> int:
    """``parse_int`` hook: Python refuses an integer longer than its digit limit; say so without its hint."""
    try:
        return int(text)
    except ValueError:
        raise ValueError(f"an integer of {len(text.lstrip('-'))} digits is too long") from None


def _read_grid_json_or_exit(grid_file: str):
    """
    Read and parse a grid file for ``import-grid`` and ``theme report``, or print the refusal and exit 1.

    Decision 13, rows 2 and 3 (milestone-1 spec, section 4), which both commands share: bytes that cannot
    be read are ``Cannot read <file>: <reason>``, and anything Python's JSON reader refuses is
    ``Invalid JSON: <reason>`` (#165). That is more than ``json.JSONDecodeError``: an over-long integer
    raises a plain ``ValueError`` and deep nesting a ``RecursionError``. ``NaN``, ``Infinity`` and
    ``-Infinity``, which the reader accepts by default, and a float that overflows to infinity are refused
    too, so no non-finite number reaches the size check or the printed output.

    The file is read before it is parsed so that a ``UnicodeDecodeError`` (a ``ValueError``) stays row 2.
    """
    try:
        with open(grid_file, "r", encoding="utf-8") as f:
            text = f.read()
    except (OSError, UnicodeDecodeError) as e:
        click.echo(json.dumps({"success": False, "error": f"Cannot read {grid_file}: {e}"}))
        sys.exit(1)
    try:
        return json.loads(text, parse_constant=_refuse_json_constant, parse_float=_json_float, parse_int=_json_int)
    except RecursionError:
        reason = "arrays or objects are nested too deeply"
    except ValueError as e:  # json.JSONDecodeError and the hooks' refusals
        reason = str(e)
    click.echo(json.dumps({"success": False, "error": f"Invalid JSON: {reason}"}))
    sys.exit(1)


def _validation_words(word_list: WordList) -> set:
    """Words `fill` treats as valid: exactly the words in play of the loaded list, no directory read.

    Non-empty whenever `word_list.words` is, which IterativeRepair._is_valid_word relies on
    (an empty set flags every word).
    """
    return {w.text for w in word_list.words}


def _never_written(word_list: WordList, written: set) -> set:
    """Decision 5 (milestone-3 design): a "never" word the grid already has ``written`` stays, and is valid there.

    ``written`` is of the grid as it was given: a word a fill would complete is not accepted by it.
    """
    return word_list.never.keys() & written


def _fail_fill(message: str, json_output: bool, hint: Optional[str] = None):
    """Emit a fill/resume error (JSON or human) and exit with code 1."""
    if json_output:
        error_obj = {"success": False, "error": message}
        if hint:
            error_obj["hint"] = hint
        click.echo(json.dumps(error_obj))
    else:
        click.echo(click.style(f"Error: {message}", fg="red"), err=True)
        if hint:
            click.echo(f"Hint: {hint}", err=True)
    sys.exit(1)


def _read_wordlist_file(wordlist_file) -> dict:
    """``WordList.read_entries`` of one list file. Raises OSError or UnicodeDecodeError when it cannot be read."""
    with open(wordlist_file, "r", encoding="utf-8") as f:
        return WordList.read_entries(f)


def _load_wordlist_words(wordlist_files) -> list:
    """
    Load (word, score) tuples from wordlist files the same way `fill` does.

    Each file is read by `WordList.read_entries` and the files are put together by
    `merge_lists`, which holds the rule for a word's score (Decision 1 (milestone-3 design)).
    A "never" word is among the pairs: `WordList` sets it apart. The score is None when no file
    scores the word (WordList computes one). Consumers: `_execute_resume` and `_area_solver`, which
    pass the result straight to `WordList`, and `_fill_check_index`, which calls it for one file at a
    time to say which file it cannot read.
    """
    return merge_lists(_read_wordlist_file(wordlist_file) for wordlist_file in wordlist_files)


# What the human-readable output says of a run that left empty squares, by `_ending`.
ENDED_LINES = {
    "no_fill": "no fill exists for the grid as it stands; an entry has no word left that fits",
    "timed_out": "the time limit ran out, which proves nothing",
    "gave_up": "it stopped before its time limit, which proves nothing; it does not try every word",
}


def _ending(result) -> str:
    """The `ended` of a fill's JSON: why the run is over."""
    if result.success:
        return "filled"
    if result.paused:
        return "paused"
    return result.ended or "gave_up"


def _save_degenerate_pause_state(
    state_manager,
    task_id: str,
    paused_grid,
    *,
    algorithm: str,
    slots_filled: int,
    total_slots: int,
    wordlists: list,
    min_score: int,
    timeout: int,
    clues_carry: dict,  # a carry dict (carry_clues): the input's CARRIED_KEYS, whatever they are
    pause_controller=None,
):
    """Persist a paused repair/beam/hybrid run as a degenerate CSP envelope.

    Those engines stop gracefully but save nothing themselves, so the CLI writes
    an empty-domain CSPState carrying the paused grid; resume re-seeds the
    recorded algorithm from that grid (DD3/DD6). Shared by `fill` and the resume
    path: resume used to have no such save at all, so re-pausing a resumed
    repair, beam or hybrid fill reported paused and left nothing to resume (#124).

    The grid is saved with its lock set (`"locked"` in `grid_dict`, `[]` when the run
    locked nothing), so a resume locks the same cells again and the engine's own
    letters stay changeable.

    Pause-flag lifecycle (#21.2): whoever durably writes the paused state clears
    the flag immediately afterwards -- here, after save_csp_state returns, never
    before it. Clearing earlier would consume the pause request while the state
    was still unwritten, and a save that then raised would leave the user a pause
    that did nothing and nothing to resume from.

    Returns the path the state was written to.
    """
    from datetime import datetime

    from .fill.state_manager import CSPState

    degenerate = CSPState(
        grid_dict=paused_grid.to_dict(include_locks=True),
        domains={},
        constraints={},
        used_words=sorted(paused_grid.get_filled_words()),
        slot_id_map={},
        slot_list=[],
        slots_sorted=[],
        current_slot_index=0,
        iteration_count=0,
        locked_slots=[],
        timestamp=datetime.now().isoformat(),
    )
    metadata = {
        "algorithm": algorithm,
        "slots_filled": slots_filled,
        "total_slots": total_slots,
        "grid_size": [paused_grid.size, paused_grid.size],
        # Parity with the CSP path's own _handle_pause (autofill.py) so a resume
        # with no -w finds its wordlists the same way a CSP pause does;
        # min_score/timeout for full parity.
        "wordlists": list(wordlists),
        "min_score": min_score,
        "timeout": timeout,
    }
    # Decision 6 (clue-authoring spec 0.1.4, section 1), section 3.5, and Decision 2
    # (milestone-1 spec, section 3): the carried keys ride in the state's metadata; absent
    # stays absent.
    carry_clues(clues_carry, metadata)
    state_path = state_manager.save_csp_state(
        task_id=task_id,
        csp_state=degenerate,
        metadata=metadata,
        compress=True,
    )
    if pause_controller:
        pause_controller.clear_pause()
    return state_path


def _execute_resume(
    state_file: str,
    output: Optional[str],
    json_output: bool,
    algorithm: Optional[str],
    algorithm_explicit: bool,
    timeout: int,
    min_score: int,
    wordlists: tuple,
    task_id_override: Optional[str] = None,
    state_dir: Optional[str] = None,
    pause_flag_dir: Optional[str] = None,
):
    """
    Shared implementation for `resume` and `fill --resume`.

    State resolution precedence:
    1. If state_file is an existing file, THAT file is loaded (it must be a
       valid state file — its content is never silently ignored).
    2. Otherwise state_file is treated as a task id and looked up in
       --state-dir, or StateManager's default ($CROSSWORD_STATE_DIR, else
       /tmp/crossword_states) when that is not given.

    state_dir and pause_flag_dir must be threaded through rather than left to
    the library defaults: `fill` accepts both flags, so a fill run against a
    non-default directory saves state and pause markers where a defaulted
    `resume` cannot see them, and the failure surfaces as "task not found"
    rather than as a misconfigured path (#25).

    Wordlists come from -w if given, else from the wordlist paths recorded in
    the saved state; a clear error is raised if neither is available.

    The algorithm defaults to the one recorded in the saved state unless the
    caller explicitly chose one (algorithm_explicit=True).
    """
    from .core.progress import ProgressReporter
    from .fill.autofill import FillResult
    from .fill.beam_search_autofill import BeamSearchAutofill
    from .fill.hybrid_autofill import HybridAutofill
    from .fill.iterative_repair import IterativeRepair
    from .fill.pattern_matcher import PatternMatcher
    from .fill.pause_controller import PauseController
    from .fill.state_manager import StateManager
    from .fill.trie_pattern_matcher import TriePatternMatcher

    progress = ProgressReporter(enabled=json_output)
    progress.start(f"Resuming from {state_file}")

    state_manager = StateManager(storage_dir=Path(state_dir) if state_dir else None)

    # --- 1. Resolve and load the state -------------------------------------
    state_path = Path(state_file)
    if state_path.is_file():
        # Explicit existing file path wins — load THIS file
        try:
            state_type, state_obj, metadata, saved_task_id = state_manager.load_state_file(state_path)
        except ValueError as e:
            _fail_fill(str(e), json_output)
    else:
        # Treat the argument as a task id in the state directory
        candidate_task_id = Path(state_file).name
        # Accept task ids given as '<id>', '<id>.json', or '<id>.json.gz'
        for suffix in (".gz", ".json"):
            if candidate_task_id.endswith(suffix):
                candidate_task_id = candidate_task_id[: -len(suffix)]
        try:
            state_type, state_obj, metadata, saved_task_id = state_manager.load_state_by_task_id(candidate_task_id)
        except FileNotFoundError:
            _fail_fill(
                f"'{state_file}' is neither an existing state file nor a known " f"task id in {state_manager.storage_dir}",
                json_output,
                hint="Use `crossword list-states` to see saved task ids, or pass " "the path to a .json.gz state file.",
            )
        except ValueError as e:
            _fail_fill(str(e), json_output)

    task_id = task_id_override or saved_task_id

    # Decision 6 (clue-authoring spec 0.1.4, section 1), section 3.5, and Decision 2
    # (milestone-1 spec, section 3): the state's metadata is authoritative for every
    # CARRIED_KEYS key and is written into the resumed output and into any pause state
    # saved below. The solver never reads it.
    clues_carry = carry_clues(metadata, {})

    if not json_output:
        click.echo(f"Loaded {state_type} state for task '{task_id}'")
        click.echo(f"  Saved: {metadata.get('slots_filled', '?')}/{metadata.get('total_slots', '?')} slots filled")

    progress.update(20, "State loaded successfully")

    # --- 2. Resolve the algorithm ------------------------------------------
    if algorithm_explicit and algorithm:
        chosen_algorithm = algorithm
    else:
        # Default to the algorithm recorded in the state
        chosen_algorithm = metadata.get("algorithm") or ("trie" if state_type == "csp" else "beam")

    # --- 3. Resolve and load wordlists -------------------------------------
    wordlist_files = [str(w) for w in wordlists] if wordlists else list(metadata.get("wordlists", []) or [])
    if not wordlist_files:
        _fail_fill(
            "No wordlists available: none passed with -w and none recorded in " "the saved state",
            json_output,
            hint="Re-run with -w data/wordlists/comprehensive.txt (or your " "original wordlists).",
        )

    missing = [w for w in wordlist_files if not Path(w).is_file()]
    if missing:
        _fail_fill(
            f"Wordlist file(s) not found: {', '.join(missing)}",
            json_output,
            hint="Pass replacement wordlists with -w.",
        )

    all_words = _load_wordlist_words(wordlist_files)
    if not all_words:
        _fail_fill(f"Wordlists loaded 0 words: {', '.join(wordlist_files)}", json_output)

    word_list = WordList(all_words)
    progress.update(40, f"Loaded {len(word_list)} words from {len(wordlist_files)} wordlist(s)")
    if not json_output:
        click.echo(f"  Wordlists ({'from -w' if wordlists else 'from saved state'}): " f"{', '.join(wordlist_files)}")
        click.echo(f"  Loaded {len(word_list)} words")

    # --- 4. Rebuild grid + solver and continue -----------------------------
    use_trie = chosen_algorithm in ["trie", "beam", "repair", "hybrid"]
    pattern_matcher = TriePatternMatcher(word_list) if use_trie else PatternMatcher(word_list)

    pause_controller = None
    if task_id:
        pause_controller = PauseController(task_id=task_id, pause_dir=Path(pause_flag_dir) if pause_flag_dir else None)
        pause_controller.clear_pause()
        pause_controller.mark_running()

    # Only a CSP state resumes at its exact position. A beam-type state (written
    # only by the orchestrator's removed native writer, or built by hand) is
    # re-seeded from its best grid like any other algorithm mismatch (#36).
    exact_resume = state_type == "csp" and chosen_algorithm in ("trie", "regex")

    if state_type == "csp":
        grid = Grid.from_dict(state_obj.grid_dict, strict_size=False)
    else:  # beam
        if not state_obj.beam:
            _fail_fill("Beam state file contains an empty beam — cannot resume", json_output)
        grid = Grid.from_dict(state_obj.beam[0]["grid_dict"], strict_size=False)

    if not json_output:
        click.echo("\nResuming autofill...")
        click.echo(
            f"  Algorithm: {chosen_algorithm}"
            + (
                ""
                if exact_resume
                else " (fresh fill from the saved grid — only a CSP state "
                "resumes at its exact position, with trie or regex)"
            )
        )
        click.echo(f"  Timeout: {timeout}s\n")

    progress.update(60, "Starting autofill from saved state")

    # As in fill: repair takes a finished word outside this set for no word, and replaces it.
    all_valid_words = _validation_words(word_list) | _never_written(word_list, grid.get_filled_words())

    result = None
    try:
        if exact_resume and state_type == "csp":
            autofill = Autofill(
                grid,
                word_list,
                pattern_matcher,
                timeout,
                min_score,
                chosen_algorithm,
                progress,
                pause_controller=pause_controller,
                state_manager=state_manager,
            )
            autofill.wordlist_paths = wordlist_files
            autofill.carried_fields = engine_carry(clues_carry)
            result = autofill.fill(timeout=timeout, resume_state=state_obj, task_id=task_id)
        else:
            # Algorithm mismatch: run the requested algorithm fresh on the
            # saved (partially filled) grid — progress is kept, position isn't
            if chosen_algorithm == "beam":
                autofill = BeamSearchAutofill(
                    grid,
                    word_list,
                    pattern_matcher,
                    min_score=min_score,
                    progress_reporter=progress,
                    pause_controller=pause_controller,
                    task_id=task_id,
                )
            elif chosen_algorithm == "repair":
                autofill = IterativeRepair(
                    grid,
                    word_list,
                    pattern_matcher,
                    min_score=min_score,
                    progress_reporter=progress,
                    all_valid_words=all_valid_words,
                    # Every sibling branch passes one; without it a resumed repair
                    # fill could never be paused again (#28).
                    pause_controller=pause_controller,
                )
            elif chosen_algorithm == "hybrid":
                autofill = HybridAutofill(
                    grid,
                    word_list,
                    pattern_matcher,
                    min_score=min_score,
                    progress_reporter=progress,
                    all_valid_words=all_valid_words,
                    pause_controller=pause_controller,
                    task_id=task_id,
                )
            else:  # trie / regex on a beam state
                autofill = Autofill(
                    grid,
                    word_list,
                    pattern_matcher,
                    timeout,
                    min_score,
                    chosen_algorithm,
                    progress,
                    pause_controller=pause_controller,
                    state_manager=state_manager,
                )
            autofill.wordlist_paths = wordlist_files
            autofill.carried_fields = engine_carry(clues_carry)
            if chosen_algorithm in ("trie", "regex"):
                result = autofill.fill(timeout=timeout, task_id=task_id)
            else:
                result = autofill.fill(timeout=timeout)
    except ValueError as e:
        _fail_fill(str(e), json_output)
    finally:
        # A real pause's flag is cleared by whoever durably wrote its state (CSP in
        # _handle_pause, the others in _save_degenerate_pause_state below), so this
        # only covers non-paused exits. `result is None` is a pause, not a stale
        # flag: IterativeRepair.fill() returns None when a pause lands before its
        # first restart completes -- the same None-guard as fill's DD6 block.
        if pause_controller:
            pause_controller.clear_running()
            if not (result is None or result.paused):
                pause_controller.clear_pause()

    # --- 5. Paused again: persist the state ---------------------------------
    # CSP engines (trie/regex) saved a real CSPState in _handle_pause and carry
    # its path on the result. repair, beam and hybrid save nothing themselves --
    # the beam orchestrator's own writer is disabled (task_id dropped in
    # BeamSearchAutofill) -- so the resumed run saves the same degenerate envelope
    # `fill` does. Without this a resumed run that was paused again reported
    # paused and left nothing to resume (#124).
    paused = bool(pause_controller) and (result is None or result.paused)
    if paused and result is None:
        # Paused before any work happened: zero new progress off the loaded grid.
        total_slots = len(grid.get_word_slots())
        result = FillResult(
            success=False,
            grid=grid,
            time_elapsed=0.0,
            slots_filled=total_slots - len(grid.get_empty_slots()),
            total_slots=total_slots,
            problematic_slots=[],
            iterations=0,
            paused=True,
        )
    if paused and chosen_algorithm not in ("trie", "regex"):
        result.state_path = str(
            _save_degenerate_pause_state(
                state_manager,
                task_id,
                result.grid,
                algorithm=chosen_algorithm,
                slots_filled=result.slots_filled,
                total_slots=result.total_slots,
                wordlists=wordlist_files,
                min_score=min_score,
                timeout=timeout,
                clues_carry=clues_carry,
                pause_controller=pause_controller,
            )
        )

    if result is None:  # pragma: no cover -- only a pause returns None, and that is handled above
        _fail_fill("the fill engine returned no result", json_output)

    # --- 6. Save + report ---------------------------------------------------
    # Never silently overwrite the state file with a grid: default output is a
    # sibling file named after the task id.
    output_file = output or f"resumed_{task_id}.json"
    with open(output_file, "w") as f:
        json.dump(carry_clues(clues_carry, result.grid.to_dict()), f, indent=2)

    all_slots_filled = result.total_slots > 0 and result.slots_filled == result.total_slots

    if json_output:
        output_data = {
            "success": result.success,
            "grid": result.grid.to_dict()["grid"],
            "slots_filled": result.slots_filled,
            "total_slots": result.total_slots,
            "fill_percentage": (int((result.slots_filled / result.total_slots) * 100) if result.total_slots > 0 else 0),
            "time_elapsed": result.time_elapsed,
            "all_slots_filled": all_slots_filled,
            "paused": result.paused,
            "algorithm": chosen_algorithm,
            "task_id": task_id,
            "wordlists": wordlist_files,
            "output_file": str(output_file),
        }
        if result.paused and result.state_path:
            output_data["state_path"] = result.state_path
        progress.complete("Resume complete")
        click.echo(json.dumps(output_data))
    else:
        click.echo(f"\n{'='*60}")
        click.echo("Resume Results")
        click.echo(f"{'='*60}\n")

        if result.paused:
            click.echo(click.style("⏸ PAUSED again - state saved", fg="cyan", bold=True))
            if result.state_path:
                click.echo(f"  State file: {result.state_path}")
        elif result.success:
            click.echo(click.style("✓ SUCCESS - Grid completed!", fg="green", bold=True))
        elif all_slots_filled:
            click.echo(
                click.style(
                    f"⚠ FILLED with {len(result.problematic_slots)} problematic entries",
                    fg="yellow",
                    bold=True,
                )
            )
        else:
            click.echo(click.style("✗ PARTIAL - Could not complete grid", fg="yellow", bold=True))

        click.echo(f"\nSlots filled: {result.slots_filled}/{result.total_slots}")
        click.echo(f"Time elapsed: {result.time_elapsed:.2f}s")
        click.echo(f"\n✓ Saved to: {output_file}")
        click.echo(f"{'='*60}\n")


def _new_autofill(
    algorithm: str,
    grid: Grid,
    word_list: WordList,
    pattern_matcher,
    *,
    timeout: int,
    min_score: int,
    beam_width: int,
    progress,
    all_valid_words: set,
    theme_entries: Optional[dict] = None,
    theme_words=(),
    partial_fill: bool = False,
    pause_controller=None,
    state_manager=None,
    task_id: Optional[str] = None,
):
    """
    The engine ``--algorithm`` names, set to fill ``grid``: the one place a fresh ``fill`` and each fill
    of ``fill-area`` get theirs.

    ``regex`` and ``trie`` are the classic ``Autofill``, which takes its time limit here and no theme
    entries; ``state_manager`` is its alone. The others take their limit in
    ``fill(timeout=...)``.
    """
    if algorithm == "beam":
        from .fill.beam_search_autofill import BeamSearchAutofill

        return BeamSearchAutofill(
            grid,
            word_list,
            pattern_matcher,
            beam_width=beam_width,
            min_score=min_score,
            progress_reporter=progress,
            theme_entries=theme_entries,
            theme_words=theme_words,
            partial_fill_mode=partial_fill,
            pause_controller=pause_controller,
            task_id=task_id,
        )
    if algorithm == "repair":
        from .fill.iterative_repair import IterativeRepair

        return IterativeRepair(
            grid,
            word_list,
            pattern_matcher,
            min_score=min_score,
            progress_reporter=progress,
            theme_entries=theme_entries,
            theme_words=theme_words,
            all_valid_words=all_valid_words,
            pause_controller=pause_controller,
        )
    if algorithm == "hybrid":
        from .fill.hybrid_autofill import HybridAutofill

        return HybridAutofill(
            grid,
            word_list,
            pattern_matcher,
            beam_width=beam_width,
            min_score=min_score,
            progress_reporter=progress,
            theme_entries=theme_entries,
            theme_words=theme_words,
            all_valid_words=all_valid_words,
            pause_controller=pause_controller,
            task_id=task_id,
        )
    return Autofill(
        grid,
        word_list,
        pattern_matcher,
        timeout,
        min_score,
        algorithm,
        progress,
        pause_controller=pause_controller,
        state_manager=state_manager,
    )


@cli.command()
@click.option(
    "--size",
    type=click.Choice(["11", "15", "21"]),
    default="15",
    help="Grid size (11x11, 15x15, or 21x21)",
)
@click.option("--output", "-o", type=click.Path(), required=True, help="Output file path (.json)")
def new(size: str, output: str):
    """Create a new empty crossword grid."""
    size_int = int(size)

    # Create empty grid
    grid = Grid(size_int)

    # Save to file
    data = grid.to_dict()

    output_path = Path(output)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    with open(output_path, "w") as f:
        json.dump(data, f, indent=2)

    click.echo(f"✓ Created {size}×{size} grid: {output}")
    click.echo(f"  Size: {size_int}×{size_int}")
    click.echo("  Black squares: 0")
    click.echo("  Ready to fill!")


@cli.command()
@click.argument("grid_file", type=click.Path(exists=True))
@click.option(
    "--allow-nonstandard",
    is_flag=True,
    default=False,
    help="Allow non-standard grid sizes (not 11/15/21)",
)
def validate(grid_file: str, allow_nonstandard: bool):
    """Validate a crossword grid against NYT standards.

    Decision 17 (milestone-1 spec, section 5): going over a limit of the grid's size is a warning;
    the return code depends on the errors alone.
    """
    # Load grid
    _, grid = _load_grid_or_exit(grid_file, allow_nonstandard=allow_nonstandard)

    # Validate
    is_valid, errors = GridValidator.validate_all(grid)
    warning_lines = GridValidator.limit_warnings(grid)

    # Get stats
    stats = GridValidator.get_grid_stats(grid)

    click.echo(f"\n{'='*60}")
    click.echo("Grid Validation Report")
    click.echo(f"{'='*60}\n")

    click.echo(f"File: {grid_file}")
    click.echo(f"Size: {stats['size']}×{stats['size']}")
    click.echo(f"Black squares: {stats['black_squares']} ({stats['black_square_percentage']:.1f}%)")
    click.echo(f"White squares: {stats['white_squares']}")
    click.echo(f"Word count: {stats['word_count']} ({stats['across_word_count']} across, {stats['down_word_count']} down)")
    click.echo(f"Three-letter words: {stats['three_letter_word_count']}")
    summary = limits_summary(stats["size"])
    if summary:
        click.echo(summary)

    click.echo(f"\nSymmetric: {'✓ Yes' if stats['is_symmetric'] else '✗ No'}")
    click.echo(f"Connected: {'✓ Yes' if stats['is_connected'] else '✗ No'}")

    click.echo(f"\n{'='*60}")

    if is_valid and stats["meets_nyt_standards"]:
        click.echo(click.style("✓ VALID - Grid meets all standards!", fg="green", bold=True))
        click.echo(click.style("✓ Meets NYT standards", fg="green"))
    elif is_valid:
        click.echo(click.style("✓ VALID - no errors", fg="green", bold=True))
    else:
        click.echo(click.style("✗ INVALID - Grid has errors:", fg="red", bold=True))
        for error in errors:
            click.echo(click.style(f"  • {error}", fg="red"))

    if warning_lines:
        click.echo(click.style("Warnings:", fg="yellow", bold=True))
        for line in warning_lines:
            click.echo(click.style(f"  • {line}", fg="yellow"))

    click.echo(f"{'='*60}\n")

    sys.exit(0 if is_valid else 1)


@cli.command()
@click.argument("grid_file", type=click.Path(exists=True), required=False)
@click.option(
    "--wordlists",
    "-w",
    multiple=True,
    help="Word list files (can specify multiple). Required unless --resume "
    "is used with a state that recorded its wordlists.",
)
@click.option("--timeout", "-t", type=int, default=300, help="Maximum seconds to spend filling")
@click.option("--min-score", type=int, default=30, help="Minimum word quality score (1-100)")
@click.option(
    "--algorithm",
    "-a",
    type=click.Choice(FILL_ALGORITHMS),
    default="repair",
    help=(
        "Fill algorithm (regex/trie=classic CSP, beam=beam search, repair=iterative repair, "
        "hybrid=beam+repair). With --resume, defaults to the algorithm recorded in the saved state"
    ),
)
@click.option(
    "--beam-width",
    type=int,
    default=5,
    help="Beam width for beam search algorithms (default: 5)",
)
@click.option(
    "--output",
    "-o",
    type=click.Path(),
    help="Output file (defaults to overwriting input)",
)
@click.option(
    "--allow-nonstandard",
    is_flag=True,
    default=False,
    help="Allow non-standard grid sizes (not 11/15/21)",
)
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON with progress to stderr (for API integration)",
)
@click.option(
    "--attempts",
    type=int,
    default=1,
    help="Number of randomized restart attempts",
)
@click.option(
    "--theme-entries",
    type=click.Path(exists=True),
    help='JSON file with theme entries to preserve during fill (format: {"(row,col,direction)": "WORD"})',
)
@click.option(
    "--theme-wordlist",
    type=click.Path(exists=True),
    help="Wordlist to prioritize (theme list) - algorithm will prefer words from this list",
)
@click.option(
    "--adaptive",
    is_flag=True,
    default=False,
    help="Enable adaptive mode: automatically place black squares when stuck",
)
@click.option(
    "--max-adaptations",
    type=int,
    default=3,
    help="Maximum number of adaptive black square placements (default: 3)",
)
@click.option(
    "--partial-fill",
    is_flag=True,
    default=False,
    help="Enable partial fill mode: stops when stuck instead of aggressive backtracking, keeping ≥80% valid words",
)
@click.option(
    "--cleanup",
    is_flag=True,
    default=False,
    help="After autofill, remove invalid words while keeping letters shared with valid crossing words; "
    "of a word in two slots, clear the copy the fill placed. Locked letters stay.",
)
@click.option(
    "--task-id",
    type=str,
    default=None,
    help="Task ID enabling pause polling + state saving (None → pause path inert)",
)
@click.option(
    "--state-dir",
    type=click.Path(),
    help="Directory for saved solver state (StateManager storage_dir). "
    "Default: $CROSSWORD_STATE_DIR, else /tmp/crossword_states.",
)
@click.option(
    "--pause-flag-dir",
    type=click.Path(),
    help="Directory watched for the pause flag file (PauseController pause_dir). "
    "Default: $CROSSWORD_PAUSE_FLAG_DIR, else /tmp.",
)
@click.option(
    "--lock-filled/--no-lock-filled",
    "lock_filled",
    default=True,
    help="Lock the letters already in the grid file so the fill never changes them "
    '(default). A "locked": [[row, col], ...] key in the grid file locks exactly '
    "those cells instead; --no-lock-filled locks none.",
)
@click.option(
    "--resume",
    "resume_state_file",
    type=click.Path(),
    default=None,
    help="Resume a paused fill from a saved state file (<task_id>.json.gz) or a "
    "bare task id in the state directory; supplies the grid, so GRID_FILE "
    "becomes optional",
)
def fill(
    grid_file: Optional[str],
    wordlists: tuple,
    timeout: int,
    min_score: int,
    algorithm: str,
    beam_width: int,
    output: Optional[str],
    allow_nonstandard: bool,
    json_output: bool,
    attempts: int,
    theme_entries: Optional[str],
    theme_wordlist: Optional[str],
    adaptive: bool,
    max_adaptations: int,
    partial_fill: bool,
    cleanup: bool,
    task_id: Optional[str],
    state_dir: Optional[str],
    pause_flag_dir: Optional[str],
    lock_filled: bool,
    resume_state_file: Optional[str],
):
    """Fill a crossword grid using CSP autofill."""
    # Create progress reporter (only for JSON output - stderr goes to web API)
    from .core.progress import ProgressReporter

    progress = ProgressReporter(enabled=json_output)

    # Input source (DD1): a grid file OR a resume state file. --resume wins when both
    # are given (its saved grid is authoritative).
    if not resume_state_file and not grid_file:
        _fail_fill("GRID_FILE is required (or use --resume STATE_FILE)", json_output)
    # On the resume path this is deferred: the state's recorded wordlists are the
    # documented fallback (see the --wordlists help), so the check moves below the load.
    if not wordlists and not resume_state_file:
        _fail_fill("At least one wordlist is required (-w/--wordlists)", json_output)

    # Collected non-fatal warnings — echoed in human mode, and included as a
    # "warnings" array in --json-output so API callers see them too
    warnings: list = []

    # Load grid. On resume (DD2) the grid + solver state come from the saved CSPState,
    # loaded from the resume file's own directory (so a state-dir divergence between
    # backend and CLI defaults cannot mislocate it). resume_csp_state is the content
    # discriminator for DD3: non-empty domains → exact-position CSP resume; empty
    # domains → degenerate re-seed of the requested engine.
    # DD4: the degenerate re-seed reconstructs the grid from grid_dict and runs the
    # requested engine. The state's grid carries its locks ("locked" in grid_dict), so
    # the cells locked in the original run are locked again; a state saved without that
    # key resumes with none locked, and repair may then strip its pre-filled cells.
    # metadata is read on load only for its CARRIED_KEYS keys (Decision 6, clue-authoring spec 0.1.4,
    # section 1, section 3.5; Decision 2, milestone-1 spec, section 3): the state is
    # authoritative for them, and a grid file given alongside --resume is not read for them.
    resume_csp_state = None
    clues_carry: dict = {}
    if resume_state_file:
        from .fill.state_manager import StateManager

        if not json_output:
            click.echo(f"Resuming from saved state {resume_state_file}...")
        progress.update(5, f"Resuming from saved state {resume_state_file}")

        # State resolution mirrors `_execute_resume` (the `resume` command), so
        # `fill --resume` accepts the same argument forms — CLI_SPEC.md:184 documents
        # --resume as "Path (or bare task id)":
        #   1. an existing file path is loaded from its own directory, so a state-dir
        #      divergence between backend and CLI defaults cannot mislocate it;
        #   2. otherwise the value is a bare task id, looked up in --state-dir (or
        #      StateManager's default). Passing --state-dir is the only difference from
        #      _execute_resume, which always uses the default; without it the two agree.
        # '<id>', '<id>.json' and '<id>.json.gz' are all accepted.
        resume_path = Path(resume_state_file)
        if resume_path.is_file():
            sm_load = StateManager(storage_dir=resume_path.parent)
        else:
            sm_load = StateManager(storage_dir=Path(state_dir) if state_dir else None)
        resume_key = resume_path.name
        for suffix in (".gz", ".json"):
            if resume_key.endswith(suffix):
                resume_key = resume_key[: -len(suffix)]

        try:
            resume_csp_state, resume_metadata = sm_load.load_csp_state(resume_key)
        except FileNotFoundError:
            _fail_fill(
                f"'{resume_state_file}' is neither an existing state file nor a known " f"task id in {sm_load.storage_dir}",
                json_output,
                hint="Use `crossword list-states` to see saved task ids, or pass " "the path to a .json.gz state file.",
            )
        except ValueError as e:
            _fail_fill(str(e), json_output)

        # Adopt the resumed task's id when --task-id was not given, mirroring
        # _execute_resume's `task_id_override or saved_task_id`. Without this a
        # resumed run silently loses pause capability (the DD6 branch is gated on
        # task_id). resume_key is the stored id: save_csp_state names files
        # `<task_id>.json.gz`, and it is the key the load above resolved by.
        if not task_id:
            task_id = resume_key

        # Wordlist fallback, same contract as _execute_resume and as the --wordlists
        # help text: -w wins, else the paths recorded in the saved state.
        if not wordlists:
            recorded = list(resume_metadata.get("wordlists", []) or [])
            if not recorded:
                _fail_fill(
                    "No wordlists available: none passed with -w and none recorded in " "the saved state",
                    json_output,
                    hint="Re-run with -w data/wordlists/comprehensive.txt (or your " "original wordlists).",
                )
            wordlists = tuple(recorded)

        # Algorithm fallback, same rule as _execute_resume's algorithm_explicit (#163):
        # an explicit -a wins, else the engine recorded in the state. Click fills
        # `algorithm` with fill's own default (repair) when -a is omitted, so only the
        # parameter source tells the two apart. A record that is not one of fill's
        # algorithms is ignored and the default stands.
        algorithm_explicit = click.get_current_context().get_parameter_source("algorithm") is not ParameterSource.DEFAULT
        if not algorithm_explicit:
            recorded_algorithm = resume_metadata.get("algorithm")
            if recorded_algorithm in FILL_ALGORITHMS:
                algorithm = recorded_algorithm

        # A state with non-empty domains resumes at its position under classic Autofill
        # whatever -a says (DD3, `resume_exact` below), so the engine that runs is
        # trie or regex. Name it as such before anything reads `algorithm`: the pause
        # block below saves a degenerate state for any other name, over the real
        # position _handle_pause has just written under the same task id (#163), and
        # Autofill records the name it is given as the state's algorithm.
        if resume_csp_state.domains and algorithm not in ("regex", "trie"):
            recorded_algorithm = resume_metadata.get("algorithm")
            classic = recorded_algorithm if recorded_algorithm in ("regex", "trie") else "trie"
            if algorithm_explicit and not json_output:
                click.echo(
                    click.style(
                        f"Note: this state continues at its saved position, which needs a "
                        f"classic engine (trie or regex); running {classic}, -a {algorithm} is not used.",
                        fg="yellow",
                    )
                )
            algorithm = classic

        clues_carry = carry_clues(resume_metadata, {})
        grid = Grid.from_dict(resume_csp_state.grid_dict, strict_size=False)
        input_letters = input_lock_letters(grid)  # the state's locks, for the locked-letter postcondition
        unlocked_letters = {}  # no input unlocked letters on --resume (spec 0.2.30 §2.1, #75)
    else:
        if not json_output:
            click.echo(f"Loading grid from {grid_file}...")
        progress.update(5, f"Loading grid from {grid_file}")

        with open(grid_file, "r") as f:
            data = json.load(f)
        # Decision 6 (clue-authoring spec 0.1.4, section 1), section 3.5, and Decision 2
        # (milestone-1 spec, section 3): the input file's CARRIED_KEYS keys ride through
        # every write below unchanged.
        clues_carry = carry_clues(data, {})

        # novice-readiness spec 0.2.4 §2.1 (C12): from_dict validates the "locked"
        # key (before --no-lock-filled empties the set); apply_lock_mode resolves
        # the set. A ValueError (shape or "locked") exits 1 through _fail_fill.
        try:
            grid = Grid.from_dict(data, strict_size=not allow_nonstandard)
        except ValueError as e:
            _fail_fill(str(e), json_output)
        apply_lock_mode(grid, data, lock_filled)
        input_letters = input_lock_letters(grid)
        unlocked_letters = input_unlocked_letters(grid)

    # Pause/resume wiring: with --task-id, honor `crossword pause TASK_ID`.
    # Any stale pause flag for this task id is cleared before starting, and a
    # running-marker (pid file) is written so `pause` can verify the task.
    # Registered BEFORE wordlist loading, so a pause request issued while the
    # wordlist is still loading still finds the task already registered.
    #
    # This is the ONLY construction of the bookkeeping `pause_controller` — it is
    # never rebuilt later. Building it here with the real --pause-flag-dir (not the
    # bare-default constructor) means clear_pause()/mark_running() above, and
    # clear_running()/clear_pause() in the `finally` below, all operate on the same
    # directory the backend's `pause`/`/api/fill/pause` actually watches. A second,
    # `pause_dir`-less construction used to shadow this one further down, so those
    # calls silently operated on /tmp instead of --pause-flag-dir.
    pause_controller = None
    if task_id:
        from .fill.pause_controller import PauseController

        pause_controller = PauseController(task_id=task_id, pause_dir=Path(pause_flag_dir) if pause_flag_dir else None)
        pause_controller.clear_pause()  # A stale flag must not insta-pause us
        pause_controller.mark_running()

        # The two paths that genuinely disable pause for this run — both silent
        # otherwise, which is worse than the false warnings this replaces: repair
        # (IterativeRepair) and hybrid (HybridAutofill) both honor pause_controller
        # (see iterative_repair.py / hybrid_autofill.py), so neither belongs here.
        if adaptive:
            warnings.append("Pause is not supported in --adaptive mode; " "--task-id will not enable pausing this run")
        elif attempts > 1:
            warnings.append("Pause is not supported with --attempts > 1; " "--task-id will not enable pausing this run")

    # novice-readiness spec 0.2.4 §2.1 (C6): the `try` starts right after
    # mark_running(), so every exit after it (theme and word-list errors, the
    # solver error, the already-filled return) reaches the one cleanup below.
    result = None
    locked_letter_changed = False
    try:
        # Load word lists
        if not json_output:
            click.echo("Loading word lists...")

        lists = []
        for idx, wordlist_file in enumerate(wordlists):
            progress.update(
                10 + int((idx / len(wordlists)) * 20),
                f"Loading wordlist {idx+1}/{len(wordlists)}",
            )
            if not json_output:
                click.echo(f"  • {wordlist_file}")
            try:
                wordlist_handle = open(wordlist_file, "r", encoding="utf-8")
            except OSError as e:
                _fail_fill(
                    f"Could not read wordlist {wordlist_file}: {e.strerror}",
                    json_output,
                    hint="Check the path, or list available wordlists with: python -m cli.src.cli wordlists",
                )
            with wordlist_handle as f:
                lists.append(WordList.read_entries(f))

        word_list = WordList(merge_lists(lists))

        if not json_output:
            click.echo(f"  Loaded {len(word_list)} words")

        # Load theme wordlist if provided
        theme_words = set()
        if theme_wordlist:
            progress.update(22, f"Loading theme wordlist from {theme_wordlist}")
            if not json_output:
                click.echo(f"⭐ Loading theme wordlist from {theme_wordlist}...")

            with open(theme_wordlist, "r", encoding="utf-8") as f:
                # Fold like the word list these are matched against (novice-readiness
                # spec 0.2.12 section 4 (L11)): a theme CAFÉ must equal the list's CAFE.
                theme_words = {WordList.canonical_word(line) for line in f if line.strip() and not line.startswith("#")}

            # IterativeRepair takes a theme word as valid wherever it stands, a "never" one included.
            theme_words.difference_update(word_list.never)

            if not json_output:
                click.echo(f"  ⭐ Loaded {len(theme_words)} theme words (will be prioritized)")

        # Load theme entries if provided
        theme_entries_dict = None
        if theme_entries:
            progress.update(25, f"Loading theme entries from {theme_entries}")
            if not json_output:
                click.echo(f"Loading theme entries from {theme_entries}...")

            try:
                with open(theme_entries, "r") as f:
                    theme_data = json.load(f)
            except json.JSONDecodeError as e:
                if json_output:
                    click.echo(json.dumps({"success": False, "error": f"Invalid theme entries JSON: {e}"}))
                else:
                    click.echo(f"Error: Invalid JSON in theme entries file: {e}", err=True)
                return

            # Convert JSON format {"(row,col,direction)": "WORD"} to Python format {(row, col, direction): "WORD"}
            theme_entries_dict = {}
            for key_str, word in theme_data.items():
                try:
                    # Parse key like "(0,1,across)" or "(0, 1, across)"
                    clean_key = key_str.strip("()")
                    parts = [p.strip().strip("'\"") for p in clean_key.split(",")]
                    if len(parts) != 3:
                        if not json_output:
                            click.echo(
                                f"Warning: Skipping malformed theme entry key: {key_str}",
                                err=True,
                            )
                        continue
                    row, col, direction = int(parts[0]), int(parts[1]), parts[2]
                    theme_entries_dict[(row, col, direction)] = word.upper()
                except (ValueError, IndexError) as e:
                    if not json_output:
                        click.echo(
                            f"Warning: Skipping invalid theme entry '{key_str}': {e}",
                            err=True,
                        )

            if not json_output:
                click.echo(f"  Loaded {len(theme_entries_dict)} theme entries")
                for (row, col, direction), word in theme_entries_dict.items():
                    click.echo(f"    • {direction.capitalize()} at ({row},{col}): {word}")

            # Validate theme entries against the grid's slot structure UP FRONT.
            # A mismatched length used to silently become a prefix constraint
            # (e.g. "STO" in a 5-letter slot quietly filled as "STONE").
            slot_lengths = {(s["row"], s["col"], s["direction"]): s["length"] for s in grid.get_word_slots()}
            theme_errors = []
            for (row, col, direction), word in theme_entries_dict.items():
                slot_len = slot_lengths.get((row, col, direction))
                if slot_len is None:
                    theme_errors.append(
                        f"Theme entry '{word}' at ({row},{col},{direction}) does not " "start a word slot in this grid"
                    )
                elif slot_len != len(word):
                    theme_errors.append(
                        f"Theme entry '{word}' is {len(word)} letters but the "
                        f"{direction} slot at ({row},{col}) is {slot_len} letters long"
                    )
            if theme_errors:
                _fail_fill("Invalid theme entries: " + "; ".join(theme_errors), json_output)

        # Create pattern matcher based on algorithm
        from .fill.iterative_repair import IterativeRepair
        from .fill.pattern_matcher import PatternMatcher
        from .fill.trie_pattern_matcher import TriePatternMatcher

        # Use trie for beam/repair/hybrid: O(pattern length) lookup vs the regex
        # matcher's O(list size) scan per query (see trie_pattern_matcher.py); these
        # algorithms issue many repeated lookups, so run
        # cli/tests/performance/benchmark_algorithms.py for measured numbers.
        use_trie = algorithm in ["trie", "beam", "repair", "hybrid"]
        pattern_matcher = TriePatternMatcher(word_list) if use_trie else PatternMatcher(word_list)

        # Display algorithm info
        if not json_output:
            algo_descriptions = {
                "regex": "classic regex-based CSP",
                "trie": "fast trie-based CSP",
                "beam": f"beam search (width={beam_width})",
                "repair": "iterative repair",
                "hybrid": f"hybrid (beam width={beam_width} + repair)",
            }
            click.echo(f"  Algorithm: {algorithm} ({algo_descriptions.get(algorithm, algorithm)})")

        progress.update(30, f"Loaded {len(word_list)} words, starting autofill")

        # Validate against the lists this run loaded (-w), not every file on disk: a word
        # outside the user's chosen list is reported invalid when placed. Theme words and
        # theme entries are added separately inside IterativeRepair.
        all_valid_words = _validation_words(word_list) | _never_written(word_list, grid.get_filled_words())

        # Set up pause/resume wiring (DD1). `pause_controller` itself was already built
        # above, before wordlist loading — NOT rebuilt here, so the finally block's
        # clear_running()/clear_pause() always target the same PauseController that
        # wrote the running marker, in every mode including --adaptive.
        #
        # `solver_pause_controller` is what actually gets threaded into the autofill
        # constructors below, and IS gated on NOT --adaptive: adaptive pause is out of
        # scope (AdaptiveAutofill.fill has no task_id param), so wiring pause into the
        # base autofill it wraps would be a half-built path. Gating only the solver copy
        # — not the bookkeeping `pause_controller` — is what lets the running-marker
        # cleanup in `finally` still run under --adaptive (previously it could not: the
        # single shared variable was reset to None for adaptive, so `if pause_controller`
        # was False and the marker leaked on every adaptive run).
        state_manager = None
        solver_pause_controller = None
        if task_id and not adaptive:
            from .fill.state_manager import StateManager

            solver_pause_controller = pause_controller
            state_manager = StateManager(storage_dir=Path(state_dir) if state_dir else None)

        # DD3 content dispatch: a real CSPState (non-empty domains) resumes at its exact
        # position under classic Autofill regardless of --algorithm (the CSPState machinery
        # is CSP-only). A degenerate state (empty domains) falls through to the normal
        # --algorithm dispatch and re-seeds that engine from the reconstructed grid.
        resume_exact = resume_csp_state is not None and bool(resume_csp_state.domains)

        # Create appropriate autofill instance based on algorithm
        if resume_exact:
            # Force classic Autofill; the pause wiring survives restore_to_autofill so the
            # resumed CSP fill re-pauses correctly. The grid handed here is immaterial —
            # _resume_fill overwrites self.grid from the saved state.
            autofill = Autofill(
                grid,
                word_list,
                None,
                timeout,
                min_score,
                algorithm,
                progress,
                pause_controller=solver_pause_controller,
                state_manager=state_manager,
            )
        else:
            classic = algorithm not in ("beam", "repair", "hybrid")
            # Note: Classic autofill doesn't support theme entries
            if classic and theme_entries_dict:
                warnings.append(
                    f"Theme entries are not supported for the {algorithm} algorithm "
                    "and were IGNORED. Use beam, repair, or hybrid."
                )
            # DD3: inject pause wiring only for single-attempt runs. fill_with_restarts
            # (attempts>1) calls self.fill() with no task_id, which would reach _handle_pause
            # with task_id=None → ValueError; the attempts==1 gate keeps the controller off it.
            # The gate is the classic engines' alone: beam, repair and hybrid ignore --attempts.
            wired = attempts == 1 or not classic
            autofill = _new_autofill(
                algorithm,
                grid,
                word_list,
                pattern_matcher,
                timeout=timeout,
                min_score=min_score,
                beam_width=beam_width,
                progress=progress,
                all_valid_words=all_valid_words,
                theme_entries=theme_entries_dict,
                theme_words=theme_words,
                partial_fill=partial_fill,
                pause_controller=solver_pause_controller if wired else None,
                state_manager=state_manager if wired else None,
                task_id=task_id,
            )

        # Record the wordlist paths on the solver so a paused state stores them
        # (resume reloads the same wordlists without needing -w)
        autofill.wordlist_paths = [str(w) for w in wordlists]
        autofill.carried_fields = engine_carry(clues_carry)

        # Emit any warnings collected so far (human mode; JSON gets them in the result)
        if warnings and not json_output:
            for w in warnings:
                click.echo(click.style(f"Warning: {w}", fg="yellow"))

        # Wrap with adaptive autofill if enabled
        if adaptive:
            from .fill.adaptive_autofill import AdaptiveAutofill

            if not json_output:
                click.echo(
                    click.style(
                        f"⚡ Adaptive mode enabled (max {max_adaptations} adaptations)",
                        fg="cyan",
                    )
                )
            progress.update(35, f"Adaptive mode enabled (max {max_adaptations} adaptations)")

            # Wrap the base autofill with adaptive wrapper
            # IMPORTANT: Store the original autofill (BeamSearch/Hybrid/etc.) to pass as base
            base_autofill_instance = autofill

            adaptive_options = {
                "min_score": min_score,
                "timeout": timeout,
                "max_adaptations": max_adaptations,
                "theme_entries": theme_entries_dict or {},
            }
            autofill = AdaptiveAutofill(
                grid=grid,
                wordlists=[word_list],  # Wrap in list
                options=adaptive_options,
                progress_reporter=progress,
                base_autofill=base_autofill_instance,  # Pass the original autofill to preserve algorithm
            )

        # Get empty slots
        empty_slots = grid.get_empty_slots()
        # A fill paused while repairing is full, and can still hold a repeated word or a
        # non-word: resuming it goes on below instead of calling it done.
        full_grid_check = None
        if resume_state_file and not empty_slots:
            full_grid_check = IterativeRepair(
                grid,
                word_list,
                pattern_matcher,
                min_score=min_score,
                theme_entries=theme_entries_dict,
                theme_words=theme_words,
                all_valid_words=all_valid_words,
            ).check_grid()
        if not empty_slots and (full_grid_check is None or full_grid_check.success):
            # Nothing to fill; the `finally` below clears the pause/running markers.
            # Still write the output file, by the same rule as the normal save
            # below: `fill --resume` of a full grid with -o used to return here
            # having written nothing, so the caller's -o never existed (#124).
            filled_output_file = output if json_output else (output or grid_file)
            if filled_output_file:
                with open(filled_output_file, "w") as f:
                    json.dump(carry_clues(clues_carry, grid.to_dict()), f, indent=2)
            if json_output:
                all_slots = grid.get_word_slots()
                click.echo(
                    json.dumps(
                        {
                            "success": True,
                            "grid": grid.to_dict()["grid"],
                            "slots_filled": len(all_slots),
                            "total_slots": len(all_slots),
                            "fill_percentage": 100,
                            "time_elapsed": 0.0,
                            "iterations": 0,
                            "problematic_slots_count": 0,
                            "all_slots_filled": True,
                            "ended": "filled",
                            "paused": False,
                            # Same fields the normal completion payload reports, so this
                            # early return does not present a different contract.
                            "task_id": task_id,
                            "wordlists": [str(w) for w in wordlists],
                            "message": "Grid was already completely filled",
                            # novice-readiness spec 0.2.4 §2.1 (C11): pre-flight runs
                            # after this return, so the lists are empty.
                            "blocked": False,
                            "blocked_cells": [],
                            "off_list_cells": [],
                            "stuck_cells": [],
                        }
                    )
                )
            else:
                click.echo(click.style("\n✓ Grid is already completely filled!", fg="green"))
            return

        # novice-readiness spec 0.2.4 §2.1 (C1, C4, C6, B2): pre-flight, fresh runs
        # only; spec 0.2.7 §2.1: not under --adaptive (it adds black squares to
        # repair exactly what pre-flight blocks on), and --theme-entries words are
        # candidate words for it (position-agnostic; the solver's list is unchanged).
        # A block returns from inside the `try`, so the `finally` clears the
        # pause markers, and before check (a) and every output write.
        preflight_result = None  # stays None on --resume and --adaptive: no pre-flight, no index
        theme_words = list((theme_entries_dict or {}).values())
        # --adaptive skips pre-flight but case 3 (stuck_cells (a)) still needs the index.
        stuck_index = candidate_index(word_list, theme_words) if adaptive and not resume_state_file else None
        if not resume_state_file and not adaptive:
            preflight_result = preflight(grid, word_list, theme_words)
            if preflight_result.reason is not None:
                if json_output:
                    click.echo(
                        json.dumps(
                            {
                                "success": False,
                                "blocked": True,
                                "reason": preflight_result.reason,
                                "blocked_cells": preflight_result.blocked_cells,
                                "blocked_slots": preflight_result.blocked_slots,
                                "off_list_cells": preflight_result.off_list_cells,
                                "stuck_cells": [],
                                "grid": grid.to_dict()["grid"],
                            }
                        )
                    )
                else:
                    for line in blocked_text_lines(preflight_result):
                        click.echo(click.style(line, fg="red"))
                sys.exit(3)
            if preflight_result.off_list_words:
                off_list_text = off_list_warning(preflight_result.off_list_words)
                warnings.append(off_list_text)
                if json_output:
                    progress.update(
                        35,
                        off_list_text,
                        "running",
                        {"off_list_cells": preflight_result.off_list_cells, "warning": off_list_text},
                    )
                else:
                    click.echo(click.style(f"Warning: {off_list_text}", fg="yellow"))

        if not json_output:
            if full_grid_check is not None:
                click.echo(f"\nGrid is full; {len(full_grid_check.problematic_slots)} entries are invalid or repeated...")
            else:
                click.echo(f"\nFilling {len(empty_slots)} empty slots...")
            if attempts > 1:
                timeout_per_attempt = timeout // attempts
                click.echo(f"Strategy: Randomized restart ({attempts} attempts)")
                click.echo(f"Timeout: {timeout}s total ({timeout_per_attempt}s per attempt), Min score: {min_score}\n")
            else:
                click.echo(f"Timeout: {timeout}s, Min score: {min_score}\n")

        # Fill grid
        # Adaptive and the new algorithms (beam, repair, hybrid) use fill(timeout);
        # classic uses fill() or fill_with_restarts(). The -t value is ALWAYS
        # forwarded (adaptive runs of classic algorithms used to ignore it).
        def _run_fill():
            if full_grid_check is not None and algorithm not in ("repair", "hybrid"):
                # beam, trie and regex change no letter already placed: report it as it is.
                return full_grid_check
            if resume_exact:
                # Exact-position resume: _resume_fill restores domains + current_slot_index
                # and continues _backtrack_with_mac from there (use_mac default True — the
                # pause check lives only in _backtrack_with_mac). Timeout is governed by the
                # ctor, so no timeout= here.
                return autofill.fill(resume_state=resume_csp_state, task_id=task_id)
            if adaptive or algorithm in ["beam", "repair", "hybrid"]:
                if attempts > 1 and not json_output:
                    mode = "adaptive mode" if adaptive else f"{algorithm} algorithm"
                    click.echo(click.style(f"Warning: --attempts parameter ignored for {mode}", fg="yellow"))
                return autofill.fill(timeout=timeout)
            # Classic autofill (regex, trie)
            if attempts > 1:
                timeout_per_attempt = timeout // attempts
                return autofill.fill_with_restarts(
                    attempts=attempts,
                    timeout_per_attempt=timeout_per_attempt,
                    task_id=task_id,
                )
            return autofill.fill(task_id=task_id)

        if json_output:
            result = _run_fill()
        else:
            with click.progressbar(length=100, label="Progress") as bar:
                result = _run_fill()
                # Update progress bar
                # #39: None is the DD6 paused-before-work outcome, classified below.
                if result is not None and result.total_slots > 0:
                    progress_pct = int((result.slots_filled / result.total_slots) * 100)
                    bar.update(progress_pct)
        if resume_state_file and result is not None and result.ended == "no_fill":
            # The saved grid can hold words the paused run placed, so the proof is not about the user's grid.
            result.ended = "gave_up"
        # novice-readiness spec 0.2.4 §2.1 (D3): decided here so the one `finally`
        # below also clears the pause markers of a paused result; the failure itself
        # is raised after it, before the DD6 block can write anything.
        locked_letter_changed = bool(changed_locked_cells(result.grid if result is not None else grid, input_letters))
    except ValueError as e:
        # Solvers reject out-of-range arguments with a bare `raise` (for
        # example iterative_repair.fill()'s 10-second timeout floor).
        # Uncaught, those reach the user as a Python traceback; _fail_fill
        # turns them into the same CLI error shape as every preflight check.
        # The `finally` below still runs, so pause markers are cleaned up.
        _fail_fill(str(e), json_output)
    finally:
        # Clean up pause/running marker files. On a real pause the flag is cleared
        # by whoever durably wrote the state (CSP in _handle_pause, the others in
        # the DD6 block below), so this only has to cover NON-paused exits —
        # anything left here is stale — and a paused result that fails the
        # postcondition (PD-2-C6P), which was never saved. See #21.2.
        if pause_controller:
            pause_controller.clear_running()
            if result is None or not result.paused or locked_letter_changed:
                pause_controller.clear_pause()

    # novice-readiness spec 0.2.4 §2.1 (D3): check (a), before the DD6 paused block.
    if locked_letter_changed:
        _fail_fill(POSTCONDITION_MESSAGE, json_output)

    # DD6: paused outcome — save state (graceful-stop engines only), emit the paused
    # stdout protocol, and return BEFORE cleanup/completion so no spurious "complete"
    # status is sent. CSP (regex/trie) already persisted its real CSPState in
    # _handle_pause; repair/beam/hybrid save a degenerate CSPState CLI-side here.
    #
    # None-guard: IterativeRepair.fill() returns None when the pause flag exists before
    # restart 0 (hook #1 breaks with best_result never populated). Under an active task
    # that unambiguously means "paused before any work happened" — treat it as a paused
    # outcome with zero progress off the original grid, so nothing below dereferences None.
    if task_id and (result is None or result.paused):
        paused_grid = result.grid if result is not None else grid
        slots_filled = result.slots_filled if result is not None else 0
        total_slots = result.total_slots if result is not None else len(empty_slots)
        # A paused fill must report where its state landed: the backend's
        # fill_with_resume feeds this field straight back in as --resume. CSP
        # (regex/trie) already saved in _handle_pause and carries the path on the
        # result; the degenerate save below produces it locally for the others.
        paused_state_path = getattr(result, "state_path", None) if result is not None else None
        if algorithm not in ("regex", "trie"):
            state_path = _save_degenerate_pause_state(
                state_manager,
                task_id,
                paused_grid,
                algorithm=algorithm,
                slots_filled=slots_filled,
                total_slots=total_slots,
                wordlists=[str(w) for w in wordlists],
                min_score=min_score,
                timeout=timeout,
                clues_carry=clues_carry,
                pause_controller=pause_controller,
            )
            paused_state_path = str(state_path)

            if progress:
                pct = int((slots_filled / total_slots) * 100) if total_slots > 0 else 0
                progress.update(
                    pct,
                    f"Paused: {slots_filled}/{total_slots} slots filled",
                    "paused",
                    {"state_path": str(state_path), "grid": paused_grid.to_dict()["grid"]},
                )

        # Write the partial grid to -o before returning. Main wrote the output file
        # ahead of reporting a pause; bench's DD6 block returns before the write
        # further down, so a paused run silently lost its partial grid.
        paused_output_file = output if json_output else (output or grid_file)
        if paused_output_file:
            with open(paused_output_file, "w") as f:
                json.dump(carry_clues(clues_carry, paused_grid.to_dict()), f, indent=2)

        if json_output:
            paused_payload = {
                "paused": True,
                "ended": "paused",
                "task_id": task_id,
                "slots_filled": slots_filled,
                "total_slots": total_slots,
                # novice-readiness spec 0.2.4 §2.1 (C11): a paused run has no verdict
                # on stuck cells (PD-2-PAUSE).
                "blocked": False,
                "blocked_cells": [],
                "off_list_cells": preflight_result.off_list_cells if preflight_result else [],
                "stuck_cells": [],
            }
            if paused_state_path:
                paused_payload["state_path"] = str(paused_state_path)
            click.echo(json.dumps(paused_payload))
        else:
            click.echo(click.style("⏸ Paused — solver state saved", fg="cyan"))
        return

    # Cleanup pass: remove invalid words, keep letters shared with valid crossings
    if cleanup and algorithm in ["repair", "hybrid"]:
        if not json_output:
            click.echo("\nRunning cleanup pass...")
        progress.update(95, "Running cleanup pass: removing invalid words")

        cleanup_engine = IterativeRepair(
            result.grid,
            word_list,
            pattern_matcher,
            min_score=min_score,
            progress_reporter=progress,
            theme_entries=theme_entries_dict,
            theme_words=theme_words,
            all_valid_words=all_valid_words,
        )
        cleanup_result = cleanup_engine.cleanup_grid()
        cleanup_result.ended = result.ended
        if not json_output:
            removed = result.slots_filled - cleanup_result.slots_filled
            click.echo(
                f"  Removed {removed} invalid words, "
                f"{cleanup_result.slots_filled}/{cleanup_result.total_slots} valid words remain"
            )
        result = cleanup_result

    # novice-readiness spec 0.2.4 §2.1 (D3): check (b), after --cleanup and before
    # the completion event, the -o write and the stdout result.
    if changed_locked_cells(result.grid, input_letters):
        _fail_fill(POSTCONDITION_MESSAGE, json_output)

    all_slots_filled = result.total_slots > 0 and result.slots_filled == result.total_slots

    # Send completion status for API integration with diagnostic info
    if result.paused:
        progress.update(
            (int((result.slots_filled / result.total_slots) * 100) if result.total_slots > 0 else 0),
            f"Paused: {result.slots_filled}/{result.total_slots} slots filled, state saved",
            "paused",
        )
    elif result.success:
        progress.update(
            100,
            f"Successfully filled {result.slots_filled}/{result.total_slots} slots",
            "complete",
        )
    elif all_slots_filled:
        progress.update(
            100,
            f"Filled all {result.total_slots} slots with " f"{len(result.problematic_slots)} problematic entries",
            "complete",
        )
    else:
        # Generate suggestions for partial fill
        suggestions = []
        if min_score > 20:
            suggestions.append(f"Try lowering minimum score (currently {min_score})")
        if result.slots_filled == 0:
            suggestions.append("Pattern may be too constrained - try adding more black squares")
        elif result.slots_filled < result.total_slots * 0.3:
            suggestions.append("Very few slots filled - pattern likely too difficult")
            suggestions.append("Consider using a different black square layout")
        else:
            suggestions.append(f"Good progress ({result.slots_filled}/{result.total_slots} filled)")
            suggestions.append("Try: lower min score, longer timeout, or more wordlists")

        suggestion_text = " | ".join(suggestions[:2])  # Limit to 2 suggestions
        progress.update(
            (min(95, int((result.slots_filled / result.total_slots) * 100)) if result.total_slots > 0 else 0),
            f"Partial fill: {result.slots_filled}/{result.total_slots} slots. {suggestion_text}",
            "complete",
        )

    # Save result grid. Human mode defaults to overwriting the input;
    # --json-output writes the file whenever -o is given (it used to silently
    # skip the output file entirely).
    output_file = output if json_output else (output or grid_file)
    if output_file:
        with open(output_file, "w") as f:
            json.dump(carry_clues(clues_carry, result.grid.to_dict()), f, indent=2)

    # Output results based on format
    if json_output:
        # JSON output for API integration
        output_data = {
            "success": result.success,
            "grid": result.grid.to_dict()["grid"],  # Just the grid array (includes partial fills)
            "slots_filled": result.slots_filled,
            "total_slots": result.total_slots,
            "fill_percentage": (int((result.slots_filled / result.total_slots) * 100) if result.total_slots > 0 else 0),
            "time_elapsed": result.time_elapsed,
            "iterations": result.iterations,
            "problematic_slots_count": len(result.problematic_slots),
            # Explicit semantics: success=False with all_slots_filled=True means
            # every slot has letters but some entries are not dictionary words, or repeat
            "all_slots_filled": all_slots_filled,
            "ended": _ending(result),
            "paused": result.paused,
            # Echoed unconditionally because `fill --resume` now serves the backend's
            # fill_with_resume, which used to reach _execute_resume — and that always
            # reported both. Dropping them would narrow the seam contract.
            "task_id": task_id,
            "wordlists": [str(w) for w in wordlists],
            # novice-readiness spec 0.2.4 §2.1 (C11, C2): the red-cell lists; stuck_cells
            # also reports kept unlocked letters (spec 0.2.30 §2.1, #75).
            "blocked": False,
            "blocked_cells": [],
            "off_list_cells": preflight_result.off_list_cells if preflight_result else [],
            "stuck_cells": stuck_cells(
                result.grid,
                input_letters.keys(),
                result.problematic_slots,
                preflight_result.index if preflight_result else stuck_index,
                min_score,
                unlocked_letters,
            ),
        }
        if warnings:
            output_data["warnings"] = warnings
        if result.paused and result.state_path:
            output_data["state_path"] = result.state_path
        if output_file:
            output_data["output_file"] = str(output_file)
        if getattr(result, "adaptations_applied", 0):
            output_data["adaptations_applied"] = result.adaptations_applied
        if getattr(result, "message", None):
            output_data["message"] = result.message

        # Add suggestions for partial fills
        if not result.success and not result.paused:
            suggestions = []
            if min_score > 20:
                suggestions.append(
                    {
                        "type": "min_score",
                        "message": f"Lower minimum score (currently {min_score})",
                        "action": "Reduce to 20 or below",
                    }
                )
            if result.slots_filled == 0:
                suggestions.append(
                    {
                        "type": "pattern",
                        "message": "Pattern too constrained",
                        "action": "Simplify black square pattern",
                    }
                )
            elif result.slots_filled < result.total_slots * 0.5:
                suggestions.append(
                    {
                        "type": "difficulty",
                        "message": "Pattern very difficult",
                        "action": "Try different layout or lower constraints",
                    }
                )
            else:
                suggestions.append(
                    {
                        "type": "timeout",
                        "message": "Increase timeout or reduce min score",
                        "action": f"Good progress: {result.slots_filled}/{result.total_slots} filled",
                    }
                )

            output_data["suggestions"] = suggestions

        click.echo(json.dumps(output_data))
    else:
        # Human-readable output for CLI
        click.echo(f"\n{'='*60}")
        click.echo("Autofill Results")
        click.echo(f"{'='*60}\n")

        if result.paused:
            click.echo(click.style("⏸ PAUSED - State saved, resume to continue", fg="cyan", bold=True))
            if result.state_path:
                click.echo(f"  State file: {result.state_path}")
                click.echo(f"  Resume with: crossword resume {task_id}")
        elif result.success:
            click.echo(click.style("✓ SUCCESS - Grid filled completely!", fg="green", bold=True))
        elif all_slots_filled:
            # Every slot has letters, but some entries are not dictionary words —
            # calling this "PARTIAL" alongside "36/36 slots" was contradictory
            click.echo(
                click.style(
                    f"⚠ FILLED with {len(result.problematic_slots)} problematic entries",
                    fg="yellow",
                    bold=True,
                )
            )
        else:
            click.echo(click.style("✗ PARTIAL - Could not fill entire grid", fg="yellow", bold=True))
            click.echo(f"Ended: {ENDED_LINES[_ending(result)]}")

        if getattr(result, "adaptations_applied", 0):
            click.echo(f"Adaptive black square pairs added: {result.adaptations_applied}")
        if getattr(result, "message", None):
            click.echo(f"Note: {result.message}")

        click.echo(f"\nSlots filled: {result.slots_filled}/{result.total_slots}")
        click.echo(f"Time elapsed: {result.time_elapsed:.2f}s")
        click.echo(f"Iterations: {result.iterations:,}")

        if result.problematic_slots:
            click.echo(f"\nProblematic slots: {len(result.problematic_slots)}")
            for ps in result.problematic_slots[:5]:  # Show first 5
                if isinstance(ps, dict) and "slot" in ps:
                    row, col, direction = ps["slot"]
                    pattern = ps.get("pattern", "?")
                else:
                    row, col, direction = (
                        ps.get("row", "?"),
                        ps.get("col", "?"),
                        ps.get("direction", "?"),
                    )
                    pattern = grid.get_pattern_for_slot(ps) if isinstance(ps, dict) and "row" in ps else "?"
                click.echo(f"  • {direction.capitalize() if isinstance(direction, str) else direction} {row},{col}: {pattern}")

        click.echo(f"\n{'='*60}\n")

        if output_file:
            click.echo(f"✓ Saved to: {output_file}")


@cli.command()
@click.argument("grid_file", type=click.Path(exists=True))
@click.option(
    "--format",
    "-f",
    type=click.Choice(["text", "json", "grid"]),
    default="grid",
    help="Display format",
)
@click.option(
    "--allow-nonstandard",
    is_flag=True,
    default=False,
    help="Allow non-standard grid sizes (not 11/15/21)",
)
def show(grid_file: str, format: str, allow_nonstandard: bool):
    """Display a crossword grid."""
    # Load grid
    data, grid = _load_grid_or_exit(grid_file, allow_nonstandard=allow_nonstandard)

    if format == "json":
        click.echo(json.dumps(data, indent=2))
    elif format == "text":
        click.echo(str(grid))
    else:  # grid format with numbering
        numbering = GridNumbering.auto_number(grid)

        click.echo(f"\n{grid.size}×{grid.size} Crossword Grid")
        click.echo("=" * (grid.size * 2 + 1))

        for row in range(grid.size):
            line = []
            for col in range(grid.size):
                cell = grid.get_cell(row, col)
                if cell == "#":
                    line.append("##")
                elif (row, col) in numbering:
                    # Show number
                    num = numbering[(row, col)]
                    line.append(f"{num:2d}" if num < 100 else str(num))
                else:
                    line.append(f" {cell}")
            click.echo(" ".join(line))

        click.echo("=" * (grid.size * 2 + 1))
        click.echo(f"Black squares: {len(grid.get_black_squares())}")
        click.echo()


@cli.command()
@click.argument("grid_file", type=click.Path(exists=True))
@click.option(
    "--format",
    "-f",
    type=click.Choice(["html", "json"]),
    default="html",
    help="Export format: html (printable page) or json (the web app's grid file)",
)
@click.option("--output", "-o", type=click.Path(), required=True, help="Output file path ('-' for stdout)")
@click.option(
    "--title",
    "-t",
    default=None,
    help=f"Heading of the html page (default: the title of the file's theme set, else '{DEFAULT_TITLE}')",
)
@click.option("--solution", is_flag=True, default=False, help="With html: the solution page (letters, no clues)")
@click.option(
    "--allow-nonstandard",
    is_flag=True,
    default=False,
    help="Allow non-standard grid sizes (not 11/15/21)",
)
def export(grid_file: str, format: str, output: str, title: Optional[str], solution: bool, allow_nonstandard: bool):
    """
    Export a crossword grid to various formats.

    html writes the puzzle page: the empty numbered grid and the file's clues. With
    --solution, the same grid with its letters and no clues. Entries with no clue, with
    a clue written for other letters or with a clue that contains its answer are named on
    stderr, and so are clues whose entry is gone; the page is written anyway.

    json writes the web app's grid file: size, grid, numbering, the input's clues
    ({} when it has none), its theme when it has one (an object, else the export is
    refused) and, last, its theme_cells when it has them (the squares with a theme mark,
    each holding a letter, else the export is refused), the file the Import tool reads back (#114). With -o -, the
    file goes to stdout and nothing else is printed there.

    Examples:
        crossword export grid.json -o puzzle.html
        crossword export grid.json --solution -o solution.html
        crossword export grid.json --format json -o crossword.json
    """
    if solution and format != "html":
        raise click.UsageError("--solution is only for html.")
    data, grid = _load_grid_or_exit(grid_file, allow_nonstandard=allow_nonstandard)

    if format == "html":
        clues = data.get("clues")
        clues = {} if clues is None else clues
        try:
            validate_clues(clues, grid.size)
            if "theme" in data:
                check_theme(data["theme"])
            if "theme_cells" in data:
                check_theme_cells(data["theme_cells"], grid)
        except (CluesError, GridFileError) as e:
            click.echo(click.style(f"Error: {e}", fg="red"), err=True)
            sys.exit(1)
        if title is None:
            theme_title = data.get("theme", {}).get("title")
            title = theme_title.strip() if isinstance(theme_title, str) else ""
        title = title or DEFAULT_TITLE
        if not solution:
            for warning in clue_warnings(grid, clues):
                click.echo(click.style(f"Warning: {warning}", fg="yellow"), err=True)
        if output == "-":
            click.echo(HTMLExporter.export(grid, title, clues, solution), nl=False)
            return
        HTMLExporter.export_to_file(grid, output, title, clues, solution)
        click.echo(f"✓ Exported to HTML: {output}")
        return

    # json: the CLI writer of the grid file (CLAUDE.md, "Grid JSON is a CLI<->web-app
    # contract"), carrying the input's clues as spec section 3.5 requires of every writer
    # and its theme as Decision 3 (milestone-1 spec, section 3) requires of this one, with the
    # theme marks (novice-readiness spec 0.2.35, section 3.10).
    try:
        document = write_grid_document(
            grid, data.get("clues"), data.get("theme", NO_THEME), data.get("theme_cells", NO_THEME_CELLS)
        )
    except (CluesError, GridFileError) as e:
        click.echo(click.style(f"Error: {e}", fg="red"), err=True)
        sys.exit(1)
    text = json.dumps(document, indent=2)
    if output == "-":
        click.echo(text)
        return
    with open(output, "w") as f:
        f.write(text + "\n")
    click.echo(f"✓ Exported to JSON: {output}")


@cli.command("import-grid")
@click.argument("grid_file", type=click.Path(exists=True))
def import_grid(grid_file: str):
    """
    Check a web-app grid file for import and print it normalized.

    The Import tool's file check (#114): a JSON object with "size" (3 to 25) and
    "grid" (size rows of size cells, each '#', '.', '' or one letter A-Z). Prints one
    JSON object, with or without errors: {"success": true, "size", "grid", and "clues"
    exactly as the file had it when it has that key, and "theme" unchanged when it has
    that key and it is an object (anything else is refused), and "theme_cells", sorted,
    when it has that key and every square it names holds a letter}, or {"success": false,
    "error"} with exit 1. Empty cells come back as '.'. Clues are not checked here: the web app
    checks them with `clues check` after the replacement confirm (clue-authoring spec
    0.1.4, section 3.5).

    Example:
        crossword import-grid crossword.json
    """
    data = _read_grid_json_or_exit(grid_file)
    try:
        document = read_grid_document(data)
    except GridFileError as e:
        click.echo(json.dumps({"success": False, "error": str(e)}))
        sys.exit(1)

    click.echo(json.dumps({"success": True, **document}))


@cli.command()
@click.argument("pattern_arg")
@click.option("--wordlists", "-w", multiple=True, help="Word list files (can specify multiple)")
@click.option("--max-results", type=int, default=20, help="Maximum number of results to return")
@click.option(
    "--algorithm",
    "-a",
    type=click.Choice(["regex", "trie"]),
    default="regex",
    help="Pattern matching algorithm (regex=classic, trie=fast)",
)
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format (for API compatibility)",
)
def pattern(
    pattern_arg: str,
    wordlists: tuple,
    max_results: int,
    algorithm: str,
    json_output: bool,
):
    """
    Find words matching a pattern.

    Pattern uses ? for wildcards (e.g., "C?T" matches CAT, COT, CUT).

    A word's score is that of the first list given that carries one of its own for it, else the letter
    formula's (Decision 1 (milestone-3 design)); its "source" is the first list given that holds it.

    Examples:
        crossword pattern "C?T"
        crossword pattern "?I?E" --wordlists standard.txt --max-results 10
        crossword pattern "A?PLE" --json-output
    """
    from .core.progress import ProgressReporter
    from .core.scoring import analyze_letters

    # Validate the pattern up front: letters plus '?' / '.' wildcards only.
    # Invalid patterns used to silently return 0 results (indistinguishable
    # from a genuinely unfillable slot) - now they are a clear error.
    normalized_pattern = pattern_arg.upper().replace(".", "?")
    pattern_error = None
    if not normalized_pattern:
        pattern_error = "Pattern is empty"
    else:
        invalid_chars = sorted({c for c in normalized_pattern if c != "?" and not (c.isalpha() and c.isascii())})
        if invalid_chars:
            chars = ", ".join(repr(c) for c in invalid_chars)
            pattern_error = (
                f"Invalid character(s) in pattern: {chars}. " "Patterns may only contain letters A-Z and wildcards '?' or '.'"
            )
        elif not (3 <= len(normalized_pattern) <= 21):
            pattern_error = f"Pattern length {len(normalized_pattern)} is out of range: " "crossword words are 3-21 letters"

    if pattern_error:
        if json_output:
            click.echo(json.dumps({"success": False, "error": pattern_error, "pattern": pattern_arg}))
        else:
            click.echo(f"Error: {pattern_error}", err=True)
        sys.exit(1)

    # Initialize progress reporter (only for JSON output mode)
    progress = ProgressReporter(enabled=json_output)
    progress.start(f'Searching for pattern "{pattern_arg}"')

    # Load word lists if specified
    lists = []
    sources = []
    load_errors = []  # spec O1 (#44): lists that could not be loaded

    if wordlists:
        total_wordlists = len(wordlists)
        for idx, wordlist_file in enumerate(wordlists):
            try:
                # Report progress starting wordlist (0-30% total allocated for loading)
                progress.update(
                    int((idx / total_wordlists) * 30),
                    f"Loading wordlist {idx + 1}/{total_wordlists}: {Path(wordlist_file).name}",
                )

                lists.append(WordList.read_file(wordlist_file))
                sources.append(Path(wordlist_file).stem)
            except Exception as e:
                load_errors.append({"wordlist": wordlist_file, "message": str(e)})
                click.echo(f"Warning: Could not load {wordlist_file}: {e}", err=True)

    else:
        # If no wordlists specified, create minimal list
        default_words = ["CAT", "DOG", "BIRD", "FISH", "TREE", "STAR", "MOON", "SUN"]
        lists = [dict.fromkeys(default_words)]
        sources = ["builtin"]
        progress.update(30, "Using default wordlist")

    # Decision 1 (milestone-3 design): merge_lists gives each word its score
    def merge_progress_callback(current, total):
        if total > 0:
            progress.update(30 + int((current / total) * 20), f"Loading words: {current:,} / {total:,}")

    full_word_list = WordList(merge_lists(lists), progress_callback=merge_progress_callback if json_output else None)

    # A word's source is the first list containing it. The trie matcher takes words in this order, list by
    # list and best score first inside a list: it decides which words a capped trie search meets first.
    # The regex matcher reads the length index and does not depend on it.
    first_list = {}
    for index, entries in enumerate(lists):
        for word in entries:
            first_list.setdefault(word, index)
    full_word_list.words.sort(key=lambda w: (first_list[w.text], -w.score))

    # Create pattern matcher based on algorithm
    progress.update(50, f"Initializing {algorithm} algorithm")

    if algorithm == "trie":
        from .fill.trie_pattern_matcher import TriePatternMatcher

        pattern_matcher = TriePatternMatcher(full_word_list)
    else:
        pattern_matcher = PatternMatcher(full_word_list)

    # Search for pattern with progress tracking
    progress.update(70, f'Searching {len(full_word_list)} words for pattern "{pattern_arg}"')

    # Create progress callback for fine-grained updates
    def search_progress_callback(current, total):
        if total > 0:
            percent = int((current / total) * 100)
            # Map 70-90% range to search progress
            overall_percent = 70 + int((percent / 100) * 20)
            progress.update(overall_percent, f"Searched {current:,} / {total:,} words")

    matches = pattern_matcher.find(
        pattern_arg,
        min_score=0,
        max_results=max_results,
        progress_callback=search_progress_callback if json_output else None,
    )

    progress.update(90, f"Found {len(matches)} matches, formatting results")

    # Format results
    results = []
    for word, word_score in matches[:max_results]:
        source = sources[first_list[word]]

        results.append(
            {
                "word": word,
                "score": word_score,
                "source": source,
                "length": len(word),
                "letter_quality": analyze_letters(word),
            }
        )

    if json_output:
        output = {
            "results": results,
            "meta": {
                "pattern": pattern_arg,
                "total_found": len(matches),
                "results_returned": min(len(matches), max_results),
                "sources_searched": sources,
            },
            "errors": load_errors,
        }
        progress.complete(f"Search complete: {len(results)} results returned")
        click.echo(json.dumps(output, indent=2))
    else:
        click.echo(f"\nPattern: {pattern_arg}")
        click.echo(f"Found {len(results)} matches:\n")
        for result in results:
            click.echo(f"  {result['word']:15} score={result['score']:3} source={result['source']}")
        if not results:
            click.echo("  (no matches found)")


@cli.command()
@click.argument("text")
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format (for API compatibility)",
)
def normalize(text: str, json_output: bool):
    """
    Normalize crossword entry according to conventions.

    Examples:
        crossword normalize "Tina Fey"
        crossword normalize "self-aware" --json-output
    """
    from .core.conventions import ConventionHelper

    helper = ConventionHelper()
    normalized, rule_info = helper.normalize(text)
    alternatives = helper.get_alternatives(text, normalized)

    if json_output:
        output = {
            "original": text,
            "normalized": normalized,
            "rule": rule_info,
            "alternatives": alternatives,
        }
        click.echo(json.dumps(output, indent=2))
    else:
        click.echo(f"\nOriginal:    {text}")
        click.echo(f"Normalized:  {normalized}")
        click.echo(f"\nRule: {rule_info['description']}")
        click.echo(f"{rule_info['explanation']}")

        if rule_info.get("examples"):
            click.echo("\nExamples:")
            for example_in, example_out in rule_info["examples"][:3]:
                click.echo(f"  {example_in:20} → {example_out}")

        if alternatives:
            click.echo("\nAlternatives:")
            for alt in alternatives:
                click.echo(f"  {alt['form']:20} ({alt['note']})")


@cli.command()
@click.argument("grid_file", type=click.Path(exists=True))
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format (for API compatibility)",
)
@click.option(
    "--allow-nonstandard",
    is_flag=True,
    default=False,
    help="Allow non-standard grid sizes (not 11/15/21)",
)
def number(grid_file: str, json_output: bool, allow_nonstandard: bool):
    """
    Auto-number a crossword grid.

    Examples:
        crossword number grid.json
        crossword number grid.json --json-output
        crossword number grid.json --allow-nonstandard  # For 9x9, 13x13, etc.
    """
    # Load grid
    _, grid = _load_grid_or_exit(grid_file, allow_nonstandard=allow_nonstandard, json_output=json_output)

    # Auto-number
    numbering = GridNumbering.auto_number(grid)

    # Get grid info/stats
    stats = GridValidator.get_grid_stats(grid)

    if json_output:
        # Convert tuple keys to strings for JSON
        numbering_serializable = {f"({k[0]},{k[1]})": v for k, v in numbering.items()}

        output = {
            "numbering": numbering_serializable,
            "grid_info": {
                "size": [stats["size"], stats["size"]],
                "black_squares": stats["black_squares"],
                "black_square_percentage": stats["black_square_percentage"],
                "white_squares": stats["white_squares"],
                "word_count": stats["word_count"],
                "meets_nyt_standards": stats.get("meets_nyt_standards", False),
            },
        }
        click.echo(json.dumps(output, indent=2))
    else:
        click.echo(f"\n{'='*60}")
        click.echo("Grid Numbering")
        click.echo(f"{'='*60}\n")

        click.echo(f"File: {grid_file}")
        click.echo(f"Size: {stats['size']}×{stats['size']}")
        click.echo(f"Numbered squares: {len(numbering)}")

        click.echo("\nNumbering:")
        for (row, col), num in sorted(numbering.items(), key=lambda x: x[1]):
            click.echo(f"  {num:3d}: row {row}, col {col}")

        click.echo(f"\n{'='*60}\n")


@cli.group()
def clues():
    """Clue authoring commands."""


@clues.command("check")
@click.argument("grid_file", type=click.Path(exists=True))
@click.option(
    "--allow-nonstandard",
    is_flag=True,
    default=False,
    help="Allow non-standard grid sizes (not 11/15/21)",
)
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format (accepted for API compatibility; output is always JSON)",
)
def clues_check(grid_file: str, allow_nonstandard: bool, json_output: bool):
    """
    Validate a grid file's clues; report each clue's status and the clue checks.

    The checks (plan 2026-12-22-clue-checks, point 4) name the entries with no clue,
    the clues that contain their answer and the clues whose entry has an empty square.

    Implements Decision 6 (clue-authoring spec 0.1.4, section 1), spec section 3.6
    and the section 10 ruling for 0.1.4: with or without --json-output the same single
    JSON object is printed (one format), so the flag is accepted and unused.

    Examples:
        crossword clues check grid.json
        crossword clues check grid.json --allow-nonstandard --json-output
    """
    # json_output=True in both modes: one format (spec section 10, 0.1.4 ruling).
    data, grid = _load_grid_or_exit(grid_file, allow_nonstandard=allow_nonstandard, json_output=True)

    # No key is an empty map; a key holding null is refused.
    clue_map = data["clues"] if "clues" in data else {}
    try:
        validate_clues(clue_map, grid.size)
    except CluesError as e:
        click.echo(json.dumps({"success": False, "code": "INVALID_CLUES", "error": str(e)}))
        sys.exit(1)

    click.echo(json.dumps({"success": True, "statuses": clue_statuses(grid, clue_map), **clue_checks(grid, clue_map)}))


@cli.group()
def theme():
    """Theme set commands."""


@theme.command("report")
@click.argument("grid_file", type=click.Path(exists=True))
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format (accepted for API compatibility; output is always JSON)",
)
def theme_report(grid_file: str, json_output: bool):
    """
    Report on a grid file's theme set: each entry's grid form, length and status, the lengths, the
    entries without a partner, the centre entry, and the theme's size beside what the guides say
    for the grid's width. Changes no file.

    Implements Decisions 8 to 13 and 34 (milestone-1 spec, section 4) and Decision 29 (section 6): an
    entry may hold "aside", and the status "aside" is reported. An entry may also hold "must", true
    for one that must go in (docs/superpowers/plans/2026-12-26-procedure-visible.md). Reads the keys "size" and "theme"
    and no other, so a saved or exported grid file is valid input, and so is a file that holds only
    those two. With or without --json-output the same single JSON object is printed (Decision 8), so
    the flag is accepted and unused: {"success": true, ...} with exit 0, or {"success": false,
    "error"} with exit 1, plus "code": "INVALID_THEME" when the fault is in the theme (Decision 13).

    Example:
        crossword theme report puzzle.json
    """
    data = _read_grid_json_or_exit(grid_file)
    try:
        report = build_report(data)
    except ThemeReportError as e:
        refusal = {"success": False, "error": str(e)}
        if e.code is not None:
            refusal = {"success": False, "code": e.code, "error": str(e)}
        click.echo(json.dumps(refusal))
        sys.exit(1)

    click.echo(json.dumps(report))


@theme.command("find")
@click.argument("word")
@click.option(
    "--wordlists",
    "-w",
    multiple=True,
    help="Word list file to search (repeat for more; the order given is the order of preference).",
)
@click.option("--at", "at", default="any", show_default=True, help="Where WORD sits in an entry: start, end or any.")
@click.option(
    "--length",
    "lengths",
    multiple=True,
    help="Keep entries whose grid form has this many letters, 3 to 21 (repeat for more).",
)
@click.option("--max-results", default="100", show_default=True, help="Most rows to print; the total is still counted.")
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format (accepted for API compatibility; output is always JSON)",
)
def theme_find(word: str, wordlists: tuple, at: str, lengths: tuple, max_results: str, json_output: bool):
    """
    Search word lists for entries that hold WORD, as theme candidates. Changes no file.

    Implements Decisions 12, 13, 27, 28 and 32 (theme-assistant spec, section 3). Every list is read
    by this command's own reader (Decision 28), entries with the same grid form fold into one row
    (Decision 13), and each row is labelled exact, word or letters (Decision 12). With or without
    --json-output the same single JSON object is printed: {"success": true, ...} with exit 0, or
    {"success": false, "code", "error"} with exit 1, the code being INVALID_WORD, INVALID_OPTION or
    INVALID_WORDLIST. Put -- before a WORD that starts with a hyphen.

    \b
    Example:
        crossword theme find cat -w data/wordlists/comprehensive.txt --at start --length 6 --max-results 20
    """
    try:
        found = find_theme_entries(word, wordlists, at=at, lengths=lengths, max_results=max_results)
    except ThemeFindError as e:
        click.echo(json.dumps({"success": False, "code": e.code, "error": str(e)}))
        sys.exit(1)

    click.echo(json.dumps(found))


@theme.command("fit")
@click.argument("grid_file")
@click.option(
    "--wordlists",
    "-w",
    multiple=True,
    help="Word list file whose words may fill the grid (repeat for more; they are read together).",
)
@click.option(
    "--min-score",
    type=click.IntRange(min=0),
    default=0,
    show_default=True,
    help="Count and flag with the words of this score or more; the any-score figures are given beside them.",
)
@click.option(
    "--any-score-up-to",
    type=click.IntRange(min=0),
    default=0,
    show_default=True,
    help="Entries of N letters or fewer count every word, whatever --min-score says; 0 is none.",
)
@click.option(
    "--word",
    default=None,
    help="List the places of this word alone, in the theme set or not, and search the corners for each.",
)
@click.option(
    "--index-dir",
    default=None,
    help="Folder for the saved index of the lists, the one check-fill uses.",
)
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format (accepted for API compatibility; output is always JSON)",
)
def theme_fit(
    grid_file: str,
    wordlists: tuple,
    min_score: int,
    any_score_up_to: int,
    word: Optional[str],
    index_dir: Optional[str],
    json_output: bool,
):
    """
    List the theme entries that are not on the grid, each with the places it could go; with --word, the places
    of that one word. Changes no file.

    An entry counts unless it is set aside, repeated, under three letters or longer than the grid. It is
    "on_grid" when a whole entry of the grid reads it, and "counts" says how many are ("words"), out of how
    many that count ("of"), on how many squares. "entries" has the others, each with its "places": every
    open entry of the grid of the word's length whose letters already there agree with it. No black square
    is added or moved and nothing is cleared.

    Each place is tried: the word is written in and check-fill's proof is run on that grid. "dead_end" is
    true when the proof refutes it, false when no dead end was found, which is no promise that the grid
    fills, and null when the place was not tried for want of time ("timed_out" is then true). "crossings"
    has every crossing entry that was open before the word, with "count", the words it would still have, and
    "room" is the lowest of them. A crossing entry the word finishes has "finished" true and counts 1 when
    its letters are a word of the lists and 0 when they are not: the proof does not judge a finished entry,
    the 0 says it. Places that hold come first, the most room first, then those not tried, then the dead ends.
    With --word, a place with a corner that has no fill comes after those not tried.

    "edge_to_edge" is how many of the crossing entries would still be open and run from edge to edge. Few words
    are that long, so above 0 the figures and the dead end say little of the place.

    These figures are not rank-words' "room", which stops at the crossing itself: here every consequence
    of the word is followed, so a count can be lower, and a word that no list holds gets a true figure.

    With --min-score above 0, "dead_end", "count" and "room" are about the words of that score or more,
    and each place is tried again with words of any score: "dead_end_any" and each crossing's
    "count_any". At 0 those repeat "dead_end" and "count". A finished entry that reads a word of the lists
    under --min-score counts 0 and has "count_any" 1, which tells it from letters in no list.

    With --any-score-up-to N, as in check-fill, an entry of N letters or fewer counts every word wherever
    --min-score is read above; "dead_end_any", "count_any" and "refuted_any" stay at any score.

    "refuted" and "dead_entry" are check-fill's answer on the grid as it stands, before any word, at
    --min-score, and "refuted_any" the same at any score: on a grid that is already a dead end nearly every
    place is flagged for that one reason.

    \b
    Plan page of 2026-12-25, "the places that work for one word"
    (docs/superpowers/plans/2026-12-25-places-for-a-word.md).

    --word WORD lists that word alone, in the form an entry of a theme set has ("Tina Fey" is TINAFEY), and does
    not read the file's theme set. "entries" or "on_grid" has that one word, with "index" 0, and "counts" counts
    it alone. A form under three letters is refused, else one longer than the grid is wide, else one with a
    character outside A to Z, which theme place would refuse too. The answer gains "pattern_in", whether the
    black squares are in, as grid-report --state gives it; "corners", what check-fill --corners answers for the
    grid as it stands, null when "refuted" is true or "pattern_in" false; and "corners_timed_out". Each place
    gains "corners": the same for the grid with the word written in, at the same minimum, or null when the place
    was not searched. A place is searched when "pattern_in" is true and its "dead_end" false, in the order the
    places have without the corners, until ten seconds have passed since the first of them began; a place that
    has begun is finished. "corners_timed_out" is true when a place was left out for the time alone.

    One JSON object is printed: {"success": true, "refuted", "refuted_any", "dead_entry", "on_grid",
    "counts", "entries", "timed_out"}, and with --word "pattern_in", "corners" and "corners_timed_out", with
    exit 0, or {"success": false, "code", "error"} with exit 1, the code being INVALID_GRID, INVALID_THEME
    (without --word), INVALID_WORD (a word under three letters, longer than the grid is wide or with a character
    outside A to Z), INVALID_WORDLIST or NO_WORDLIST.

    \b
    Example:
        crossword theme fit puzzle.json -w data/wordlists/comprehensive.txt --min-score 50
    """
    try:
        document = read_document(grid_file)
        grid = grid_of(document)
        answer = fit_theme_entries(
            document,
            grid,
            _fill_check_index(wordlists, index_dir),
            word=word,
            min_score=score_floor(min_score, any_score_up_to),
        )
    except FillCheckError as e:
        click.echo(json.dumps({"success": False, "code": e.code, "error": str(e)}))
        sys.exit(1)

    click.echo(json.dumps(answer))


@theme.command("suggest")
@click.argument("grid_file")
@click.option(
    "--max-suggestions", type=click.IntRange(min=1), default=3, show_default=True, help="Most places to give each entry."
)
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format (accepted for API compatibility; output is always JSON)",
)
def theme_suggest(grid_file: str, max_suggestions: int, json_output: bool):
    """
    Suggest places for the entries of a grid file's theme set. Changes no file.

    The entries are those theme fit lists: one that is set aside, repeated, under three letters or longer than
    the grid is left out. "suggestions" has one object per entry, with "word", its grid form, "length" and its
    own "suggestions", the best places first: "row" and "col" counted from 0, "direction", "score" from 0 to
    100, "reasoning", and "added_black_squares", the squares theme place would then make black.

    Places are ranked by what they cost the grid, worst first: a parallel entry on the very next line, entries
    left under three letters, running down, parallel entries within three lines; then by score. The first
    places are chosen together, so that as many entries go in as a bounded search finds room for when they are
    placed in the order of the list. An entry that is on the grid already keeps its place.

    The entry marked "centre" gets the centre place first, centred in the middle row or in the middle column,
    whatever it costs in short entries, unless the grid rules it out or another entry would then be left out.
    Two entries of one length get places that face each other across a half turn of the grid, unless that puts
    parallel entries on neighbouring lines or leaves more entries under three letters. "reasoning" says "Centre
    entry" or "Mirrors" and the partner.

    One JSON object is printed: {"success": true, "suggestions"} with exit 0, or {"success": false, "code",
    "error"} with exit 1, the code being INVALID_GRID or INVALID_THEME.

    There is no limit on the number of entries. The time grows with them and with the size of the grid.

    \b
    Example:
        crossword theme suggest puzzle.json --max-suggestions 5
    """
    try:
        document = read_document(grid_file)
        found = suggest_theme_places(document, grid_of(document), max_suggestions)
    except FillCheckError as e:
        click.echo(json.dumps({"success": False, "code": e.code, "error": str(e)}))
        sys.exit(1)

    click.echo(json.dumps({"success": True, "suggestions": found}))


@theme.command("place")
@click.argument("grid_file")
@click.option("--word", required=True, help="The word to write, letters A to Z.")
@click.option("--row", type=int, required=True, help="Row of its first letter, counted from 0.")
@click.option("--col", type=int, required=True, help="Column of its first letter, counted from 0.")
@click.option("--direction", type=click.Choice(["across", "down"]), required=True, help="Which way the word runs.")
@click.option(
    "--mirror-ends",
    is_flag=True,
    default=False,
    help="Also add the mirror squares of the black squares that stand at the word's ends already.",
)
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format (accepted for API compatibility; output is always JSON)",
)
def theme_place(grid_file: str, word: str, row: int, col: int, direction: str, mirror_ends: bool, json_output: bool):
    """
    Say what writing a theme word into the grid changes: its letters and the black squares it brings. Changes
    no file.

    "letters" has each letter of the word as [row, col, letter]. "black_squares" has the squares that become
    black, as [row, col] counted from 0: the open square before the word and the one after it, then the mirror
    square (180 degrees) of each. For a word that is in the grid already they are the ones its ends still miss.
    A black square that stands at an end already gets no mirror square, unless --mirror-ends is given.

    The word is refused, with every reason in "conflicts", when a square of it is black, outside the grid or
    holds another letter; when a letter stands against one of its ends, so that the entry would run on; when a
    mirror square holds a letter; or when a new black square would leave a letter in an entry of one or two
    squares. An empty entry that short is allowed: short-entries lists them.

    One JSON object is printed: {"success": true, "letters", "black_squares"} with exit 0, or {"success":
    false, "code", "error"} with exit 1, the code being INVALID_GRID, INVALID_WORD or PLACEMENT_CONFLICT, the
    last with "conflicts".

    \b
    Example:
        crossword theme place puzzle.json --word COMET --row 2 --col 0 --direction across
    """
    try:
        found = place_theme_word(grid_of(read_document(grid_file)), word, row, col, direction, mirror_ends)
    except FillCheckError as e:
        click.echo(json.dumps({"success": False, "code": e.code, "error": str(e)}))
        sys.exit(1)
    except PlacementConflict as e:
        refusal = {"success": False, "code": "PLACEMENT_CONFLICT", "error": str(e), "conflicts": e.conflicts}
        click.echo(json.dumps(refusal))
        sys.exit(1)

    click.echo(json.dumps({"success": True, **found}))


@theme.command("try")
@click.argument("grid_file")
@click.option(
    "--places",
    required=True,
    help='The words to try, as a JSON list of [row, col, direction, word], such as "[[2, 5, \\"down\\", '
    '\\"HAIL\\"]]". The place is that of the first letter, counted from 0.',
)
@click.option(
    "--wordlists",
    "-w",
    multiple=True,
    help="Word list file whose words may fill the grid (repeat for more; they are read together).",
)
@click.option(
    "--min-score",
    type=click.IntRange(min=0),
    default=0,
    show_default=True,
    help="Count and flag with the words of this score or more; the any-score figures are given beside them.",
)
@click.option(
    "--any-score-up-to",
    type=click.IntRange(min=0),
    default=0,
    show_default=True,
    help="Entries of N letters or fewer count every word, whatever --min-score says; 0 is none.",
)
@click.option(
    "--index-dir",
    default=None,
    help="Folder for the saved index of the lists, the one check-fill uses.",
)
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format (accepted for API compatibility; output is always JSON)",
)
def theme_try(
    grid_file: str,
    places: str,
    wordlists: tuple,
    min_score: int,
    any_score_up_to: int,
    index_dir: Optional[str],
    json_output: bool,
):
    """
    Try words at places of the grid, all together, and say what they leave. Changes no file.

    The words are written into one copy of the grid in the order given, each with the black squares theme
    place adds, and every figure is that of the grid with all of them in. "places" has each word with its
    "number", "row", "col", "direction" and "length", its "black_squares", and "crossings": every entry that
    crosses it and had an empty square before, except the other words tried, with "count", "count_any" and
    "finished" as in theme fit. The entries and their numbers are those of the tried grid.

    "dead_end" is check-fill's proof on that grid at --min-score, and "dead_entry" the entry the words run out
    at; "dead_end_any" is the proof at any score. "before" has the same three for the grid as it
    stands. With --any-score-up-to N, as in check-fill, an entry of N letters or fewer counts every word.

    "edge_to_edge" is how many of the entries that cross a word are still open and run from edge to edge. Few
    words are that long, so while any place has one nothing is judged: "dead_end", "dead_end_any" and
    "dead_entry" are null and every "crossings" is empty.

    If one place is refused, all are. It is refused for a reason of theme place, or because a finished entry
    elsewhere reads the word. The places after it are tried without it, so that every reason is told at once.

    One JSON object is printed: {"success": true, "places", "dead_end", "dead_end_any", "dead_entry",
    "before"} with exit 0, or {"success": false, "code", "error"} with exit 1, the code being INVALID_GRID,
    INVALID_PLACES, INVALID_WORDLIST, NO_WORDLIST or PLACEMENT_CONFLICT, the last with "refused", each such
    place with its "conflicts".

    \b
    Example:
        crossword theme try puzzle.json --places '[[2, 0, "across", "COMET"]]' -w data/wordlists/comprehensive.txt
    """
    try:
        asked = read_places(places)
        grid = grid_of(read_document(grid_file))
        answer = try_theme_places(
            grid, _fill_check_index(wordlists, index_dir), asked, min_score=score_floor(min_score, any_score_up_to)
        )
    except FillCheckError as e:
        click.echo(json.dumps({"success": False, "code": e.code, "error": str(e)}))
        sys.exit(1)
    except PlacesRefused as e:
        refusal = {"success": False, "code": "PLACEMENT_CONFLICT", "error": str(e), "refused": e.refused}
        click.echo(json.dumps(refusal))
        sys.exit(1)

    click.echo(json.dumps(answer))


@theme.command("partner")
@click.argument("grid_file")
@click.option("--row", type=int, required=True, help="Row of the word's first letter, counted from 0.")
@click.option("--col", type=int, required=True, help="Column of the word's first letter, counted from 0.")
@click.option("--direction", type=click.Choice(["across", "down"]), required=True, help="Which way the word runs.")
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format (accepted for API compatibility; output is always JSON)",
)
def theme_partner(grid_file: str, row: int, col: int, direction: str, json_output: bool):
    """
    Say which place faces a word of the grid, and which theme entries fit there. Changes no file.

    The word is the whole entry that starts at --row and --col, three letters or more. "place" is where a half
    turn of the grid (180 degrees) puts it: "row", "col", "direction" and "length", or null for a word that
    faces itself. "entries" has the entries of the set, in its order, that have the word's length, are not on
    the grid, are not the centre entry, and that theme place accepts there, each as "word", its grid form, and
    "black_squares", the squares theme place would make black.

    One JSON object is printed: {"success": true, "word", "place", "entries"} with exit 0, or {"success": false,
    "code", "error"} with exit 1, the code being INVALID_GRID, INVALID_THEME or NO_WORD.

    \b
    Example:
        crossword theme partner puzzle.json --row 3 --col 0 --direction across
    """
    try:
        document = read_document(grid_file)
        found = partner_of_theme_word(document, grid_of(document), row, col, direction)
    except FillCheckError as e:
        click.echo(json.dumps({"success": False, "code": e.code, "error": str(e)}))
        sys.exit(1)

    click.echo(json.dumps({"success": True, **found}))


@theme.command("placed")
@click.argument("grid_file")
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format (accepted for API compatibility; output is always JSON)",
)
def theme_placed(grid_file: str, json_output: bool):
    """
    Say which entries of the theme set are on the grid. Changes no file.

    An entry is on the grid when a whole entry of the grid, three letters or more, reads its grid form, marked
    as a theme word or not. "on_grid" has the indexes of those entries in the set, and one that is set aside
    is reported like any other. "places" says where each of them stands, in the order of "on_grid": "index",
    "row" and "col" (counted from 0), "direction" and "length". A word that stands twice is given once, the
    first in slot order.

    One JSON object is printed: {"success": true, "on_grid", "places"} with exit 0, or {"success": false, "code",
    "error"} with exit 1, the code being INVALID_GRID or INVALID_THEME.

    \b
    Example:
        crossword theme placed puzzle.json
    """
    try:
        document = read_document(grid_file)
        found = theme_entry_places(document, grid_of(document))
    except FillCheckError as e:
        click.echo(json.dumps({"success": False, "code": e.code, "error": str(e)}))
        sys.exit(1)

    click.echo(json.dumps({"success": True, "on_grid": [place["index"] for place in found], "places": found}))


@theme.command("list-file")
@click.argument("grid_file")
@click.option("--out", required=True, help="The word list file to write")
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format (accepted for API compatibility; output is always JSON)",
)
def theme_list_file(grid_file: str, out: str, json_output: bool):
    """
    Write the theme set's words as a word list file.

    The words are the grid forms of the entries that can go on the grid, in the set's order, each with the score
    100. An entry set aside, repeated, under three letters or longer than the grid is left out, and so is one the
    list reader refuses: over 21 letters, or with a letter outside A to Z. Only the grid file's "size" and "theme"
    are read. A file this command wrote is written over whole; any other file is left as it is.

    One JSON object is printed: {"success": true, "words"} with exit 0, or {"success": false, "code", "error"}
    with exit 1, the code being INVALID_GRID, INVALID_THEME, NOT_A_THEME_LIST or CANNOT_WRITE.

    \b
    Example:
        crossword theme list-file puzzle.json --out data/wordlists/custom/theme_thirty_rock.txt
    """
    try:
        document = read_document(grid_file)
        size = document.get("size")
        try:
            check_size(size)
        except GridFileError as e:
            raise FillCheckError("INVALID_GRID", str(e)) from None
        words = theme_list_words(document, size)
        write_theme_list(Path(out), theme_list_text(document.get("theme", {}).get("title"), words))
    except FillCheckError as e:
        click.echo(json.dumps({"success": False, "code": e.code, "error": str(e)}))
        sys.exit(1)

    click.echo(json.dumps({"success": True, "words": words}))


@theme.command("short-entries")
@click.argument("grid_file")
@click.option(
    "--squares",
    required=True,
    help='The black squares to look beside, as a JSON list of [row, col] pairs counted from 0, such as "[[0, 4]]".',
)
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format (accepted for API compatibility; output is always JSON)",
)
def theme_short_entries(grid_file: str, squares: str, json_output: bool):
    """
    List the empty entries of one or two squares beside given black squares. Changes no file.

    Placing a theme word may leave them, and validate then rejects the grid: they are there to be blacked out.
    A square of --squares that is not black in the grid, or not in it, is ignored.

    One JSON object is printed: {"success": true, "short_entries"} with exit 0, each entry as its [row, col]
    squares, or {"success": false, "code", "error"} with exit 1, the code being INVALID_GRID or INVALID_SQUARE.

    \b
    Example:
        crossword theme short-entries puzzle.json --squares "[[6, 3], [8, 11]]"
    """
    try:
        grid = grid_of(read_document(grid_file))
        found = short_entries_left(grid.to_dict()["grid"], read_squares(squares, "--squares"))
    except FillCheckError as e:
        click.echo(json.dumps({"success": False, "code": e.code, "error": str(e)}))
        sys.exit(1)

    click.echo(json.dumps({"success": True, "short_entries": found}))


# Up to this size the first list is applied on top of the saved index of the others, so that a change of it builds
# no index again (a word rejected goes into such a list). Some thousands of lines of WORD;N.
SHORT_LIST_BYTES = 64 * 1024


def _fill_check_index(wordlists: tuple, index_dir: Optional[str]) -> LetterBitsetIndex:
    """
    The index ``check-fill`` and ``rank-words`` read: the lists in the order given, read by
    ``_load_wordlist_words``, the reader ``resume`` uses, and put together by ``merge_lists``, so the same words
    count at the same scores; it never answers from a ``.pkl`` beside a list. The index also keeps
    which scores are a list's own. A list with no word is not refused here: every entry is then
    without one, and the check says so.

    The lists are read only when no current index of them is saved (``saved_index``,
    ``src.core.fill_index``); ``index_dir`` of ``None`` is that module's default folder. A first list of
    ``SHORT_LIST_BYTES`` at most, given before others, is read at every call: the saved index is that of the
    others, and ``with_first_list`` puts the first on top, which gives what a build of them all gives.

    Raises ``FillCheckError``: ``NO_WORDLIST`` for no list, ``INVALID_WORDLIST`` for a list that
    cannot be read or whose words use more letters than the index holds.
    """
    if not wordlists:
        raise FillCheckError("NO_WORDLIST", "No word list given: pass at least one with -w")

    def read(wordlist_file: str) -> dict:
        try:
            return dict(_load_wordlist_words([wordlist_file]))
        except OSError as e:
            raise FillCheckError("INVALID_WORDLIST", f"Cannot read {wordlist_file}: {e.strerror or e}") from None
        except UnicodeDecodeError:
            raise FillCheckError("INVALID_WORDLIST", f"{wordlist_file} is not UTF-8 text") from None

    first, saved_lists = None, wordlists
    head = wordlists[0]
    if len(wordlists) > 1 and os.path.isfile(head) and os.path.getsize(head) <= SHORT_LIST_BYTES:
        first, saved_lists = read(head), wordlists[1:]

    def build() -> LetterBitsetIndex:
        words = merge_lists([read(wordlist_file) for wordlist_file in saved_lists])
        own_scored = {word for word, score in words if score is not None}
        try:
            return LetterBitsetIndex.from_word_list(WordList(words), own_scored=own_scored)
        except ValueError as e:  # more than 64 distinct letters
            raise FillCheckError("INVALID_WORDLIST", str(e)) from None

    index = saved_index(saved_lists, build, Path(index_dir) if index_dir else None)
    return index if first is None else index.with_first_list(first)


@cli.command("check-fill")
@click.argument("grid_file")
@click.option(
    "--wordlists",
    "-w",
    multiple=True,
    help="Word list file whose words may fill the grid (repeat for more; they are read together).",
)
@click.option(
    "--index-dir",
    default=None,
    help="Folder for the saved index of the lists. Default: $CROSSWORD_INDEX_DIR, else /tmp/crossword_fill_index.",
)
@click.option(
    "--min-score",
    type=click.IntRange(min=0),
    default=0,
    show_default=True,
    help="Count only the words of this score or more; 0 is every word but those scored 0 or less. "
    "A word already in the grid counts whatever its score.",
)
@click.option(
    "--any-score-up-to",
    type=click.IntRange(min=0),
    default=0,
    show_default=True,
    help="Entries of N letters or fewer count every word, whatever --min-score says; 0 is none.",
)
@click.option(
    "--take-back",
    is_flag=True,
    default=False,
    help="Also name the placed words whose removal alone would free the grid (three at most, about two seconds).",
)
@click.option(
    "--written",
    default=None,
    help="Also name the square whose letter made the dead end, of those given as a JSON list of [row, col, letter before].",
)
@click.option(
    "--free-squares",
    "with_free_squares",
    is_flag=True,
    default=False,
    help="Also name the squares of the dead entry that, if black, would free the grid (three at most, about two seconds).",
)
@click.option(
    "--letters-at",
    default=None,
    help="Also give the letters this empty square can hold, as JSON [row, col]; none while there is a dead end.",
)
@click.option(
    "--corners",
    is_flag=True,
    default=False,
    help="Also search each corner for a fill of its own (two seconds a corner at most).",
)
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format (accepted for API compatibility; output is always JSON)",
)
def check_fill_command(
    grid_file: str,
    wordlists: tuple,
    min_score: int,
    any_score_up_to: int,
    index_dir: Optional[str],
    take_back: bool,
    written: Optional[str],
    with_free_squares: bool,
    letters_at: Optional[str],
    corners: bool,
    json_output: bool,
):
    """
    Check whether the grid, as it stands, can still be filled from the word lists. Changes no grid
    and no list.

    The first check of a set of lists saves their prepared index in the index folder, and later
    checks read it; it is built again when a list's size or date changes. A folder that cannot be
    written costs time, never the answer.

    Milestone 2 core plan (docs/superpowers/plans/2026-12-17-milestone-2-core.md). The check proves
    that no fill exists; it never proves that one does. "refuted": true comes with "entry", the first
    entry the proof leaves without a word; "refuted": false means no dead end was found, not that the
    grid can be filled. Every letter in the grid counts. --min-score counts only the words of the lists of
    that score or more; with 0, the default, every word counts. --any-score-up-to N makes an entry of N letters or
    fewer count every word whatever the minimum. A finished entry is not judged, in the lists or not, whatever
    its score. The counts and every option below are at the same score.

    --take-back adds "take_back" and "take_back_timed_out" to the answer. "take_back" lists the
    placed words (finished entries) whose removal alone would leave no dead end, nearest the dead
    entry first, three at most, and is empty when nothing is refuted. Taking a word back clears the
    cells no other finished entry holds. "take_back_timed_out": true means the search stopped after
    about two seconds with words still untried.

    --written takes the squares written since the grid last had no dead end, as a JSON list in the order of
    their last write: [row, col, before], counted from 0, "before" being the letter the square held then, or "".
    It adds "went_dead_at", the square ("row", "col") whose letter made the dead end, and "went_dead_timed_out".
    The squares are put back one at a time from the last, and the one that first leaves no dead end is named; an
    entry finished in the grid is not judged on the way. "went_dead_at" is null when nothing is refuted, when the
    dead end was there before those letters, and when the walk stopped after about two seconds, which
    "went_dead_timed_out": true says.

    --free-squares adds "free_squares" and "free_squares_timed_out". "free_squares" lists the squares ("row", "col")
    of "entry" that would leave no dead end if each were black with its mirror square: three at most, those nearest
    the middle of the entry first tried. A square is not tried when it or its mirror holds a letter, or when it
    would leave an entry of one or two squares or cut the grid in two. The list is empty when no square of that
    entry frees the grid, which says nothing about the other entries or about two black squares.
    "free_squares_timed_out": true means the search stopped after about two seconds with squares still untried.

    --letters-at takes an empty square as JSON [row, col], counted from 0. It adds "letters", a string of the letters
    that square can hold, and "letters_timed_out". Each letter that a word still possible for its entries has there is
    tried, and left out when it would make a dead end. "letters" is "" when no letter fits, and null when the grid is
    refuted or the square is in no entry. "letters_timed_out": true means the search stopped after about four seconds,
    so letters can be missing.

    --corners adds "corners", which is null when the grid is refuted, and while its black squares are not in: an
    open entry runs from edge to edge, and they are below the usual maximum of the size. Otherwise it has four
    objects, top left, top right, bottom left and bottom right, each with "corner" (its name), "row" and "col" (its
    first square, counted from 0), "size" (its rows and columns: half the grid's, seven at most) and "state".
    "no_fill": every word was tried, and the open entries through its empty squares have no fill that leaves every
    entry crossing them a word, so the grid cannot be filled, although the check above found no dead end. "fill":
    they have one, which can still clash with the rest of the grid. "full": no open entry runs through them.
    "not_settled": two seconds passed, which proves nothing.

    "counts" has, for each open entry, where it starts ("row", "col"), its "direction" and "count":
    the words still possible for it once every crossing is taken into account. A word already in the
    grid is not counted, and a finished entry has no count. "tightest" is the entry of "counts" with
    the fewest words left, the first in reading order among equals, or null. A grid with a dead end
    has no counts. A count is not a promise: an entry with words left can still have none that leads
    to a full grid.

    With or without --json-output the same single JSON object is printed: {"success": true,
    "refuted", "entry", "counts", "tightest"} with exit 0, or {"success": false, "code", "error"} with exit 1, the code
    being INVALID_GRID, INVALID_SQUARE, INVALID_WORDLIST or NO_WORDLIST.

    \b
    Example:
        crossword check-fill puzzle.json -w data/wordlists/comprehensive.txt
        crossword check-fill puzzle.json -w data/wordlists/comprehensive.txt --written '[[0, 4, ""], [0, 5, "Q"]]'
    """
    try:
        grid = read_fill_check_grid(grid_file)
        squares = None if written is None else read_written(written, grid)
        square = None if letters_at is None else read_empty_square(letters_at, grid)
        index = _fill_check_index(wordlists, index_dir)
        floor = score_floor(min_score, any_score_up_to)
        answer = check_grid_fill(
            grid,
            index,
            with_take_back=take_back,
            min_score=floor,
            written=squares,
            with_free_squares=with_free_squares,
            letters_at=square,
        )
        if corners:
            searched = not answer["refuted"] and grid_pattern_in(grid)
            answer["corners"] = corner_states(grid, index, min_score=floor) if searched else None
    except FillCheckError as e:
        click.echo(json.dumps({"success": False, "code": e.code, "error": str(e)}))
        sys.exit(1)

    click.echo(json.dumps(answer))


@cli.command("grid-report")
@click.argument("grid_file")
@click.option(
    "--wordlists",
    "-w",
    multiple=True,
    help="Word list file whose words may fill the grid (repeat for more; they are read together).",
)
@click.option(
    "--add",
    "squares",
    default=None,
    help='Black squares to try first, as a JSON list of [row, col] pairs counted from 0, such as "[[0, 4]]".',
)
@click.option(
    "--remove",
    "opened",
    default=None,
    help="Black squares to open first, before those of --add go in, as a JSON list like that of --add.",
)
@click.option(
    "--swap",
    default=None,
    help="Two theme words to change places first, as a JSON list of two [row, col, direction], a square of each counted "
    'from 0, such as \'[[0, 0, "across"], [4, 0, "across"]]\'.',
)
@click.option(
    "--state",
    "compact",
    is_flag=True,
    default=False,
    help="Print only the compact state of the grid, not every entry.",
)
@click.option(
    "--min-score",
    type=click.IntRange(min=0),
    default=0,
    show_default=True,
    help="Count only the words of this score or more; 0 is every word but those scored 0 or less. "
    "A word already in the grid counts whatever its score.",
)
@click.option(
    "--any-score-up-to",
    type=click.IntRange(min=0),
    default=0,
    show_default=True,
    help="Entries of N letters or fewer count every word, whatever --min-score says; 0 is none.",
)
@click.option(
    "--index-dir",
    default=None,
    help="Folder for the saved index of the lists, the one check-fill uses.",
)
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format (accepted for API compatibility; output is always JSON)",
)
def grid_report_command(
    grid_file: str,
    wordlists: tuple,
    squares: Optional[str],
    opened: Optional[str],
    swap: Optional[str],
    compact: bool,
    min_score: int,
    any_score_up_to: int,
    index_dir: Optional[str],
    json_output: bool,
):
    """
    Describe the grid as it stands, entry by entry, and what black squares, or a swap of two theme words, would
    make of it. Changes no grid and no list.

    "entries" has every entry of three letters or more: its "number", "direction", "row" and "col" counted
    from 0, "length" and "pattern". An open entry adds "fits", the words its letters allow, and "left", the
    words still possible once every crossing is taken into account (null when the grid is a dead end). A
    finished entry adds "in_lists" and "theme": whether the word is in the lists, and whether its letters are
    those of an entry of the file's theme set, one that is set aside not counting. "fits", "left" and the dead
    end count the words of --min-score or more (every word in play at 0, the default), except in an entry of
    --any-score-up-to letters or fewer, where every word counts; "in_lists" is at any score.

    "rows" is the grid, a string per row. "counts", "usual_limits" and "over_limits" are the words, black
    squares and three-letter words against the usual maximums of the size; "symmetric" and "connected" are
    what validate checks, and "short" the entries under three letters. "refuted", "dead_entry" and "tightest"
    are check-fill's answer: "refuted": false means no dead end was found, not that the grid can be filled.

    --add blacks out squares before the report, each with its mirror square, in the report alone. A square is
    refused, and its mirror with it, when either holds a letter.

    --remove opens black squares, each with its mirror square, before those of --add go in: the two together
    try a move. An opened square is empty. A square is refused, and its mirror with it, when either ends a
    finished entry whose letters are those of an entry of the file's theme set, or when --add names the pair too.

    With either option "removed" lists the squares that were opened, "added" those that turned black, and
    "refused" the others with "why".

    --swap writes two theme words into each other's squares before the report, by the rules of the app's own swap. Both
    must be complete, of one length, and marked: every square of them in the file's "locked" list. It is refused while an
    entry that would get another letter holds a letter that is not locked, or is itself a marked, complete word. "swap" has
    "done"; "why", the reason of a refusal, or null; "words", the two as they stood, null for one that is no entry of three
    letters or more; and "blocked", the entries in the way. A refused swap leaves the report that of the grid as it
    stands. It does not go together with --add or --remove.

    --state prints the compact state of the grid, small enough to send with every message, in place of
    "entries". It keeps "size", "rows", "counts", "usual_limits", "over_limits", "symmetric", "connected",
    "short", "refuted" and "dead_entry" as above. "limits" is the maximums of "usual_limits" as numbers, under
    the keys of "counts", null where the size has none. Its "tightest" is a list, not an entry: the three open
    entries with the fewest words left, fewest first, each with "number", "direction", "row", "col", "length"
    and "left"; it is empty when the grid is a dead end. "theme" has "on_grid", each finished entry whose letters are
    those of an entry of the theme set (not one set aside), with its "text" as the set holds it and "locked",
    true when every square of it is in the file's "locked" list; "off_grid", the other entries of the set,
    and "aside", those set aside whether or not they are on the grid, both with "text" and "length". "off_list"
    is the finished entries that are in no list and are not a theme entry. "pattern_in" is true when no open entry
    runs from edge to edge, or the black squares are at the usual maximum or above it. "next" is the next step of the
    construction, with "step", its name, and "text", the line to show for it. "steps" places it among the steps of
    the construction: "current", with "step", "title" and "progress"; "following", with "step" and "title", null
    after the last; and "pool", the theme words that need not go in, with "on_grid" and "total", null when there is
    none (docs/superpowers/plans/2026-12-26-procedure-visible.md). With --add or --remove it is the
    state of the grid after the try, with "removed", "added" and "refused" as above; with --swap it has "swap" too.
    A "locked" list the grid cannot hold, one of the wrong shape or naming a square outside it, is refused as
    INVALID_GRID, with --state and with --swap; a lock on a square that holds no letter, empty or black, is ignored.

    One JSON object is printed, with exit 0, or {"success": false, "code", "error"} with exit 1, the code
    being INVALID_GRID, INVALID_THEME, INVALID_SQUARE, INVALID_SWAP, INVALID_WORDLIST or NO_WORDLIST.

    \b
    Example:
        crossword grid-report puzzle.json -w data/wordlists/comprehensive.txt --add "[[0, 4], [0, 10]]"
        crossword grid-report puzzle.json -w data/wordlists/comprehensive.txt --remove "[[3, 7]]" --add "[[3, 8]]"
        crossword grid-report puzzle.json -w data/wordlists/comprehensive.txt --swap '[[0, 0, "across"], [4, 0, "across"]]'
        crossword grid-report puzzle.json -w data/wordlists/comprehensive.txt --state
    """
    try:
        document = read_document(grid_file)
        grid = grid_of(document)
        theme = theme_forms(document)
        if swap is not None:
            if squares is not None or opened is not None:
                raise FillCheckError("INVALID_SWAP", "--swap does not go together with --add or --remove")
            tried = {"swap": swap_words(grid, locked_cells(document), read_swap(swap))}
        elif squares is None and opened is None:
            tried = {}
        else:
            add = [] if squares is None else read_squares(squares)
            remove = [] if opened is None else read_squares(opened, "--remove")
            tried = change_squares(grid, add, remove, theme)
        floor = score_floor(min_score, any_score_up_to)
        found = report_on_grid(grid, _fill_check_index(wordlists, index_dir), theme, floor)
        answer = {**(state_of_grid(found, document) if compact else found), **tried}
    except FillCheckError as e:
        click.echo(json.dumps({"success": False, "code": e.code, "error": str(e)}))
        sys.exit(1)

    click.echo(json.dumps(answer))


@cli.command("rank-words")
@click.argument("grid_file")
@click.option(
    "--wordlists",
    "-w",
    multiple=True,
    help="Word list file whose words may fill the grid (repeat for more; they are read together).",
)
@click.option("--row", type=int, required=True, help="Row of any cell of the entry, counted from 0.")
@click.option("--col", type=int, required=True, help="Column of that cell, counted from 0.")
@click.option("--direction", type=click.Choice(["across", "down"]), required=True, help="Which way the entry runs.")
@click.option("--limit", type=click.IntRange(min=1), default=PAGE, show_default=True, help="Words per page.")
@click.option(
    "--offset",
    type=click.IntRange(min=0),
    default=0,
    help='Where in the ranked order the page starts: 0, or the "next" of the page before.',
)
@click.option(
    "--drop-blocking",
    is_flag=True,
    default=False,
    help="Try each word in the grid and leave out those no fill could follow (up to four seconds a page).",
)
@click.option(
    "--min-score",
    type=click.IntRange(min=0),
    default=0,
    show_default=True,
    help="Count only the words of this score or more; 0 is every word but those scored 0 or less. "
    "A word already in the grid counts whatever its score.",
)
@click.option(
    "--any-score-up-to",
    type=click.IntRange(min=0),
    default=0,
    show_default=True,
    help="Entries of N letters or fewer count every word, whatever --min-score says; 0 is none.",
)
@click.option(
    "--index-dir",
    default=None,
    help="Folder for the saved index of the lists, the one check-fill uses.",
)
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format (accepted for API compatibility; output is always JSON)",
)
def rank_words_command(
    grid_file: str,
    wordlists: tuple,
    row: int,
    col: int,
    direction: str,
    limit: int,
    offset: int,
    drop_blocking: bool,
    min_score: int,
    any_score_up_to: int,
    index_dir: Optional[str],
    json_output: bool,
):
    """
    List the words that fit one entry of the grid, best first. Changes no grid and no list.

    Milestone 3 core plan (docs/superpowers/plans/2026-12-17-milestone-3-core.md). The order is the
    word's score in steps of ten, then "room": the fewest words any crossing entry would still have with
    the word in place (null when every crossing entry is finished). Only the words of --min-score or more are
    listed and counted (every word in play at 0, the default; every word too in an entry of --any-score-up-to letters
    or fewer), and a word already in the grid is not listed.

    --drop-blocking tries the words in the ranked order and leaves out those that would make the grid
    impossible to fill. Only words that were tried are listed: when the time runs out, those kept so far
    (Decision 7 (milestone-3 design)). It adds "left_out" (how many were left out), "timed_out" (true when
    the time ran out) and "not_tried" (the words from "next" on, 0 when "next" is null); asking again with
    --offset at "next" goes on from there. A word that stays is one no dead end was found for, not one that
    is sure to work.

    The words of the document's theme set come first, marked "theme": true, when the word written in
    leaves no dead end and every crossing entry a word; "room" is then that trial's figure, and "score"
    is null for a word no list holds. A set word is put first whatever its own score; with --min-score its
    trial counts the words of that score or more. Those not tried within about two seconds are not put first, and
    "theme_timed_out": true is added. A set "theme report" refuses is left out, and "theme_refused" gives
    its message.

    A grid that is already a dead end gets no words: "refuted" is true and "dead_entry" is the entry to
    free first. A finished entry gets none either.

    One JSON object is printed: {"success": true, "entry", "refuted", "dead_entry", "total", "words",
    "next"} with exit 0, or {"success": false, "code", "error"} with exit 1, the code being INVALID_GRID,
    INVALID_ENTRY, INVALID_WORDLIST or NO_WORDLIST.

    \b
    Example:
        crossword rank-words puzzle.json -w data/wordlists/comprehensive.txt --row 0 --col 0 --direction across
    """
    try:
        document = read_document(grid_file)
        grid = grid_of(document)
        theme_words, theme_refused = _theme_words(document, grid.size)
        index = _fill_check_index(wordlists, index_dir)
        answer = ranked(
            grid,
            index,
            row,
            col,
            direction,
            limit=limit,
            offset=offset,
            drop_blocking=drop_blocking,
            theme_words=theme_words,
            min_score=score_floor(min_score, any_score_up_to),
        )
    except FillCheckError as e:
        click.echo(json.dumps({"success": False, "code": e.code, "error": str(e)}))
        sys.exit(1)

    if theme_refused is not None:
        answer["theme_refused"] = theme_refused
    click.echo(json.dumps(answer))


def _area_solver(wordlists: tuple, algorithm: str, timeout: int, min_score: int, beam_width: int, written: set):
    """
    The fill ``area_fills`` runs for each starting word: a whole-grid ``fill`` by the engine ``algorithm``
    names, answering with the complete grid or ``None``. ``written`` is the words the grid already has whole.

    The lists are read and their pattern matcher built at the first call and kept for the later ones:
    that reading is most of a ``fill`` run's time with a large list, and a grid that gets no starting
    word never pays for it. ``fill``'s pre-flight is not run: the starting words come from
    ``rank-words --drop-blocking``, whose proof is the stronger check (a word there was no time to try has
    its own fill as its check).
    """
    from .core.progress import ProgressReporter
    from .fill.trie_pattern_matcher import TriePatternMatcher

    loaded: list = []

    def fill(grid: Grid) -> Optional[Grid]:
        if not loaded:
            word_list = WordList(_load_wordlist_words(wordlists))
            use_trie = algorithm in ["trie", "beam", "repair", "hybrid"]  # as in fill
            matcher = TriePatternMatcher(word_list) if use_trie else PatternMatcher(word_list)
            loaded.append((word_list, matcher, _validation_words(word_list) | _never_written(word_list, written)))
        word_list, matcher, valid_words = loaded[0]
        engine = _new_autofill(
            algorithm,
            grid,
            word_list,
            matcher,
            timeout=timeout,
            min_score=min_score,
            beam_width=beam_width,
            progress=ProgressReporter(enabled=False),
            all_valid_words=valid_words,
        )
        result = engine.fill(timeout=timeout) if algorithm in ("beam", "repair", "hybrid") else engine.fill()
        return result.grid if result is not None and result.success else None

    return fill


# The shortest time limit each engine accepts for one fill (IterativeRepair.fill, HybridAutofill.fill).
AREA_FILL_SECONDS = 10
HYBRID_FILL_SECONDS = 30


@cli.command("fill-area")
@click.argument("grid_file")
@click.option(
    "--wordlists",
    "-w",
    multiple=True,
    help="Word list file whose words may fill the grid (repeat for more; they are read together).",
)
@click.option(
    "--cells",
    required=True,
    help='The area: a JSON list of [row, col] pairs, counted from 0, such as "[[10, 0], [10, 1]]". Its empty '
    "cells are filled.",
)
@click.option("--count", type=click.IntRange(min=1), default=ALTERNATIVES, show_default=True, help="Alternatives to look for.")
@click.option(
    "--tries",
    type=click.IntRange(min=1),
    default=TRIES,
    show_default=True,
    help="Most starting words a fill is run from.",
)
@click.option(
    "--timeout",
    "-t",
    type=click.IntRange(min=AREA_FILL_SECONDS),
    default=15,
    show_default=True,
    help=f"Most seconds for one fill. The hybrid algorithm gets {HYBRID_FILL_SECONDS} at least, whatever is given.",
)
@click.option("--min-score", type=int, default=30, show_default=True, help="Minimum word quality score (1-100), as in fill.")
@click.option(
    "--algorithm",
    "-a",
    type=click.Choice(FILL_ALGORITHMS),
    default="repair",
    show_default=True,
    help="Fill algorithm, as in fill.",
)
@click.option("--beam-width", type=int, default=5, show_default=True, help="Beam width for beam search, as in fill.")
@click.option(
    "--index-dir",
    default=None,
    help="Folder for the saved index of the lists, the one check-fill uses.",
)
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Also report each alternative on stderr as it is found, as a JSON progress event.",
)
def fill_area_command(
    grid_file: str,
    wordlists: tuple,
    cells: str,
    count: int,
    tries: int,
    timeout: int,
    min_score: int,
    algorithm: str,
    beam_width: int,
    index_dir: Optional[str],
    json_output: bool,
):
    """
    Fill one area of the grid a few ways, to choose from. Changes no grid and no list.

    Item B of the plan page (docs/superpowers/plans/2026-12-18-counts-area-fill-placement.md). The area is the
    empty cells among --cells. Its entry with the most of those cells starts each
    alternative: the entry's best-ranked words are placed one at a time, each followed by a fill of the
    whole grid in which every letter already there is held, and only the area's letters are kept. A word
    whose fill fails is passed over. So an alternative comes from a complete fill that exists, two
    alternatives differ in that entry, and nothing outside the area is proposed. An entry that leaves the
    area gets letters only inside it.

    Every letter in the grid file is held, whatever its "locked" key says. The lists are read once for all
    the fills.

    One JSON object is printed: {"success": true, "refuted", "entry", "cells", "alternatives", "tried"} with
    exit 0, or {"success": false, "code", "error"} with exit 1, the code being INVALID_GRID, INVALID_AREA,
    INVALID_WORDLIST or NO_WORDLIST. "cells" is the area and "entry" the entry the starting words are for
    (null when the area lies in no entry of three letters or more). Each of "alternatives" has "word" (the
    starting word), "letters" (row, col and letter for each cell of the area) and "seconds", the time
    since the command started when it was found. "tried" counts the fills run. "refuted": true means the
    grid is already a dead end, which leaves no word to start from.

    With --json-output each alternative is also written to stderr as soon as it is found, before the next
    fill is run, as one line: {"type": "progress", "status": "running", "progress", "message",
    "data": {"alternative": ...}}, the alternative being the object "alternatives" will hold. The object
    on stdout is the same with or without it.

    \b
    Example:
        crossword fill-area puzzle.json -w data/wordlists/comprehensive.txt --cells "[[12, 0], [12, 1], [12, 2]]"
    """
    started = time.perf_counter()
    if algorithm == "hybrid":
        timeout = max(timeout, HYBRID_FILL_SECONDS)
    from .core.progress import ProgressReporter

    progress = ProgressReporter(enabled=json_output)
    reported = []

    def report(found: dict) -> None:
        reported.append(found["word"])
        # Under 100 and never 0: the stream that carries these ends at 100 and keeps the figure from going down.
        share = max(1, 100 * len(reported) // (count + 1))
        progress.update(share, f"Alternative {len(reported)} found", data={"alternative": found})

    try:
        grid = read_fill_check_grid(grid_file)
        area = read_cells(cells)
        index = _fill_check_index(wordlists, index_dir)
        solver = _area_solver(wordlists, algorithm, timeout, min_score, beam_width, grid.get_filled_words())
        answer = area_fills(
            grid, index, area, solver, count=count, tries=tries, min_score=min_score, started=started, on_found=report
        )
    except FillCheckError as e:
        click.echo(json.dumps({"success": False, "code": e.code, "error": str(e)}))
        sys.exit(1)

    click.echo(json.dumps(answer))


def _theme_words(document: dict, size: int) -> tuple:
    """
    The words of the document's theme set that can go on the grid, and ``None``; for a set ``theme report``
    refuses, no word and the refusal's message.
    """
    if "theme" not in document:
        return [], None
    try:
        return [entry["normalized"] for entry in listed_theme_entries(document, size)], None
    except FillCheckError as e:
        return [], str(e)


@cli.command("search-area")
@click.argument("grid_file")
@click.option(
    "--wordlists",
    "-w",
    multiple=True,
    help="Word list file whose words may fill the area (repeat for more; they are read together).",
)
@click.option(
    "--cells",
    required=True,
    help='The area: a JSON list of [row, col] pairs, counted from 0, such as "[[10, 0], [10, 1]]". The entries '
    "through its empty cells are filled.",
)
@click.option(
    "--keep",
    default=None,
    help='Words to hold in every fill, as a JSON list of [row, col, direction, word], such as "[[8, 8, \\"across\\", '
    '\\"SKEWERS\\"]]". The place is where the entry starts, counted from 0.',
)
@click.option("--without", default=None, help='Words to leave out, as a JSON list, such as "[\\"ARONI\\", \\"SELES\\"]".')
@click.option(
    "--differ-in",
    default=None,
    help="The entry the fills differ in, as a JSON list of the row and column it starts at, counted from 0, and its "
    'direction, such as "[5, 0, \\"across\\"]". Without it, the longest entry.',
)
@click.option("--count", type=click.IntRange(min=1), default=ALTERNATIVES, show_default=True, help="Most fills to look for.")
@click.option(
    "--seconds",
    type=click.IntRange(min=0),
    default=int(SEARCH_SECONDS),
    show_default=True,
    help="Most seconds to search, once the lists are read.",
)
@click.option(
    "--min-score",
    type=click.IntRange(min=0),
    default=0,
    show_default=True,
    help="Use only the words of this score or more; 0 is every word but those scored 0 or less. "
    "A word already in the grid counts whatever its score.",
)
@click.option(
    "--any-score-up-to",
    type=click.IntRange(min=0),
    default=0,
    show_default=True,
    help="Entries of N letters or fewer take every word, whatever --min-score says; 0 is none.",
)
@click.option(
    "--ways-out",
    is_flag=True,
    default=False,
    help="When every word was tried and no fill exists, go on and try what would free the area.",
)
@click.option(
    "--way-seconds",
    type=click.IntRange(min=0),
    default=int(WAY_SECONDS),
    show_default=True,
    help="With --ways-out, most seconds for each of its parts.",
)
@click.option(
    "--trial-seconds",
    type=click.IntRange(min=0),
    default=int(TRIAL_SECONDS),
    show_default=True,
    help="With --ways-out, most seconds to search the area again after one change.",
)
@click.option(
    "--index-dir",
    default=None,
    help="Folder for the saved index of the lists, the one check-fill uses.",
)
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format (accepted for API compatibility; output is always JSON)",
)
def search_area_command(
    grid_file: str,
    wordlists: tuple,
    cells: str,
    keep: Optional[str],
    without: Optional[str],
    differ_in: Optional[str],
    count: int,
    seconds: int,
    min_score: int,
    any_score_up_to: int,
    ways_out: bool,
    way_seconds: int,
    trial_seconds: int,
    index_dir: Optional[str],
    json_output: bool,
):
    """
    Search for whole fills of the entries through one area of the grid. Changes no grid and no list.

    Every open entry through an empty cell of --cells gets a word, to its end, so letters can land outside the
    area. Every entry the letters finish is a word of the lists of --min-score or more (any word in an entry of
    --any-score-up-to letters or fewer), no word comes twice, and each fill has been through check-fill at the
    same minimum: one with a dead end is left out and counted in "dropped". It is not fill-area, which runs a
    fill of the whole grid for each alternative.

    "fills" has --count fills at most, each with "words" (number, row, col, direction, word and score of every
    entry its letters finish) and "letters" (row, col and letter of every cell to write). They have different
    words in "differ_in", the entry of --differ-in or else the longest the search had to fill, as long as it has
    another; then they differ elsewhere.

    "differ_in_words" are the words that entry has over the fills, best score first: "word", "score" and "fill", the
    place in "fills", counted from 0, of the first fill that holds it. "differ_in_complete" is true when every word the
    entry could take was tried, so that these are all of them, even if the search was cut later. "shared_letters" then
    has [row, col, letter] for each empty square of the entry where all these words have the same letter.

    "ended" says why the search is over. "found": --count fills were found. "exhausted": every word was tried,
    so "fills" holds every fill there is at this minimum, and with none the grid cannot be filled.
    "timed_out": --seconds passed, which proves nothing. "no_word": nothing was searched, because the entries
    in "no_word" have no word to begin with. "dead_end": nothing was searched, because check-fill finds the
    grid a dead end as it stands, at "dead_entry". "kept_dead_end": the same, but only with the words of
    --keep in the grid.

    "entries" are the entries through the area, "cells" its empty cells, "tightest" the entry of the area with
    the fewest words before the search and "tried" the number of words written in.

    --keep holds a word as if it were in the grid, whatever its score and in a list or not. --without leaves
    words out of every entry a fill finishes. What "exhausted" proves is then with those words held or left out.

    --ways-out adds "ways_out". When every word was tried and "fills" is empty, the command makes one change at a
    time and searches the area again for one fill, with the same --keep and --without; after any other end nothing
    is tried and "ways_out" is null. Its parts, in the order tried: "take_back", a finished word that crosses the
    entries of the area ("entry", and "cleared", the squares that empties: not those of another finished entry);
    "black_squares", a square of the area black with its mirror ("squares"), when neither holds a letter;
    "minimum", the highest lower "min_score", five at a time and 0 last, and the lowest "any_score_up_to", 3 or 4;
    "take_back_theme", a word of the document's theme set, null when one of the first two found a way.

    Each part has "found", every change that led to a fill, with that "fill"; "tried", how many were searched; and
    "timed_out", true when --trial-seconds cut a search or --way-seconds the part. A part with nothing found and
    "timed_out" false proves that none of the changes tried frees the area. That is not every change there is: words
    that do not cross the area and squares outside it are never tried, and with "tried" 0 nothing is proved.

    One JSON object is printed: {"success": true, "cells", "entries", "fills", "dropped", "ended", "no_word",
    "dead_entry", "differ_in", "differ_in_words", "differ_in_complete", "shared_letters", "tightest", "tried"} with
    exit 0, "ways_out" in it too with --ways-out, or {"success": false, "code", "error"} with exit 1, the code being
    INVALID_GRID, INVALID_AREA, INVALID_KEEP, INVALID_WITHOUT, INVALID_DIFFER_IN, INVALID_WORDLIST or NO_WORDLIST.

    \b
    Example:
        crossword search-area puzzle.json -w data/wordlists/comprehensive.txt --cells "[[12, 0], [12, 1]]" --min-score 30
    """
    try:
        document = read_document(grid_file)
        grid = grid_of(document)
        area = read_cells(cells)
        held = [] if keep is None else read_keep(keep)
        left_out = [] if without is None else read_without(without)
        differ_at = None if differ_in is None else read_differ_in(differ_in)
        index = _fill_check_index(wordlists, index_dir)
        answer = search_grid_area(
            grid,
            index,
            area,
            min_score=score_floor(min_score, any_score_up_to),
            count=count,
            seconds=seconds,
            keep=held,
            without=left_out,
            differ_in=differ_at,
        )
        if ways_out:
            answer["ways_out"] = None
            if answer["ended"] == "exhausted" and not answer["fills"]:
                answer["ways_out"] = ways_out_of_area(
                    grid,
                    index,
                    area,
                    min_score=min_score,
                    any_score_up_to=any_score_up_to,
                    keep=held,
                    without=left_out,
                    theme_words=_theme_words(document, grid.size)[0],
                    way_seconds=way_seconds,
                    trial_seconds=trial_seconds,
                )
    except FillCheckError as e:
        click.echo(json.dumps({"success": False, "code": e.code, "error": str(e)}))
        sys.exit(1)

    click.echo(json.dumps(answer))


@cli.command()
@click.argument("grid_file", type=click.Path(exists=True))
@click.option("--wordlists", "-w", multiple=True, help="Word list files (can specify multiple)")
@click.option("--word", default=None, help="Word to analyze placement for")
@click.option(
    "--slot",
    default=None,
    help="Target slot as 'row,col,direction,length' (requires --word)",
)
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format",
)
def analyze(
    grid_file: str,
    wordlists: tuple,
    word: Optional[str],
    slot: Optional[str],
    json_output: bool,
):
    """
    Analyze grid constraints and placement impact.

    Without --word: shows per-cell constraint data (how many words fit each slot).
    With --word and --slot: shows how placing a word affects crossing slots.

    Examples:
        crossword analyze puzzle.json -w data/wordlists/comprehensive.txt --json-output
        crossword analyze puzzle.json -w data/wordlists/comprehensive.txt --word OCEAN --slot "0,0,across,5" --json-output
    """
    from .core.constraint_analyzer import analyze_constraints, analyze_placement_impact
    from .fill.trie_pattern_matcher import TriePatternMatcher

    # Validate --slot requires --word
    if slot and not word:
        click.echo("Error: --slot requires --word", err=True)
        sys.exit(1)

    # Load grid (Grid has from_dict, not from_file)
    try:
        with open(grid_file) as f:
            grid_data = json.load(f)
        grid = Grid.from_dict(grid_data, strict_size=False)
    except Exception as e:
        if json_output:
            click.echo(json.dumps({"success": False, "error": str(e)}))
        else:
            click.echo(f"Error loading grid: {e}", err=True)
        sys.exit(1)

    # Load wordlists; one that cannot be read is warned about and left out
    if not wordlists:
        click.echo("Error: at least one wordlist is required (-w)", err=True)
        sys.exit(1)

    lists = []
    for wl_path in wordlists:
        try:
            lists.append(WordList.read_file(wl_path))
        except Exception as e:
            click.echo(f"Warning: Could not load {wl_path}: {e}", err=True)

    word_list = WordList(merge_lists(lists))
    if len(word_list) == 0:
        click.echo("Error: no words loaded from wordlists", err=True)
        sys.exit(1)

    # Build pattern matcher
    pattern_matcher = TriePatternMatcher(word_list)

    if word and slot:
        # Placement impact analysis. Every client error exits 1 with the JSON
        # error under --json-output, as a bad grid does above: a bad slot or
        # word used to end in a traceback, which the web app showed as a 500
        # (audit S4, ledger S1-P1).
        def _impact_error(message):
            if json_output:
                click.echo(json.dumps({"success": False, "error": message}))
            else:
                click.echo(f"Error: {message}", err=True)
            sys.exit(1)

        try:
            parts = slot.split(",")
            if len(parts) != 4:
                raise ValueError("Expected 'row,col,direction,length'")
            slot_dict = {
                "row": int(parts[0]),
                "col": int(parts[1]),
                "direction": parts[2].strip(),
                "length": int(parts[3]),
            }
        except (ValueError, IndexError) as e:
            _impact_error(f"Error parsing --slot: {e}. Expected format: row,col,direction,length")
        if len(word) != slot_dict["length"]:
            _impact_error(f"Word '{word}' has {len(word)} letters; the slot has {slot_dict['length']}")
        try:
            result = analyze_placement_impact(grid, word, slot_dict, word_list, pattern_matcher)
        except ValueError as e:
            _impact_error(str(e))
    else:
        # Grid-wide constraint analysis
        result = analyze_constraints(grid, word_list, pattern_matcher)

    result["success"] = True

    if json_output:
        click.echo(json.dumps(result))
    else:
        # Human-readable output
        if "constraints" in result:
            summary = result["summary"]
            click.echo(f"Grid analysis: {summary['total_cells']} cells")
            click.echo(f"  Critical cells (< 5 options): {summary['critical_cells']}")
            click.echo(f"  Average min options: {summary['average_min_options']}")
        elif "impacts" in result:
            click.echo(f"Placement impact for {word}:")
            for slot_key, impact in result["impacts"].items():
                click.echo(f"  {slot_key}: {impact['before']} → {impact['after']} ({impact['delta']:+d})")


@cli.command("build-cache")
@click.argument("wordlist", type=click.Path(exists=True))
@click.option(
    "--output",
    "-o",
    type=click.Path(),
    help="Output path for cache file (default: same as wordlist with .pkl extension)",
)
def build_cache(wordlist: str, output: Optional[str]):
    """
    Build a binary cache file of a wordlist.

    This pre-processes a wordlist file (validates, scores, indexes) and saves
    the result to a binary .pkl file. It prints the measured load time, the
    cache-write time, and how fast the cache reads back on your machine.

    No other command reads the cache: each reads the text, since a cache does not
    say whether a score is the file's own. WordList.from_file still reads it.

    Example:
        crossword build-cache data/wordlists/comprehensive.txt
    """
    import time

    wordlist_path = Path(wordlist)

    # Determine output path
    if output:
        cache_path = Path(output)
    else:
        cache_path = wordlist_path.with_suffix(".pkl")

    click.echo(f"Building cache for: {wordlist_path.name}")
    click.echo(f"Output: {cache_path}")
    click.echo()

    # Load wordlist (this will be slow)
    click.echo("Loading wordlist...")
    start_time = time.time()

    try:
        word_list = WordList.from_file(str(wordlist_path), use_cache=False)
        load_time = time.time() - start_time

        click.echo(f"✓ Loaded {len(word_list)} words in {load_time:.2f}s")

        # Save cache
        click.echo("Writing cache file...")
        cache_start = time.time()
        word_list.to_cache(str(cache_path))
        cache_time = time.time() - cache_start

        click.echo(f"✓ Cache written in {cache_time:.2f}s")

        # Verify cache works
        click.echo("Verifying cache...")
        verify_start = time.time()
        WordList.from_cache(str(cache_path))
        verify_time = time.time() - verify_start

        click.echo(f"✓ Cache loads in {verify_time:.2f}s ({load_time/verify_time:.1f}x faster!)")
        click.echo()
        click.echo(f"Cache file: {cache_path}")
        click.echo(f"Cache size: {cache_path.stat().st_size / 1024 / 1024:.1f} MB")

    except Exception as e:
        click.echo(f"✗ Error: {e}", err=True)
        sys.exit(1)


@cli.command()
@click.argument("task_id")
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format (for API compatibility)",
)
@click.option(
    "--pause-flag-dir",
    type=click.Path(),
    help="Directory to write the pause flag into (PauseController pause_dir). Must "
    "match the --pause-flag-dir the running fill used. Default: $CROSSWORD_PAUSE_FLAG_DIR, else /tmp.",
)
def pause(task_id: str, json_output: bool, pause_flag_dir: Optional[str]):
    """
    Pause a running autofill task.

    Sends a pause signal to the specified task. The task will save its
    current state and exit gracefully at the next checkpoint.

    Examples:
        crossword pause task_abc123
        crossword pause task_abc123 --json-output
        crossword pause task_abc123 --pause-flag-dir /srv/flags

    Note: `pause` takes no --state-dir. It only writes a pause flag; the
    running fill is what saves state, into its own --state-dir.
    """
    try:
        from .fill.pause_controller import PauseController

        controller = PauseController(task_id=task_id, pause_dir=Path(pause_flag_dir) if pause_flag_dir else None)

        # Only pause tasks that are actually running (a fill started with
        # --task-id registers a pid marker). Pausing a nonexistent task used
        # to report success and leave an orphaned flag file in /tmp.
        if not controller.is_task_running():
            controller.clear_pause()  # Remove any stale flag while we're here
            message = f"Task '{task_id}' is not running (start a fill with " f"--task-id {task_id} first)"
            if json_output:
                click.echo(json.dumps({"success": False, "task_id": task_id, "error": message}))
            else:
                click.echo(click.style(f"✗ {message}", fg="red"), err=True)
            sys.exit(1)

        controller.request_pause()

        if json_output:
            output = {
                "success": True,
                "task_id": task_id,
                "message": f"Pause requested for task {task_id}",
            }
            click.echo(json.dumps(output))
        else:
            click.echo(click.style(f"✓ Pause requested for task: {task_id}", fg="green"))
            click.echo("The task will save its state and exit at the next checkpoint.")

    except SystemExit:
        raise
    except Exception as e:
        if json_output:
            click.echo(json.dumps({"success": False, "error": str(e)}))
        else:
            click.echo(click.style(f"✗ Error: {e}", fg="red"), err=True)
        sys.exit(1)


@cli.command()
@click.argument("state_file")
@click.option(
    "--output",
    "-o",
    type=click.Path(),
    help="Output grid file (defaults to resumed_<task_id>.json — the state file is never overwritten)",
)
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format (for API compatibility)",
)
@click.option(
    "--algorithm",
    "-a",
    type=click.Choice(FILL_ALGORITHMS),
    default=None,
    help="Fill algorithm for resumption (defaults to the algorithm recorded in the saved state)",
)
@click.option("--timeout", "-t", type=int, default=300, help="Maximum seconds to spend filling")
@click.option("--min-score", type=int, default=30, help="Minimum word quality score (1-100)")
@click.option(
    "--wordlists",
    "-w",
    multiple=True,
    help="Word list files (defaults to the wordlists recorded in the saved state)",
)
@click.option(
    "--state-dir",
    type=click.Path(),
    help="Directory for saved solver state (StateManager storage_dir). Must match the "
    "--state-dir the paused fill used. Default: $CROSSWORD_STATE_DIR, else /tmp/crossword_states.",
)
@click.option(
    "--pause-flag-dir",
    type=click.Path(),
    help="Directory watched for the pause flag file (PauseController pause_dir). Must "
    "match the --pause-flag-dir the paused fill used. Default: $CROSSWORD_PAUSE_FLAG_DIR, else /tmp.",
)
def resume(
    state_file: str,
    output: Optional[str],
    json_output: bool,
    algorithm: Optional[str],
    timeout: int,
    min_score: int,
    wordlists: tuple,
    state_dir: Optional[str],
    pause_flag_dir: Optional[str],
):
    """
    Resume autofill from a saved state file or task id.

    STATE_FILE may be either the path to a saved .json.gz/.json state file, or
    a bare task id (as shown by `crossword list-states`), which is looked up
    in the state directory. An explicit existing file path always wins.

    Pass the same --state-dir and --pause-flag-dir the paused fill used. They
    default to $CROSSWORD_STATE_DIR and $CROSSWORD_PAUSE_FLAG_DIR, else
    /tmp/crossword_states and /tmp, which is
    also what `fill` defaults to, so a run that took no directory flags needs
    none here either.

    Wordlists and algorithm default to what the saved state recorded. Only a
    CSP state resumed with the trie or regex algorithm continues exactly where
    the paused fill left off; any other state (repair, beam, hybrid) starts a
    fresh fill from the saved grid, and the command says so.

    Examples:
        crossword resume mytask
        crossword resume /tmp/crossword_states/mytask.json.gz
        crossword resume mytask -o completed.json -t 600
        crossword resume mytask -a repair -w data/wordlists/comprehensive.txt
        crossword resume mytask --state-dir /srv/states --pause-flag-dir /srv/flags
    """
    try:
        _execute_resume(
            state_file=state_file,
            output=output,
            json_output=json_output,
            algorithm=algorithm,
            algorithm_explicit=algorithm is not None,
            timeout=timeout,
            min_score=min_score,
            wordlists=wordlists,
            state_dir=state_dir,
            pause_flag_dir=pause_flag_dir,
        )
    except SystemExit:
        raise
    except Exception as e:
        if json_output:
            click.echo(json.dumps({"success": False, "error": str(e)}))
        else:
            click.echo(click.style(f"✗ Error: {e}", fg="red"), err=True)
        sys.exit(1)


@cli.command("list-states")
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format (for API compatibility)",
)
@click.option(
    "--sort-by",
    type=click.Choice(["timestamp", "progress", "size"]),
    default="timestamp",
    help="Sort states by timestamp, progress, or grid size",
)
@click.option(
    "--max-age-days",
    type=int,
    help="Only show states newer than this many days",
)
@click.option(
    "--state-dir",
    type=click.Path(),
    help="Directory holding saved solver state (StateManager storage_dir). Must match "
    "the --state-dir the fill used. Default: $CROSSWORD_STATE_DIR, else /tmp/crossword_states.",
)
def list_states(json_output: bool, sort_by: str, max_age_days: Optional[int], state_dir: Optional[str]):
    """
    List all saved autofill states.

    Shows information about paused/saved autofill tasks that can be resumed.

    Examples:
        crossword list-states
        crossword list-states --sort-by progress
        crossword list-states --max-age-days 7
        crossword list-states --json-output
        crossword list-states --state-dir /srv/states

    Note: `list-states` takes no --pause-flag-dir. It reads the state store
    only and never consults a pause flag.
    """
    try:
        from .fill.state_manager import StateManager

        state_manager = StateManager(storage_dir=Path(state_dir) if state_dir else None)
        states = state_manager.list_states(max_age_days=max_age_days)

        # Sort states
        if sort_by == "timestamp":
            states.sort(key=lambda s: s.get("timestamp", ""), reverse=True)
        elif sort_by == "progress":
            states.sort(
                key=lambda s: s.get("slots_filled", 0) / max(s.get("total_slots", 1), 1),
                reverse=True,
            )
        elif sort_by == "size":
            states.sort(key=lambda s: s.get("grid_size", [0, 0])[0], reverse=True)

        if json_output:
            output = {"states": states, "count": len(states)}
            click.echo(json.dumps(output, indent=2))
        else:
            click.echo(f"\n{'='*60}")
            click.echo(f"Saved Autofill States ({len(states)} total)")
            click.echo(f"{'='*60}\n")

            if not states:
                click.echo("No saved states found.")
            else:
                for state in states:
                    task_id = state.get("task_id", "unknown")
                    timestamp = state.get("timestamp", "unknown")
                    grid_size = state.get("grid_size", [0, 0])
                    filled = state.get("slots_filled", 0)
                    total = state.get("total_slots", 0)
                    progress_pct = (filled / total * 100) if total > 0 else 0

                    click.echo(f"Task ID: {task_id}")
                    click.echo(f"  Timestamp: {timestamp}")
                    click.echo(f"  Grid size: {grid_size[0]}×{grid_size[1]}")
                    click.echo(f"  Progress: {filled}/{total} slots ({progress_pct:.1f}%)")
                    click.echo()

            click.echo(f"{'='*60}\n")

    except Exception as e:
        if json_output:
            click.echo(json.dumps({"success": False, "error": str(e)}))
        else:
            click.echo(click.style(f"✗ Error: {e}", fg="red"), err=True)
        sys.exit(1)


@cli.command("parse-wordlist")
@click.argument("wordlist_file", type=click.Path(exists=True, dir_okay=False))
@click.option("--json-output", is_flag=True, default=False, help="Machine-readable JSON output")
def parse_wordlist(wordlist_file: str, json_output: bool):
    """
    Parse a word list file and report accepted words and skipped lines.

    A line is accepted iff WordList.parse_line parses it and the folded,
    uppercased word (WordList.canonical_word) passes WordList._is_valid_word,
    which requires ASCII A-Z (novice-readiness spec 0.2.12 section 4, L11).
    Blank and '#' lines are ignored. Duplicates (after folding) keep the
    first occurrence. A missing file
    is a click usage error (exit 2), as for import-nyt.

    Examples:
        crossword parse-wordlist words.txt --json-output
    """
    validator = WordList()
    words = []
    skipped = []
    seen = set()

    with open(wordlist_file, "r", encoding="utf-8", errors="replace") as f:
        for lineno, raw in enumerate(f, start=1):
            line = raw.strip()
            if not line or line.startswith("#"):
                continue
            parsed = WordList.parse_line(line)
            if parsed is None:
                skipped.append({"line": lineno, "text": line, "reason": "malformed score"})
                continue
            word, score = parsed
            word = WordList.canonical_word(word)
            if not validator._is_valid_word(word):
                reason = "length outside 3-21" if not 3 <= len(word) <= 21 else "not letters only"
                skipped.append({"line": lineno, "text": line, "reason": reason})
                continue
            if word in seen:
                continue
            seen.add(word)
            words.append({"word": word, "score": score})

    result = {"words": words, "skipped": skipped}
    if json_output:
        click.echo(json.dumps(result, indent=2))
    else:
        click.echo(f"{len(words)} words, {len(skipped)} skipped")
        for s in skipped:
            click.echo(f"  line {s['line']}: {s['text']!r} ({s['reason']})")


@cli.command("list-scores")
@click.argument("wordlist_file")
def list_scores_command(wordlist_file: str):
    """
    Count the words of a list file and those with a score of their own there. Prints no word.

    The words are those WordList.read_entries takes, each once; of a word written twice the first
    line is the one counted.

    One JSON object is printed: {"success": true, "words", "scored"} with exit 0, or
    {"success": false, "code": "INVALID_WORDLIST", "error"} with exit 1 when the file cannot be read.

    \b
    Example:
        crossword list-scores data/wordlists/comprehensive.txt
    """
    try:
        entries = _read_wordlist_file(wordlist_file)
    except (OSError, UnicodeDecodeError) as e:
        reason = "is not UTF-8 text" if isinstance(e, UnicodeDecodeError) else f"cannot be read: {e.strerror or e}"
        click.echo(json.dumps({"success": False, "code": "INVALID_WORDLIST", "error": f"{wordlist_file} {reason}"}))
        sys.exit(1)

    scored = sum(1 for score in entries.values() if score is not None)
    click.echo(json.dumps({"success": True, "words": len(entries), "scored": scored}))


@cli.command("import-nyt")
@click.argument("nyt_file", type=click.Path(exists=True))
@click.option("--output", "-o", type=click.Path(), help="Output file for grid (.json)")
@click.option("--filled", is_flag=True, default=False, help="Output filled grid instead of empty")
@click.option("--verify/--no-verify", default=True, help="Run self-verification (default: on)")
@click.option("--json-output", is_flag=True, default=False, help="Machine-readable JSON output")
def import_nyt(nyt_file: str, output: Optional[str], filled: bool, verify: bool, json_output: bool):
    """
    Import an NYT crossword JSON file (doshea/nyt_crosswords format).

    Parses the NYT JSON to extract:
    - Empty grid with black square pattern
    - Word list with positions, directions, and clues
    - Self-verification by reconstructing the grid

    Examples:
        crossword import-nyt puzzle.json
        crossword import-nyt puzzle.json --json-output
        crossword import-nyt puzzle.json -o empty_grid.json
        crossword import-nyt puzzle.json --filled -o filled_grid.json
    """
    from .core.nyt_parser import NytParseError, parse_nyt_json

    try:
        result = parse_nyt_json(nyt_file, verify=verify)
    except NytParseError as e:
        if json_output:
            click.echo(json.dumps({"success": False, "error": str(e)}))
        else:
            click.echo(click.style(f"Error: {e}", fg="red"), err=True)
        sys.exit(1)

    # Non-standard sizes (e.g. 5x5 minis) import fine, but downstream commands
    # (number/validate/show/export/fill) need --allow-nonstandard to open them.
    nonstandard_size = result.size not in (11, 15, 21)

    # #69: a failed self-verification is a failed import -- top-level
    # success false, exit 1, and no output file. --no-verify skips the check.
    verification_failed = result.verification is not None and not result.verification.success

    if json_output:
        grid_obj = result.filled_grid if filled else result.empty_grid
        output_data = {
            "success": not verification_failed,
            "size": result.size,
            "nonstandard_size": nonstandard_size,
            "grid": grid_obj.to_dict()["grid"],
            "metadata": result.metadata,
            "words": [
                {
                    "number": w.number,
                    "direction": w.direction,
                    "answer": w.answer,
                    "clue": w.clue,
                    "row": w.row,
                    "col": w.col,
                    "length": w.length,
                }
                for w in result.words
            ],
        }

        if result.verification:
            v = result.verification
            output_data["verification"] = {
                "success": v.success,
                "conflicts": v.conflicts,
                "grid_match": v.grid_match,
                "words_placed": v.words_placed,
                "total_words": v.total_words,
                "mismatched_cells": [{"row": r, "col": c, "expected": e, "got": g} for r, c, e, g in v.mismatched_cells],
            }

        click.echo(json.dumps(output_data, indent=2))
    else:
        # Human-readable output
        m = result.metadata
        click.echo(f"\n{'='*60}")
        click.echo(f"NYT Crossword: {m.get('title', 'Unknown')}")
        click.echo(f"{'='*60}\n")

        click.echo(f"Date: {m.get('date', 'Unknown')}")
        click.echo(f"Author: {m.get('author', 'Unknown')}")
        click.echo(f"Size: {result.size}x{result.size}")
        if nonstandard_size:
            click.echo(
                click.style(
                    f"Warning: Non-standard grid size ({result.size}x{result.size}). "
                    "Use --allow-nonstandard with number/validate/show/export/fill "
                    "to work with this grid.",
                    fg="yellow",
                )
            )
        across_count = sum(1 for w in result.words if w.direction == "across")
        down_count = sum(1 for w in result.words if w.direction == "down")
        click.echo(f"Words: {len(result.words)} ({across_count} across, {down_count} down)")

        if m.get("has_rebus"):
            click.echo(click.style("Warning: Puzzle contains rebus cells (multi-letter)", fg="yellow"))

        if m.get("numbering_warnings"):
            for warn in m["numbering_warnings"]:
                click.echo(click.style(f"Warning: {warn}", fg="yellow"))

        # Show word list
        click.echo("\n--- Across ---")
        for w in sorted((w for w in result.words if w.direction == "across"), key=lambda w: w.number):
            click.echo(f'  {w.number:3d}. {w.answer:15s} ({w.row},{w.col}) len={w.length}  "{w.clue}"')

        click.echo("\n--- Down ---")
        for w in sorted((w for w in result.words if w.direction == "down"), key=lambda w: w.number):
            click.echo(f'  {w.number:3d}. {w.answer:15s} ({w.row},{w.col}) len={w.length}  "{w.clue}"')

        # Verification
        if result.verification:
            v = result.verification
            click.echo(f"\n{'='*60}")
            click.echo("Verification")
            click.echo(f"{'='*60}\n")

            if v.success:
                click.echo(
                    click.style(
                        f"PASSED - All {v.words_placed}/{v.total_words} words placed, grid matches",
                        fg="green",
                        bold=True,
                    )
                )
            else:
                click.echo(click.style("FAILED", fg="red", bold=True))
                if v.conflicts:
                    click.echo(f"\nConflicts ({len(v.conflicts)}):")
                    for c in v.conflicts[:10]:
                        click.echo(f"  - {c}")
                if v.mismatched_cells:
                    click.echo(f"\nMismatched cells ({len(v.mismatched_cells)}):")
                    for r, c, exp, got in v.mismatched_cells[:10]:
                        click.echo(f"  ({r},{c}): expected '{exp}', got '{got}'")
                click.echo(f"\nWords placed: {v.words_placed}/{v.total_words}")

        click.echo(f"\n{'='*60}\n")

    if verification_failed:
        if not json_output:
            msg = "Error: verification failed"
            if output:
                msg += f"; not writing {output}"
            click.echo(click.style(msg, fg="red"), err=True)
        sys.exit(1)

    # Save grid if output specified
    if output:
        grid_obj = result.filled_grid if filled else result.empty_grid
        output_path = Path(output)
        output_path.parent.mkdir(parents=True, exist_ok=True)
        with open(output_path, "w") as f:
            json.dump(grid_obj.to_dict(), f, indent=2)
        if not json_output:
            click.echo(f"Saved {'filled' if filled else 'empty'} grid to: {output}")


@cli.command("review")
@click.argument("grid_file")
@click.option(
    "--wordlists",
    "-w",
    multiple=True,
    help="Word list file that scores the words (repeat for more; a word takes its score from the first that "
    "carries one of its own).",
)
@click.option(
    "--index-dir",
    default=None,
    help="Folder for the saved index of the lists, the one check-fill uses.",
)
@click.option(
    "--obscure-under",
    type=int,
    default=40,
    show_default=True,
    help="A word whose score is a list's own and under this is obscure.",
)
@click.option(
    "--json-output",
    is_flag=True,
    default=False,
    help="Output JSON format (accepted for API compatibility; output is always JSON)",
)
def review_command(grid_file: str, wordlists: tuple, index_dir: Optional[str], obscure_under: int, json_output: bool):
    """
    Review the grid's finished entries, worst first, the words it repeats and the squares where two obscure
    entries cross. Changes no grid and no list.

    "entries" has each finished entry of three letters or more: its "number", "direction", "row" and "col"
    counted from 0, "word", "score" (that of the first list given that carries one of its own for the word,
    else the letter formula's; null when no list holds the word), "scored_by" ("list" or "letters", by where the
    score comes from; null when no list holds the word), "in_lists",
    "theme" (whether its letters are those of an entry of the file's theme set, one that is set aside not
    counting), "rejected" (whether that score is 0 or less, so that no command offers the word) and "obscure".
    An entry is obscure when it is not a theme entry and either no list holds its word
    or its score is a list's own and under --obscure-under; a score by the letters only never makes a word
    obscure. Entries in no list come first, then by score, lowest first, then in reading order; a theme
    entry comes after all the others, since a theme word is often in no list on purpose. Words of any score
    are listed. "open" is how many entries are not finished. "repeats" has each word in more than one entry, with
    those entries in reading order. "obscure_crossings" has each square where an obscure Across entry and an
    obscure Down entry cross, in reading order of the squares: its "row" and "col" counted from 0, its
    "letter", and the two entries, "across" and "down", as "entries" has them.

    One JSON object is printed: {"success": true, "open", "entries", "repeats", "obscure_crossings"} with exit 0, or
    {"success": false, "code", "error"} with exit 1, the code being INVALID_GRID, INVALID_THEME,
    INVALID_WORDLIST or NO_WORDLIST.

    \b
    Example:
        crossword review puzzle.json -w data/wordlists/comprehensive.txt
    """
    from .core.review import review

    try:
        document = read_document(grid_file)
        grid = grid_of(document)
        theme = theme_forms(document)
        answer = review(grid, _fill_check_index(wordlists, index_dir), theme, obscure_under)
    except FillCheckError as e:
        click.echo(json.dumps({"success": False, "code": e.code, "error": str(e)}))
        sys.exit(1)
    click.echo(json.dumps(answer))


if __name__ == "__main__":
    cli()
