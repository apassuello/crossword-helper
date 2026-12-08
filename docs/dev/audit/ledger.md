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
| S0-1 | S8 | med | CI `lint` job does not enforce: `black --check … \|\| true`, `isort … \|\| true`, ruff never runs in CI, mypy installed and never run. Pre-commit is the only lint gate, and it is skippable. | `.github/workflows/test.yml`, job `lint` | open |
| S0-2 | S8 | med | Runtime Python deps carry advisories: `flask-cors 4.0.0`, `requests 2.31.0`. Fix versions must still install on the 3.9 floor. | `pip-audit -r requirements.txt` | open |
| S0-3 | S8 | low | npm advisories are dev-only (`npm audit --omit=dev` is clean), but include `vite`, whose dev server `npm run dev` runs. Fix is a major bump. | `npm audit` | open |
| S0-4 | S5/S8 | low | No frontend linter: no ESLint config or script, nothing in CI. | `ls eslint.config.* .eslintrc*`; `package.json` `scripts` | open |
| S0-5 | S6 | low | `test_cors_headers_present` asserts nothing about CORS; its header read is a bare expression (B018). Vacuous test. | `backend/tests/test_api.py`, `ruff check --select B018 backend/tests/test_api.py` | fixed in S6: asserts the allow header for the dev origin and its absence for another |
| S0-6 | S6 | low | `test_temp_file_removed_after_non_json` uses `pytest.raises(Exception)` (B017), so any error passes. | `backend/tests/unit/test_cli_adapter.py`, `ruff check --select B017 backend/tests` | fixed in S6: `pytest.raises(ClueCheckOutputError)` |
| S0-7 | S2 | low | The crosswordese set literal lists `"ELI"` twice (B033). Harmless, but shows the list is not reviewed as data. | `ruff check --select B033 cli/src/fill/crosswordese.py` | open |
| S0-8 | S2 | low | `IterativeRepair._region_fill_attempt` takes `restart_num` and never reads it; callers pass it as if it varied the attempt. | `vulture cli/src --min-confidence 80` | open |
| S0-9 | S6 | `[?]` | Root `conftest.py` `_disable_subprocess_coverage` says that disabling child coverage loses only "subprocess double-counting of paths those tests already cover". In-process coverage leaves `cli/src/cli.py` command bodies and `cli/src/core/scoring.py` largely unmeasured, which suggests more is lost. Verify by measuring once with child coverage on before acting. | `pytest --cov=cli/src --cov-report=json`, compare against a run with the fixture disabled | fixed in S6: measured, the claim was false; `conftest.py` docstring corrected (see S6 note) |

**Rejected in Step 0**

| finding | reason |
|---------|--------|
| B023 loop-variable closure in `cli.py` wordlist loading | `loading_progress_callback` is called synchronously inside the same iteration; the late-binding bug cannot occur. |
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
| S1-P1 | S4 | `[?]` | `normalize`, `parse_wordlist`, `analyze_constraints`, `analyze_placement_impact` call `_run_command` with `check_success=True`, the S1-4 shape. Not reproduced: whether the CLI emits a client-error JSON on those paths is unchecked. | `git grep -n "_run_command(args, timeout" backend/core/cli_adapter.py` | open |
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
| S6-2 | med | MSW ran with `onUnhandledRequest: 'warn'`, so an unmocked request went to the network and failed, and an error-path test passed on that failure. `POST /api/clues/check` and `/api/theme/short-entries` had no default mock. Now `'error'`, with both mocks added. | `npx vitest run` prints no `[MSW]` line | fix |
| S6-3 | med | `run_cli_until_output` mixed `select` on the pipe with a buffered `readline`, so a line read in with an earlier one was never seen and the helper timed out on text the process had printed. Now reads the raw fd. | `backend/tests/integration/test_conftest_helpers.py` | fix |
| S6-4 | med | No test called the routes' converter `normalize_grid_to_cli`: the transformation cases ran copies of it, and `validate_transformation` converted with the fixture file's own inverse, so it could only pass. All three now call the real one; two cases that pinned the copy's behaviour (empty grid, `"!"`) now pin the real contract. | mutation above | fix |
| S6-5 | low | `sse_parser` and `collect_sse_messages` skipped a `data:` line that was not JSON, so "every SSE message is valid JSON" passed on one good message. One shared parser now raises, and reads `data:` with or without the optional space. | `test_conftest_helpers.py` | fix |
| S6-6 | low | The wordlist mocks used `:name`, which stops at `/`; Flask's route is `<path:name>`, and the mock's own list offers `custom/my_words`. Now `:name+`. | `apiMocks.test.js` | fix |
| S6-7 | low | The generated 15x15 "empty" fixture fails the CLI validator (an isolated cell, one-letter entries), so a fill on it could never complete; `get_all_realistic_grids` loaded a `sarahs_puzzle.json` that does not exist. Now `data/grids/example_15x15.json`, and the sarahs loaders are gone. | `test_realistic_grid_is_valid_for_the_cli` | fix |
| S6-8 | med | Tests used the machine-wide state and pause-flag dirs (`/tmp/crossword_states`, `/tmp`), so runs left states a dev server lists, and could delete real ones. The root `conftest.py` now sets both env vars to a per-run temp dir, and the CLI's `StateManager` and `PauseController` defaults read the same two variables, so bare CLI runs follow too (PR 151 review). Tests that hardcoded the `/tmp` paths now take them from those defaults or from `state_paths`. `progress_queues` is not cleared between tests: a fill thread from an earlier test can still be writing to it, and no failure was seen. | `backend/tests/unit/test_state_dirs_isolated.py`, `cli/tests/unit/test_state_dir_env.py` | fix |
| S6-9 | low | `MockEventSource.sendMessage`/`sendError` reached closed streams, so a test could not tell a leaked stream from a closed one. | `src/__tests__/setupTests.test.js` | fix |
| S6-10 | low | The shared `localStorage` mock was reset with `mockClear`, which keeps a test's `mockImplementation`, so a store leaked into later tests in the file. Now `mockReset`. | `setupTests.test.js` | fix |

**Parked**

| id | slice | sev | finding | reproduce | status |
|----|-------|-----|---------|-----------|--------|
| S6-P1 | S6 follow-up | low | `demo_11x11_EMPTY.json`, `demo_11x11_FILLED.json`, `test_grid_11x11.json` and `demo_21x21_EMPTY.json` under `tests/fixtures/test_data/grids/` fail `GridValidator.validate_all`. Used for parsing and conversion tests, where validity does not matter; a fill test on them could not complete. | `GridValidator.validate_all(Grid.from_dict(...))` per file | open |
| S6-P2 | S6 follow-up | low | Cut at the reviewer's cap, not verified: `EMPTY_5X5_FRONTEND` rows repeat one dict and module fixtures share objects; `completedGrid` (frontend) has only 2-letter runs; `inAct` waits a fixed 25ms; hand-written timings in the root `conftest.py`, `vite.config.js` and `apiMocks.js`; markers registered in both `pytest.ini` and `backend/tests/conftest.py`. | per item | open |

