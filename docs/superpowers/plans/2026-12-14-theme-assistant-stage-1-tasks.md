# The theme assistant, stage 1: task sections (draft)

**Draft 0.2** · Claude · 2026-12-14 · written from
[the theme-assistant spec](../specs/2026-12-13-theme-assistant-design.md) at 0.1.6, section 3, after a
sibling sweep on `main`; corrected after one cold review against the spec at 0.1.7 and the code on `main`
`99e94b2`, with the spec moved to 0.1.8 for the three defaults the review found missing, then to 0.1.9 for the
owner's Decision 44. The spec is now at 0.1.11: 0.1.10 changed its section 5 (the view) only, and 0.1.11 added
the six defaults Task 1's worker asked for and what the first version holds. Stage 1 is built after slices 3 and
4 of milestone 1 (the spec's Decision 6), so every path, identifier and baseline here is re-measured at the
task's base commit before a worker starts. This file was written at `main` `99e94b2`; what it names as existing
was found unchanged at `c599769` on 2026-12-17, by reading and with no test run. Pull request #178 then changed `cli/src/cli.py`, in
`fill` and its paused state only. On `main` `f5ae49a`, which holds it, Step 2's baseline of Task 1 returns 0.

A task is run as the milestone-1 plan's "Execution protocol, from slice 2" says: one worker session per
task, its three agents, the failing tests first. A worker reads its task section, the spec's section 3 with
its `[?]` block, and the Decisions its Spec line names.

**Order:** Task 1, then Task 2.

---

### Task 1: the CLI's `theme find`

**Spec:** sections 3.1 to 3.4; Decisions 12, 13, 27, 28 and 32; the first four bullets and the sixth of
section 3's `[?]` block, and the six defaults at that block's end.

**Files:**
- Create: `cli/src/core/theme_find.py`: the reader of section 3.1, the matching and labels of 3.2, the folding and order of 3.3 and the result object of 3.4, with no Click in it, as the module behind `theme report` is built <!-- docs-check: allow (this task creates it) -->
- Modify: `cli/src/cli.py`: a `find` command in the `theme` group, after `report`. WORD is an argument. `--wordlists` / `-w` is declared as `pattern` declares it (`multiple=True`). `--at`, `--length` (repeatable) and `--max-results` are declared as plain text, so that the command checks them itself and answers with its own JSON refusal (section 3.4). `--json-output` is accepted and unused
- Test: create `cli/tests/unit/test_theme_find.py`, which drives the command through `CliRunner` on small list files written by the test, and reads `data/wordlists/external/broda.owl` for two rows <!-- docs-check: allow (this task creates it) -->
- Documents: `docs/specs/CLI_SPEC.md` (a row in the "Command Reference" table; a section beside the one for `theme report`); `cli/README.md` (one line beside the `theme report` line)

**Interfaces:**
- Consumes: `ConventionHelper.normalize` (`cli/src/core/conventions.py`), unchanged. It is a method: the module makes one `ConventionHelper` and calls it, and the grid form is the first value of the pair it returns.
- Produces: `crossword theme find WORD -w LIST ...`, which prints the object of section 3.4 or a refusal. Task 2 runs it.

**Leaves alone:** `WordList.parse_line`, `WordList.add_words` and the rest of `cli/src/fill/` (Decision 28: the command has its own reader); `theme report`; `backend/` and `src/`.

**Normative cases:** one test row for every row of the tables of sections 3.1, 3.2, 3.3 and 3.4. All 42 rows of the first three were run on 2026-12-14 through a throwaway script written from the spec's words, and agreed. A row of 3.1 whose line is skipped searches a WORD the line would match if it were kept (`hi` for `oh, hi`) and asserts that no result has that line's text. Two rows more: with no `--max-results`, a list of 101 lines that all match gives 100 results, `total` 101 and `truncated` true; a WORD that starts with a hyphen is taken as a word when it follows `--` (`theme find -w LIST -- -ing`). Three rows more for section 3.2, which its label rule decides: `ice nice cream` with WORD `ice cream`, `catalog cat` with `--at start` and `cat tomcat` with `--at end` are all `letters`. One row for each of the six defaults at the end of the `[?]` block. And this example, worked out the same way before any implementation. The test compares parsed JSON. If the built command prints something else, stop and report; change neither side.

`one.txt`:

```
word,score
# a comment

cat nap,80
CATNAP;50
"si, senor",75
scatter plot,60
copy cat,70
tomcat
ox,90
cat,40
```

`two.txt`:

```
Cat Nap,95
catalog
fat cat sat,10
concatenate,55
café au lait,70
```

`theme find cat -w one.txt -w two.txt` prints `success` true, `word` `cat`, `normalized` `CAT`, `at` `any`,
`lengths` `[]`, `total` 8, `truncated` false, and these results in this order (`list` and `lists` hold the
`-w` values as given, shortened here to the file names):

| `text` | `normalized` | `length` | `score` | `list` | `lists` | `match` |
|---|---|---|---|---|---|---|
| `cat` | `CAT` | 3 | 40 | one | one | `exact` |
| `cat nap` | `CATNAP` | 6 | 80 | one | one, two | `word` |
| `copy cat` | `COPYCAT` | 7 | 70 | one | one | `word` |
| `fat cat sat` | `FATCATSAT` | 9 | 10 | two | two | `word` |
| `scatter plot` | `SCATTERPLOT` | 11 | 60 | one | one | `letters` |
| `tomcat` | `TOMCAT` | 6 | null | one | one | `letters` |
| `concatenate` | `CONCATENATE` | 11 | 55 | two | two | `letters` |
| `catalog` | `CATALOG` | 7 | null | two | two | `letters` |

The second row is the one to read twice: `Cat Nap,95` in the second list has the higher score and loses,
because the list order decides before the score, and `CATNAP;50` loses to `cat nap,80` on its label.

The two rows from `broda.owl`: one plain entry and one quoted entry that holds a comma, each found by a
search whose expected `text` the test's author reads from the file first.

- [ ] **Step 1: Write the failing tests**
- [ ] **Step 2: Run them and confirm they fail for the right reason**

Run: `pytest cli/tests/unit/test_theme_find.py -q` <!-- docs-check: allow (this task creates it) -->
Expected: every test fails because the `theme` group has no `find` command. A refusal row must assert the
JSON refusal and not only the exit code: Click's "No such command" also exits non-zero.

Run: the test file of `theme report` and `pytest cli/tests/unit/test_conventions.py -q`.
Expected: return code 0, re-measured at the task's base.

- [ ] **Step 3: Implement**
- [ ] **Step 4: Run, prove four rows, run the example**

Run both commands of Step 2. Expected: return code 0 for each. Then introduce each defect, confirm the named
row fails at its own assertion, and restore:

| Defect | The row that must fail |
|---|---|
| Rows are ordered by score before list order | The second row of the example |
| A line with a separator and no score is kept as text | `oh, hi` in the table of section 3.1 |
| A piece is matched without regard to its neighbours | `ice nice cream`, one of the three rows added to section 3.2's table (corrected 2026-12-17: `ice cold cream` is no match before any piece is compared) |
| `--max-results` cuts before `total` is counted | The last row of the table of section 3.3 |

Then write the two files above and run the command on them. Expected: exit 0 and, once parsed, the object
above. Then `python -m cli.src.cli theme find --help`: return code 0, and the text names WORD, `-w`, `--at`,
`--length` and `--max-results`. Then `scripts/docs-check.sh`: return code 0.

- [ ] **Step 5: Commit** (RED's tests, then GREEN's code with the documents)

---

### Task 2: the backend passes `theme find` through

**Spec:** section 3.5; Decisions 11, 21, 42, 43 and 44; the fifth, seventh, eighth and ninth bullets of
section 3's `[?]` block; section 4.3's
paragraph on the lists the tools search, and section 4.6's sentence on list names, for the shared function.

**Files:**
- Modify: `backend/core/cli_adapter.py`: one method beside the one for `theme report`, built as it is (`timeout=60`, `check_success=False`, the parsed object returned for exit 0 and exit 1 alike), with the signature of section 3.5 and an output-error class of its own beside the existing ones. No temporary file: the arguments carry the list paths and, after `--`, the word (the eighth bullet)
- Modify: `backend/core/wordlist_resolver.py`: the shared function of the fifth bullet. It uses `resolve_wordlist_paths_strict` for the names and adds `data/wordlists/external/broda.owl` itself, since no name resolves to that file
- Modify: `backend/api/theme_routes.py`: the route `POST /api/theme/find` on `theme_api`, after the route for the report. Its body check is the one that route uses
- Modify: `docs/api/openapi.yaml`: the path after the report's, tag `Theme Management`, a request and a response schema, and the 400, 504 and 500 answers
- Modify: `docs/api/API_REFERENCE.md`: a section beside "Theme Report" <!-- docs-check: allow (on main since slices 1 and 2 were merged; this branch was cut before) -->
- Test: create `backend/tests/unit/test_theme_find_adapter.py`, `backend/tests/unit/test_theme_find_routes.py` and `backend/tests/integration/test_theme_find_e2e.py`, each as its `theme report` sibling: the adapter with `_run_command` patched; the route with `_run_command` patched so the real adapter's JSON handling runs; one test that hands the adapter's arguments to the real Click parser, and tests through the Flask client with a real CLI process and nothing mocked <!-- docs-check: allow (this task creates it) -->
- Test: create `backend/tests/unit/test_theme_find_lists.py` for the shared function (no test file of `wordlist_resolver.py` exists on `main`) <!-- docs-check: allow (this task creates it) -->
- Not modified, and must pass: `backend/tests/test_openapi_contract.py`, which fails while the route exists without its entry in the API description

**Interfaces:**
- Consumes: Task 1's command, by running it.
- Produces: `CLIAdapter.theme_find`, the shared function, and `POST /api/theme/find`. Stage 2's chat tool calls the first two. <!-- docs-check: allow (planned by this spec, not built yet) -->

**Leaves alone:** `cli/`; `src/` (no function in `src/api/` calls the route in stage 1); the fill routes and `resolve_wordlist_paths_strict` itself; the other theme routes.

**Normative cases:**

| Request | Response |
|---|---|
| `{"word": "cat", "wordlists": ["comprehensive"]}` | 200; the command's object; every `list` and `lists` value is `comprehensive` or `broda`; `searched` is `["comprehensive", "broda"]` |
| `{"word": "cat"}` | 200; as the row above |
| The same with `broda.owl` moved away (the test points the function at a folder without it) | 200; `searched` is `["comprehensive"]` |
| `{"word": "cat", "wordlists": ["nope"]}` | 400; `UNKNOWN_WORDLIST`; the message and `details` the fill routes give |
| `{"word": "cat", "wordlists": []}` | 400; `NO_WORDLIST`; the command is not run |
| `{"word": "cat", "wordlists": "comprehensive"}`; `{"word": "cat", "wordlists": [3]}` | 400; `INVALID_REQUEST`; the command is not run |
| Two names that resolve to the same file | 200; the file searched once; `searched` holds the first name only |
| `{"word": "-ing"}` | 200; the arguments handed to the command hold `--` right before `-ing` |
| `{"wordlists": ["comprehensive"]}`; `{"word": 3}` | 400; `INVALID_WORD`; the command is not run |
| `{"word": "a"}` | 400; `INVALID_WORD`, from the command |
| `{"word": "cat", "at": "middle"}`; `"lengths": [2]`; `"max_results": 0` | 400; `INVALID_OPTION`, from the command |
| `"lengths": 6` | 400; `INVALID_OPTION`; the command is not run (Decision 44) |
| `"at": 3`; `"lengths": [true]`; `"max_results": true`; `"max_results": 5.0` | 400; `INVALID_OPTION`, from the command: the arguments handed to it hold `3`, `True`, `True` and `5.0` as text (Decision 44) |
| The command refuses with `INVALID_WORDLIST` (`_run_command` patched) | 400; `INVALID_WORDLIST` |
| `{"word": "cat", "at": "start", "lengths": [6, 7], "max_results": 5}` | 200; the arguments handed to the command hold `--at start`, `--length 6`, `--length 7` and `--max-results 5` |
| A content type that is not JSON; malformed JSON; a body of `null`; a body of `[]` | 400 with the codes the report's route gives for each |
| The command's output is not one JSON object | 500; `INTERNAL_ERROR`; none of the output in the body |
| The command times out | 504; `TIMEOUT` |
| Any other failure | 500; `INTERNAL_ERROR` |

- [ ] **Step 1: Write the failing tests**
- [ ] **Step 2: Run them and confirm they fail for the right reason**

Run the three new test files. Expected: every test fails because the adapter has no such method and the
route answers 404.

Run: `pytest backend/tests/test_openapi_contract.py -q` and the three test files of the theme report.
Expected: return code 0, re-measured at the task's base.

- [ ] **Step 3: Implement**
- [ ] **Step 4: Run, then prove the real-process tests**

Run both commands of Step 2. Expected: return code 0 for each. Then:

| Defect | The test that must fail |
|---|---|
| The adapter's arguments lose `find` | The test that hands the arguments to the real Click parser |
| The route does not add `broda.owl` | The real-process test of the first normative case |
| A list path is left in `list` | The same test, on its `list` values |
| Every refusal of the command is answered `INVALID_WORD` | The real-process test of `"at": "middle"` |

Then `scripts/docs-check.sh`: return code 0.

- [ ] **Step 5: Commit** (RED's tests, then GREEN's code with the documents)
