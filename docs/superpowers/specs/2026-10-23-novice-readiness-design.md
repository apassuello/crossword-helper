# Novice Fresh-Install Readiness — Design
**Version 0.2.41** · Claude with Arthur Passuello · 2026-10-23 · status: 0.2.3 approved by owner 2026-10-23;
rulings in §1 given by owner 2026-10-23, including the five review rulings; §7's defaults are ruled as written;
§8 (planning defaults, added in 0.2.4) awaits owner review, and its defaults apply if unruled by 2026-10-30;
PD-L7 ruled as written by owner 2026-10-25; undo/redo (§3.9) and the fundamentals acceptance rows (§6)
ruled by owner 2026-10-25

---

## AI READING INSTRUCTION

Read `[SPEC]` blocks for authoritative behaviour. Read `[NOTE]` only for context. `[?]` blocks are
unverified. Issue numbers are GitHub issues on `apassuello/crossword-helper`. QA case IDs (`G3`, `A2`, …)
are sections of `docs/dev/qa/2026-10-22-fresh-install-run.md`; its evidence files are in
`.handoff/artifacts/2026-10-22-fresh-install/` (gitignored, local to the main checkout).

---

## 1. Goal, scope and rulings

**[SPEC]**
- **Goal** (Arthur, 2026-10-23 10:50 CEST): a novice who knows nothing about this system and has nothing
  installed can install it on a fresh machine and use every feature without issues. Autofill may stay
  buggy, but it must be non-destructive and must never block the workflow.
- **Platforms:** macOS and Linux. Windows is out of scope (ruled 2026-10-23 11:34 CEST); the README says
  so in one line.
