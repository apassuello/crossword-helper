# Codebase Audit Ledger

**Started 2026-12-08** · flow: slice by slice, one capped review pass per slice

---

## AI READING INSTRUCTION

Read `[SPEC]` blocks for the flow and `[BUG]` rows for verified findings.
`[?]` rows are unverified and must not be acted on until they are reproduced.
Every row names the command or file that reproduces it. No count in this file is
written by hand: rerun the named command instead.

---

## 1. Flow

**[SPEC]**
- Step 0, once: mechanical sweep (full-tree pre-commit, `scripts/docs-check.sh`,
  `scripts/check-guards.sh --full-tree`, openapi vs Flask `url_map`, `pip-audit`,
  `npm audit`, coverage).
- Slices, in order: S1 CLI adapter seam + routes · S2 fill engines · S3 domain +
  grid JSON contract · S4 rest of backend · S5 `src/` React · S6 tests and fixtures ·
  S7 docs · S8 CI, hooks, dependencies.
- Per slice: one reviewer pass capped at 10 findings, scoped to the slice's paths,
  with the CLAUDE.md anti-patterns that apply as a checklist → verify each finding
  by a failing test or a command, else reject or mark `[?]` → dedup against this
  ledger and open issues → triage (fix / issue / reject) → one PR for the slice
  through the usual gates → next slice.
- A finding found in one slice but owned by a later slice is parked here with
  that slice's id; it is not fixed out of order.
- Rejected findings stay here with the reason, so a later pass does not raise them
  again.

---

## 2. Findings