- **Rulings, 2026-10-23:**
  - Unfinished UI (Clues #53, "Suggest Black Square" #54, Heatmap #50) is hidden, not built. **What it
    beat:** wiring them up (days, not today); wiring only the two with server routes.
  - Install prerequisites are documented in the README and checked by `setup.sh`. **What it beat:**
    shipping a prebuilt frontend (Python-only install, but a build artefact to maintain); Docker.
  - **Autofill never touches a letter the user typed.** If the solver blocks and would have to clear
    those cells, it stops and shows them in red (Arthur, 11:22 CEST). Implemented as approach A, §2, with
    all three red cases (Arthur, 11:31 CEST). That case 2 marks cells red *without* stopping the run is
    not a ruling: it is Claude's reading of the rule, open as §7 P6. **What it beat:** B, re-applying the user's letters in the UI only (the solver
    still clears them internally, so results come back inconsistent, and the logic leaves `cli/`); C,
    pre-flight only (a solvable grid could still lose letters mid-run).
  - A failed, partial or cancelled run restores the grid as it was at Start and offers the partial fill
    as an explicit choice. **What it beat:** keeping the partial fill plus an undo button.
  - Grid: a "New grid" control with 11/15/21; a black-square button plus a shortcut hint; saved grids
    are auto-restored, named, and listed (§3).
  - #57 item 1: accented letters are folded to A–Z on upload. **What it beat:** rejecting them.
  - **Clean (G5, 2026-10-23):** Clean never blanks a theme-locked cell, and before removing any other
    letter it asks `Clean will remove N letters` with Cancel (§3.5). **What it beat:** a guard alone (a
    typed word vanishes silently); a guard plus undo (a new undo state).
  - **Dead export UI (G10, 2026-10-23):** the disabled PDF and `.puz` options, the disabled "Include
    clues" checkbox and their Format Information entries are hidden (§3.1). **What it beat:** leaving
    them as "coming soon".
  - **Theme panel (G11, 2026-10-23):** TH5 is a must-have: the Theme panel must not cover the top bar
    (§3.6). **What it beat:** keeping it stretch and documenting the × close.
  - **Autofilled letters are not "typed" (G12, 2026-10-23):** per-cell provenance. A letter the autofill
    merge wrote carries `isAutofilled`, cleared by any other edit (undo and redo restore it, §3.9); the UI sends only the other letters
    as locked, and the CLI keeps its own default (P1, an open point in §7). Mechanism in §2; UI rule in §3.7. **What it
    beat:** locking every letter in the grid, which makes "Keep partial fill" freeze the next run.
    Re-affirmed 2026-10-23 after M4 narrowed the gain (no solver is known to change a pre-placed
    unlocked letter, so today the gain is that repair can rework a conflicting autofilled word): (b) stands.
  - **Locked crossing slots (G13, 2026-10-23):** a fully locked crossing slot is valid regardless of list
    membership or score. Mechanism in §2. The run's score floor is not checked a second time before
    Start: a typed pattern that fits only words below the floor passes pre-flight and can still fail
    later, a known limitation. **What it beat:** folding plus a warning-only second `assess` at the
    run's floor.
  - **Theme suggestions (#19, #20, 2026-10-23):** #20 and the panel half of #19 are must-haves (§3.8):
    Apply All reports each word's real failure, and suggestions are fetched again whenever the grid
    changes. The backend half of #19 (the suggester's working grid and the validator gap in
    `backend/core/theme_placer.py`) stays stretch. **What it beat:** promoting both in full (the <!-- docs-check: allow (dated design record: placement moved to cli/src/core on 2026-12-22) -->
    backend half is the least certain part and sits outside the CLI); keeping both stretch (a novice
    is told the wrong cause and offered placements that fail).
  - **Undo and redo (U1, 2026-10-25):** a must-have (§3.9): "The undo should be there". Defaults
    accepted: a document replacement clears history, one letter is one step, and the top bar shows
    `Undo`/`Redo` buttons as well as the keys. **What it beat:** a README known-limitations line (honest
    but leaves a novice with no way back from a mistake). Undo adds to the two rulings above that beat
    an undo button, and replaces neither: a failed run still restores the Start grid by itself, and
    Clean still asks before removing letters.
  - **Fundamentals in acceptance (2026-10-25):** §6 verifies the whole basic workflow, not only the
    cases this spec changed: grid import, theme word loading, the shipped word lists, grid setup,
    export, restore, pattern search, "and everything of the like … basic usability requirements, for an
    end-to-end crossword building workflow" (owner). Theme marks survive the JSON export round trip
    (§3.10; owner 2026-12-24, replacing his ruling of 2026-10-25 that they need not). **What it beat:** acceptance covering only the
    changed cases, which would leave an untouched basic feature broken without anyone noticing.
- **Must-have, in order:** §5 install, §2 autofill safety (with #41 and #40's default, §2.5), §3.1 hiding, §3.3 black squares,
  §3.2 new grid, §3.4 saves, §3.5 grid-edit guards (#62, #63, Clean), §3.6 Theme panel and top bar
  (TH5), §3.7 grid-writer provenance, §3.8 theme suggestions (#19 panel half, #20), §3.9 undo and
  redo, §4 word-list and CLI rulings.
- **Stretch, if the must-haves land:** #19's backend half, except defect 1, which 0.2.16 made a must-have
  with #57 item 4 (theme placement, §4 item 4). SR2 (search
  results below the viewport, the rest of #45) was stretch until 0.2.15 made it a must-have, §4 item 2.
- **Out of scope:** Windows; solver fill quality beyond #40's default; #26 #28 #29 #36 #37 #38 #39 #52
  #59 (solver internals or pause/resume, which has no UI); #18 #56 #60 (developer-facing); #43; #64 (NaN%, see the §3.3 NOTE); #65 (403 on a POST-created list: API-level, not on the novice path).

**[NOTE]** This supersedes the 2026-10-22 basics-first spec's §5 #47 ruling (option C: restore plus a
"Start new" banner). That ruling was never built: `storage.load` has no non-test caller, and
`useSaveMachine.js` only calls `storage.save`. §3.4 therefore adds restore-on-load and the banner as
new work, together with named saves and a list (owner, 2026-10-23: "All 3").

---

## 2. Autofill: user letters are locked; never destructive, never blocking

### 2.1 CLI `fill`

**[SPEC]**
- **Which letters are locked.** New option `--lock-filled/--no-lock-filled`, **default `--lock-filled`**
  (P1). The input grid file may carry an optional `"locked": [[r, c], ...]` key. On a fresh run (for
  `--resume`, see the last bullet) the lock set is:
  - `--lock-filled` with a `"locked"` key: exactly the listed cells; `"locked": []` locks nothing. This
    is the UI's channel (§2.2): the UI lists the letters the user typed and leaves autofilled letters out
    of the list, so they are not locked.
  - `--lock-filled` without the key: every letter in the input grid. A CLI user's input grid is what they
    typed.
  - `--no-lock-filled`: no input letter, with or without the key.

  Theme entries given with `--theme-entries` are locked by the beam, repair and hybrid solvers as today,
  in all three cases. A listed cell that is out of bounds or holds no letter fails the run through
  `_fail_fill` (exit 1); the list is never trimmed silently.
- **Where the lock set is applied (C12).** `Grid.from_dict` writes `Grid.cells` directly and never calls
  `set_letter`, so it applies the `"locked"` key in its own pass after the cells are populated, and
  defaults to no locks when the key is absent. The other two cases are post-load passes in `cli.py`'s
  `fill`: without the key, `--lock-filled` locks every letter; `--no-lock-filled` empties
  `locked_cells` whatever `from_dict` applied. `place_word` already tolerates a locked cell holding the
  same letter, and `set_letter`'s new check (below) raises only on a different one, so a theme entry
  that is also in the `"locked"` list places cleanly.
  Tests: the lock-set cases: key present; `"locked": []`; key absent; `--no-lock-filled`; a listed
  cell that is out of bounds or empty exits 1.
- **`locked_cells` survives every grid copy a solver makes.** `Grid.clone` already copies it. Two fill
  paths round-trip through `Grid.to_dict`/`Grid.from_dict`, which drop it: `Autofill.fill_with_restarts`
  (`self.grid = Grid.from_dict(original_grid_state)`) and `AdaptiveAutofill` (`_original_grid_dict`,
  rebuilt by `_skeleton_grid`). `to_dict` gains `include_locks: bool = False`; with `True` it adds
  `"locked"` (sorted row-major, `[]` when none), and the two round trips pass `True`. With the
  default its output is unchanged, so `-o` files, progress snapshots and `nyt_parser.py` carry no locks
  (C10). Pause states do carry them since 0.2.31: `StateManager.capture_csp_state` and the degenerate
  save in `fill` pass `include_locks=True` (see the `--resume` bullet below). A test copies a locked
  grid through `clone` and through a `to_dict(include_locks=True)`/`from_dict` round trip and asserts
  the set is intact; this is the load-bearing test of §2.1.
- **No write changes the value of a locked cell (D3)**, not only writes that empty it. `Grid.set_letter`
  raises `ValueError` when the cell is locked and the letter differs (today it has no lock check).
  `Grid.remove_word` and `Grid.place_word` already honour `locked_cells`. Other writers of `Grid.cells`
  include `IterativeRepair`'s bulk `cells[:] = ...` restores, `_backtrack_region` and
  `_would_create_gibberish`; the plan enumerates every writer in `cli/src/` with `ast-grep` and a
  positive control, and each one either skips locked cells or is shown to restore a copy taken while the
  locked cells held their input letters.
- **End-to-end postcondition in `cli.py` `fill`.** Before a grid leaves `fill` (the stdout result, the
  paused payload, the `-o` file), every locked cell of the input lock set holds its input letter. On a
  mismatch, `fill` writes no output file and fails closed through `_fail_fill` (exit 1) with
  `Autofill changed a locked letter; nothing was written.` The sweep above is defence in depth; this
  check is the guarantee. Tests: a stub solver that overwrites a locked cell gives exit 1 and no `-o`
  file; and the postcondition holds on a grid with a typed letter under every `--algorithm` value and
  under `--adaptive`.
- **A placement that conflicts with a lock fails that placement (C13).** `Grid.place_word` raises
  `ValueError` on a word that disagrees with a locked letter. Beam search and repair's CSP path already
  catch it and try the next candidate. Three sites call it bare: `Autofill._backtrack`,
  `Autofill._backtrack_with_mac` and `IterativeRepair._repair_invalid_words`; there the error reaches
  `fill`'s `except ValueError` and the run exits 1 (non-destructive, but failed). Each of the three treats
  it as a failed placement instead. Tests: one per bare site (`Autofill._backtrack`,
  `Autofill._backtrack_with_mac`, `IterativeRepair._repair_invalid_words`) on a locked-letter conflict
  (C13); `Autofill` is covered at its two bare sites. Theme entries reach only beam, repair and hybrid (classic `regex` and
  `trie` warn and ignore `--theme-entries`); from the UI, theme-locked letters are also in the `"locked"`
  list, so classic locks them too.
- **Adaptive mode never blacks out a locked letter (D2).** `Grid.set_black_square` raises `ValueError`
  when the cell, or with `enforce_symmetry` its 180° partner, is locked. `AdaptiveAutofill` drops any
  black-square suggestion whose cell or partner is locked or holds a letter, before it reaches
  `_apply_black_square`. Tests: D2 adaptive: a locked cell, and a cell whose partner is locked, are
  never blacked out.
- **A fully locked slot is valid (B1, owner ruling G13).** In `IterativeRepair` (`--algorithm repair`,
  and hybrid's repair phase), a slot whose every cell is locked (`_slot_fully_locked`) is valid
  regardless of list membership or score: `_find_conflicts` does not flag it as an invalid word, and
  `_forward_check` skips `find` for a fully locked crossing slot. This covers a typed word that is not in
  the lists (case 2), a typed listed word that scores below the run's min score, and a theme entry, which
  `IterativeRepair.fill` places with `lock=True`. The theme-entry case is a defect on `main` today:
  `_forward_check` never consults `_is_valid_word`, and the trie the repair matcher searches holds only
  list words and is searched at the run's floor, so a theme entry that is off-list or below the floor rejects every
  CSP placement crossing it. This rule fixes it (#74).
- **Pre-flight** runs on every fresh run (not `--resume`, not `--adaptive`), after the word lists load
  and after the `empty_slots` early return, before the solver runs. Under `--adaptive` it does not run:
  adaptive mode adds black squares that change the slots, so a slot dead in the input grid is what
  adaptive exists to remove, and refusing it first defeats the flag (0.2.7; found by the slow test
  `test_adaptive_mode_adds_black_squares`). Adaptive runs then behave as on `main`; the locked-letter
  postcondition below still guards them. Its length check (B2, below) runs whatever the
  lock set, including an empty one; the locked-cell checks (case 1 and case 2) need a non-empty lock set,
  because an unrelated typed letter must not decide whether the same grid is refused:
  - `model = SlotModel.from_grid(grid)` (not `from_blacks`, which passes NumPy integers through);
    `index = LetterBitsetIndex.from_word_list(word_list)`; `fixed = slot_model.fixed_from_grid(g)`,
    where `g` is `grid.clone()` after `g.clear_unlocked()`, so unlocked letters (autofilled ones sent by
    the UI) take no part; `report = src.domain.fillability.assess(model, index, fixed, min_score=0)`.
  - A **dead slot** is an open slot (its pattern has a `?`) whose own pattern matches no word:
    `index.count_matches(pattern(model, s.id, fixed), min_score=0) == 0`. Pass `min_score=0` explicitly;
    `count_matches` defaults to 30. Only these directly dead slots count, not `report.wiped_slots`:
    `assess`'s cascade empties every slot crossing a dead one, which would turn every typed letter in
    the region red (C1).
  - **Case 1, a dead slot contains a locked cell:** no solver runs. The `--json-output` result is
    `{"success": false, "blocked": true, "reason": "no_word_fits", "blocked_cells": [[r, c], ...],
    "blocked_slots": [{"row": r, "col": c, "direction": "across"|"down", "length": n, "pattern": "C?T"}],
    "off_list_cells": [...], "stuck_cells": [], "grid": <input grid, unchanged>}` and the exit code is
    **3**. `"blocked_slots"` lists every dead slot in slot-model order; `"blocked_cells"` is the locked
    cells inside them. Text output prints `Blocked: no word fits <pattern> at <row>,<col>
    <direction>`, one line per slot.
  - **Dead slots, none containing a locked cell (B2):** the selected lists have no word of that length.
    This check runs on every run pre-flight covers, with or without locked cells (M2). Same result shape and exit 3, with `"reason": "no_word_of_length"` and `"blocked_cells": []`; text
    output prints `Blocked: the selected word lists have no words of length <n>`, one line per length.
    Without this split, an empty grid on a list with no long words was blocked with nothing to
    highlight. With an empty lock set the fixed letters are none, so every dead slot is a
    length block.
  - **`report.refuted` with no dead slot** (a refutation only the cascade finds): the run proceeds, and
    case 3 reports what it could not fill.
  - **Case 2, `report.off_list_fixed`:** a fully locked word that is not in the lists does not make the
    fill impossible (the rule above makes it valid), so the run **proceeds**. Its cells are reported in
    `"off_list_cells"`, and the `"warnings"` array gains
    `"Typed words not in the selected word lists: <WORD>, ..."`. Pre-flight also emits one stderr
    progress event, status `running`, whose `data` carries `"off_list_cells"` and that warning, so the UI
    can show it while the run continues (C4); today `warnings` reaches only the final stdout JSON.
  - **Theme entries are candidate words (0.2.7).** Entries given with `--theme-entries` are placed
    later, inside the solver, so pre-flight cannot see where they go. Their words are added to the
    words `index` is built from, so a slot one of them could fill is not dead, and a fully locked word
    that is a theme entry is not off-list (case 2), matching B1's rule that a theme entry is valid
    whatever the lists hold. The check stays position-agnostic: a theme word makes any slot of its
    length and pattern live, which can only let more runs through, never refuse one. Bare CLI: without
    this, a compatible theme entry was refused with exit 3 (`CA.` locked, theme `CAB` across row 0, a
    list without `CAB`; PR #76 review). UI: theme words are already theme-locked letters in the grid
    and in the lock list, so they never caused a block there; the change shows only as no off-list
    warning and no red cells for a theme word missing from the lists. Tests: that CLI case proceeds; the
    same grid without `--theme-entries` still exits 3; a typed theme word missing from the lists is not
    in `"off_list_cells"`.
  - **Imports (C9).** `cli/src/domain/*` use absolute `from src.…` imports, which fail under the
    README's `python -m cli.src.cli` from the repo root (`ModuleNotFoundError: No module named
    'src.domain'`). Pre-flight must import under both entry points (relative imports in
    `cli/src/domain/`, or the `sys.path` bootstrap `adaptive_autofill.py` uses). A test runs the
    README's `fill` example through `python -m cli.src.cli` from the repo root on a grid with at least
    one letter; the shipped example grids have none, so on them only the length check can run and the
    locked-cell checks never do. Tests: a contract test that the C4 stderr event (`"off_list_cells"` and the
  warning) crosses `_pump_stderr` to the SSE stream; `validate_fill_request` as in §2.2.
- Pre-flight latency is measured in the plan on `comprehensive` and on the largest `raw/` list, at
  15×15 and 21×21, and recorded there with the command that produced it. If it exceeds 2 s on
  `comprehensive` at 21×21, that is reported to the owner before the task lands.
- **Case 3, end of run (C2):** every result (success, partial, timeout) carries `"stuck_cells"`: the
  locked cells in (a) slots that still contain an empty cell and whose final pattern matches no word at
  the run's min score, and (b) filled slots that the result's `problematic_slots` flags with reason
  `invalid_word`, a repeated word included. Repair and hybrid mostly fill an invalid word rather than leave
  `?` (they leave `?` where only a repeat fits), so (a) alone misses what they could not solve; counting every slot with an empty cell would over-report on a timeout. `[]` when the fill is
  complete. Tests: `"stuck_cells"` (a), a slot with an empty cell whose pattern matches nothing, and
  (b), a filled `invalid_word` slot under repair. (a) also reports the input's **unlocked** letters that
  the result grid still holds unchanged (0.2.30, #75), in an (a) slot whose pattern on the input letters
  alone (locked and unlocked; every other cell `?`) also matches no word: regex, trie and beam keep such a
  letter as a fixed constraint, so a give-up on one that fits no word (CH2) otherwise showed no red cell.
  The input-letters test keeps a slot that a partial run killed with its own letters from marking the
  unlocked letters it shares (after Keep partial fill, every autofilled one). They take no part in (b),
  which is repair's verdict, and repair may rewrite them. Tests: an unlocked `Q` that fits no word
  is `[[0, 0]]` under regex, trie and beam; `[]` under repair, which rewrites it.
- **Result keys (C11).** The four `--json-output` fill results (the main result, the already-filled
  early return, the paused payload and the blocked result) carry `"blocked"` (bool), `"blocked_cells"`,
  `"off_list_cells"` and `"stuck_cells"` (lists, `[]` when empty). Errors from `_fail_fill`
  (`{success, error, hint}`) do not. Cell lists are unique, sorted row-major, `[row, col]` zero-based. Tests: the keys are present on
  each of the four results and absent from a `_fail_fill` error (C11).
- **Pause markers (C6).** `pause_controller.mark_running()` precedes word-list loading, but `fill`'s
  `try`/`finally` covers only `_run_fill`, so every exit between them leaks the markers: the
  theme-entries JSON error `return`, each `_fail_fill` (`sys.exit`), the word-list open error, and now
  the blocked return. The `try` whose `finally:` clears the markers starts immediately after
  `mark_running()`, so one cleanup covers all of them and the `empty_slots` early return. Tests: the markers are cleared
  after each early exit (C6).
- **`--resume` takes its locks from the state (0.2.31).** Neither `--lock-filled` nor a grid file's
  `"locked"` key applies: a pause state's `grid_dict` carries the run's lock set (typed letters, `"locked"`
  cells and the theme entries the solver locked; under `--no-lock-filled` the input's letters are left out, so
  the list is `[]` unless the solver locked theme entries), and the resumed grid locks those cells again. The
  solver's own letters are not listed and stay changeable. A state saved without the key resumes with nothing locked, as before. The locked-letter postcondition (D3) covers a
  resume from that set; pre-flight does not run, and `off_list_cells` and `blocked_cells` stay `[]`.
  `stuck_cells` reports check (b) of case 3, the locked cells of an `invalid_word` slot, as a fresh run does
  (0.2.32); check (a) needs the word index, which a resume does not build, so an open slot that no word fits
  shows no red cell. A full grid is called done only when it holds no invalid or repeated word (0.2.32); a locked
  word is the user's and is neither. Otherwise repair and hybrid go on repairing it, and beam, trie and regex,
  which change no letter already placed, report it with `success: false`. `POST /api/fill/resume` with `edited_grid` re-saves the list as the saved locked cells that
  still hold a letter plus every cell the user typed; a state without the key stays without it.

**[NOTE]** `assess` is the 2026-09 redesign's fillability capability (spec
2026-09-07-domain-capabilities-design, §8). `refuted` is one-sided: `True` proves no fill exists;
`False` proves nothing, which is why case 3 exists. A dead slot always makes `refuted` true; pre-flight
blocks on dead slots only, so the red cells are the letters that cause the block. Pre-flight uses floor
0 so it blocks only when no listed word fits at all, never because of the score floor.

**[NOTE]** Known limitation (owner ruling G13): a partially locked slot is still searched at the run's
min score. A typed pattern that only below-floor words fit passes pre-flight, and the run cannot fill
that slot; it ends partial or at its timeout, with those cells in `"stuck_cells"`. There is no second
pre-flight at the run's floor.

**[NOTE]** Observed (Task 2.11, CH3, `cli/tests/unit/test_fill_characterization.py`): `--algorithm beam` fills
around a locked off-list word; with row 0 `CAB` locked on `G33` it fills the remaining rows and downs, so case 2
under beam continues.

**[?]** Not read: the `problematic_slots` shape of solvers other than `IterativeRepair`. The plan checks it
before relying on case 3 (b) outside repair and hybrid.

### 2.2 Adapter and route

**[SPEC]**
- **The UI's seam is the route (C5).** UI autofill posts to `/api/fill/with-progress`; `routes.py`
  `fill_with_progress` builds the argv and runs it in a thread through `run_cli_with_progress`, which
  today parses stdout only on exit 0 and reports any other exit as `CLI Error (code N)`.
- **Lock channel.** The request body gains `"locked_cells": [[r, c], ...]`, built by the UI (§2.3), which
  always sends it, including `[]`. `validate_fill_request` checks it is a list of in-bounds integer
  pairs; an empty list is valid. `fill_with_progress` tests `locked_cells is not None` (never
  truthiness): a list, `[]` included, is written into the temp grid file as `"locked"`, beside `"size"`
  and `"grid"` (`"locked": []` for `[]`), and `--lock-filled` is always passed explicitly. A request
  with no `locked_cells` field is an older client: no `"locked"` key is written, so the CLI locks every
  letter and the old client fails safe. `[]` means lock nothing.
- **Exit 3.** `run_cli_with_progress` treats exit 3 with parseable stdout JSON carrying
  `"blocked": true` as a result, and emits it as the terminal event with status `complete`. Any other
  non-zero exit stays `error`. Reusing `complete` rather than adding a `blocked` status leaves the three
  places that know the terminal set unchanged (`progress_routes.py`'s `generate()`, `_pump_stderr`'s
  rewrite list, §2.4's cleanup trigger) (B3). The CLI never emits `blocked` on stderr.
- **Ceiling (B4).** `fill_with_progress` passes `timeout + 10` to `run_cli_with_progress`, whose
  `TimeoutExpired` branch sends `Operation timed out` with status `error`. The SSE statuses are
  `running`, `complete`, `paused` and `error`; there is no `failed`. The route's addend becomes
  `CLI_STARTUP_BUDGET_SECONDS` from `cli_adapter.py`, the addend the adapter already uses: `--timeout`
  bounds solver time only, so with `+ 10` a run whose startup (now including pre-flight) exceeds 10 s is
  killed before it can report its partial result (open point, §7). The 202 response gains
  `"ceiling_seconds"`, the value passed (`timeout` plus the addend, P7), for the client watchdog (§2.4).
  Tests: `"ceiling_seconds"` is present in the 202 and equals `timeout` plus the addend.
- **Tests.** An argv contract test on `fill_with_progress`, in the style of
  `backend/tests/unit/test_fill_resume_route.py`, pins `--lock-filled` and the temp file's `"locked"`
  key in three cases (and `validate_fill_request` bounds: out-of-range, non-integer and non-pair entries
  refused, `[]` accepted): `locked_cells` present and non-empty, `locked_cells` `[]` (key present, empty), and
  the field absent (key absent). One real-subprocess test drives a blocked grid end
  to end to a `complete` event with `blocked: true`.
- `CLIAdapter.fill` (the synchronous `/api/fill`; it reads the `-o` file and passes no
  `--json-output`) is not on the UI's path. It sends no lock list, so the CLI locks every letter, and it
  treats exit 3 as a failure carrying the CLI's message: it passes `--json-output` and parses the
  blocked JSON from stdout so the message survives. Otherwise, instead of the state `CLI produced no
  output`, the failure carries the CLI's stderr. Tests: `CLIAdapter.fill` on exit 3 returns the blocked
  message.

### 2.3 UI

**[SPEC]**
- **Provenance (owner ruling G12 (b)).** The canonical cell (`gridCodec.js`'s `makeCell`, and
  `App.jsx`'s `initializeGrid`, which builds cells by hand) gains `isAutofilled: false`. Only the
  autofill merge below sets it `true`. Every other writer that changes a cell's letter, black state or
  theme lock sets it `false` on the cells it changes: a user edit makes the letter the user's. The
  exceptions are restore-on-load and Open saved (§3.4), which load a saved document's provenance as
  saved, and Undo and Redo (§3.9), which restore it with the content. The flag
  is part of the saved document (§3.4 saves cells whole) and of `contentSigOf`, so a restored grid keeps
  its provenance; a grid loaded without the field gets `false`.
- **Lock list.** `useAutofillMachine.start` **always** sends `"locked_cells"`, including `[]`: every
  **white** `isThemeLocked` cell with a letter, plus every white cell with a letter that is not
  `isAutofilled`.
  After "Keep partial fill" every letter may be autofilled and the list is `[]`; the route reads that as
  lock nothing (§2.2), never as lock everything. G12's guarantee is that autofilled letters are not
  locked.
- **Theme entries (`getThemeEntries`).** The UI sends a theme entry (`--theme-entries`) only for a
  theme-locked run that fills a whole slot. A partial theme-locked run goes only in the lock list.
- **[NOTE]** Observed (Task 2.11, CH1/CH2/CH2b, pinned by `cli/tests/unit/test_fill_characterization.py`):
  repair and hybrid may rewrite an unlocked pre-placed letter, which is intended under G12. Regex, trie and
  beam keep it as a fixed constraint and fill nothing when no complete fill keeps it, whether it fits no word
  (CH2) or fits one (CH2b: `O` fits `ORE`). Until 0.2.29 beam rewrote it in CH2b, because a scoring step erased
  it. This was a known limitation (owner ruling 2026-10-23, re-affirmed 2026-10-24 with the corrected beam
  premise), tracked as issue #75. Since 0.2.30 the CH2 case shows its red cell: `"stuck_cells"` (a) covers a
  kept unlocked letter (§2.1 case 3), and the outcome table's stuck text applies. No solver behaviour
  changed. CH2b still shows none: `O` fits `ORE`, so no slot through it is dead, as for a locked `O`.
- **Document id (M1).** The machine receives the document id as an argument to `start` and stores it
  with the snapshot. `App` passes its current document id (§3.4) with every merge and with "Keep
  partial fill"; each compares it with the stored one. A save fork (§3.4 S4) is the same document
  continuing under a new id, so the stored id follows it: `App`'s `onForked` gives the machine the old
  and the new id, and the machine replaces its stored id when it equals the old one. Merges, the
  terminal restore and "Keep partial fill" then carry on as if no fork had happened (0.2.8, review F2).
- **No other grid writer runs while a run is live (D1).** While `autofill.state` is `submitting` or
  `running`, the machine's `onGridUpdate` is the only writer of letters and black squares. Every other
  `setGrid` caller in `App.jsx`, and every control that leads to one (typing and Backspace in
  `CrosswordGrid`, the black-square and theme-lock toggles, Search placement, theme apply, import,
  Verify and Clean, grid size, New grid §3.2, Open saved §3.4, Undo and Redo §3.9, and the Clues panel's commit, Keep and Delete (clue-authoring spec §4.4)), is
  disabled. Each writer also returns
  early when the check fails at write time, not only at render, so an async handler (Verify, Clean)
  whose response lands after Start writes nothing. `useNumbering` is already gated on the same
  states. While gated, the grid shows `Editing is paused while autofill runs.`
- **Verify and Clean apply their response to the current grid (S1).** `handleVerifyWords` and
  `handleCleanGrid` end today in `setGrid(newGrid)`, built from the `grid` captured when the request
  was sent. The planned form is a functional update against the current grid, `setGrid(prev => ...)`:
  Verify changes only `isError`; Clean blanks only a cell whose current letter equals the letter Clean
  sent for it (and still restores theme-locked cells, §3.5). Any grid change, and Start, dismiss an open
  Clean confirm (§3.5).
- **Snapshot.** At Start the machine stores a full copy of the grid and the document id passed to
  `start`. Start clears all red cells (`isBlocked`) **on the copy it snapshots**, not through a stale
  `gridRef`, so Restore cannot bring old red back. Start also bumps `useNumbering`'s request token
  (`tokenRef`), so an in-flight reconcile cannot land mid-run.
- **Merge** (`mergeGridPreserveThemeLocked`, extended) is defined against the **current** grid: a
  progress or result grid writes a cell only if that cell is not theme-locked and is either an empty
  white cell or `isAutofilled`. A cell it gives a letter becomes `isAutofilled: true`; a cell it empties
  becomes `isAutofilled: false`; a cell it blacks out (adaptive mode) becomes `isBlack: true`,
  `letter: ''`, `isAutofilled: false`. It never changes a user's letter. A merge arriving when
  the document id `App` passes differs from the one stored at Start is dropped.
- **Restore** replaces the grid with the Start snapshot. This is exact because no other writer ran
  during the run: the only changes since Start are the merge's, including adaptive black squares.
- **"Keep partial fill"** applies the last result or progress grid through the same merge, against the
  grid as it is when clicked, so letters the user typed after the run ended stay. It is offered only
  while the document id `App` passes still matches Start's.
- Terminal outcomes:

  | Outcome | Grid afterwards | Offer | Message |
  |---|---|---|---|
  | complete fill (`success: true`) | the result, merged | — | `Successfully filled X/Y slots!` (unchanged) |
  | every slot filled (the result grid has no empty white cell), `success: false` | the snapshot | "Keep fill" | `Filled X/Y slots — N entries may be invalid or repeated (use Verify Words to check for invalid ones)` |
  | partial / timeout | the snapshot | "Keep partial fill (X/Y slots)" | `Autofill could not fill around the highlighted letters.` if `"stuck_cells"` is non-empty, else `Partial: X/Y slots (P%)` |
  | blocked, `"no_word_fits"` | the snapshot | — | `No word fits the highlighted letters.` |
  | blocked, `"no_word_of_length"` | the snapshot | — | `The selected word lists have no words of length N.` |
  | `complete` without a grid | the snapshot | — | `No solution found` (unchanged) |
  | cancelled | the snapshot | "Keep partial fill" if any progress grid filled at least one cell | `Cancelled by user` (unchanged) |
  | paused (the panel's Pause button, #157, or an API pause) | the snapshot | "Resume" and "Discard", and "Keep partial fill" as for cancelled | `Paused at X/Y slots.`, or `Autofill was paused outside the app.` when the panel did not ask for the pause |
  | `error` event, or lost contact (§2.4) | the snapshot | as for cancelled | the error, or `Lost contact with the autofill run.` |

- A blocked run arrives as a `complete` event with `data.blocked === true` (§2.2); `handleEvent`'s
  `complete` branch checks for it first.
- **Order on a terminal outcome:** restore the snapshot first, then mark red, so the red cells land on
  the restored grid.
- Red cells: a new canonical cell field `isBlocked` (separate from `isError`), set for `"blocked_cells"`,
  `"stuck_cells"` and `"off_list_cells"`. For case 2, `handleEvent`'s `running` branch reads
  `"off_list_cells"` and the warning from the pre-flight event's `data`, marks those cells and shows the
  warning as a toast while the run continues. An edit clears red **on the edited cell only**; New grid
  clears all red; Start clears all red before it takes the snapshot (above). `isBlocked` is **not**
  saved and not part of `contentSigOf`.
**[NOTE]** Start bumping `useNumbering`'s token is hygiene: numbering never writes letters, so letters
were never at risk from a late reconcile.

- **Zero word lists (I5).** Start is disabled when no word list is ticked, with the hint
  `Select at least one word list` (as Search, §4). Today Start is gated only on there being empty
  slots; the request then sends `wordlists: []` and `validate_fill_request` refuses it with a 400.
- **Merge writers cross-check (S5 side).** The writers in §3.7 clear `isAutofilled` on every cell they
  write, same letter included; a user write never leaves a cell marked autofilled (Undo and Redo restore
  the flag with the content, §3.9).
- **Full grid (P18).** Start stays disabled when there are no empty cells (`AutofillPanel.jsx` gates it
  on `emptySlots === 0` today) and the hint reads
  `The grid is full. Empty the fill or an area to run autofill again.` (0.2.39; the buttons are §3.5's). Re-running
  autofill on a full grid is not supported in this spec.
- Tests: `getThemeEntries` sends an entry only for a theme-locked run that fills a whole slot; the
  merge's black-square branch leaves `letter: ''`; a late merge for a different document id is dropped
  (the doc-id drop); one test per row of the outcome table; `isBlocked` clears on the edited cell only
  and is absent from `contentSigOf` (`isBlocked` scope); the lock list holds white theme-locked cells
  with letters and non-autofilled letters only; Start with zero lists is disabled with the hint.

### 2.4 #41: the panel never strands

**[SPEC]**
- Server (`backend/api/progress_routes.py`): a subscriber's `generate()` no longer calls
  `cleanup_progress_tracker` in its `finally:`. The tracker records its terminal event (`complete`,
  `error` or `paused`) when it is enqueued, keeps it, and is removed 60 s after that.
  **Why a kept event is needed:** the tracker holds one `queue.Queue` per task
  (`progress_queues[task_id]`) and each subscriber's `generate()` does `task_queue.get(timeout=30)`, so
  concurrent subscribers *consume* each other's events, and an open second stream can take the terminal
  event from the panel's stream (#41). On connect and on every queue timeout, `generate()` checks the
  recorded terminal event and sends it if its own subscriber has not yet sent a terminal event, so a
  subscriber that lost the race still ends within one timeout. A subscriber whose tracker was already removed (its terminal record expired while the subscriber was not reading) ends at its next queue timeout without a terminal event; the client treats the closed stream as a lost connection (§2.4 client). A run the backend kills at its ceiling
  (`run_cli_with_progress`'s `TimeoutExpired` branch, §2.2) already enqueues `error` with
  `Operation timed out`, so that path reaches cleanup too. A second subscriber disconnecting therefore
  cannot drop the terminal event. **Retention:** the terminal event is stored on the tracker with its
  enqueue time; `generate()` and a periodic sweep run on each new subscription remove trackers older
  than 60 s past their terminal event. There is no timer thread.
- **Submit exit.** The watchdog below arms at Start, on entering `submitting`, and fires at Start +
  `"ceiling_seconds"` + 30 s once `"ceiling_seconds"` is known; before the 202 arrives, a submit timeout
  covers the gap. A submit timeout moves the machine to `failed` and restores the snapshot. Cancel is
  available in `submitting` too.
- **Client watchdog (B4).** Keyed to the run's `taskId`, it fires
  at Start + `"ceiling_seconds"` + 30 s. When it fires it calls `api.cancelFill(taskId)` (best effort)
  and moves the machine to `failed` with `Lost contact with the autofill run.`, restoring the snapshot
  (table above). It is cleared on every transition out of `running` and on unmount.
- **Stream errors (C8).** `EventSource.onerror` carries no HTTP status, so a 404 from the progress
  stream cannot be told apart from any other stream error. Any stream error while `running` moves the
  machine to `failed` with `Lost contact with the autofill run.` (replacing `Connection error`),
  restoring the snapshot, and also calls `api.cancelFill(taskId)` best effort, as the watchdog does.
- **Cancel (C7).** Today `cancel()` closes the stream and moves to `cancelled` before posting, so a
  Cancel after the run has ended shows `Cancelled by user` for a run that was not cancelled. Instead
  `cancel()` posts `api.cancelFill(taskId)` first and keeps the stream open, the machine staying
  `running` with a cancel pending. The machine exposes `cancelPending` (true from the post until the 200, a
  rejection, or a transition to a non-live state), and the panel disables Cancel while it is true; no
  text is added (owner 2026-10-24, 0.2.7). On 200 it moves to `cancelled`; an `error` event that arrives while
  the cancel is pending (the killed process) also counts as `cancelled`. On 404 (no process running:
  the run has ended) it keeps waiting on the open stream, and the terminal event, which the server now
  keeps, or the watchdog decides the outcome. A `complete` event that arrives first is shown as what it
  is. **Early Cancel:** a Cancel that reaches the backend before the run thread has registered its
  process is recorded on the task, and the run thread kills the process as soon as it registers. **An
  `error` during a pending Cancel** whose text is not the kill's (for example `Autofill changed a locked
  letter; nothing was written.`) is shown as that error, not as `Cancelled by user`.
  Tests: the watchdog fires at the ceiling plus 30 s and restores; the C8 stream error restores and
  calls `api.cancelFill`; the C7 404 path keeps waiting for the kept terminal event; the submit
  timeout; early Cancel; an `error` during a pending Cancel that is not the kill's.

**[NOTE]** Two subscribers open at the same time still split the *progress* events between them (one
shared queue); only the terminal event is made safe by the record above. A novice opening a second tab on
a running fill is unlikely, and the watchdog bounds the damage. Cancel (below) and §6 AF-SUB2 rely on the
recorded terminal event.

### 2.5 #40

**[SPEC]** The Autofill panel's default min score is 30 (was 50), the value the README's `fill` example
uses. The comment above `AutofillPanel.jsx`'s defaults is updated to match.

---

## 3. Grid and UI

### 3.1 Hidden controls

**[SPEC]** Not rendered: the "Suggest Black Square" button (#54),
the Heatmap toggle (#50), and in `ExportPanel.jsx` the disabled `PDF (coming soon)` and
`.puz (coming soon)` format options, the disabled `Include clues (if available)` checkbox, and the
`PDF` and `.puz` entries of its Format Information list (G10). The `Include clues (if available)` checkbox stays hidden until clue export (clue-authoring spec §0, sub-project 2). The issues stay open. No test may depend
on them being present: the plan edits `ToolRail.test.jsx` (its `TOOL_LABELS` assertion for Clues and the
separate Heatmap tests) and `AutofillPanel.test.jsx` (its "Suggest Black Square" assertion), and adds an assertion
that none of the hidden labels renders.

### 3.2 New grid (#55)

**[SPEC]**
- The Grid panel is **new**: for tool `edit`, `App.jsx` today renders only the static
  `xw-inspector-empty` "Grid editor" placeholder, and this panel replaces it. It holds "New grid"
  (here), the "Black square" toggle (§3.3) and "Open saved" (§3.4).
- The Grid panel has a "New grid" control offering `11×11`, `15×15`, `21×21`.
- If the current grid has any letter, black square or clue, an in-panel confirm (no browser dialog) asks
  `Replace the current grid? Unsaved changes are lost.` with "Replace" and "Cancel".
- The new grid is empty, numbered, with symmetry on. Red cells and autofill results are cleared.
- Disabled while an autofill run is in progress.
- **Ordering:** §2.3 says red cells clear on New grid, but the control lands here. This task owns the
  clearing: it resets `isBlocked`, `isError` and any retained snapshot or "Keep partial fill" offer when
  the new grid is created. If `isBlocked` does not exist yet, there is nothing to clear for it.
- **Import (0.2.8, review F3, M3, Q2).** Importing over a grid that has any letter, black square or clue asks
  the same confirm, `Replace the current grid? Unsaved changes are lost.`, before anything is replaced.
  An imported grid is born numbered, as New grid is, whatever its black-square layout, and import clears
  a finished run's result and "Keep partial fill" offer as New grid and Open saved do.
  No saved grid holds an imported grid, so the top bar reads `unsaved changes` at once, unless the file holds
  nothing; it is saved as §3.4, Leaving the page, says (0.2.40).

### 3.3 Black squares (#50)

**[SPEC]**
- The Grid panel has a "Black square" toggle that acts on the selected cell exactly as the Space and `.`
  keys do: symmetry applies, and it is disabled with no selected cell, or when the selected cell or, with
  symmetry on, its symmetric partner is theme-locked (G7). `toggleBlackSquare` in `App.jsx` enforces the
  same rule itself, because its symmetry branch today sets the partner's `isBlack` without checking
  `isThemeLocked`; the key path and the button both go through it.
- An always-visible hint line under the grid reads:
  `Type letters · Arrows move · Space or . black square · Enter switch direction · Tab next word · Backspace clear`
  The line lists the primary keys only. `dispatchGridKey` in `CrosswordGrid.jsx` also handles Delete,
  Shift+Tab (previous word) and Ctrl/Cmd+L (theme lock). A test asserts that every key the line names is
  handled by `dispatchGridKey`; it does not require the reverse.
- Tests: G7: the toggle and the key refuse a theme-locked cell or partner; the hint test above.

**[NOTE]** #64 (NaN%) becomes easier to reach once the Black square button exists. It stays out of
scope here.

### 3.4 Saved grids (#47)

**[SPEC]**
- Storage stays behind `src/lib/storage.js` (its transport contract is unchanged in spirit: `save`
  rejects on a write failure, `load` never rejects). Saved grids are an array in localStorage key
  `crossword_saved_grids`, newest first; each entry is today's save document plus `name`, keyed by the <!-- docs-check: allow (planned by this spec, not built yet) -->
  document's `doc.id`, a unique string (M1). Each cell carries `isAutofilled` (§3.7); an entry without it reads as
  `false`, so letters in an old save count as typed and stay locked. <!-- docs-check: allow (planned by this spec, not built yet) -->
- **Document id (M1).** `App`'s `gridId` is a counter that restarts at 1 on every load, so it cannot key
  a save: after a restore, autosave would overwrite a different saved grid. A document id is instead a
  unique string minted when a grid is created, `crypto.randomUUID()` with a fallback where it is
  unavailable. New grid (§3.2) and import (§3.7) mint one, and so does app start when restore-on-load finds no save (the first blank grid); Open saved and restore-on-load adopt the
  entry's id. §2.3 says how the autofill machine uses it. <!-- docs-check: allow (planned by this spec, not built yet) -->
- `storage.js` gains `list()` (all entries, newest first), `remove(id)` and an upsert-by-id `save(doc)`;
  `load()` returns the newest entry. <!-- docs-check: allow (planned by this spec, not built yet) -->
- **Autosave and named saves (G3):** `useSaveMachine.js`'s 30 s autosave (`AUTOSAVE_MS`) updates the one
  entry for the current `doc.id`, creating it under the default name below if absent, and never prompts. The one
  exception is a full entry, below (0.2.38).
  Only the explicit Save button in `TopBar` (`src/components/bench/TopBar.jsx`, the `onSave` prop) opens
  the name prompt, which sits under that button, prefilled with the entry's current name.
- **When the prompt closes (0.2.39).** A replaced document (New grid, Open saved, import) closes it. A save that
  makes a new saved grid for the same document (a full grid kept, or a `(copy)`) leaves it open, and the saved
  grids are read again, so the question about a name already in use goes by the new entry. A field in which
  nothing was typed takes the new entry's name, so Save asks nothing. A typed name stays, one typed back to the
  old name included, and Save then asks before it replaces the entry of that name.
- A legacy save under `crossword_saved_grid` is migrated once into the array, named `Saved grid`, and the
  legacy key is removed.
- Confirming a name other than the entry's own saves a new entry under a new id and leaves the old one as it was;
  the open grid goes on as the new entry, autosave included. The entry's own name updates it in place, and the first
  name given to an entry that still has its default name renames it (0.2.34), unless the next bullet applies. A name
  already used by a *different* entry asks to replace that entry. The default name is
  `<size>×<size> <YYYY-MM-DD HH:MM>`.
- **A full grid is never saved over by an emptier one (0.2.38).** A grid is full when it has no white square without
  a letter, and at least one letter. When the stored entry of `doc.id` is full and `doc` is not, the entry stays as
  it is and `doc` is written under a new id; the open grid goes on as that new entry. The rule is in `writeEntry`
  (`src/lib/storage.js`), so autosave, `Save grid` under the entry's own name and leaving the page all have it.
  - The new entry's name: a name typed at `Save grid` that differs from the entry's own. Else the entry's own name
    with the first free number (`First version (2)`; from that one, `First version (3)`). An entry with its default
    name gets a new default name, or the number when that very name is taken.
  - The message, an info toast on autosave and on `Save grid`:
    `"<old name>" stays full. Your changes are now saved as "<new name>".` There is none on leaving the page, none
    when the document was replaced before the save ended, and none for a new name typed over an entry that has a
    name of its own, which confirming another name already keeps.
  - The `savedAt` check of the two-tab bullet is read first, and gives `<name> (copy)`. A confirmed replacement of a
    *different* entry still replaces it, full or not. A full grid over a full grid, and any grid over one that was
    not full, save in place.
- On load, the newest save is restored, with the banner `Restored "<name>" (saved <time>)` and a
  "New grid…" action (which opens New grid, §3.2; labelled "Start blank" before 0.2.27, #105).
- **Saves during a run (S2).** While `autofill.state` is `submitting` or `running`, the Save button and
  autosave write the Start snapshot, not the live grid, so a reload mid-run restores the grid as it was
  at Start.
- **Restore across sizes (S3).** Restore-on-load and Open saved set `skipNextInitRef` (as
  `handleGridImport` does) before changing `gridSize`, so the size-change initialiser does not replace
  the restored cells with a blank grid.
- **Two tabs on one saved grid (S4).** Each save records `savedAt`. Before writing, the tab compares the
  stored entry's `savedAt` with the one it loaded or last wrote; on a mismatch it forks a new document
  id and saves a new entry named `<name> (copy)` instead of overwriting (P16). <!-- docs-check: allow (planned by this spec, not built yet) -->
- "Open saved", a button in the Grid panel (§3.2), lists every save (name, size, saved time) with "Open"
  and "Delete". Opening asks the §3.2 confirm when the current grid has content, and is disabled while an
  autofill run is in progress.
- **An Open that waits (0.2.10, PR #77 review of `bc5cdc2`).** Open reads the entry inside the save lock,
  behind this tab's queued saves (re-review N1), so a confirmed Open can wait. It then adopts the entry
  unless, since the user confirmed it, the document was replaced by New grid (§3.2) or import (§3.7); a
  replaced document drops the Open with no message. A save fork during the wait does not cancel it (the
  fork is the same document under a new id, as autofill follows it: §2.3 M1, F2), and neither does an
  earlier Open's adoption: Opens adopt in the order confirmed, so the last one confirmed is the open
  document. Grid edits during the wait do not cancel it. When the grid had content, the §3.2 confirm
  already said unsaved changes are lost; when it had no content (§3.2: no letters, black squares or clues), Open shows no confirm, so letters typed into
  it during the wait are lost unannounced (accepted by default in 0.2.11; owner review 2026-11-08). Clues committed during the wait are lost on the same terms.
  Closing the panel does not cancel it either: the user asked to open it, and the request stands.
- **Failed writes (G4):** a failed **explicit** Save shows `Could not save: browser storage is full.
  Delete a saved grid or export this one.` and is never swallowed. A failed **autosave** keeps today's
  behaviour, pinned by existing tests: the toast `Couldn’t save — will retry.` (U+2019), the
  `offline — will retry` status label, and the unbounded 30 s re-arm. **[?]** Whether autosave should
  also show the quota text is open (§7 P11).
- **Banner.** It closes on its × or on any edit, to the grid or to a clue.
- **Deleting the open grid's own entry (0.2.8, review Q1; 0.2.40).** Delete removes the entry, not the grid on
  screen. When the entry's id is the current document's, the document becomes unsaved: the label shows the unsaved
  state, and the delete itself arms no autosave. The next edit, to the grid or to a clue, autosaves it as a new entry
  under the default name, keeping its document id, and so does leaving the page (next bullet). To be rid of both, the
  user opens another grid or starts a new one. A save whose entry no longer exists writes that entry; it does not fork.
- **Leaving the page (0.2.8, review Q3; 0.2.40; 0.2.41).** On `beforeunload` and on `pagehide`, a document is saved at
  once, through the autosave path, in two cases: it has unsaved changes; or it holds something and no saved grid holds it,
  whether or not it was edited. During a run it is the Start snapshot that is looked at and written (S2).
  - *Two events (0.2.41).* When the last tab of the site closes, Firefox ends the script during `pagehide`, before the
    write; `beforeunload` comes before that. `pagehide` stays for a page that is left without the first. When both come,
    the second writes nothing, unless the document has changed since or its entry is gone. Neither asks a question:
    `beforeunload` never cancels the leaving.
  - *Holds something* is what the confirm of §3.2 goes by: a letter, a black square, a clue or a theme set. A new blank
    grid, or an import with none of these, is not saved.
  - *No saved grid holds it* is read from the stored entries at that moment, by document id. So it covers an import
    and a delete, and a delete made in another tab. A stored entry under the document's id counts as holding it, so
    a save opened only to look is not rewritten.
  - Until then the label of such a document reads `unsaved changes`, from the import or the delete on, and again after
    an undo back to it. It arms no autosave: that still takes an edit.

  A failure on leaving shows nothing, since the page is going away. That write is synchronous and outside the Web Lock that
  serialises other saves (§3.4 M1/M2 storage, PR #77): a lock grant needs a round trip that a closing page
  may not survive, so on this one path the two-tab race is accepted (0.2.9).
- **Storage never throws on read (0.2.8, review M1).** `list()` never rejects either. When the browser
  refuses localStorage access, `list()` and `load()` read as no saves.
- **A fork during a named Save (0.2.8, review M2).** If the user confirmed replacing a *different*
  entry and the write forks (S4), the other entry is not removed and the fork is named
  `<chosen name> (copy)`.
- Tests: legacy-key migration; name collision asks to replace; the banner and its dismissal; document-id
  minting (New grid, import) and adoption (Open saved, restore); S2: a reload mid-run restores the Start
  grid; S3: restore and Open saved across grid sizes; S4: a changed `savedAt` forks a `(copy)` entry.

### 3.5 Grid-edit guards (#62, #63, Clean)

**[SPEC]**
- **Stale responses (S1).** Verify and Clean apply their response with `setGrid(prev => ...)` against
  the current grid (§2.3): Verify changes only `isError`; Clean blanks only cells whose current letter
  equals the letter it sent, and still restores theme-locked cells (step 1 below). Start, and any grid
  change, dismiss an open Clean confirm.
- **Which answers are dropped (0.2.39).** An answer of Verify, Clean or a theme word placement writes nothing when
  the document was replaced after the request (New grid, Open saved, import): each compares the document epoch,
  which only a replacement changes. A save that makes a new saved grid changes the document id and is not a
  replacement, so the answer is applied.
- **#62:** placing a Search result (`handlePatternSelect`) writes a letter only into a white cell that is
  not theme-locked, exactly the rule the key handler applies to typed letters, and stops at the first
  black square in the slot's direction. Cells it skips keep their content.
  `handlePatternSelect` today copies rows only and then mutates `newGrid[row][col+i].letter` on the
  shared cell objects (G6). The fix writes a **new** cell object for each changed cell
  (`newGrid[row][col+i] = { ...cell, letter }`), never mutating the previous grid's cells.
- **#63:** Clean with `removed_count === 0` clears `isError` on every cell before its
  `Grid is clean — all words are valid!` toast (Greptile's suggested patch on PR #35).
- **Clean never destroys a theme-locked letter, and asks before removing any other (G5).**
  `handleCleanGrid` in `App.jsx` sends only `{letter, isBlack}` per cell and writes the cleaned letters
  over every cell, so today it blanks theme-locked cells while keeping `isThemeLocked` on the emptied
  cell. After the `api.cleanGrid` response and before any `setGrid`:
  1. Every cell that is `isThemeLocked` in the pre-clean grid keeps its pre-clean `letter` and
     `isThemeLocked`; the frontend restores them from the pre-clean grid. The server is unchanged.
  2. `N` = the number of cells that are not theme-locked, held a letter before, and hold none in the
     cleaned result. If `N > 0`, an in-panel confirm (the §3.2 component, no browser dialog) asks
     `Clean will remove N letters` (`1 letter` when `N` is 1) with "Clean" and "Cancel". Cancel leaves
     the grid, `isError` flags and toasts exactly as they were. On accept, the cleaned letters apply,
     `isError` is cleared on every cell of each across and down run that holds a cell Clean emptied
     (0.2.27, #79), and the toast is `Removed N letters from invalid words` (`1 letter` when `N` is 1),
     counted from the same `N` as the confirm (0.2.27, #78).
  3. If `N === 0` after step 1, no confirm is shown and the #63 rule applies: `isError` is cleared on
     every cell. The toast is `Grid is clean — all words are valid!` only when `removed_count === 0`;
     when the server wanted to remove only theme-locked letters it reads
     `Nothing removed: theme-locked letters are kept.`
- **Emptying the fill, the black squares or an area (0.2.39).** Three commands empty squares
  (`src/lib/emptyGrid.js`: `planEmpty`, `writeEmptied`):

  | Button | Where | What goes |
  |---|---|---|
  | `Empty the fill` | Grid tool, heading `Empty` | Every letter that is no theme word's |
  | `Empty the fill and black squares` | Grid tool, heading `Empty` | The same letters, and the black squares the theme words can do without |
  | `Empty the area` | Search and Autofill tools, beside the marked area; only while an area is marked and none is being chosen. Not in the Assistant | The same letters, inside the rectangle only. Black squares stay |

  - **What stays:** every theme-locked letter, and every word of the theme set that a whole entry of the grid reads,
    marked or not, except one set aside. An unmarked word stays unmarked. Where it stands comes from
    `crossword theme placed` (`places`), asked at the click when the set has an entry that is not set aside; of a word
    that stands twice unmarked, the first in slot order is kept. Clues stay; those whose entry is gone show under
    `Orphaned`.
  - **Which black squares stay (rule A):** those that end a theme word, marked or kept, and those without which an entry
    of one or two squares would be left, repeated until none is. With Symmetry on, a black mirror square of a kept one
    stays too. An entry that was short before stays short. Set aside: keeping only the squares that end a theme word
    ([why not](../../out-of-scope/empty-keeping-only-the-theme-word-ends.md)).
  - **The confirm**, above the grid, buttons `Empty` and `Cancel`: `Empty 1 square?`, `Open 24 black squares?` or
    `Empty 150 squares and open 24 black squares?`; then, when a theme word stays, `4 theme words stay.`
    (`1 theme word stays.`), with `, and 10 black squares` before the full stop when black squares are asked for and
    some stay; then `Kept though not marked: HAIL, SNOW.` when there are such words. A theme word here is a marked
    word or a kept unmarked one; a locked run that is no whole word is kept and not counted. For an area, only the
    words with a square in it are counted and named. One confirm at a time, Clean's included.
  - **The confirm goes away**, nothing written, when a letter, black square or theme lock changes, the theme set or
    Symmetry changes, the marked area changes (for `Empty the area`), a run or Apply All starts, or the document is
    replaced. An answer about the theme words that arrives after one of these is dropped without a message. A save
    that makes a new saved grid is none of them.
  - **After `Empty`:** an info toast (`Emptied 150 squares.`, `Opened 24 black squares.`,
    `Emptied 150 squares and opened 24 black squares.`); one undo step (§3.9); a `Keep fill` or `Keep partial fill`
    offer is withdrawn; an area stays marked. The next save of a full saved grid goes to a new one (§3.4).
  - **Red marks:** as after an accepted Clean, `isError` is cleared on every square of each across and down run, of the
    grid after the write, that holds a square that was emptied or opened. So a flagged theme word loses its red where
    emptied entries cross it, until the next Verify.
  - **Disabled** when no square would change by the grid alone, and during a run and Apply All. Because the theme set
    is read only at the click, a button can be enabled with nothing to take; it then says
    `Nothing to empty: every letter is part of a theme word.` When the question about the theme words fails:
    `Nothing was emptied: could not find the theme words on the grid.`
  - **On a full grid**, a theme word with no place reads `The grid is full. Empty the fill to open places for it.` in
    place of `No open entry of the grid takes it as the grid stands.`

Tests: step 3 (`N === 0`, both toasts); G6: `handlePatternSelect` does not mutate the previous grid's
cells; S1: typing during a Verify or Clean request survives its response, and Start or a grid change
dismisses the open confirm. Emptying (0.2.39): `emptyGrid.test.js` and `App.emptyTheFill.test.jsx`; the places of
the theme words, `test_theme_placed.py`.

**[NOTE]** The stale write is live on `main` today: both handlers end in `setGrid(newGrid)` built from
the closure's `grid`, so letters typed while a Verify or Clean request is in flight are reverted. Filed as #73.

**[NOTE]** `verify_words` and `clean_grid` are defined in `backend/api/routes.py` and have no CLI
command. That deviates from "the CLI is the single source of truth" (`.claude/CLAUDE.md`). Moving them is
out of scope here; recorded only.

**[NOTE]** #62 and #63 came from the 2026-08-23 Greptile audit (PR #35), re-checked on `fd392c9` and filed
2026-10-23. #62 and Clean (G5) destroy theme-locked letters, the same class as the autofill rule in §2.

### 3.6 Theme panel and the top bar (TH5, G11)

**[SPEC]**
- With the Theme panel open, the top bar, including the Save button, is fully visible and clickable. The
  panel is laid out below the top bar (offset by the top bar's height, taken from the layout's own
  value, not a copied pixel count), or in flow in the inspector column. The narrowest width tested is
  1024 px; phone width is out of scope. **[?]** If the QA doc names another smallest width, that one
  governs.
- `ThemeWordsPanel.scss` today positions the panel `fixed` with `z-index: 1000`, which covers the top
  bar. That is the defect.
- The panel's existing × close keeps working.
- With the Theme panel open, a rail click on any other tool (Grid, Search, Autofill, Lists, Import,
  Export) closes the panel by the same path as its ×, and shows that tool; the rail highlights the tool
  shown. A click on Theme while it is open leaves it open; the VIEW toggles (`Symmetry`) are not tools
  and leave it open. Closing this way is a close under §3.8, so a running Apply All stops (0.2.19).
- With the Theme panel open, Save grid's "Name this grid" prompt opens above the panel; its field, Save and
  Cancel are clickable at 1024 px. The toasts stay above the prompt (#93).

**[NOTE]** Why it is must-have: the Save button in `TopBar` is the only save control. There is no Cmd+S
shortcut and no Escape handler, so a covered top bar makes Save unreachable until the panel is closed.

### 3.7 Grid writers and `isAutofilled` (G12, UI side)

**[SPEC]**
- Each cell gains a boolean `isAutofilled`. The autofill merge (`mergeGridPreserveThemeLocked` and the
  "Keep partial fill" path of §2.3) sets it on a letter it writes, which by §2.3's merge rule is only
  into a cell that is empty or already `isAutofilled` in the current grid, and on no other cell.
- **Every other UI writer clears it** on **every cell it writes**, a cell given the same letter
  included (S5): `setLetter`, `toggleBlackSquare` (both the
  cell and its symmetric partner), `toggleThemeLock`, `handlePatternSelect`, `handleThemeWordApplied`, `handleGridImport`,
  `handleCleanGrid`, and New grid (§3.2); restore-on-load and Open saved (§3.4) are the exceptions and
  load provenance as saved, as do Undo and Redo (§3.9), which restore it with the content. A cell the user retypes with the same letter is user-typed.
- Tests: one per writer in the list above, including a same-letter write, asserts `isAutofilled` is
  `false` afterwards.
- Saved grids carry the field per cell (§3.4); an entry without it reads as `false`. JSON export may
  include it; import ignores it, so every imported letter counts as typed.
- The UI sends only cells with a letter and `isAutofilled` false as locked letters; the lock channel
  through the route and the CLI argv is §2. This section owns the flag and its writers, §2 owns what is
  locked.

---

### 3.8 Theme suggestions (#19 panel half, #20)

**[SPEC]**
- **Fresh suggestions (#19, panel half).** While the Theme panel shows suggestions, any change to the
  grid's letters or black squares runs `ThemeWordsPanel`'s `analyzePlacements` again for the same words,
  debounced, and replaces the list. A placement offered before the change is never applied after it:
  Apply on an entry from a superseded list does nothing and the panel says `Suggestions updated for
  the changed grid.` Today the list is fetched on upload, or by the "Analyze Placements" button, which renders only
  while no suggestions exist; once a list shows, nothing refreshes it (QA TH2b).
- **Apply All tells the truth (#20).** `handleApplyAllPlacements` keeps each word's failure instead of
  counting it in a bare catch. The summary counts only the words this action applied, and lists every
  skipped word with its reason: for a 400 with a `conflicts` array, the server's conflict text (as
  `handleApplyPlacement` already shows it, fixed under #15); for any other failure, `Could not reach
  the server` or the error's message. `skipped due to conflicts` is used only for real conflicts.
- **A word already in place is not applied again (#80, TH3; owner 2026-10-31).** When a word's best
  suggestion is the cells it already occupies, each holding its letter and theme-locked, Apply All sends no
  request for it, does not count it in N, and lists it as `WORD (already on grid)`. Re-applying it changes
  nothing, so it is not one of the words this action applied. A word whose letters are typed but not locked is
  applied, since the apply is what locks it. `ThemePlacer` still offers the word's own position: dropping it
  there would make Apply All place the word a second time elsewhere.
- **Added black squares are reported (#104).** The apply route's `added_black_squares` reaches App, which
  counts the listed cells its merge actually writes (a cell the user changed in flight keeps the user's value
  and is not counted). App's apply toast appends ` (added N black squares)` when N > 0, and Apply All's summary
  carries the total the same way. `onApplyPlacement` returns `{ applied: true, addedBlackSquares: N }` when App
  wrote the grid; any other return is a dropped reply (PD-6-G12).
- **Placement preview (#106).** Pointing at a suggestion, or reaching its button with the Tab key, shows it on the
  grid: the word's squares coloured, its letters grey in the empty ones, and the black squares the apply would add.
  The squares come with the suggestion (`added_black_squares`, worked out by the function the apply uses). The preview
  is no part of the grid, so nothing is written, saved or undoable. None is shown while `editingPaused`, nor while the
  list is superseded. The help text reads `Point at a suggestion to see it on the grid. Click "Apply This Placement"
  to place a word and lock it.`
- **Positions are 1-based (#94).** Every position the Theme panel shows (the placement label, and the skip and
  conflict reasons from Apply and Apply All) counts rows and columns from 1, matching the grid's labels:
  the cell the grid shows as row 8, col 9 is reported as `Row 8, Col 9` and `(8, 9)`. The payload fields
  (`row`, `col` on a suggestion or placement) stay zero-based; the +1 is added only where text is formatted.
- **Applying against the grid that was sent (0.2.8, review F1, F4).** A theme apply response is merged
  against the grid its request was built from: a cell the user changed after the request was sent keeps
  the user's value. A response landing after the document was replaced is dropped (PD-6-G12). Apply All
  stops when the Theme panel closes: it sends no further request and drops a reply that lands after the close, and shows no summary.
- Tests: a grid change while suggestions show triggers one refetch and drops the old list; Apply on a
  superseded entry is a no-op; Apply All with a 400 conflict, a 500 and a network failure reports three
  different reasons and counts only its own applies; Apply All skips a word locked in place without a request,
  and applies one typed but unlocked; a reply listing two added black squares toasts `(added 2 black squares)`
  and one the user edited in flight counts 1; the summary carries the total.

**[NOTE]** #19's backend half stays open: `ThemePlacer.apply_placement` writes only a word's letters,
not the black squares the real applier writes, so the second and later suggestions in one batch can
still be refused on apply. With fresh suggestions on every grid change, a novice sees the refusal's
real reason (above) instead of a stale offer.

---

### 3.9 Undo and redo (U1)

**[SPEC]** (owner 2026-10-25: "The undo should be there"; the three defaults below accepted the same day)
- **Controls.** `Undo` and `Redo` buttons in the top bar, each disabled when there is nothing to undo or
  redo. Keys: Cmd+Z (macOS) / Ctrl+Z undo; Cmd+Shift+Z / Ctrl+Shift+Z and Ctrl+Y redo. The keys work
  wherever focus is, except in an `input`, `textarea`, `select` or contenteditable element, which keep
  their own text undo. The grid's own key listener is not enough, because after Apply All or Search the
  focus is on a panel button.
- **What one step is.** Each of these user actions, when it changes the grid, is one undo step: typing or
  deleting one letter (one letter is one step, ruled; beat: coalescing a typed word, which needs a rule
  for where a word ends); a black-square toggle together with its symmetric partner; a theme-lock toggle;
  placing a Search result; `Apply This Placement`; one whole `Apply All Best Placements`, whatever number
  of words it applies (its requests are sequential and async, so the step opens before the first request
  and closes when the loop ends by any path, including an early return; an edit the user makes while it
  runs belongs to its step, and Undo and Redo do nothing until it ends); an accepted Clean; an accepted emptying of
  the fill, the black squares or an area (§3.5, 0.2.39), letters and black squares together; and a
  finished autofill run that changed the grid, including "Keep partial fill"; committing a changed clue, Keep, and deleting an orphaned clue (one committed clue is one step; beat: a step per keystroke). A run whose outcome
  restores the Start snapshot (§2.3) changed nothing and adds no step. An action counts as a change only
  when the content signature (below) differs before and after: retyping the same letter over a typed
  letter adds no step, over an autofilled one it does (`isAutofilled` changes).
- **Not steps.** Verify's red marks (`isError`), autofill's red cells (`isBlocked`), numbering, autofill's
  in-progress merges, and selection.
- **What a step holds.** A snapshot of the grid's content before the action: exactly the fields the document signature reads: size, each cell's `letter`, `isBlack`, `isThemeLocked` and `isAutofilled`, and the clue map (clue-authoring spec §4.1). Undoing
  back to the saved content therefore makes the document clean again: `isDirty` is false, the top bar
  shows the saved state rather than `unsaved changes` (unless no saved grid holds the document: §3.4, Leaving the
  page), and a pending autosave is cancelled, since there
  is nothing new to write. This holds for any return to the saved content, not only by undo, and `isAutofilled` provenance (§3.7)
  comes back with the letters. For a successful autofill run, the "before" snapshot is the machine's Start
  snapshot (§2.3); no second copy is taken. For "Keep partial fill", which merges against the grid as it
  is when clicked (§2.3), the "before" snapshot is that grid, since the user may have edited or undone
  since the run ended. History is recorded at these user-action handlers in `App`, not inside
  `setGrid`, because autofill, numbering and Verify also write through `setGrid`.
- **Restoring.** Undo replaces the current content with the step's snapshot and pushes the current content
  onto the redo stack. Redo does the reverse. Both clear `isError` and `isBlocked` on every cell, since a
  red mark on a letter that undo removed or restored is stale. Numbering follows the restored black
  squares as it does after any edit. Any new step clears the redo stack. History keeps the latest 100
  steps.
- **History ends with the document.** New grid, a grid-size change, Import and Open saved (including
  restore on load) clear both stacks (ruled; beat: undoing across a replacement, which would restore
  content under a different document identity, §3.4; a replacement of a grid with content already asks a
  confirm, and a document with no content (§3.2) loses only its redo stack). Clearing also ends an open Apply All step
  without recording it. A save
  fork (§3.4 S4) is the same document continuing, so history survives it.
- **Gating.** Undo and Redo are grid writers under D1 (§2.3): disabled while a run is live, and each
  returns early when the check fails at write time.
- **Async responses after an undo.** An undo or redo counts as a grid change for every rule that already
  protects edits made while a request is in flight: Verify and Clean apply their response to the current
  grid (S1), a theme apply response merges against the grid its request was built from (§3.8), and any
  grid change dismisses an open Clean confirm (§3.5).
- Tests: one step per action in the list, with Apply All of three words as one step; undo then redo
  restores both contents exactly, including `isAutofilled` and `isThemeLocked`; undo back to the saved
  content clears the dirty state; restore clears `isError` and `isBlocked`; a new edit clears redo; each
  replacement clears both stacks; a fork keeps them; undo and redo do nothing while a run is live; the
  keys are ignored in a text input; the buttons' disabled states follow the stacks.

### 3.10 Theme marks in the grid file

**[SPEC]** (owner 2026-12-24: "A", to "Should an exported file keep the theme marks?")
- **The key.** The web app's grid file has an optional key `"theme_cells": [[row, col], ...]`, zero-based: the squares
  that hold a letter and a theme mark. The page calls the same mark `isThemeLocked` (`src/api/gridCodec.js`). It is
  not `"theme"`, the theme set, nor `"locked"`, which tells `fill` exactly which letters it may not change (§2.1).
- **Export** (`write_grid_document`). With the key in its input, the file holds it as the last key, sorted by row and
  then column, each square once; without it, no key. The page sends the key only when at least one square that holds
  a letter is marked. A mark on an empty square, which a right-click can set, is not sent, so the file does not keep it.
- **Import** (`read_grid_document`). The value comes back sorted, each square once, and the page marks those squares.
  A file without the key imports as before, with no mark.
- **Refusals**, the same for import and for both export formats, `row` and `col` as in the file:

  | The value | The message |
  |---|---|
  | is not a list, or an item is not a list of two integers (`true` and `1.0` are not integers) | `Invalid grid data: "theme_cells" must be a list of [row, col] pairs` |
  | names a square outside the grid | `Invalid theme mark at (row, col): the square is outside the grid` |
  | names a black square | `Invalid theme mark at (row, col): the square is black` |
  | names an empty square | `Invalid theme mark at (row, col): the square is empty` |

  The page shows the message where it shows every other refused file, and imports nothing.
- **`fill`** carries the key unchanged and unchecked, as it does `clues` and `theme` (`CARRIED_KEYS`): into the output
  file, into its input file when no `-o` is given, and through a pause and a resume. The key locks nothing: by default
  `fill` keeps every letter of its input (§2.1), marked or not, and with `--no-lock-filled` it may change any of them.
- **Tests.** One real run from the route to the CLI and back; a `fill` that writes over its input; a paused and resumed
  run; each refusal; a file without the key.

## 4. Word lists and CLI rulings (#57)

**[SPEC]**
- **Item 1 (L11):** the word-list line parser folds letters to A–Z with Unicode NFKD decomposition,
  dropping combining marks (`CAFÉ` → `CAFE`, `NAÏVE` → `NAIVE`, `ÜBER` → `UBER`). A word that still
  contains a non-A–Z letter after folding is skipped with reason `not letters only`. The upload preview
  shows the folded word. `ß`, `Æ` and `Ø` have no NFKD decomposition and are skipped with that reason.
  The fold lives in the shared load path, `WordList.from_file → parse_line → add_words` in
  `cli/src/fill/word_list.py`, so the solver and the upload preview fold identically (the solver loads
  lists via `from_file`, not through the upload parser). `WordList._is_valid_word` is tightened from
  `isalpha()` plus `isupper()`, which accept non-ASCII letters, to require ASCII A–Z.
  Tests: the fold changes the expected output of `cli/tests/unit/test_parse_wordlist_command.py`'s
  `test_accented_word_accepted` (`CAFÉ` was kept as `CAFÉ`), which is updated; the fold rows are added to
  `backend/tests/integration/test_parse_wordlist_e2e.py`, which has no accented input today. Folding
  uppercases only ASCII letters: `"ß".upper()` is `"SS"`, so a plain `upper()` before the A–Z check would
  accept `ß` as `SS`.
  The Lists panel's edits key on the same word. `WordListManager.add_words` and `remove_words` identify a
  stored line, and a requested word, by `WordList.canonical_word` of the word `parse_line` returns, so an
  add or a removal of `CAFE` acts on a stored `CAFÉ;50`, and one of `GRAPE` on `grape,40`. A line
  `parse_line` rejects keeps the old key, its text before `;` uppercased. A removal drops every stored line
  with the key; an add's rewrite keeps the one the list shows: the first that `parse_line` accepts, or the
  first if none does. An add writes each line
  uppercased unless uppercasing would change its key, as `"ß".upper()` → `"SS"` does; such a line is written
  as given, so a stored or added `STRAßE` stays skipped instead of becoming `STRASSE`.
- **Item 2 (SR4):** with no word list selected, the Search button is disabled with the hint
  `Select at least one word list`. The CLI's built-in fallback list is not reachable from the UI.
  Nor from the API: `POST /api/pattern` and `POST /api/pattern/with-progress` reject an explicit
  `wordlists: []` with 400 `NO_WORDLIST`; an absent `wordlists` key still means `["comprehensive"]`.
  **SR2:** when a search returns results, the Search panel scrolls the results section into view, so the
  first results are visible without the user scrolling past the word-list checklist. The panel's layout and
  control order are unchanged.
- **Item 3 (CLI-normalize):** the default `normalize` rule keeps letters only:
  `normalize "Hello, World!"` → `HELLOWORLD`. The named rules in `conventions.py` keep their behaviour;
  only the default rule changes. The default rule uppercases with `str.upper()` after the fold, so a
  letter with no NFKD decomposition is kept and `ß` becomes `SS` (`normalize "Straße"` → `STRASSE`;
  `Æ`, `Ø`, `Œ` are kept as they are). This is deliberately unlike the word-list parser (item 1), which
  skips them: `normalize` suggests an entry, and `SS` is the usual crossword spelling of `ß`.
- **Item 4 (TH4):** each theme word's suggestions are its best placements on the grid as it is, found
  independently of the other theme words, so `No valid placements found for this word` appears only when
  the word fits nowhere on the current grid. A word that fits nowhere gets no suggestions (no placement
  marked with a warning is offered in their place). The first suggestion of each word that can be placed
  together with others is its place in a joint plan: one placement per word, checked as if applied in
  turn with the same conflict check and the same black squares the apply step writes. The search keeps the
  plan that places the most words among a bounded set of each word's best candidates, then the highest
  total score. The search also has a fixed budget of steps, so on a crowded set of words it can stop
  before it has tried every combination and keep the best plan found so far, which may place
  fewer words than the best possible plan; the plan is always valid. The words are listed plan members first, in plan order, then the rest, so `Apply All Best
  Placements` applies the plan before any word it leaves out; such a word is then skipped with the
  server's reason (TH3). Out of scope: the rule for letters that abut a placed word side by side (#19
  defect 3). A theme list can have any number of words. The plan search goes through them in a loop, so a
  long list does not reach Python's recursion limit. Response time grows with every word: a request that
  takes more than 60 seconds is answered with 504, and the panel shows `Finding placements timed out`.

---

## 5. Install (macOS and Linux)

**[SPEC]**
- **README "Before you start"**, the first section after the screenshots:
  - Python 3.9 or later: on macOS, from python.org (the system `python3` stub opens an Xcode
    command-line-tools install dialog on first use; either path works); on Linux, the distribution's
    `python3` and `python3-venv` packages.
  - Node.js 18 or later (LTS): from nodejs.org, or the distribution package if it is 18 or later.
  - Getting the code: "Download ZIP" from GitHub, or `git clone`. After a ZIP extract the README's
    `chmod +x setup.sh` line is part of the steps.
  - One line: Windows is not supported yet.
- **README "Using the app"**: a short tour, one or two lines per visible tool (Grid, Lists, Search,
  Theme, Autofill, Import/Export), naming the controls as they appear on screen.
- **`setup.sh`:**
  - The existing Python ≥3.9 and Node ≥18 checks print `Missing: <tool> <minimum version> — install from
    <url>` (python.org/downloads, nodejs.org) and exit 1. An `npm` check is added in the same form.
  - After `python3 -m venv`, `setup.sh` checks that `venv/bin/pip` exists. If not (Debian and Ubuntu
    without `python3-venv` leave a partial `venv/`), it removes the venv it just created and prints
    `Install python3-venv (for example: sudo apt install python3-venv), then run ./setup.sh again`,
    and exits 1. The "already exists" branch runs the same check, so a partial venv from an earlier
    run is repaired rather than trusted.
  - `package.json` gains `"engines": {"node": ">=18"}`, matching the README floor. **[?]** Whether the
    repo also gets an `.nvmrc` is open; this spec does not require one.
  - `npm install` becomes `npm ci`, which never writes `package-lock.json`, so setup leaves the tracked
    tree clean (#49). `npm ci` fails outright if `package.json` and the lock disagree, so the plan first
    runs it on a fresh clone with the Node LTS the README names; if it fails, the lock is regenerated
    once with that Node and committed, and SETUP-1 and SETUP-3 confirm it.
- **`run.py`:** `debug=False` by default; `FLASK_DEBUG=1` turns debug on. The docstring and the README's
  dev-mode section say so.
- **Port (I6):** `run.py` reads the `PORT` environment variable, default 5000 (it hard-codes 5000 today).
  On "address already in use" it prints `Port <n> is in use. Start with PORT=<other> python3 run.py`
  instead of a traceback. **[?]** On a stock macOS, AirPlay Receiver may hold :5000; this is from
  general knowledge, not measured here, so the plan checks `lsof -i :5000` on a stock Mac. `vite.config.js`
  reads `process.env.PORT` (default 5000) for the proxy target, and the README says to set the same
  `PORT` for both.

**[NOTE]** ⚠️ Safety: `debug=True` exposes the Werkzeug debugger, which can execute code. On `localhost`
it is still reachable through DNS rebinding. QA graded it S4 (SERVE-1); it is raised here because the
goal is installs by people who will not know it is on.

---

## 6. Acceptance

**[SPEC]** The plan's last task re-runs these cases on a fresh clone under the 2026-10-22 run's method
(on macOS only: E1, the Mac's Homebrew `python3` and `node` under a clean `env -i` environment, run after a previous install is removed; the iframe viewport method of L3/L4), recording each in a new run log next to
the old one:

| Area | Cases | Pass criterion |
|---|---|---|
| Install | SETUP-1, SETUP-2, SETUP-3, SERVE-1 | Setup completes, the tree stays clean, debug off |
| New: ZIP | SETUP-1 and the README `pattern`, `analyze` and `fill` examples on a GitHub "Download ZIP" extract (not a clone), following the README's `chmod +x setup.sh` | Setup completes; the examples run; Search for `C?T` returns CAT, COT and CUT; `chmod +x` alone is enough |
| Grid | G1, G3, G8, G9 | New grid, discoverable black squares, no Heatmap toggle, save restored |
| New: SAVE-NAMED | Autosave a grid, then Save under a name, Open saved, Delete; fill storage until a write fails | Autosave keeps one entry per grid, except over a full one (0.2.38); the name prompt appears only on Save; Open asks the confirm; the quota text shows on an explicit Save |
| Grid guards | New: SR-PLACE (place a Search result across a black square and a theme-locked cell); new: CL-CLEAR (Verify flags cells, retype them, Clean) | Protected cells unchanged; no red cells after "Grid is clean" |
| New: CL-CLEAN-GUARD | Theme-lock a word, type an invalid word elsewhere, press Clean; once with Cancel, once with the confirm accepted | The confirm shows `Clean will remove N letters` with `N` equal to the non-theme-locked letters in the slots Clean flags (Clean blanks every cell of a flagged slot, so a crossing letter counts too); Cancel changes nothing, including `isError`; accepting removes those letters and every theme-locked letter is unchanged |
| New: PORT | Start with `PORT=<other>` while :5000 is held, and with the port in use; the Vite proxy with the same `PORT` | The app serves on `<other>`; the in-use case prints `Port <n> is in use. Start with PORT=<other> python3 run.py`, no traceback |
| New: SETUP-MISSING | `setup.sh` with each tool (python3, node, npm) absent in turn; `FLASK_DEBUG=1 python3 run.py` | Each prints its `Missing: <tool> <minimum version> — install from <url>` and exits 1; debug is off unless `FLASK_DEBUG=1` |
| New: CLEAN-PREV | On a Mac that had the 2026-10-22 version (`4678406`) installed and used: clear the origin's browser storage, serve `4678406` and save one grid, delete its folder (keeping the browser's storage), then a fresh clone, `./setup.sh` and open the app | Setup builds a new `venv/` whose `venv/bin/python --version` equals E1's `python3 --version`; `which -a python3 node npm npx pip3` under E1 is pasted; the app loads with no blank page and its console-error count is pasted; each of the old version's saved entries either opens or is reported in a plain message, never a crash. If `4678406` cannot serve, the storage part is NOT-TESTABLE with the reason pasted |
| New: MACOS | `setup.sh` as macOS runs it; the Python requirements on Homebrew `python3` 3.14; port 5000 before any server starts | `head -1 setup.sh` and `/bin/bash --version` are pasted and setup completes under that bash; the pip install log is kept and `grep -c 'Building wheel'` on it reads 0 (wheels only); `lsof -nP -iTCP:5000 -sTCP:LISTEN` is pasted, and where :5000 is free the log says the in-use path is covered by PORT |
| New: F-WORKFLOW | On a fresh clone, following only the README: New grid 15x15, black squares with `Symmetry` on, load theme words with `Choose File`, `Apply All Best Placements`, fill one slot from a Search result, `Start Autofill` for the rest, `Verify words`, `Clean grid` if anything is red, `Undo` and `Redo` once each, `Save grid` under a name, reload, `Open saved`, Export JSON, HTML and Text | Every step can be done from the README and the visible controls alone, with no dead end; each step shows its result on the grid or in a message; across the whole run the browser console shows no uncaught error and the network log no 5xx response (both counts pasted into the log) |
| New: F-TOUR | Follow README "Using the app" literally, start to finish | Every step works as written; every backticked control is where the README says |
| New: F-IMPORT | `Upload File` with `example_11x11.json`, `example_15x15.json` and `example_21x21.json`; `Paste JSON` with one of them; import over a grid with letters; a malformed file and malformed pasted text | The grid matches the file (size and black squares); importing over letters asks the replace confirm; malformed input shows a plain message, no crash or blank grid, and the current grid is unchanged |
| New: F-EDIT | New grid at 11x11, 15x15 and 21x21; type letters; arrows, Enter, Tab and Backspace as the grid's hint line describes; place and remove black squares with `Symmetry` on and off; Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z after each kind of edit | Each key does what the hint line says; the mirror square follows the toggle; numbering and the GRID stats (Total, Black, Filled, Words) update after each change; undo and redo step back and forth one edit at a time (§3.9) |
| New: F-THEME-LOAD | (a) `Choose File` with a list holding a lowercase word, a blank line and a duplicate, then `Apply This Placement` on one suggestion; (b) `Choose File` with a list that also holds a 2-letter word and a word longer than the grid | (a) The words load in uppercase, once each, and the applied word is on the grid and shown as theme-locked; (b) nothing loads and the message names an invalid word with its reason (today's rule: one invalid word rejects the file) |
| New: F-LISTS | First start: the Lists panel; `Show Stats` and the `Words (N)` list of a shipped list; `Upload Wordlist` with a plain ASCII list holding a word no shipped list has, reading the upload's `Preview`; `Add Words`; delete the uploaded list | The shipped lists are shown and selected by default; the uploaded list can be ticked in Search and in Autofill, and Search finds its unique word; deleting asks a confirm and removes it from Search and Autofill |
| New: F-SEARCH | On the default lists: `C?T`, a 6-letter all-`?` pattern, a pattern no word matches (e.g. `Q?Z??`); place one result in an empty slot | Every result matches the pattern and its length; the no-match case shows a message, not an empty panel; the placed word fills exactly that slot |
| New: F-EXPORT | Export JSON, HTML and Text, each after `Preview` (HTML's preview says it is not available and points to Export); import the exported JSON into a new grid | Each export downloads a file whose content matches the grid; the JSON round trip restores letters, black squares and theme marks (§3.10, owner 2026-12-24; added in Phase U) |
| New: F-RESTORE | A grid with letters, black squares and a theme-locked word; reload; then `Open saved` on its named save | Letters, black squares and the theme lock survive both paths |
| New: F-FEEDBACK | Across every browser row: each action that writes the grid or calls the server (apply, place, Verify, Clean, Save, import, export, upload, autofill, undo, redo) | Each shows visible feedback (a message, a toast or a grid change) within 2 s, or a busy state (2 s: Claude's threshold); every error message names the problem in plain language, with no stack trace, raw JSON or bare HTTP code |
| Hidden | CL1, A-SBS, new: EXPORT-HIDE | Control absent; the Export panel shows no PDF or `.puz` option, no "Include clues" checkbox, and no PDF or `.puz` line under Format Information |
| New: TH2b | With suggestions showing, place a black square through an offered placement | The list refreshes; that placement is no longer offered; nothing stale can be applied |
| New: TH3 | Apply one placement, then Apply All Best Placements, with one word that conflicts | The summary counts only Apply All's own applies and names the skipped word with the server's reason |
| New: TH4 | Import `example_11x11.json`, upload OBSERVATION, MIRRORIMAGE, PERFORMANCE, read the suggestions, then Apply All Best Placements | Every word lists at least one suggestion; Apply All places two words and names the third as skipped with the server's reason |
| New: TH5 | Open the Theme panel at the desktop viewport and at 1024 px, the QA run's smallest desktop width (phone width is out of scope) | The top bar and Save are visible and clickable; Save succeeds with the panel open |
| New: UNDO | On a grid with typed letters: undo and redo each step kind of §3.9 (letter, black square with its mirror, theme lock, Search placement, `Apply This Placement`, a three-word `Apply All Best Placements`, an accepted Clean, a finished autofill run), with the buttons and with the keys; undo back to the last save; type after an undo; New grid and Import; press Cmd/Ctrl+Z inside the Search pattern field | Each step undoes and redoes as one step, restoring letters, black squares and theme locks exactly, and autofill marks as read from the saved entry in `localStorage` after a Save (they are not drawn on the grid), with no red cell left; undoing back to the last save clears `unsaved changes`; typing after an undo greys `Redo`; New grid and Import grey both buttons; Cmd/Ctrl+Z in the Search field edits the text only |
| Autofill | A2, A3, A4 | Panel returns to idle by itself; every letter typed before Start is unchanged |
| Lists, CLI | L11, SR4, SR2, CLI-normalize | Per §4 |
| New: AF-LOCK | Type letters, run Repair on the 11x11, cancel and let one run end | Typed letters intact in every progress sample and at the end |
| New: AF-BLOCK | Type a partial pattern no word fits (e.g. `QX` in the first two cells of a 3-letter slot, pattern `QX?`; a fully typed off-list word is case 2, not a block) | Run does not start; those cells red; message as §2.3. A valid word typed elsewhere in the grid stays black, not red (C1: only directly dead slots count) |
| New: AF-BLOCK-LEN | Tick a single list that has no word of some slot length in the grid (`awk '{print length($1)}' <list> \| sort -n \| uniq -c` shows which lengths it has); type a valid word elsewhere; Start | Run does not start; `The selected word lists have no words of length N.`; no cell red, including the typed word. Repeat on an empty grid: the same block (M2) |
| New: AF-DEFAULTS | Press Start with all panel defaults on the shipped 11x11 and 15x15 example grids, after typing a few letters | `Successfully filled`, **or** a partial result with every typed letter intact and the panel back at idle; the log records which |
| New: AF-SUB2 | Open a second progress stream on a running task and close it | The panel still reaches its terminal state |
| New: AF-REFILL | Run Repair, choose "Keep partial fill", type a letter, press Start again | The typed letter is intact; the run is not refused because of the autofilled letters; the lock list sent excludes them |
| New: AF-LOCKED-CROSS | Under Repair, type an off-list word and a listed word below the score floor, each crossed by open slots; Start | The run fills the crossing slots or reports them in `"stuck_cells"`; it never rejects every placement |
| New: AF-GATE | Start a run, then use every writer in §2.3's D1 list: typing, Backspace, black-square and theme-lock toggles, Search placement, theme apply, import, Verify, Clean, grid size, New grid, Open saved, Undo and Redo (buttons and keys), the Clues panel's inputs, Keep and Delete | None of them changes the grid or the clues; `Editing is paused while autofill runs.` shows |
| New: AF-OFFLIST | Type a word not in the lists (case 2), Start | The run proceeds; those cells show red; the toast `Typed words not in the selected word lists: <WORD>` shows |
| New: AF-NOLISTS | Untick every word list | Start is disabled with `Select at least one word list` (I5) |
| New: AF-VERIFY-STALE | Press Verify (and, separately, Clean), type a letter while the request is in flight | The typed letter survives the response; an open Clean confirm is dismissed by the typing (S1) |
| New: AF-SAVE-RUN | Start a run, wait for autosave, reload mid-run | The restored grid is the Start grid (S2) |
| New: SAVE-SIZE | Save a 21x21 grid, switch to 11x11, reload or Open saved | The saved grid restores at its own size, with its letters (S3) |
| New: SAVE-TABS | Open one saved grid in two tabs, edit and save in both | The second save forks `<name> (copy)`; neither tab's work is lost (S4) |
| New: SAVE-LEAVE | Import a grid and reload without an edit; then delete the open grid's save, close the tab and open the app again | The grid is there both times, as a new save; the label read `unsaved changes` before (0.2.40) |
| New: PROV-SAME | Autofill a letter, retype the same letter, Start again | The letter is in the lock list (S5) |
| New: FULL-GRID | Fill every cell, open the Autofill panel | Start is disabled; the hint says to empty the fill or an area (P18, 0.2.39) |

---

## 7. Open points (default applies if unruled by 2026-10-30)

Owner approval of 0.2.2 on 2026-10-23 ruled every row's default as written; P17 carries its own ruling.

| # | Question | Default |
|---|---|---|
| P1 | `fill`'s `--lock-filled` default on the CLI, not only from the UI | On. The owner rule is about what the user typed; a CLI user's input grid is what they typed. The shipped `data/grids/example_11x11.json`, `data/grids/example_15x15.json` and `data/grids/example_21x21.json` contain no letters, so the README's `fill` example (R7) is unaffected. An explicit `"locked"` key in the grid file (the UI's channel, §2.2) overrides lock-every-letter. |
| P2 | Pre-flight min score | `0`: block only when no listed word fits at all. |
| P3 | Tracker retention after the terminal event | 60 s. |
| P4 | Client watchdog grace | 30 s beyond the route's `"ceiling_seconds"` (§2.4). |
| P5 | Accent folding scope | Every word-list load: the shared `WordList.from_file → parse_line → add_words` path of §4, so upload preview and solver fold alike; `pattern` input is already A–Z and `?`. `[?]` `verify_words` and `clean_grid` in `backend/api/routes.py` read lists with their own parser; whether they fold is for the plan to check. |
| P6 | Case 2 (a typed word not in the lists): stop the run, or mark it red and continue | Mark red, warn, continue. The owner rule stops the run when the solver *blocks*; an off-list typed word does not block it, since the solver fills around a fixed slot (B1 makes a fully locked slot valid in repair and hybrid; beam fills around it, observed in §2.1). Stopping would refuse every grid with a deliberate proper noun. |
| P7 | The UI route's ceiling addend (§2.2) | `CLI_STARTUP_BUDGET_SECONDS`, the adapter's addend, replacing `+ 10`, so startup and pre-flight cannot kill a run before it reports. Cost: a stuck run lives longer before `error`. |
| P8 | Lists with no word of a slot's length, whatever the lock set (§2.1) | Refuse with `"no_word_of_length"` and no red cells, on every fresh run, with or without typed letters, so one unrelated typed letter never changes the outcome. It is a new block that no user letter causes. 0.2.7, owner 2026-10-24: not under `--adaptive`, where pre-flight does not run (§2.1). |
| P9 | Every slot filled but `success: false` (§2.3) | Restore the snapshot and offer "Keep fill". The owner ruling covers failed and partial runs; this grid is complete but may hold invalid entries. |
| P10 | A refutation only `assess`'s cascade finds, no dead slot (§2.1) | Proceed; case 3 reports. Its red set is ill-defined. |
| P11 | Text of a failed **autosave** (§3.4) | Keep today's `Couldn’t save — will retry.` and the 30 s re-arm; only an explicit Save shows the quota text. Existing tests pin today's text, and a retry cannot fix a full quota. |
| P12 | Autosave versus named saves (§3.4) | One entry per `doc.id`; autosave keeps the name; Save under a new name keeps the old entry and goes on as a new one (0.2.34; before, it renamed in place); a name used by another entry asks to replace it. The owner ruled "All 3", not these mechanics. He did rule, in 0.2.38 ("1A", 2026-12-27), that a full grid is never saved over by an emptier one, which is an exception to the first two. |
| P13 | Port (§5, I6) | `PORT` env var, default 5000, with a clear "port in use" message; the Vite proxy follows. Not measured whether AirPlay holds :5000 on a stock Mac. |
| P14 | Node floor and pin (§5) | `engines` `>=18`, no `.nvmrc`. **[?]** Node 18 is past end of life (April 2025 per the Node.js release schedule, nodejs.org/en/about/previous-releases; from general knowledge, not checked here); raising the floor to 20 is the owner's call. |
| P15 | Clean's toast when only theme-locked letters would go (§3.5) | `Nothing removed: theme-locked letters are kept.` (text by Claude). |
| P16 | Two tabs on one saved grid (§3.4) | Fork on conflict: save as a new entry named `<name> (copy)`. Why: last-writer-wins silently loses a tab's work. |
| P17 | Promote #19/#20 (TH2b, TH3) to must-have? | **Ruled 2026-10-23** (§1): #20 and #19's panel half are must-haves (§3.8); #19's backend half stays stretch. |
| P18 | Re-run autofill on a grid with no empty cells (§2.3) | Not supported in this spec: Start stays disabled and the hint says to clear cells to re-run (0.2.39: to empty the fill or an area). Why: the CLI returns early when there are no empty slots. |

---

## 8. Planning defaults (0.2.4; default applies if unruled by 2026-10-30)

**[SPEC]** Writing the plan surfaced choices the sections above do not make. Each row is the default the
plan implements; a row the owner rules otherwise is amended here and in the plan. Rows marked **★** are
behaviour a user sees and are put to the owner; the rest are mechanics recorded so the plan does not
invent them silently. Ids are the plan's (`PD-<phase>-…`).

| Id | Section | Question | Default |
|---|---|---|---|
| ★ PD-2-PREC | §2.1 | A dead slot that has no word of its length at all and also holds a typed letter: case 1 or B2? | B2: a slot is a length block when `count_matches("?" * n, min_score=0) == 0`; it reports `"no_word_of_length"` with no red cell whether or not it holds a typed letter (P8: one unrelated typed letter never changes the outcome). Only the other dead slots are case 1. |
| PD-2-OUT | §2.1 | Text-mode blocked lines: stream, order, files | stdout; length lines in ascending length; no `-o` file (and no input-file write) on a block. |
| PD-2-WARN | §2.1 | Order and repeats in the off-list warning | Slot-model order; a word typed twice is listed twice. |
| PD-2-STUCK | §2.1 | "the locked cells" of case 3 | The input lock set (not the cells `--theme-entries` adds inside the solver). For (a) only, plus the input's unlocked letters the result grid still holds, in a slot dead on the input letters alone (0.2.30, #75). |
| PD-2-PAUSE | §2.1 | `"stuck_cells"` on the paused payload | `[]`. |
| PD-2-D2 | §2.1 | "holds a letter" for adaptive's black-square drop | Checked on the skeleton grid adaptive restarts from. |
| PD-2-C13 | §2.1 | Does a lock-conflict failed placement fire `on_backtrack`? | No, as for a `used_words` skip. |
| PD-2-C6P | §2.1 | A postcondition failure on a paused result | Also clears the pause markers (one `finally`). |
| PD-3-MSG | §2.2 | `CLIAdapter.fill`'s message on exit 3 (the blocked JSON has no message key) | The adapter renders §2.1's `Blocked: …` text lines from the JSON. |
| PD-3-ERR | §2.2 | `CLIAdapter.fill`'s failure text: "the CLI's stderr" vs `--json-output`, which puts `_fail_fill`'s error on stdout | The stdout JSON `error`; when absent, stderr's non-JSON lines. |
| ★ PD-3-KILL | §2.2, §2.4 | The `error` event's text, which §2.4's "not the kill's" test needs | On a non-zero exit whose stdout parses as JSON with a string `"error"`, the event's message is that string (so `Autofill changed a locked letter; nothing was written.` reaches the user as written, not as `CLI Error (code 1): {…}`). A negative return code (killed by a signal) keeps `CLI Error (code <rc>)`. The client treats an `error` as the cancel's kill when a cancel is pending and the message starts with `CLI Error (code -`. |
| PD-3-EARLY | §2.4 | HTTP status of an early Cancel | 200, as for a kill (a 404 would make the client show the killed run as an error). |
| PD-3-SWEEP | §2.4 | When `generate()` removes expired trackers | On each queue timeout, besides each new subscription. |
| PD-3-NULL | §2.2 | `"locked_cells": null` | Refused with 400 (the validator requires a list); only an absent field means an older client. |
| PD-4A | §3.7 | Which cells Clean "writes" | Only cells whose letter or black state Clean changes (a surviving autofilled letter stays autofilled). |
| ★ PD-5C | §2.3 | Machine state after a blocked run | `failed` (the error card), grid restored, red cells shown. A block is by design, yet it renders like a crash. |
| PD-5D | §2.3 | Is Restore also guarded by the document id? | Yes, as the merge is. |
| PD-5F | §2.3 | `"no_word_of_length"` with several lengths | One message, distinct lengths ascending joined by `, `. |
| PD-5G | §2.3 | The "every slot filled" message without a count | Keep today's no-count variant beside the counted text. |
| ★ PD-5H | §2.4 | Submit timeout: duration, message, a late 202 | 30 s; `Lost contact with the autofill run.`; a 202 arriving later is ignored and its task cancelled best effort. |
| PD-5I | §2.4 | Cancel while `submitting` | Recorded; posted as soon as the 202 brings the task id. |
| PD-5J | §2.4 | A cancel rejection other than 200 or 404 | Treated as 404 (keep waiting for the terminal event or the watchdog). |
| PD-6-G1 | §3.4 | Id and `savedAt` of the migrated legacy entry | `legacy-<savedAt>`, so an interrupted migration does not duplicate. `savedAt` is the blob's `savedAt` if it is a string, else its `timestamp` if a string (the shape written before the save machine, `f380a4f^:src/App.jsx`, carries `timestamp` and no `savedAt`), else `1970-01-01T00:00:00.000Z` (age unknown, sorts last). Beat: an id of `legacy-undefined`; refusing to migrate a blob without `savedAt`. Controller, 2026-10-24. |
| PD-6-G2 | §3.4 | `<time>` in the banner, list and prompt; local or UTC | `YYYY-MM-DD HH:MM`, local time, the default name's shape. |
| PD-6-G3 | §3.4 | Name-collision match | Trimmed, case-sensitive equality. |
| PD-6-G4 | §3.2, §3.4 | Selected cell after New grid, restore, Open saved | None. |
| PD-6-G6 | §3.4 | Status and retry after a failed explicit Save | Status `error`; the 30 s autosave re-arm continues; no second toast. |
| PD-6-G7 | §3.4 | Empty or blank name in the Save prompt | Confirm disabled. |
| PD-6-G8 | §3.4 | Wording of the name-collision confirm | `Replace the saved grid named "<name>"?` with "Replace" and "Cancel". |
| PD-6-G9 | §3.4 | What "Start blank" ("New grid…" since 0.2.27) does | Opens the Grid tool, where New grid is; the §3.2 confirm then applies. |
| ★ PD-6-G10 | §3.5 | Where Clean's confirm renders (Clean is in the top bar; any tool may be open) | Above the grid, whatever tool is open. |
| PD-6-G11 | §3.5 | What "any grid change" means for dismissing Clean's confirm | A change to letters, black squares, theme locks or provenance (`contentSigOf`); not `isError`, so Verify landing does not dismiss it. |
| ★ PD-6-G12 | §2.3, §3.5, §3.8 | A Verify, Clean or theme-apply (0.2.8) response landing after the document was replaced (New grid, Open saved) | Dropped: it writes nothing when the document was replaced since its request (0.2.39; before, when `docId` changed, which a save that makes a new saved grid does too). |
| PD-6-G13 | §3.8 | Refetch debounce | 400 ms. |
| PD-6-G14 | §3.8 | Channel for `Suggestions updated for the changed grid.` | The panel's existing toast. |
| PD-6-G15 | §3.8 | Refetch during Apply All's own grid changes | Suspended while Apply All runs; one refetch afterwards. |
| PD-6-G16 | §3.8 | Does a refetch announce itself? | No; only an Apply on a superseded entry shows the message. |
| PD-6-G17 | §3.8 | `Could not reach the server` versus the error's message | The former when no HTTP response arrived (status 0); otherwise the message. |
| PD-6-G18 | §3.8 | Reasons for words Apply All skips without a request | No suggestion → `no valid placement`; a best suggestion whose `reasoning` contains `WARNING` → `skipped due to conflicts: ` followed by that reasoning. |
| PD-6-G19 | §3.8 | Format of Apply All's summary | `Applied N theme words successfully!` when N > 0, else `Could not apply any theme words`; when any word was skipped, ` Skipped: WORD (reason); WORD (reason)` is appended in suggestion order. The old `(K skipped due to conflicts)` suffix goes. 0.2.24: ` (added M black squares)` goes before the `!` when App wrote M > 0 black squares (#104), and a word already locked in place is skipped as `WORD (already on grid)` (#80). 0.2.28: ` Left N entries shorter than 3 letters at (r, c), …: black them out before filling.` (a 2-cell entry as `(r, c)-(r, c)`) goes after the `!` (before ` Skipped:`) for the empty 1-2 cell entries the applies' black squares left that are still empty at the end (#111). Replaced 2026-12-19 by `Placed N of M theme words…`: part C of [this plan](../plans/2026-12-18-counts-area-fill-placement.md). |
| ★ PD-6-G20 | §3.4 | Fork notice; Delete without a confirm | A fork is silent (the tab continues on the `(copy)` entry). Delete asks the §3.2 confirm, `Delete "<name>"?` with "Delete" and "Cancel", because a deleted save cannot be recovered. |
| PD-6-G21 | §3.4 | What counts as saved after a save during a run (S2) | The signature of the grid that was written (the Start snapshot), not the live grid's; merges during the run do not mark the grid unsaved. |
| PD-L1 | §5 | npm's `<minimum version>` in the `Missing:` line | `npm (installed with Node.js 18 or later)`. |
| PD-L2 | §5 | URL form in the `Missing:` lines | `https://python.org/downloads`, `https://nodejs.org`. |
| PD-L3 | §5 | `<other>` in the port-in-use message | Printed literally; no free port is computed. |
| PD-L4 | §5 | `run.py`: exit code on port in use, a malformed `PORT`, `FLASK_DEBUG` values | Exit 1; a malformed `PORT` is not handled; only `FLASK_DEBUG=1` turns debug on. |
| ★ PD-L5 | §5 | `backend/app.py` has its own `__main__` launcher with `debug=True` | Same rule as `run.py`: debug only with `FLASK_DEBUG=1`, port from `PORT` (the §5 safety note applies to any launcher). |
| PD-L6 | §4 | A bare `ß`, `Æ` or `Ø` line is too short and is classified by length first | Unchanged; the fold rows use longer words (`STRAßE`, `ÆON`, `BJØRN`). |
| PD-L7 | §4 | `normalize` default rule: description text, non-ASCII letters, no letters at all | Description `Letters only`; letters are folded as §4 item 1 folds them; input with no letter gives an empty string. Ruled as written (owner 2026-10-25). |

**[NOTE]** Two code facts the plan follows the spec on, recorded so a reviewer does not read them as
gaps: `handleEvent`'s "all slots filled" test uses counts today, where §2.3 says "the result grid has no
empty white cell"; and today's partial message appends a suggestion suffix, where §2.3 gives
`Partial: X/Y slots (P%)` exactly. The spec governs both, and the tests pinning today's behaviour change.

---

## 9. Amendment record

Finding ids cited in this spec (`D1`–`D3`, `B1`–`B4`, `C1`–`C13`, `G1`–`G13`, `I1`–`I8`, `M1`–`M6`,
`S1`–`S5`) come from the 2026-10-23 review files in `.handoff/drafts/2026-10-23-spec-review/`
(`FINDINGS.md`, `VERIFIED.md`, `REVIEW-0.2.0.md`, `REVIEW-0.2.1-safety.md`,
`REVIEW-0.2.1-plan-readiness.md`), which are untracked; every rule they tag is stated in full where it is cited.

- 0.1.0 (2026-10-23): first version, from the owner rulings in §1.
- 0.1.1 (2026-10-23): before owner review. §2.1 gains lock survival across `to_dict`/`from_dict` (the
  `Autofill` restart loop dropped locks), the pinned `SlotModel.from_grid` constructor and a pre-flight
  latency check; §2.4 covers a run killed at the adapter's ceiling; §5 covers a lock/`package.json`
  mismatch under `npm ci`; case 2's continue-on-red moves from §1's rulings to P6.
- 0.1.2 (2026-10-23): §3.5 adds #62 and #63 to the must-haves (Greptile PR #35 findings, filed that day);
  §6 gains their acceptance cases.
- 0.2.0 (2026-10-23): amended from a three-reviewer review of 0.1.2 (findings re-checked against
  `a72be24`). §1 records owner rulings G5, G10, G11, G12 and G13; TH5 becomes a must-have. §2 gains
  the `"locked"` lock channel, a fail-closed postcondition in `fill`, the `isAutofilled` merge and
  restore, writer gating during a run, `"no_word_of_length"`, blocked results as `complete`, and fixes
  to the pre-flight red set, `"stuck_cells"`, pause markers, the route ceiling, the watchdog and Cancel.
  §3 gains Clean's guard and confirm (§3.5), the Theme panel (§3.6) and grid writers (§3.7); §3.4
  specifies autosave against named saves. §5 gains the venv check, `engines` and `PORT`. §6 gains
  ZIP, Linux, named-save, Clean, export, TH5, defaults and length-block cases. §7 gains P7–P15.
  The 0.2.0 pass also added I5 (zero word lists, §2.3), G1, G6 to G9 (the Grid panel, `handlePatternSelect`
  cell copies, the theme-locked black-square rule, the hint line) and the §3.2 ordering fix (New grid owns
  the clearing).
- 0.2.1 (2026-10-23): amended from a cold review of 0.2.0 (findings M1 to M6 re-checked against
  `a72be24`, plus minors). M1: a unique string document id replaces `gridId` as the save key and the
  machine's stale-merge guard (§2.3, §3.4). M2: the length block runs on every fresh run except `--adaptive` (§2.1, P8; 0.2.7).
  M3: `start` always sends `"locked_cells"`, `[]` meaning lock nothing (§2.2, §2.3). M4: G12 now
  guarantees only that autofilled letters are not locked; whether a solver changes them is `[?]`. M5:
  §6 gains AF-REFILL, AF-LOCKED-CROSS and AF-GATE. M6: the tracker records its terminal event and
  `generate()` re-sends it (§2.4). Minors: `toggleThemeLock` and the restore exceptions (§2.3, §3.7), red
  cell scope and `isBlocked` persistence, Clean's accepted outcome, `"ceiling_seconds"`, §1's must-have
  list, the §3.5 heading, AF-DEFAULTS wording.
- 0.2.2 (2026-10-23): amended from an adversarial safety review and a plan-readiness review of 0.2.1
  (S1 to S5 re-checked against `a72be24`). Stale Verify and Clean writes now apply against the current
  grid (S1, §2.3, §3.5); Save and autosave write the Start snapshot during a run (S2); restore and Open
  saved set `skipNextInitRef` across sizes (S3); two tabs fork a `(copy)` entry (S4, P16); every user
  writer clears `isAutofilled` on every cell it writes (S5, §3.7). Exits: submit timeout, Cancel in
  `submitting`, early Cancel, the C8 `cancelFill`, an `error` during a pending Cancel; also theme-entry
  scope, the black-square merge branch, red-cell order, the numbering token and the full-grid Start
  (P18). `CLIAdapter.fill` parses the blocked JSON. Named tests sit in the sections they test, §6 gains
  PORT, setup, off-list, no-lists, stale-write, save and provenance cases, and ambiguities are resolved
  in place (Vite `PORT`, tracker retention, watchdog arming, 'every slot filled', TH5 width, banner,
  `normalize`, Linux containers). §7 gains P16 to P18 and #65 is out of scope in §1. Owner ruling the same day on P17: #20 and #19's
  panel half become must-haves in a new §3.8, with TH2b and TH3 acceptance cases.
- 0.2.3 (2026-10-23): owner approval of 0.2.2. §7's defaults are ruled as written (P17 ruled earlier);
  G12 (b) re-affirmed after M4 (§1). The two defects live on `main` are filed: S1's stale Verify/Clean
  write as #73 (§3.5) and the theme-entry `_forward_check` defect as #74 (§2.1).
- 0.2.4 (2026-10-23): from writing the plan. A new §8 records the planning defaults (★ rows go to the
  owner; defaults apply if unruled by 2026-10-30); the amendment record moves to §9. §4 names the test that pins the old accent behaviour and
  the `ß` → `SS` trap; §3.1 corrects which `ToolRail.test.jsx` tests mention Heatmap. Same day: PD-5C starred;
  PD-6-G18, G19 and G21 carry their values here rather than pointing at the plan.
- 0.2.5 (2026-10-23): Task 2.11 characterization and owner ruling (option A: record, no product change).
  §2.3's `[?]` on pre-placed unlocked letters and §2.1's `[?]` on beam with a locked off-list word are closed by
  observation (`cli/tests/unit/test_fill_characterization.py`); the `problematic_slots` half of §2.1's `[?]`
  stays open. §7 P6 now cites the observation. Known limitation filed as issue #75.
- 0.2.6 (2026-10-24): §2.3's `[NOTE]` corrected. Beam is not like regex and trie: it rewrites an unlocked
  pre-placed letter when some word passes through that cell (CH2b) and keeps it only when none does (CH2).
  Owner ruling 2026-10-24: option A stands (record, no product change; #75). Found by the Phase 2 cross-task review.
- 0.2.7 (2026-10-24): §2.1 pre-flight narrowed, owner ruling 2026-10-24 (option A). Pre-flight does not run
  under `--adaptive`, and `--theme-entries` words are candidate words of its checks. Beat: (B) skip pre-flight
  under either flag, which loses red cells on a genuinely dead theme run; (C) run it after theme placement and
  after each adaptive pass, inside four solvers, mid-phase; (D) keep it and mark the slow test xfail, leaving
  `--adaptive` unusable on a list without some slot length. Found by CI's slow suite on PR #76 and its review.
  P8 and the §9 M2 line amended to match. Pre-flight only lets more runs through; the lock guarantee is the
  postcondition, unchanged. §2.4: a subscriber whose tracker was removed ends at its next queue timeout (PR #76 review). §2.4 C7: `cancelPending` exposed and Cancel disabled while it holds, no new text (owner 2026-10-24, option A; beat: no change, which gives no feedback for a click; and a `Cancelling…` status line, which adds a user-visible string).
- 0.2.8 (2026-10-24): amended from the Phases 4–6 cross-task review at `f7579b9` (report in the SDD
  ledger, `review-phase4-6-cross-task.md`), owner ruling 2026-10-24 "go as recommended". §2.3 M1: the
  machine's stored document id follows a save fork (F2). §3.2: import confirms, is born numbered and
  clears a finished run (F3, M3, Q2). §3.4: deleting the open grid's own entry makes it unsaved (Q1);
  `pagehide` saves unsaved changes (Q3); `list()` never rejects (M1); a fork during a named Save keeps
  the other entry and takes the chosen name (M2). §3.8 and PD-6-G12: theme apply merges against the sent
  grid, drops a reply for a replaced document, and Apply All stops when the panel closes (F1, F4). Beat:
  for Q1, minting a new document id (it would orphan the label from the user's grid for no gain); for Q3,
  no flush (up to 30 s of typing lost on every reload); for F2, gating saves during a run (S2 requires them).
- 0.2.9 (2026-10-25): §3.4 Leaving the page: the `pagehide` write is synchronous and bypasses the Web Lock.
  Two rulings of 0.2.8 collided: Q3 says unsaved changes are saved "at once" on `pagehide`, and the PR #77
  two-tab fix put every save behind `navigator.locks.request`, whose grant is asynchronous and may never run
  on a closing tab. Resolved for Q3: a lost reload is the common case; the two-tab race on that one path is
  rare. Found by the Task 6.20 review; to be measured in the Phase 6R browser drive (close the tab, reopen).
- 0.2.10 (2026-10-25): §3.4 An Open that waits. Greptile's review of `bc5cdc2` on PR #77: the N1 fix made
  Open read inside the save lock, so a confirmed Open could wait, and on the grant it replaced a grid the
  user had created or imported meanwhile. Ruled (owner 2026-10-25, "proceed", option (a)): only New grid
  or import since the confirm cancels it. Beat: (b) any edit cancels it (an Open the user asked for then
  silently never happens); (c) confirm again on the grant (new UI for a window whose length in normal
  use is unmeasured **[?]**). A document-id snapshot was rejected as the test: a save fork and an
  earlier Open both change the id and would drop an Open the user asked for. Greptile's "or the panel
  closes" is declined: closing the panel is not a new instruction.
- 0.2.11 (2026-10-25): §3.4 An Open that waits: the reason given for "grid edits do not cancel it" held only
  when a confirm was shown. On an empty grid Open asks nothing, so typing into it during the wait is lost
  with no warning ever displayed. Default (owner batch, review 2026-11-08): accept, since the grid was
  blank when Open was clicked and the wait is expected to be short (its length in normal use is unmeasured **[?]**). Beat: cancelling on any
  edit (option (b) of 0.2.10). Found by the advisor reading 0.2.10 against `GridPanel`'s `onOpen`.
- 0.2.12 (2026-10-25): §4 item 2 extends "not reachable" from the UI to the API. Both pattern routes took an
  explicit `wordlists: []` as no list, called the CLI with no word list paths, and searched its built-in demo
  list, against `pattern_search`'s own comment ("never a silent fallback to the CLI's builtin demo list").
  Ruled (owner 2026-10-25, Q10 option (a)): reject it with 400 `NO_WORDLIST`. Beat: (b) no route change,
  recording that the API can still reach the demo list. Found by the Phase 4–6 cross-task review (Q10).
  §8 PD-L7 ruled as written by the owner the same day.
- 0.2.13 (2026-10-25): §4 item 3 states how the default `normalize` rule uppercases. Task 7.5 built
  `str.upper()` after the fold (`Straße` → `STRASSE`), while item 1 says "Folding uppercases only ASCII
  letters" and PD-L7 says letters are "folded as §4 item 1 folds them", which reads as `STRAßE`. Ruled
  (owner 2026-10-25, "double S"): keep `str.upper()`. Beat: uppercasing ASCII letters only (`STRAßE`, not
  enterable in a grid). Found by the controller reading Task 7.5's report against §4 item 1.
- 0.2.14 (2026-10-25): §4 item 1 states how the Lists panel's edits identify a word. Task 7.7 moved
  `WordListManager.load` onto the shared parser, while `add_words` and `remove_words` still keyed on the text
  before `;`, uppercased: removing `CAFE`, the word the list returns for a stored `CAFÉ;50`, reported success
  and left the line, as did `GRAPE` for `grape,40`, and adding `CAFE` wrote a second line that the list then
  hid. Ruled by default (owner go-ahead to the fix plan, 2026-10-25): key both edits on the folded word.
  Beat: keeping the raw key and recording that only a stored spelling can be edited. Found by Greptile on
  PR #87 (P1, thread 4370995355). Also: an add's rewrite uppercased every line, turning a skipped `STRAßE`
  into a valid `STRASSE`; a line whose key uppercasing changes is now written as given (found by Task 7.8's
  implementer; ruled by default, beat: writing every line as read, which drops the uppercase convention).
  And: where a line `parse_line` rejects (`GRAPE;abc`) shares its key with a later valid one (`GRAPE;40`),
  "keeps the first" kept the rejected line and an unrelated add dropped `GRAPE` from the list; the kept line
  is now the first one `parse_line` accepts (found by the 7.8 review; ruled by default, beat: a separate
  key for rejected lines, which would stop `APPLE` removing a stored `APPLE;x`).
- 0.2.15 (2026-10-25): SR2 moves from stretch to must-have (owner 2026-10-25: #45 blocks the release; its
  word-list-box half was fixed in `03e4f59`, so SR2 is what remains). §4 item 2 states the behaviour and §6's
  Lists row gains SR2. Ruled (owner): scroll the results into view. Beat: moving results above the
  checklist (layout and README order change), collapsing the checklist (a new control).
- 0.2.16 (2026-10-25): TH4 moves from stretch to must-have (owner 2026-10-25: features the release shows
  must be reliable). On `example_11x11.json` the placer committed each word's best placement before
  suggesting the next, so OBSERVATION's column 5 left MIRRORIMAGE and PERFORMANCE with `No valid
  placements` although each fits three places on the user's grid, and the refused word depended on line
  order in the upload. §4 item 4 states the behaviour; §6 gains TH4. Supersedes P17's "#19's backend half
  stays stretch" for #19 defect 1 (the plan uses the blacks the apply step writes); defect 3 stays out of
  scope. Ruled by default (owner go-ahead to fix TH4); beat: Apply All re-requesting suggestions after each
  apply (greedy, places one word on this grid). The plan search's step budget is stated in §4 item 4: past
  it the search keeps the best plan found so far, so "most words" holds within that budget.
- 0.2.17 (2026-10-25): §4 item 4 gains a maximum of 50 theme words (Greptile P1 on PR #89: the plan search
  recurses once per submitted word, so about 1,000 words raised `RecursionError` and the suggest route
  answered 500). Ruled: cap the list in `validate_theme_words`, which all three theme routes call. Beat: <!-- docs-check: allow (dated design record: placement moved to cli/src/core on 2026-12-22) -->
  rewriting the search to be iterative (more change to a pushed search than the crash needs). Ruled
  in the PR #89 review follow-up; 0.2.16 is unchanged.
- 0.2.18 (2026-10-25): undo and redo become a must-have, §3.9 (owner: "The undo should be there"; the three
  defaults accepted the same day: a replacement clears history, one letter is one step, top-bar buttons as
  well as the keys). Undo and Redo join §2.3's D1 writer list and §6's AF-GATE row. §6 gains UNDO and the
  fundamentals rows F-WORKFLOW, F-TOUR, F-IMPORT, F-EDIT, F-THEME-LOAD, F-LISTS, F-SEARCH, F-EXPORT,
  F-RESTORE and F-FEEDBACK (owner: verify the whole basic workflow, "basic usability requirements, for an
  end-to-end crossword building workflow"). F-EXPORT does not require theme locks to round-trip; a README
  line covers it if they don't (owner). Beat: a README line for the missing undo; acceptance limited to the
  cases this spec changed.
  Same-day review fixes: Keep partial fill's undo restores the grid as clicked, not the Start snapshot; a
  change is a content-signature change; Apply All's step closes on every path and absorbs edits made while
  it runs; a return to the saved content shows the saved state and cancels the pending autosave; §2.3 and
  §1 G12 name the Undo/Redo provenance exception; F-THEME-LOAD tests today's reject-the-file rule (ruled
  by default; beat: loading the valid words of a file with an invalid one, new behaviour); F-LISTS and
  F-EXPORT name the real controls, and theme locks are known not to survive export, so the README line
  lands in Phase U.
- 0.2.19 (2026-10-25): §3.8 Apply All stops when the panel closes. Greptile's second review of `5d389ac` on
  PR #90 found that a reply landing after the close was folded into the next Apply All's undo step,
  splitting one action across two steps; F1 now drops that reply. Beat: greying Apply All until the
  closed run's reply returns (a new prop, and a button greyed for a cause the user cannot see).
  Same-day review fix: Greptile's review of `dd113ac` found the dropped reply still reached the Apply All
  summary, which could report success for a replaced document's words or failure for an intended drop; a
  closed run now shows no summary and its loading toast is dismissed when the panel closes. Beat: per-run
  toast ids (they only buy a toast that outlives the panel, which F1 says it should not).
- 0.2.20 (2026-10-26): §6 acceptance runs on macOS only, on this Mac, sandboxed. Owner 2026-10-25 19:14,
  Arthur: "focus only my friends setup (macOS, previous installation to clean, including python/package
  installation, clean slate and fresh start)". Owner 2026-10-25 19:50, Arthur: "This Mac, sandboxed". The
  friend's setup, per Arthur: Homebrew Python, nothing installed outside the project venv. E1 becomes the
  Mac's Homebrew `python3` and `node` under `env -i`. E2 (Xcode CLT python) and the LINUX row are dropped;
  Linux stays supported in §1 and §5 but no run accepts it. New rows: CLEAN-PREV (the previous install
  removed, the browser's storage from it kept) and MACOS (bash 3.2, wheels on 3.14, :5000). Beat: a cloud
  session (Ubuntu 24.04 x86_64 with Python and Node preinstalled and no browser, so it cannot exercise the
  friend's macOS and Homebrew setup) and a cloud plus local split (too costly).
- 0.2.21 (2026-10-26): §3.6 a rail click on another tool closes the Theme panel. Phase 8 F-TOUR failed at
  the README's "The tool rail on the left switches between tools": with the panel open, a rail click only
  changed the tool under the overlay, and the rail kept Theme highlighted (#91). Owner 2026-10-26: FAIL,
  fixed here, row re-run cold. Beat: a README step naming the × (it documents the dead click instead of
  removing it).
- 0.2.22 (2026-10-27): §3.6 the Save grid name prompt opens above the Theme panel. Phase 8 TH5
  observation: with the panel open, the prompt (`z-index: 20`) opened under it (`z-index: 1000`), and at
  1024 px its field, Save and Cancel could not be clicked (#93). Owner 2026-10-27: raise the prompt, do not
  close the panel. Beat: closing the panel on Save, which drops the user's place in the panel, and #91's
  rule covers rail tools only.
- 0.2.23 (2026-10-28): §3.8 positions the Theme panel shows are 1-based. Phase 8 SR-PLACE, TH3 and TH4
  observations: the panel's "Row 7, Col 8" is the zero-based position of what the grid labels row 8, col 9,
  and Apply All skip reasons (`Letter conflict at (5, 6)`) are likewise one row up and one column left (#94).
  Owner 2026-10-28: serious, fixed in this session. Beat: changing the payload fields to 1-based (breaks
  every consumer of the zero-based contract), and fixing the CLI and import messages listed in #94 here
  (not measured).
- 0.2.24 (2026-10-31): §3.8 three Theme panel fixes, and PD-6-G19's summary format. #80 (TH3, accepted as a nit
  in the 2026-10-26 run): Apply All counted a word re-placed on the cells it already locks, with an empty undo
  step and a toast. Owner 2026-10-31: that is not its own apply, so it is skipped as `already on grid`. Beat:
  counting it, and dropping no-op candidates in `ThemePlacer` (the word would be suggested elsewhere). #104: the
  black squares an apply adds were never shown; App now counts the ones it writes and the toasts say so, and
  `onApplyPlacement`'s return becomes an object carrying that count. #106: the help text promised a hover
  preview that does not exist. Owner 2026-10-31: remove the promise and the dead handlers. Beat: building the
  preview (about a day, touching App, the grid and a new helper).
- 0.2.25 (2026-11-02): clue authoring's amendments (clue-authoring spec 0.1.4, section 7). The Clues panel's commit,
  Keep and Delete join §2.3 D1's writer list and §6's AF-GATE row; §3.1 no longer lists the Clues tool as hidden
  and keeps the `Include clues` checkbox hidden until clue export; §3.2 and §3.4 count a clue as content for the
  replacement confirm, the waiting Open, the banner and the open grid's own entry; §3.9 counts a committed clue,
  Keep and an orphan's deletion as one undo step each and puts the clue map in what a step holds. Beat: leaving the
  novice spec unamended, so that its D1 list, its confirm and its undo rules would contradict a shipped panel.
- 0.2.26 (2026-11-02): §6's AF-GATE expected result reads "None of them changes the grid or the clues", since
  0.2.25 added the Clues panel's writers to its list (clue-authoring spec section 4.4 disables them during a run).
  Owner ruling on Task 11's review. Beat: leaving the row as it was, literally true but never asking the tester
  to check the clues.
- 0.2.27 (2026-12-07): three §3.5 and §3.4 fixes from open issues, made by Claude on Arthur's request to tackle
  open issues; awaiting owner review. #79: after Clean, crossing slots kept their red marks though they had lost a
  letter; `isError` now clears on every run through an emptied cell. Beat: clearing it on every cell, which would
  also hide flags on words Clean left whole. #78: the toast was the server's count, which includes theme-locked
  letters the client keeps, so it disagreed with the confirm; it is now built from the confirm's `N`. #105: the
  banner's "Start blank" never blanked (PD-6-G9 rules that it creates nothing); the label becomes "New grid…".
  Beat: making it create a blank grid, which would reverse PD-6-G9.
- 0.2.28 (2026-12-08): §3.8 the apply toasts name the empty short entries an apply leaves (#111, option A, the
  issue's default, in force since 2026-11-30 unruled). The apply route allows a new black square to leave an empty
  1-2 cell entry (owner ruling 2026-10-29) while `validate` rejects it, so the user learned of it only from a failed
  fill. After a single Apply, and once after Apply All, the panel asks `POST /api/theme/short-entries` for the
  empty 1-2 cell entries beside the black squares the apply(s) added, on the newest grid it has (App's apply return
  gains `grid`, the merge it kept; after a failed last request, the live grid), so edits made while a request was
  out are accounted for (Greptile, PR #137). Single Apply appends `. Left N entries …` to `Applied WORD to grid`;
  Apply All appends it to PD-6-G19's summary. A 2-cell entry is named `(r, c)-(r, c)`. A failed check drops only
  the warning. Beat: B (auto-blacking the stubs, which changes what apply writes)
  and C (documenting it only).
- 0.2.29 (2026-12-08): §2.3's `[NOTE]` on unlocked pre-placed letters. Beam now keeps the letter in CH2b, as regex
  and trie do. The 0.2.6 rewrite was a bug, not a beam rule: LCV value ordering tried candidates on the beam
  state's own grid and undid them with `remove_word`, which clears unlocked cells. Fixed in the PR that stops a
  fill from repeating a word completed by crossings, made by Claude on Arthur's request; awaiting owner review.
  #75's limitation now covers beam in CH2b too.
- 0.2.30 (2026-12-14): §2.1 case 3 (a) and PD-2-STUCK also cover the input's unlocked letters that the result
  grid still holds unchanged in a slot dead on the input letters alone, and §2.3's `[NOTE]` is updated. Regex,
  trie and beam gave up on CH2's unlocked `Q` (it fits no word) with `"stuck_cells": []`, so the panel showed
  its partial-fill message with nothing red (#75). Report only: no solver writes anything different. (b) stays locked-only. Beat: (B) clearing unlocked
  letters before regex, trie and beam, which discards Keep partial's letters for them; (C) hiding Beam and
  Classic CSP. Owner ruling 2026-12-14 (option A, red cell only); it supersedes the 2026-10-23/24 "record, no
  product change" rulings for the red cell only.
- 0.2.31 (2026-12-16): §2.1's `locked_cells` bullet and `--resume` bullet. Pause states now carry the lock set in
  `grid_dict` (`"locked"`), so a resume keeps a cell locked in the original run locked: before, `fill --resume`
  and `resume` treated every typed letter as the solver's own, and repair could swap a typed word that is in no
  word list or one copy of a word typed twice. This replaces the part of the old bullet that rested on
  "pause/resume has no UI": #157 added that UI. A state saved without the key resumes with no locks, as before.
  `-o` files and progress snapshots still carry none. §2.3's outcome table: the paused row now describes the
  panel's Pause, Resume and Discard (#157). Requested by Arthur 2026-12-16.
- 0.2.32 (2026-12-17): §2.1's `--resume` bullet. A resumed run reports the locked letters of an entry repair calls
  `invalid_word` in `"stuck_cells"`, as a fresh run does; until now it reported none. Owner ruling 2026-12-17
  ("1. yes"). An open slot that no word fits still shows none on a resume. Also, by his "2. yes" and "accept all" of
  the same day: a full resumed grid with an invalid or repeated word is repaired or reported, where it was called
  done; `--cleanup` clears the copy of a repeated word that the fill placed, never a typed one, and reports a word it
  could not clear; §2.3's "every slot filled" message says "invalid or repeated".
- 0.2.33 (2026-12-20): §3.8's #106 and #104 bullets. Pointing at a placement suggestion shows it on the grid, with the
  black squares it would add. Owner 2026-12-19 asked for it, and ruled the black squares in on 2026-12-20; this
  replaces his ruling of 2026-10-31 (0.2.24) to remove the promise. Beat: showing the word's squares only
  (`docs/out-of-scope/placement-preview-without-the-black-squares.md`).
- 0.2.34 (2026-12-22): §3.4 and P12. Save under a name other than the entry's own keeps the old entry and writes a new
  one, which the open grid then is; before, it renamed the entry in place and the earlier letters were lost at the next
  save. Owner 2026-12-22 13:37, "sure", to making a new name save a new copy. Claude's and not the owner's: the first
  name given to an entry with its default name still renames it, and a default name is recognised by its shape.
- 0.2.35 (2026-12-24): §1's fundamentals ruling and new §3.10. The exported grid file keeps the theme marks, in a key of
  its own, `theme_cells`. Owner 2026-12-24 14:12, "A", to "Should an exported file keep the theme marks?" with these
  defaults: a key of its own; old files import as before; a mark on an empty or black square or outside the grid is
  refused; `fill` keeps the marks. It replaces his ruling of 2026-10-25 (0.2.18). Beat: leaving the loss as documented;
  the key `"locked"`, which with only the marked squares in it would let a later `fill` change every other letter.
  Claude's and not the owner's: the key's name, the messages, and that a mark on an empty square is left out of the file.
- 0.2.37 (2026-12-27): §4 item 4. The maximum of 50 theme words is gone, with nothing in its place. Owner: "Remove the 50
  words ceiling I saw somewhere" (2026-12-26) and "yes that's the whole point" (2026-12-27). It replaces the cap of
  0.2.17, whose reason was a plan search that recursed once per word; the search is a loop since `ea6907a5`. Beat: a
  maximum of 200 (`docs/out-of-scope/theme-entry-ceiling.md`); a faster search, which can follow if the wait is a nuisance.
- 0.2.38 (2026-12-27): §3.4 and P12. A full saved grid is never saved over by a grid that is not full: the changes go
  to a new saved grid, and a message says so. Owner 2026-12-27 20:51, "1A": a full grid is never saved over by an
  emptier one, by any means of emptying it. Beat: a copy made by the coming clear command alone. Told to him:
  correcting one word of a full grid leaves a second saved grid when it takes more than 30 seconds. Claude's and not
  the owner's: what counts as full, the names, `Save grid` under the entry's own name following the rule, and the
  message.
- 0.2.39 (2026-12-28): §3.5, §3.4, §3.9, §2.3 P18 and PD-6-G12. `Empty the fill`, `Empty the fill and black squares` and
  `Empty the area` empty squares and keep the theme words; the Autofill hint and the `no place` sentence of a full grid
  name them; a save that makes a new saved grid no longer closes the Save prompt, whose untouched field takes the new
  name, or drops the answer of Verify, Clean or a theme word placement. Owner 2026-12-28, "yes", to
  [the plan](../plans/2026-12-28-empty-the-fill.md) with its rule A for the black squares; the choice of the piece is his
  of 2026-12-27 ("1A 2C"). Rule A beat keeping only the black squares that end a theme word. The defaults and the texts
  are the plan's, Claude's and not the owner's; so is the clearing of the red marks, added after the marks were seen to
  stay in a browser.
- 0.2.40 (2026-12-29): §3.4 (Deleting the open grid's own entry; Leaving the page), §3.2 Import, §3.9 and §6. A grid
  that holds something and that no saved grid holds is saved when the page is left, edited or not, and reads
  `unsaved changes` until then. Before, an import that was not edited was lost at a reload with nothing on screen to
  say so, and a deleted save's grid came back only if it had been edited (#82). Owner 2026-12-29, "Yes to its rule", to
  one rule for both. Beat: saving only edited documents, the default #82 had if unruled. Left as they are, and in the
  rule he said yes to: no save by itself 30 seconds after an import, and no new question before an import is replaced.
  Claude's and not the owner's: a delete made in another tab counts too; an import that holds nothing reads no
  `unsaved changes`; and the label after an undo.
- 0.2.41 (2026-12-31): §3.4, Leaving the page: the save is made on `beforeunload` as well as on `pagehide`. In Firefox,
  closing the tab or the window, or quitting, lost the edits made since the last save, and the whole of an import that
  was not edited; a reload kept both, and so did Chrome. The rule is unchanged: this makes it hold there. Beat:
  saving when the page is hidden, which also kept them, because that comes at every change of tab too: it would commit a
  clue that is still being typed, and set a full grid aside with no message. Claude's and not the owner's: the choice of
  the event, and that the second event writes nothing.