Status: `open` (verified, untriaged) · `fix` (fix in this slice's PR) ·
`issue #N` · `rejected` · `done` (commit).

### Step 0: mechanical sweep

**[NOTE]** Clean on 2026-12-08 at `c7c21c0`: `pre-commit run --all-files`
(black, isort, ruff, flake8, guards, user-guide site), `scripts/docs-check.sh`,
and openapi ↔ `url_map` parity (only the SPA routes `/` and `/assets/<path>` are
outside the spec, as intended).

| id | slice | sev | finding | reproduce | status |
|----|-------|-----|---------|-----------|--------|
| S0-1 | S8 | med | CI `lint` job does not enforce: `black --check … \|\| true`, `isort … \|\| true`, ruff never runs in CI, mypy installed and never run. Pre-commit is the only lint gate, and it is skippable. | `.github/workflows/test.yml`, job `lint` | fix (S8-4) |
| S0-2 | S8 | med | Runtime Python deps carry advisories: `flask-cors 4.0.0`, `requests 2.31.0`. Fix versions must still install on the 3.9 floor. | `pip-audit -r requirements.txt` | fix (S8): flask-cors bumped to its fix version, `requests` removed (unused); Flask bumped to its fix version for CVE-2026-27205 (GHSA-68rp-wp8r-4726), which the 2026-12-12 review found this command still reporting. The pytest advisory it still prints needs pytest 9, which needs 3.10: issue #153 |
| S0-3 | S8 | low | npm advisories are dev-only (`npm audit --omit=dev` is clean), but include `vite`, whose dev server `npm run dev` runs. Fix is a major bump. | `npm audit` | fix (S8): in-range fixes via `npm audit fix`; majors in issue #153 |
| S0-4 | S5/S8 | low | No frontend linter: no ESLint config or script, nothing in CI. | `ls eslint.config.* .eslintrc*`; `package.json` `scripts` | issue #154 |
| S0-5 | S6 | low | `test_cors_headers_present` asserts nothing about CORS; its header read is a bare expression (B018). Vacuous test. | `backend/tests/test_api.py`, `ruff check --select B018 backend/tests/test_api.py` | fixed in S6: asserts the allow header for the dev origin and its absence for another |
| S0-6 | S6 | low | `test_temp_file_removed_after_non_json` uses `pytest.raises(Exception)` (B017), so any error passes. | `backend/tests/unit/test_cli_adapter.py`, `ruff check --select B017 backend/tests` | fixed in S6: `pytest.raises(ClueCheckOutputError)` |
| S0-7 | S2 | low | The crosswordese set literal lists `"ELI"` twice (B033). Harmless, but shows the list is not reviewed as data. | `ruff check --select B033 cli/src/fill/crosswordese.py` | open |
| S0-8 | S2 | low | `IterativeRepair._region_fill_attempt` takes `restart_num` and never reads it; callers pass it as if it varied the attempt. | `vulture cli/src --min-confidence 80` | open |
| S0-9 | S6 | `[?]` | Root `conftest.py` `_disable_subprocess_coverage` says that disabling child coverage loses only "subprocess double-counting of paths those tests already cover". In-process coverage leaves `cli/src/cli.py` command bodies and `cli/src/core/scoring.py` largely unmeasured, which suggests more is lost. Verify by measuring once with child coverage on before acting. | `pytest --cov=cli/src --cov-report=json`, compare against a run with the fixture disabled | fixed in S6: measured, the claim was false; `conftest.py` docstring corrected (see S6 note) |

**Rejected in Step 0**

| finding | reason |
|---------|--------|
| B023 loop-variable closure in `cli.py` wordlist loading | `loading_progress_callback` is called synchronously inside the same iteration; the late-binding bug cannot occur. | <!-- docs-check: allow (a removed callback, in a dated record) -->
| B018 in `cli/tests/unit/test_fillability.py` (`{a}`) | Intentional: the expression is what `pytest.raises(TypeError)` tests. |
| vulture: `PauseController.__exit__` unused args | Context-manager protocol signature. |
| ruff `UP`/`SIM`/`PERF` volume (`ruff check --select UP,SIM,PERF --statistics`) | Style, not defects; `UP006`/`UP035` rewrites are a policy choice against the 3.9 floor, not an audit finding. |

### S1: CLI adapter seam and routes

**[NOTE]** Reviewer: `/code-review high --max-findings 10 backend/core/cli_adapter.py backend/api/`.
All ten were reproduced before triage; the eight fixed here are pinned red-then-green by
`backend/tests/integration/test_route_error_paths_e2e.py` (real CLI subprocess where the seam is involved).

| id | sev | finding | reproduce | status |
|----|-----|---------|-----------|--------|
| S1-1 | med | `POST /api/fill/resume` with an unknown `algorithm` answered 500 `RESUME_FAILED`: click's usage error (exit 2, stderr only) looked like a CLI crash. | `test_resume_with_unknown_algorithm_is_a_400_and_leaves_no_state` | fix |
| S1-2 | med | `/api/fill/resume` saved the `resume_*` state before its 400 checks and kept it on every failure (400, 422, 500, 504); each orphan is listed by `GET /api/fill/states`. | `test_resume_with_unknown_wordlist_leaves_no_state`, `test_resume_refused_by_the_cli_leaves_no_state` | fix |
| S1-3 | med | `POST /api/fill` answers 200 when the CLI failed, and drops the stdout result's fill counts. Contract change, so filed. | issue body | issue #139 |
| S1-4 | med | `POST /api/number` answered a bad grid with 500 and the subprocess argv: the CLI's JSON error (exit 1) became `CalledProcessError`, which no route catches. | `test_number_with_a_grid_the_cli_rejects_is_a_400` | fix |
| S1-5 | low | Word-list `PUT {words}` evicted only `name` from the cache; `name.txt` kept serving the old words. | `test_wordlist_put_evicts_every_spelling_of_the_name` | fix |
| S1-6 | low | `/api/fill/with-progress` created its progress tracker before the `resume_task_id` 400/404, leaking one per rejected request. | `test_rejected_resume_task_id_creates_no_progress_tracker` | fix |
| S1-7 | med | `_pump_stderr` died on a stderr line that parses as non-object JSON (`null`, `1`), leaving the child to block on a full pipe. | `test_stderr_pump_keeps_reading_past_a_non_object_json_line` | fix |
| S1-8 | med | Verify and Clean compiled cell text into a regex unescaped: `(` gave a 500, `*` widened the match. | `test_verify_words_treats_regex_characters_in_cells_as_literals` | fix |
| S1-9 | low | `pause_resume_routes.py` comment cited `routes.py` by stale line numbers for named functions. | read the comment above `RESUME_OPTION_KEYS` | fix |
| S1-10 | med | Slot verification for Verify and Clean is crossword logic in `backend/`, two copies kept in step by hand. | `verify_words`, `clean_grid` | issue #140 |

**Parked for later slices**

| id | slice | sev | finding | reproduce | status |
|----|-------|-----|---------|-----------|--------|
| S1-P1 | S4 | med | `analyze --word/--slot` ended in a traceback on a bad slot, word or length, so `/api/constraints/impact` answered 500; `normalize` read a text starting with `-` as an option (500, or `--help` text). Closed in S4: the CLI exits 1 with a JSON error, the adapter raises ValueError for it (400), and `normalize` passes the text after `--`. `parse_wordlist` only ever gets a server temp file, so it has no client-error path. | `test_placement_impact_answers_a_rejected_request_with_400`, `test_normalize_reads_a_leading_dash_as_text` | fix (S4) |
| S1-P2 | S7 | low | More comments and test docstrings cite named targets by `file.py:NN`; some describe pre-fix code on purpose, so each needs reading, not a sweep. | `git grep -nE "(routes\|cli_adapter)\.py:[0-9]" -- backend cli src` | open |

### S2: fill engines

**[NOTE]** Reviewer: `/code-review high --max-findings 10 cli/src/fill/`. Nine reproduced,
one unreachable. The eight fixed here are pinned red-then-green by
`cli/tests/unit/test_fill_engine_audit_s2.py`.

| id | sev | finding | reproduce | status |
|----|-----|---------|-----------|--------|
| S2-1 | med | Beam with theme entries started `slots_filled` and `filled_slots` at the theme count while `total_slots` excluded theme slots, so the loop and the completion check ended one slot early per theme entry. | `test_beam_with_a_theme_entry_fills_every_other_slot` | fix |
| S2-2 | high | Beam passed a slot completed by its crossings through unrecorded: a fully filled grid reported `success=False`, and a non-word (TNAS on a 4x4) could stand in the grid. | `test_beam_reports_success_on_a_grid_it_fills`, `test_expand_beam_drops_a_state_whose_completed_slot_is_not_a_word` | fix |
| S2-3 | med | CSP MAC never narrows the placed slot's domain, so incremental AC-3 prunes nothing. Needs a `_revise` rewrite and timing, so filed. | issue body | issue #144 |
| S2-4 | med | CSP pause check gated on `iterations % 20`, the #26 shape. | `test_csp_backtrack_sees_a_pause_on_a_non_multiple_of_20` | fix |
| S2-5 | med | Iterative repair (the default) never checked pause inside CSP backtracking, which holds most of each attempt's budget. | `test_repair_sees_a_pause_sent_during_csp_backtracking` | fix |
| S2-6 | med | Hybrid compared beam's and repair's `slots_filled`, counted over different slot sets, and could return the worse grid. | `test_hybrid_keeps_the_beam_result_when_repair_ends_with_more_empty_slots` | fix |
| S2-7 | med | Resume unwind/strip counted a locked (or wholly shared) word as removed and dropped it from `used_words`, so the loop spun and the word could be placed twice. | `test_unwind_reports_no_removal_when_only_a_locked_word_crosses_a_dead_slot` | fix |
| S2-8 | low | `StateManager` and `PauseController` built paths from an unchecked task id: absolute or `../` ids escaped the directory. | `test_state_manager_rejects_a_task_id_that_is_not_one_file_name` | fix |
| S2-9 | — | `IterativeRepair` calls `find()` without `max_results`; only wrong with `PatternMatcher`. | `git grep -n "use_trie =" cli/src/cli.py` | rejected: every `IterativeRepair` the CLI builds gets `TriePatternMatcher` (`use_trie` covers repair and hybrid), so it is unreachable |
| S2-10 | low | `list_states` cut `.json` out of the middle of an id and listed a task saved in both formats twice. | `test_list_states_keeps_json_inside_a_task_id` | fix |

**Parked**

| id | slice | sev | finding | reproduce | status |
|----|-------|-----|---------|-----------|--------|
| S2-P1 | S2 follow-up | `[?]` | Beam fills one slot of a blank 5x5 in 30s with `comprehensive.txt` (trie and repair fill it). Not yet diagnosed: viability pruning, MRV or the candidate slice. | `python -m cli.src.cli fill <blank 5x5> --allow-nonstandard -a beam -t 30 --json-output -w data/wordlists/comprehensive.txt` | open |


### S3: domain + grid JSON contract

**[NOTE]** Reviewer: `/code-review high --max-findings 10` over `cli/src/domain/` and
`cli/src/core/` `grid.py`, `grid_file.py`, `clues.py`, `numbering.py`, `validator.py`,
`cell_types.py`, `stranding.py`, `conventions.py`, `scoring.py`. All ten reproduced. The fixes are
pinned by `cli/tests/unit/test_domain_audit_s3.py`, red on the code before them except its two
controls and the S3-9 docstring example.

| id | sev | finding | reproduce | status |
|----|-----|---------|-----------|--------|
| S3-1 | low | `place_word` checked `isalpha()`, which passes non-ASCII letters; `set_letter` then raised mid-loop and left the earlier letters written. | `test_place_word_rejects_non_ascii_before_writing_any_cell` | fix |
| S3-2 | low | `"ß".upper()` is `"SS"`: `set_letter` crashed `ord()` with a `TypeError`, and `place_word("ß")` wrote two cells. | `test_set_letter_rejects_a_letter_whose_uppercase_is_two_characters`, `test_place_word_does_not_turn_sharp_s_into_two_cells` | fix |
| S3-3 | med | Convention helper named rules (article, hyphen, apostrophe) removed only their own character, so `"The Café"` gave `THECAFÉ` and `"Spider-Man's"` gave `SPIDERMAN'S`; neither can be placed. They now end with the default rule's letters-only fold. | `test_named_rules_keep_letters_only` | fix |
| S3-4 | med | `fill` with no `-o` writes over its input without the `"locked"` key, so the next run locks every filled letter. Spec 0.2.4 §2.1 (C10) chose lock-free `-o` files; `.claude/CLAUDE.md` says every writer carries document fields. Owner's call. | issue body | issue #147 |
| S3-5 | low | `get_clue_positions` used `get_word_slots()`'s default `min_length=3`, so a number `auto_number` gives a 2-letter entry had no clue (HTML export). | `test_clue_positions_include_two_letter_entries` | fix |
| S3-6 | low | `SlotModel.from_blacks` stored NumPy integers as given; a NumPy size made every cell index NumPy and `json.dumps` of `to_dict()` failed. Now coerced in `from_blacks`; the CLAUDE.md entry that told callers to coerce is rewritten. | `test_from_blacks_stores_plain_ints` | fix |
| S3-7 | low | `is_letter` used `in` on a string, a substring test: `""` and `"AB"` were letters. | `test_is_letter_is_one_letter` | fix |
| S3-8 | low | `Grid.from_dict` raised `TypeError` (not the documented `ValueError`) for a float size or a non-list `grid`, so `fill`'s `except ValueError` showed a traceback. A bool size was accepted. The comment promising a warning for an unknown cell was false; it now says the cell reads as empty. | `test_from_dict_rejects_a_non_int_size`, `test_from_dict_rejects_a_non_list_grid` | fix |
| S3-9 | nit | `remove_word`'s docstring example placed DOG down over CAT's T, which overwrites it instead of sharing it. Now TOE. | `test_remove_word_docstring_example` | fix |
| S3-10 | nit | `validator.py` docstring said black squares `<17%`; the code errors only above 17%. Docstring now says at most 17%. | `grep -n "17" cli/src/core/validator.py` | fix |

### S4: rest of the backend

**[NOTE]** Reviewer: `/code-review high --max-findings 10` over every `backend/` module except
`routes.py`, `pause_resume_routes.py` and `cli_adapter.py` (S1). Parked S1-P1 was taken up here.
The reviewer's reproduced findings (S4-1 to S4-6, S4-8 to S4-10) are fixed, and so are S4-11
(found by Greptile on PR 156), S4-12 and S4-13 (found by the home reviewer on PR 156's head after merge),
all pinned by `backend/tests/unit/test_backend_audit_s4.py` (red on the code before them except its
controls); S4-7 is parked unproven. This note used to give a hand-written count that S4-11 made wrong.

| id | sev | finding | reproduce | status |
|----|-----|---------|-----------|--------|
| S4-1 | high | `GET /api/wordlists/<name>` and `POST /api/wordlists/search` skipped the path check the write routes make: `..%2Fsecret.json` or an absolute name read any file the server can read, word by word. The check now lives in `WordListManager.path_for`, which `load` calls. | `test_get_refuses_a_name_outside_the_list_directory`, `test_search_refuses_an_absolute_list_name` | fix |
| S4-2 | med | `POST /api/wordlists/core/x.txt` checked `core/x.txt.txt` for a shipped list, found none, and overwrote the shipped `core/x.txt`. | `test_post_refuses_a_shipped_list_named_with_its_suffix` | fix |
| S4-3 | med | The fill and constraint word-list resolver passed absolute paths and working-directory-relative paths to the CLI as `-w`, and its 400 told a caller whether a file existed. Names must now resolve inside the data directory. | `test_resolver_refuses_names_outside_the_data_directory`, `test_constraints_route_does_not_reveal_whether_a_file_exists` | fix |
| S4-4 | med | Theme `apply-placement` wrapped a negative row or column to the opposite edge and wrote theme-locked letters there; a row past the grid, a `letter: null` cell or a non-int field was a 500. | `test_apply_placement_refuses_a_word_outside_the_grid`, `test_apply_placement_reads_a_null_letter_as_empty` | fix |
| S4-5 | low | `add_words`/`remove_words` evicted only the spelling they were given, so `custom/x.txt` kept serving the old words after an edit to `custom/x` (the S1-5 shape, on the other branch). | `test_add_words_is_seen_under_every_spelling_of_the_name` | fix |
| S4-6 | low | PUT replace wrote `custom/x.txt` to `custom/x.txt.txt`, and DELETE answered 404 for a list GET found. | `test_put_replace_with_a_suffixed_name_writes_that_file`, `test_delete_with_a_suffixed_name_deletes_that_file` | fix |
| S4-7 | `[?]` | `EditMerger.merge_edits` locks user-filled slots but not user-modified ones, and its "remove emptied slots" loop is a no-op. Not reproduced: the CSP solver only stores `locked_slots`, so whether a modified word can be reverted on resume needs a real resume run. Owned by the pause/resume work, to be taken up with #52 (the pause/resume UI), where user edits first reach `EditMerger`. | read `merge_edits`; `git grep -n locked_slots -- cli/src` | parked (#52) |
| S4-8 | low | The black-square suggester tested only the twin cell, so a suggestion could land on, and erase, a theme letter. The UI does not call this route today. | `test_black_square_suggestion_never_lands_on_a_letter` | fix |
| S4-9 | low | `apply-black-squares` skipped an off-grid position and still answered `applied: true`; a malformed position was a 500, not the documented 400. | `test_apply_black_squares_refuses_a_position_off_the_grid` | fix |
| S4-10 | low | `send_progress` checked the tracker without the lock and then indexed it, so a sweep in between raised `KeyError` in the fill's thread. | `test_send_progress_survives_a_tracker_removed_mid_call` | fix |
| S4-11 | med | Introduced by S4-1's `path_for` and found by Greptile on PR 156: it took any suffix as final, so `custom/my.list` (how `list_all` lists `custom/my.list.txt`) named a different file for DELETE (404), PUT (new file) and POST than for GET, whose `load` fallback added `.txt`. Now one rule: a name not ending in `.txt` gets it appended unless it names an existing file. | `test_delete_by_listed_name_deletes_a_dotted_list`, `test_put_replace_by_listed_name_replaces_a_dotted_list`, `test_a_new_dotted_name_is_created_as_a_txt_list`, `test_delete_of_a_legacy_extensionless_list_drops_its_metadata` (DELETE now matches metadata keys before the unlink, since the rule depends on the file existing) | fix |
| S4-12 | low | S4's new `except ValueError` (a CLI rejection is a 400 with its message) wrapped `CLIAdapter()` in both constraint routes; the constructor's own ValueError names the server's CLI path, so a CLI path that exists but is not a file leaked it in a 400 (a missing CLI raises `FileNotFoundError`, which was already a 500 without the path). The adapter is now built outside that branch and a failure there is a generic 500. | `test_constraint_routes_do_not_leak_the_cli_path_when_the_adapter_cannot_start` | fix |
| S4-13 | med | S4-1 replaced the write routes' resolved containment check with a lexical one in `path_for` and the fill resolver's containment check (now `_checked_file`), so a symlink inside the word-list directory could carry a read, a write or a `-w` path outside it. Both now check again with symlinks resolved; a link that stays inside still works. Found by the home reviewer on MR !3. The 2026-12-12 review of PR 161 found what the refusal broke: `list_all` still listed such a link and `search_pattern` caught only `FileNotFoundError`, so a search over every list was a 500, and a bare-name POST rewritten to `custom/<name>` was a 500, not a 400. `list_all` now leaves out what `path_for` refuses, search skips it, and the POST checks the rewritten name. The resolver returns the path it checked, not the link, logs a link it refuses, and refuses a target with no common path (another drive on Windows) instead of raising. | `test_get_refuses_a_list_symlinked_outside_the_directory`, `test_put_does_not_write_through_a_symlink_outside_the_directory`, `test_resolver_refuses_a_list_symlinked_outside_the_data_directory`, `test_search_of_every_list_skips_a_list_symlinked_outside`, `test_listing_leaves_out_a_list_symlinked_outside`, `test_bare_name_post_onto_a_custom_link_outside_is_a_400`, `test_resolver_returns_the_file_it_checked_not_the_link`, `test_resolver_logs_a_list_symlinked_outside`, `test_resolver_treats_a_path_on_another_drive_as_outside`; PUT add/remove, POST, DELETE and a linked directory: `test_put_add_and_remove_words_do_not_write_through_a_symlink_outside`, `test_post_and_delete_refuse_a_list_symlinked_outside`, `test_a_directory_symlinked_outside_carries_no_read_or_write` | fix |

**Parked**

| id | slice | sev | finding | reproduce | status |
|----|-------|-----|---------|-----------|--------|
| S4-P1 | S4 follow-up | `[?]` | `WordListManager()` defaults to the relative `data/wordlists`, so a server started from another directory lists no word lists while fill (absolute resolver path) still works. Over the cap; not reproduced. | `git grep -n "WordListManager()" -- backend` | open |
| S4-P2 | S4 follow-up | `[?]` | `WordListManager` has no lock: concurrent `add_words` can lose an update, and `save_metadata` can serialise a dict another thread is changing. Over the cap; not reproduced. | read `add_words`, `save_metadata` | open |
| S4-P3 | S4 follow-up | low | Pre-existing, found in the 2026-12-12 review of PR 161: a symlink inside the word-list directory that points at a shipped list lets PUT overwrite that list, because `_is_builtin` decides by the name requested, not by the resolved path. Tech debt by the owner's ruling (4a, 2026-12-13). | issue #164 | open, #164 |

### S5: src/ React

**[NOTE]** Reviewer: `/code-review high --max-findings 10` over `src/`. It returned six; S5-1 to S5-4
reproduced and are fixed, each test red on the code before it (S5-3's control is green on both). The
other two turn on intent, not code.

| id | sev | finding | reproduce | status |
|----|-----|---------|-----------|--------|
| S5-1 | med | A save over an unreadable saves key (bad JSON, or not an array) read it as `[]` and wrote `[entry]`, deleting every other save for good. Writes now copy the unreadable value to `<key>.unreadable-<hash>` first (named by content, so a retried save reuses it) and fail if that copy fails. Reads still show no saves, as before. | `src/lib/__tests__/storage.audit-s5.test.js` | fix |
| S5-2 | low | Enter in the pattern box started a second search while one ran: the Search button is disabled during a search, but `handleKeyPress` called `searchPattern` directly. The guard is now in `searchPattern`. | `src/__tests__/components/PatternMatcher.audit-s5.test.jsx` | fix |
| S5-3 | low | After a save that forks (new id), the parent adopts the id and the transition driver read it as a new document, so the label went from "saved" to blank. | `useSaveMachine.test.jsx`, `audit S5-3` tests | fix |
| S5-4 | low | HTML export and the saved `numbering` field read `useNumbering`'s map, which moves only on a successful server reconcile; after a failed renumber it named the previous layout's cells. Both now derive it from the grid's own cell numbers (`numberingMapFromGrid`). | `src/__tests__/components/ExportPanel.audit-s5.test.jsx` (removed 2026-12-19 with the browser's HTML export, now written by the CLI) | fix | <!-- docs-check: allow (a removed test, in a dated record) -->
| S5-5 | `[?]` | After Delete of the open grid's own entry, the label reads "unsaved changes" but leaving the page writes nothing: `forget()` sets status `dirty` without `isDirty`, and the pagehide handler checks `isDirty`. Spec 0.2.8 §3.4 has two rules that disagree here: Q1 says the delete arms no autosave, Q3 says leaving saves a document with unsaved changes. Saving on leave would recreate the entry the user just deleted. **Default if unruled:** keep current behaviour (it cannot undo a delete). Review 2027-01-08. | probe: `forget()`, then a `pagehide` event; `storage.saveSync` is not called | owner's call; duplicates #82 (open), decide there. **Ruled 2026-12-29:** leaving the page saves it (novice-readiness spec 0.2.40 §3.4) |
| S5-6 | — | Export panel is not paused during an autofill run. | spec 0.2.x has no rule on export during a run | rejected: export is an explicit read of the grid on screen and writes nothing, so exporting mid-run gives what the user sees. Save writes the Start snapshot because reload restores it; export has no such contract |


### S6: tests and fixtures

**[NOTE]** Reviewer: `/code-review high --max-findings 10` over the test infrastructure (root and
backend `conftest.py`, `pytest.ini`, `backend/tests/fixtures/`, `src/__tests__/setupTests.js`,
`src/__tests__/fixtures/`, `importExportHelpers.js`, `vite.config.js`). All ten reproduced; each fix
is pinned by a test that fails on the code before it, or for S6-4 by a mutation (drop `.upper()` in
`normalize_grid_to_cli`: the new cases fail, the old copies all passed). S0-9 was measured by running
`pytest -n auto --cov=cli/src --cov-report=json` with the root fixture as is and with it off, and
diffing `executed_lines`: the lines only a spawned CLI covers are mostly `cli/src/cli.py` command
bodies, not double-counting. The reviewer cut four lower-ranked items at the cap; they are S6-P2.

| id | sev | finding | reproduce | status |
|----|-----|---------|-----------|--------|
| S6-1 | med | The default MSW `POST /wordlists/:name` was listed before `/wordlists/search` and `/wordlists/import`, so it answered both, as a list named "search" or "import". | `src/__tests__/fixtures/apiMocks.test.js` | fix |
| S6-2 | med | MSW ran with `onUnhandledRequest: 'warn'`, so an unmocked request went to the network and failed, and an error-path test passed on that failure. `POST /api/clues/check` and `/api/theme/short-entries` had no default mock. Now an `onUnhandledRequest` callback in `setupTests.js` records the request and an `afterEach` fails the test that sent it (`'error'` alone only rejected the fetch, the same failure the test swallowed; 2026-12-12 review), with both mocks added. | `src/__tests__/setupTests.test.js` | fix |
| S6-3 | med | `run_cli_until_output` mixed `select` on the pipe with a buffered `readline`, so a line read in with an earlier one was never seen and the helper timed out on text the process had printed. Now reads the raw fd. | `backend/tests/integration/test_conftest_helpers.py` | fix |
| S6-4 | med | No test called the routes' converter `normalize_grid_to_cli`: the transformation cases ran copies of it, and `validate_transformation` converted with the fixture file's own inverse, so it could only pass. All three now call the real one; two cases that pinned the copy's behaviour (empty grid, `"!"`) now pin the real contract. | mutation above | fix |
| S6-5 | low | `sse_parser` and `collect_sse_messages` skipped a `data:` line that was not JSON, so "every SSE message is valid JSON" passed on one good message. One shared parser now raises, and reads `data:` with or without the optional space. | `test_conftest_helpers.py` | fix |
| S6-6 | low | The wordlist mocks used `:name`, which stops at `/`; Flask's route is `<path:name>`, and the mock's own list offers `custom/my_words`. Now `:name+`. | `apiMocks.test.js` | fix |
| S6-7 | low | The generated 15x15 "empty" fixture fails the CLI validator (an isolated cell, one-letter entries), so a fill on it could never complete; `get_all_realistic_grids` loaded a `sarahs_puzzle.json` that does not exist. Now `data/grids/example_15x15.json`, and the sarahs loaders are gone. | `test_realistic_grid_is_valid_for_the_cli` | fix |
| S6-8 | med | Tests used the machine-wide state and pause-flag dirs (`/tmp/crossword_states`, `/tmp`), so runs left states a dev server lists, and could delete real ones. The root `conftest.py` now sets both env vars to a per-run temp dir, replacing a value preset in the shell (the workers of an xdist run share the controller's), and the CLI's `StateManager` and `PauseController` defaults read the same two variables, through `default_state_dir`/`default_pause_flag_dir`, which `state_paths` reads too, so bare CLI runs follow (PR 151 review; 2026-12-12 review of PR 160). Tests that hardcoded the `/tmp` paths now take them from those defaults or from `state_paths`. `progress_queues` is not cleared between tests: a fill thread from an earlier test can still be writing to it, and no failure was seen. | `backend/tests/unit/test_state_dirs_isolated.py`, `cli/tests/unit/test_state_dir_env.py` | fix |
| S6-9 | low | `MockEventSource.sendMessage`/`sendError` reached closed streams, so a test could not tell a leaked stream from a closed one. | `src/__tests__/setupTests.test.js` | fix |
| S6-10 | low | The shared `localStorage` mock was reset with `mockClear`, which keeps a test's `mockImplementation`, so a store leaked into later tests in the file. Now `mockReset`. | `setupTests.test.js` | fix |

**Parked**

| id | slice | sev | finding | reproduce | status |
|----|-------|-----|---------|-----------|--------|
| S6-P1 | S6 follow-up | low | `demo_11x11_EMPTY.json`, `demo_11x11_FILLED.json`, `test_grid_11x11.json` and `demo_21x21_EMPTY.json` under `tests/fixtures/test_data/grids/` fail `GridValidator.validate_all`. Used for parsing and conversion tests, where validity does not matter; a fill test on them could not complete. | `GridValidator.validate_all(Grid.from_dict(...))` per file | open |
| S6-P2 | S6 follow-up | low | Cut at the reviewer's cap, not verified: `EMPTY_5X5_FRONTEND` rows repeat one dict and module fixtures share objects; `completedGrid` (frontend) has only 2-letter runs; `inAct` waits a fixed 25ms; hand-written timings in the root `conftest.py`, `vite.config.js` and `apiMocks.js`; markers registered in both `pytest.ini` and `backend/tests/conftest.py`. | per item | open |
| S6-P3 | S6 follow-up | nit | The 2026-12-12 review of PR 160 (nit 8): `test_cli_integration.py`'s `finally` built `PauseController`s, which can raise during teardown; they are now built before the fill and the `finally` only reads `pause_file`/`running_file`. A teardown-only change with no failing-first test: accepted as an exception to the review-fix pass's test-first rule (rule 5) by the owner's ruling (5a, 2026-12-13). | read `backend/tests/integration/test_cli_integration.py` | accepted |

### S7: docs

**[NOTE]** Reviewer: `/code-review high --max-findings 10` over the living docs (README,
CONTRIBUTING, `docs/ARCHITECTURE.md`, `docs/ALGORITHM_DEEP_DIVE.md`, `docs/api/`,
`docs/specs/CLI_SPEC.md`, `docs/ops/TESTING.md`, `docs/dev/DEVELOPMENT.md`, `docs/user-guide/`),
each claim read against the code beside it. All ten reproduced; each fix rewrites the claim from the
code, and the reproduce column names what was read or run. Plans, specs under `docs/superpowers/`,
QA run logs and research reports are historical records and were not reviewed. The pass reached its
cap, so it was not exhaustive: the review of PR 152 (2026-12-12) found more of the same class in the
same docs, recorded below from S7-11 on, plus nits fixed with them (drifted line citations, a
hand-written count, a CORS message, a `wc -l` in the README).

| id | sev | finding | reproduce | status |
|----|-----|---------|-----------|--------|
| S7-1 | med | CLI_SPEC called `resume` on a beam state "an exact `BeamSearchAutofill` resume", and ARCHITECTURE said every resume continues "from the exact algorithmic position". Only a CSP state resumed with `trie` or `regex` does; everything else is a fresh fill on the saved grid (#36). | `exact_resume` in `_execute_resume`, `resume_exact` in `fill` | fix |
| S7-2 | low | ARCHITECTURE's pause note still described CSP's `iterations % 20` gate, a resumed repair fill without a pause controller (#28) and beam's one-iteration bound (#26) as open; all three were fixed and both issues are closed. ALGORITHM_DEEP_DIVE repeated the beam claim. | comment above `should_pause()` in `autofill.py`; `interrupt=self._pause_requested` in `orchestrator.py` | fix |
| S7-3 | med | `openapi.yaml`'s `AutofillRequest`: `algorithm` enum lacked `repair` and `hybrid` (the UI sends both) and defaulted to `trie` where `/fill/with-progress` runs `repair`; `size` was an enum where the validator takes 3 to 50; `timeout` had no bounds where the validator takes 10 to 1800; four with-progress fields were missing. | `validate_fill_request`; `data.get("algorithm", ...)` in each fill route | fix |
| S7-4 | med | ARCHITECTURE said the backend has "no business logic"; API_REFERENCE listed only the wordlist routes as in-process. Theme placement, black-square suggestion, `/grid/validate` and the edit merge run in Flask. Both docs now list them as known deviations. | imports in `backend/api/theme_routes.py`, `grid_routes.py`, `pause_resume_routes.py` | fix (docs); code side tracked in #18 and #140, the rest recorded without an issue |
| S7-5 | low | DEVELOPMENT said `run.py` hardcodes `debug=True` and that a port clash needs an edit to `run.py`/`vite.config.js`; debug is off unless `FLASK_DEBUG=1`, and both read `PORT`. | `app.run(...)` in `run.py`; `vite.config.js` proxy target | fix |
| S7-6 | low | ALGORITHM_DEEP_DIVE said export "Supports HTML output only" and README said "HTML format"; the CLI exports json too and the panel offers JSON, HTML and Text. | `python -m cli.src.cli export --help` | fix |
| S7-7 | low | ARCHITECTURE and CLI_SPEC gave theme-entry locking no condition; with `regex` or `trie`, `fill` ignores `--theme-entries` with a warning. | the "were IGNORED" warning in `cli.py` | fix |
| S7-8 | low | The user guide's example import errors were not the app's wording; the guide says its messages are quoted from the app. Site rebuilt. | `python -m cli.src.cli import-grid <file>` on a short row and on a cell `"x"` | fix |
| S7-9 | nit | Line citations to a `Grid.load` that does not exist, a drifted `orchestrator.py` range and `cli_adapter.py:492-495` (an unrelated helper). Now cited by name. | `grep -n "def load" cli/src/core/grid.py` | fix |
| S7-10 | nit | Hand-written counts: "7 blueprints" (`backend/app.py` registers more), "44k curated words"; DEVELOPMENT listed Axios, which nothing uses. Counts replaced by the command that gives them; changelog entries left as history. | `grep -c register_blueprint backend/app.py`; `grep -c axios package.json` | fix |
| S7-11 | low | ALGORITHM_DEEP_DIVE said `cli_adapter.py` and `routes.py` reject sizes other than 11/15/21. The validators take 3 to 50 and the routes pass `--allow-nonstandard` themselves. | `validate_grid_request`, `validate_fill_request`; `allow_nonstandard` in `number_grid` and `CLIAdapter.fill` | fix |
| S7-12 | med | CLI_SPEC said `fill --resume` and `resume` differ only on an older beam-type state. They also differ on which state resumes at its position (`fill --resume`: any CSP state with domains, whatever `-a`; `resume`: only under `trie` or `regex`) and on the algorithm when `-a` is omitted (recorded, against `fill`'s default `repair`). The workflow's step 5 said `resume` always continues from the saved position. | `resume_exact` in `fill`; `exact_resume` and `chosen_algorithm` in `_execute_resume` | fix |
| S7-13 | low | ARCHITECTURE §6.2 step 1 and ALGORITHM_DEEP_DIVE's state-serialization bullets said every pause saves the algorithm's position (backtrack stack or beam). A `repair`, `beam` or `hybrid` pause saves only the grid and used words, and no fill writes a beam state. | `_save_degenerate_pause_state` in `cli.py`; `git grep -n save_beam_search_state` | fix |
| S7-14 | low | CLI_SPEC's overview said the backend "adds no business logic of its own", against S7-4's list. API_REFERENCE's overview, which its changelog says names every in-process route, left out the pause/resume routes (the CLI's `PauseController` and `StateManager` in-process) and the two `with-progress` routes (their own `subprocess.Popen`). | imports in `pause_resume_routes.py`; `run_cli_with_progress` in `routes.py` | fix |
| S7-15 | low | S7-7's CLI_SPEC half had not landed: `--theme-entries` there still had no algorithm condition. | the "were IGNORED" warning in `cli.py` | fix |
| S7-16 | low | `openapi.yaml`'s `GridRequest` (`/number`) kept `size` as an enum with a default, while `validate_grid_request` requires it and takes 3 to 50. In `AutofillRequest`, `resume_task_id` named a 404 that `/fill/with-progress` did not list, `theme_entries`, `adaptive_mode` and `max_adaptations` were not marked with-progress only, and `hybrid`'s 30-second floor was not stated. | `validate_grid_request`; `TASK_NOT_FOUND` in `fill_with_progress`; `HybridAutofill.fill` | fix |

### S8: CI, hooks, dependencies

**[NOTE]** Reviewer: `/code-review high --max-findings 10` over `.github/workflows/test.yml`,
`.pre-commit-config.yaml`, `scripts/`, `requirements.txt`, `package.json`, `pytest.ini`,
`pyproject.toml`, `vite.config.js`, with S0-1 to S0-4 given as known. Every finding it returned
reproduced; S8-11 to S8-13 are mine or the reviewer's cut items, and S8-14 to S8-17 came from the
2026-12-12 review of PR 155. Guard fixes are pinned by `tests/test_check_guards.py` (red on the old
script for S8-1 and S8-2), `tests/test_check_commit_msg.py` (S8-1's commit-msg half) and by new
`scripts/docs-check.sh --selftest` cases (red on the old predicates for S8-6, S8-7, S8-14 and
S8-15). Per the guard rule in `.claude/CLAUDE.md`, each tightened predicate was measured over the
tree before landing: S8-5, S8-14 and S8-15 flagged nothing new; what S8-6 and S8-7 flagged was given
a `docs-check: allow` naming its class, and those classes are recorded in the PRIMARY RECORD block
of `scripts/docs-check.sh`.

| id | sev | finding | reproduce | status |
|----|-----|---------|-----------|--------|
| S8-1 | med | Guards 1 and 2 piped content into `grep -q` under `pipefail`: on a match, the writer still holding more than a pipe buffer died of SIGPIPE and the `if` read "no match". A staged file over ~64 KB with a scrub pattern or `fetch(` near its top passed every time. Same shape fixed in `check-commit-msg.sh`. | `test_scrub_guard_catches_large_file_with_early_match`, `test_api_url_guard_catches_large_file_with_early_match` | fix |
| S8-2 | med | Staged mode listed files with `--diff-filter=ACM`; git detects renames, so a `git mv` plus an edit was never read by Guards 1 or 2. | `test_api_url_guard_checks_renamed_files` | fix |
| S8-3 | low | CI ran `pull_request` only for bases `main`/`develop` (no `develop` exists), while the pre-push stage is cut to unit tests because "CI is the gate ... on every pull request". A stacked PR ran no jobs. | the `on:` block of `test.yml` | fix |
| S8-4 | med | CI's only enforcing lint step was flake8 E9/F63/F7/F82 over `backend/ cli/`; black and isort ran `\|\| true`, ruff never, mypy installed and unused (S0-1). `scripts/`, `tests/`, `run.py` and the extensionless CLI scripts were never linted in CI. The lint job now runs `pre-commit run --all-files`. | `pre-commit run --all-files` | fix |
| S8-5 | low | The dead-link check also accepted a target relative to the repo root and tested the disk, so a link that 404s on GitHub, or points into a gitignored file, passed. Now doc-relative only, against `git ls-files`. | `scripts/docs-check.sh` (relative links section) | fix |
| S8-6 | low | Cited-path predicate matched the basename only, so a citation with the wrong directories (a moved file) passed if the filename lived anywhere. Now a path-suffix match. | `scripts/docs-check.sh --selftest` (wrong-directory case) | fix |
| S8-7 | low | Cited-identifier predicate used `git grep -F` without `-w` (a deleted name resolved through any longer surviving name) and searched the generated user-guide site, which is rendered from the Markdown being checked. | `scripts/docs-check.sh --selftest` (substring case) | fix |
| S8-8 | low | `Markdown>=3.5` was unpinned while the committed site is byte-compared to a fresh build, so a Markdown release could fail every PR; the site hook also ignored `requirements.txt`. Pinned (with a marker for the 3.9 floor, where the pinned release does not install) and added to the hook's `files:`. | `pip index versions Markdown`; the `user-guide-site` hook | fix |
| S8-9 | nit | Formatter versions had two homes: the `rev:` pins in `.pre-commit-config.yaml` and looser `requirements.txt` floors, plus unpinned CI installs. Current black reformats `cli/src/export/html_exporter.py`; the pinned one does not. Linters removed from `requirements.txt`; pre-commit is the only home. | `pip install black && black --check backend/ cli/` | fix |
| S8-10 | nit | Line citations that drifted: `.pre-commit-config.yaml` "docs-check.sh:66", `docs-check.sh` ":26", CLAUDE.md "check-guards.sh:121" (lands in Guard 4). Now cited by name. | `grep -n "Guard 3" scripts/check-guards.sh` | fix |
| S8-11 | low | `scripts/docs-check.sh --selftest` existed and nothing ran it, so a broken predicate left docs-check green. Now a step in CI's docs job. | `git grep -n -- "--selftest" .github` | fix |
| S8-12 | low | `cli/requirements.txt` was a stale "Phase 2" file nothing installs, pinning the vulnerable flask-cors and requests of S0-2 and five packages nothing imports. Deleted; docs that described it updated. | `git grep -nE '^[[:space:]]*(import\|from)[[:space:]]+(ahocorasick\|regex\|reportlab\|pypuz\|jinja2)([^[:alnum:]_]\|$)' -- '*.py'` (POSIX classes: `\s` and `\b` match nothing under macOS `git grep -E`; put `numpy` in the list as a positive control) | fix |
| S8-13 | nit | No `--strict-markers`: a misspelled `@pytest.mark.slow` only warned, and the test ran in the default suite and the pre-push hook. | `pytest --collect-only -q` | fix |
| S8-14 | low | S8-6's `git ls-files` lookup took a `../` citation as given; git refuses a pathspec outside the repository, and the empty output read as DEAD PATH, so a citation that resolves from its doc was flagged. Now collapsed against the doc's directory (`collapse_path`); a `/`-led citation whose first segment is a tracked top-level entry is checked as the repo path without its leading `/`, and any other `/`-led citation (a machine path) is not checked. | `scripts/docs-check.sh --selftest` (doc-relative case) | fix |
| S8-15 | low | S8-5's link lookup passed link targets to `git ls-files` as pathspecs, so `*`, `?` and `[..]` matched real files and a broken link passed. Now `git --literal-pathspecs`. | `scripts/docs-check.sh --selftest` (glob links) | fix |
| S8-16 | nit | `tests/test_check_guards.py`'s scratch repo inherited the caller's git config (a global `commit.gpgsign=true` errored every test), looked for git on the caller's PATH while the guard ran with a fixed one, and had no timeout. | `GIT_CONFIG_GLOBAL=<file with commit.gpgsign=true> pytest tests/test_check_guards.py` | fix |
| S8-17 | nit | S8-1's `check-commit-msg.sh` half had no test: reverting it left the suite green. | `test_partial_closure_is_rejected_in_a_long_message` | fix |
| S8-R1 | — | Codecov upload has `fail_ci_if_error: true`, so a Codecov outage turns the 3.12 job red. Rejected: a red caused by an outage is visible and re-runnable; making the upload optional would let a missing report pass silently, and this repo takes no fork PRs. | the Codecov step in `test.yml` | rejected |

