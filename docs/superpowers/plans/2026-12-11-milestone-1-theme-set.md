# Milestone 1, a theme set: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this
> plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The constructor's theme set becomes part of the puzzle: saved with the grid, back after a reload,
and kept by every command that writes a grid file.

**Architecture:** The grid document gains one optional field, `theme`, that travels every hop `clues` already
travels: the CLI's file writers and pause states, the backend's import and export routes, the interface's
save, restore, import and export. The CLI's existing carry for `clues` is generalised to a list of carried
keys; no second carry path is built.

**Tech Stack:** Python 3.9+, Click, Flask 3.0, React 18, Vite 5, pytest, vitest.

**Spec:** [docs/superpowers/specs/2026-12-11-milestone-1-theme-set-design.md](../specs/2026-12-11-milestone-1-theme-set-design.md),
section 3. Context: the [construction-workflow design](../specs/2026-12-08-construction-workflow-design.md),
the [roadmap](../../roadmap.md),
[ADR-0006](../../adr/0006-the-venue-profile-is-one-set-of-limits-per-size.md).

**How this plan is run** (owner, 2026-12-11: "accept both", to the option quoted here): "Agents dispatched
from this session, each unit on its own branch, three agents per unit, at most two units at a time." The
three agents of a task are one that writes the failing tests, one that writes the code, one that reviews. The
coordinating session writes a task's three briefs together, re-runs every gate itself, opens a merge request
on the `buildbox` remote for review, and hands the owner the GitHub push.

## Global Constraints

- Crossword logic lives in `cli/`. The backend is a thin wrapper that runs the CLI through
  `backend/core/cli_adapter.py`.
- Python 3.9 is the floor: a module-level type alias uses `typing.Union`, never `|`.
- The backend-to-CLI boundary gets one test that runs a real CLI process. Mocks on both sides do not count.
- Code that implements a decision of the spec cites it in its docstring as
  "Decision N (milestone-1 spec, section 3)".
- A document that describes the code changes in the commit that changes the code.
- A suite whose result is cited is run alone, with nothing else running.
- A new test counts as evidence only after the defect it guards against has been introduced and the test's
  own assertion has failed on it (`CONTRIBUTING.md`, section 3).
- Interface work is done when it has been driven in a real browser; a green build and green vitest are not
  enough.
- Commits: `type(scope): description`; pre-commit hooks run, never `--no-verify`.
- The value used in every example below:
  `THEME = {"entries": [{"text": "TINAFEY"}, {"text": "AMYPOEHLER"}]}`.

## File Structure

| File | Responsibility in this slice | Task |
|---|---|---|
| `cli/src/core/clues.py` | The carry: which keys of an input document ride through `fill` and pause states | 1 |
| `cli/src/core/grid_file.py` | What `import-grid` accepts and `export` writes | 1 |
| `cli/src/cli.py` | `fill`, `resume`, `export`, `import-grid` pass the carried keys along | 1 |
| `cli/src/fill/autofill.py` | The engine holds the carried values for a pause state | 1 |
| `backend/api/grid_file_routes.py` | The import and export routes pass `theme` through | 2 |
| `backend/core/cli_adapter.py` | Its import and export methods' documented shapes | 2 |
| `docs/api/openapi.yaml` | The two routes' request and response shapes | 2 |
| `src/App.jsx` | The document's theme set: state, saved entry, restore, new grid, import | 3 |
| `src/components/ThemeWordsPanel.jsx` | Reads its list from the document and writes a loaded list back | 3 |
| `src/components/ExportPanel.jsx`, `src/api/client.js` | The JSON export sends `theme` | 3 |

---

### Task 1: The CLI carries `theme`

**Files:**
- Modify: `cli/src/core/clues.py` (`carry_clues`, `engine_clues`, `store_carried_clues`, `NULL_CLUES`)
- Modify: `cli/src/core/grid_file.py` (`read_grid_document`, `write_grid_document`)
- Modify: `cli/src/cli.py` (the `fill`, `resume`, `export` and `import_grid` commands, the resume helper
  that calls `carry_clues`, and `_save_degenerate_pause_state`, which saves the pause state of a repair,
  beam or hybrid fill and today writes `clues` into its metadata by hand)
- Modify: `cli/src/fill/autofill.py` (the `carried_clues` attribute and the call to `store_carried_clues`)
- Test: `cli/tests/unit/test_clues_carry.py`, `cli/tests/unit/test_grid_file.py`,
  `cli/tests/integration/test_clues_pause_resume.py`
- Docs: `docs/user-guide/reference/file-formats.md`, `docs/specs/CLI_SPEC.md`, and the "Grid JSON is a
  CLI↔web-app contract" line of `.claude/CLAUDE.md`

**Interfaces:**
- Consumes: nothing from another task.
- Produces: the file contract below, which Task 2 reaches only by running the CLI. No Python name of this
  task is used by another task.

**Contract — the one name this task must expose:**

```python
# cli/src/core/clues.py
CARRIED_KEYS: Tuple[str, ...] = ("clues", "theme")
```

The carry helpers act on every key in `CARRIED_KEYS`. Their names and signatures are the implementer's
choice. Adding a later field to the carry must need no edit outside that tuple.

**Behavioral criteria** (spec section 3, Decisions 1 to 4):
- `fill` never inspects `theme`. Every file it writes holds the input's `theme` exactly as it came: the
  result file in place and with `-o`, with and without `--json-output`, the nothing-to-fill save and the
  paused save. A key that is absent stays absent; `null` stays `null`.
- A pause state holds the input's `theme`. On a resume, by `resume` or by `fill --resume`, the pause state's
  value is the one written to the output and to any later pause state.
- `import-grid` puts an object `theme` into its output unchanged and puts no key when the file has none. A
  `theme` that is `null` or not an object is refused with the message
  `Invalid grid data: "theme" must be an object`, in the same JSON form as its other refusals.
- `export --format json` writes `theme` after `clues` when its input has an object `theme`, and writes no key
  when the input has none. A `theme` that is `null` or not an object ends the command with exit status 1 and
  the same message on standard error, as an invalid `clues` does.
- `new` and `import-nyt` write no `theme` key.
- Everything the existing tests pin about `clues` still holds, with no existing assertion weakened.

**Normative cases** — the tests must cover every row:

| Command | Input's `theme` | Result |
|---|---|---|
| `fill`, in place | `THEME` | the file's `theme` equals `THEME` |
| `fill -o out.json` | `THEME` | `out.json`'s `theme` equals `THEME` |
| `fill --json-output -o out.json` | `THEME` | `out.json`'s `theme` equals `THEME` |
| `fill`, in place | key absent | the file has no `theme` key |
| `fill -o out.json` | `null` | `out.json`'s `theme` is `null` |
| `fill -o out.json` | `"x"` | `out.json`'s `theme` is `"x"` |
| pause, then `resume`, once each with `--algorithm trie`, `repair`, `beam` | `THEME` | the pause state and the resumed output both hold `THEME` |
| pause, then `fill --resume`, once each with `--algorithm trie`, `repair`, `beam` | `THEME` | the resumed output holds `THEME` |
| `--algorithm trie` pause, then `resume` | `null` | the pause state and the resumed output hold `null` |
| `--algorithm repair` pause, then `resume` | `null`, `[]`, `"x"`, `{}` | the pause state and the resumed output hold the value unchanged |
| `--algorithm trie` pause and `--algorithm repair` pause, then `resume` | key absent | neither the pause state nor the resumed output has a `theme` key |
| `resume` of a `--algorithm trie` pause that pauses again | `THEME`, `null` | the second pause state holds the value unchanged |
| `fill --resume` of a `--algorithm repair` pause that pauses again | `THEME` | the second pause state holds `THEME` |
| `fill --resume` given a grid file whose `theme` is `{"entries": []}` | state holds `THEME` | the resumed output holds `THEME` |
| `resume` from a CSP-type and from a beam-type state whose metadata holds `theme` | `THEME` | the output holds `THEME` |
| `resume` from a CSP-type and from a beam-type state whose metadata has no `theme` | key absent | the output has no `theme` key |
| `export --format json` | `THEME` | keys in order `size`, `grid`, `numbering`, `clues`, `theme`; `theme` equals `THEME` |
| `export --format json` | `{}` | `theme` is written last and equals `{}` |
| `export --format json` | key absent | keys `size`, `grid`, `numbering`, `clues` |
| `export --format json` | `null`, `[]`, `"x"` | exit status 1; standard error holds `Invalid grid data: "theme" must be an object` |
| `import-grid` | `THEME` | `{"success": true, …, "theme": THEME}` |
| `import-grid` | `{}` | `{"success": true, …, "theme": {}}` |
| `import-grid` | key absent | no `theme` key in the output |
| `import-grid` | `null`, `[]`, `"x"`, `3` | `{"success": false, "error": "Invalid grid data: \"theme\" must be an object"}` |
| `new` | none | the file has no `theme` key |
| `import-nyt` | none | the file has no `theme` key |

- [ ] **Step 1: Write the failing tests**

Design them from the contract. Extend the three test files named above; run each command as the existing
tests there do. Do not copy test code from this plan: there is none.

- [ ] **Step 2: Run them and confirm they fail for the right reason**

Run: `pytest -m "slow or not slow" cli/tests/unit/test_clues_carry.py cli/tests/unit/test_grid_file.py cli/tests/integration/test_clues_pause_resume.py`
(`pytest.ini` deselects `slow` by default, and `-m slow` alone deselects the unmarked tests of the pause file.)
Expected: the new cases fail because `theme` is dropped or not refused; every existing case passes.

- [ ] **Step 3: Implement**

- [ ] **Step 4: Run them, then prove the carry test**

Run the command of Step 2. Expected: all pass. Then remove `"theme"` from `CARRIED_KEYS`, run again,
confirm that every `fill`, pause and resume row whose input holds a `theme` key fails at its own assertion,
for each of `trie`, `repair` and `beam` (such a row that stays green means a writer carries `theme` outside
the tuple; rows whose input has no `theme` key stay green, correctly), and restore it. The rows that pass
before any code is written (every key-absent row, `new`, `import-nyt`) are proved the same way, each by a
mutant in which the writer that row names emits a `theme` key unconditionally.

- [ ] **Step 5: Update the three documents and commit**

```bash
git add cli/src/core/clues.py cli/src/core/grid_file.py cli/src/cli.py cli/src/fill/autofill.py \
  cli/tests/unit/test_clues_carry.py cli/tests/unit/test_grid_file.py \
  cli/tests/integration/test_clues_pause_resume.py \
  docs/user-guide/reference/file-formats.md docs/specs/CLI_SPEC.md .claude/CLAUDE.md
git diff --cached --stat
git commit -m "feat(cli): carry the grid document's theme set through every writer"
```

---

### Task 2: The backend passes `theme` through

**Files:**
- Modify: `backend/api/grid_file_routes.py` (`import_grid`, `export_grid`)
- Modify: `backend/core/cli_adapter.py` (the docstrings of `import_grid` and `export_grid_json`)
- Modify: `docs/api/openapi.yaml` (`/grid/import`, `/grid/export`; `/grid/export` gets a request schema of its
  own, since it shares `ClueCheckRequest` with `/clues/check` today and `/clues/check` takes no `theme`)
- Modify: `docs/api/API_REFERENCE.md` ("Grid File Import and Export": the export body's keys)
- Test: `backend/tests/unit/test_grid_file_routes.py`, `backend/tests/unit/test_grid_file_adapter.py`,
  `backend/tests/integration/test_grid_file_e2e.py`, `backend/tests/test_openapi_contract.py`

**Interfaces:**
- Consumes: Task 1's file contract, by running the CLI's `import-grid` and `export --format json`.
- Produces: `POST /api/grid/import` answers `{"size", "grid", "clues"?, "theme"?}`.
  `POST /api/grid/export` takes `{"size", "grid", "clues"?, "theme"?}` and answers `{"content"}`.

**Behavioral criteria** (spec section 3, Decision 5):
- The import route's response holds `theme` when the CLI's result has the key, and no `theme` key otherwise.
- The export route passes `theme` to the CLI when the request has the key, whatever its value, and leaves it
  out otherwise. The route does not check the value: the CLI does.
- A refusal by the CLI is answered as the routes answer any refused grid file today: status 400, code
  `INVALID_GRID`, the CLI's message.
- One test in `test_grid_file_e2e.py` goes through both routes with a real CLI process.
- `openapi.yaml` documents `theme` on `GridImportResponse` and on `/grid/export`'s request schema, and not on
  `ClueCheckRequest`; a test in `test_openapi_contract.py` reads the file and holds that.

**Normative cases:**

| Request | Response |
|---|---|
| `/grid/import`, file text with `"theme": THEME` | 200; the body's `theme` equals `THEME` |
| `/grid/import`, file text with no `theme` | 200; the body has no `theme` key |
| `/grid/import`, file text with `"theme": {}` | 200; the body's `theme` equals `{}` |
| `/grid/import`, file text with `"theme": null` | 400; `INVALID_GRID`; message `Invalid grid data: "theme" must be an object` (passes before this task: the CLI refuses it since Task 1) |
| `/grid/export`, request with `theme: THEME` | 200; `content` parses to a document whose last key is `theme`, equal to `THEME` |
| `/grid/export`, request with no `theme` | 200; `content` parses to a document with no `theme` key |
| `/grid/export`, request with `theme: {}` | 200; `content` parses to a document whose last key is `theme`, equal to `{}` |
| `/grid/export`, request with `theme: []` and with `theme: null` | 400; `INVALID_GRID`; the message holds `"theme" must be an object` |

- [ ] **Step 1: Write the failing tests**
- [ ] **Step 2: Run them and confirm they fail for the right reason**

Run: `pytest backend/tests/unit/test_grid_file_routes.py backend/tests/unit/test_grid_file_adapter.py backend/tests/integration/test_grid_file_e2e.py backend/tests/test_openapi_contract.py`
Expected: the new cases fail because the routes drop `theme`; every existing case passes.

- [ ] **Step 3: Implement**
- [ ] **Step 4: Run them, then prove the real-process test**

Run the command of Step 2. Expected: all pass. Then, once for each route, delete the line that copies `theme`,
confirm the real-process test fails at its own assertion, and restore it.

- [ ] **Step 5: Commit**

```bash
git add backend/api/grid_file_routes.py backend/core/cli_adapter.py docs/api/openapi.yaml docs/api/API_REFERENCE.md \
  backend/tests/unit/test_grid_file_routes.py backend/tests/unit/test_grid_file_adapter.py \
  backend/tests/integration/test_grid_file_e2e.py backend/tests/test_openapi_contract.py
git diff --cached --stat
git commit -m "feat(backend): pass the theme set through grid import and export"
```

---

### Task 3: The interface saves the theme set with the grid

**Files:**
- Modify: `src/App.jsx` (the document's theme set beside `clues`: state, the saved entry, restore, new grid,
  the import handler, `isAdoptableEntry`)
- Modify: `src/components/ThemeWordsPanel.jsx` (its word list comes from the document; a loaded list goes back
  to it)
- Modify: `src/components/ExportPanel.jsx`, `src/api/client.js` (`exportGrid`)
- Modify: `src/lib/gridEdits.js` (`documentHasContent`) and its callers in `src/App.jsx` and
  `src/components/bench/GridPanel.jsx`, so a theme set counts as content for the replacement confirm
- Modify: `src/components/ImportPanel.jsx` (its `onImport` call passes `size`, `grid`, `numbering`, `clues` and
  `token` only, so an imported file's `theme` would never reach `App`)
- Modify, only if the unsaved state is decided there: `src/hooks/useSaveMachine.js`
- Test: create `src/__tests__/App.themeSave.test.jsx`; extend
  `src/__tests__/components/gridFileViaCli.test.jsx`, `src/__tests__/components/ImportPanel.test.jsx`, `src/api/__tests__/client.test.js`,
  `src/__tests__/fixtures/apiMocks.js`
- Docs: `docs/user-guide/how-to/add-theme-words.md`, `docs/user-guide/how-to/import-and-export-grids.md`,
  and the `theme` row and section of `docs/user-guide/reference/file-formats.md`, which Task 1 wrote for the
  command line only

**Interfaces:**
- Consumes: Task 2's two routes, with the shapes given there.
- Produces: a saved entry that holds `theme` when the document has a set, in the shape
  `{"entries": [{"text": "<WORD>"}, …]}`, one object per loaded word, in loading order.

**Behavioral criteria** (spec section 3, Decisions 6 and 7):
- A list loaded in the theme panel becomes the document's theme set. A load that fails its check leaves the
  set as it was.
- A change of the theme set marks the document unsaved. Saving clears that; the saved entry holds `theme`.
- Opening a saved entry that holds a theme set shows its words in the theme panel, with their placement
  suggestions, without a file being chosen.
- A new grid has no theme set.
- Importing a grid file replaces the theme set with the file's, or with none.
- The JSON export sends `theme` when the document has a set and sends no `theme` key when it has none. The
  printable and text exports do not change.
- The theme panel shows the document's theme set, and no placement suggestion for an earlier set stays on show.
  Choosing another rail tool closes the panel, and at 1280 px the open panel covers the grid panel's New grid and
  Open controls (measured 2026-12-11), so a replacement is usually made with the panel closed and shows when it
  is opened again; one made with it open (the restored-save banner's New grid) shows at once.
- A list load that answers after the document was replaced (a new grid, an opened entry, an import, or a save
  that forked) is dropped: the current document's set is unchanged, the success toast does not show, and one
  toast says the list was not loaded because the grid changed while it loaded.
- A theme set counts as content for the replacement confirm (`documentHasContent`): New grid, Open and Import
  ask before replacing a document whose only content is a theme set, as they do for one whose only content is
  clues (Claude's call, 2026-12-11: Decision 6 makes a theme change unsaved work, and replacing it unasked
  would lose it).
- A change of the theme set alone does not close the restored-save banner, which closes on a grid or clue
  change as today.
- Undo and redo neither change nor restore the theme set. `docSigOf` and the undo history's snapshots keep
  their present inputs.
- A saved entry is adopted whatever its `theme` holds; a malformed one counts as no set.

**Normative cases** — a saved entry or an imported document with this `theme`:

| `theme` | Entry adopted | Theme set afterwards |
|---|---|---|
| key absent | yes | none |
| `THEME` | yes | TINAFEY, AMYPOEHLER |
| `null` | yes | none |
| `[]` | yes | none |
| `{}` | yes | none |
| `{"entries": "x"}` | yes | none |
| `{"entries": []}` | yes | none |
| `{"entries": [{"text": 3}]}` | yes | none |

And in sequence, starting from a saved, unchanged document:

| Action | Unsaved? | Theme set |
|---|---|---|
| load a list holding TINAFEY and AMYPOEHLER | yes | TINAFEY, AMYPOEHLER |
| save | no | the saved entry's `theme` equals `THEME` |
| type a letter, then undo | no | TINAFEY, AMYPOEHLER |
| load a second list holding LIZLEMON, then undo | yes | LIZLEMON |
| start a new grid | no | none |

And, starting from a new grid, each sequence in order:

| Action | Unsaved? | Theme set |
|---|---|---|
| load a list holding TINAFEY and AMYPOEHLER | yes | TINAFEY, AMYPOEHLER |
| save | no | the saved entry's `theme` equals `THEME` |
| type a letter, load a list holding LIZLEMON, then undo | yes | LIZLEMON; the letter is gone |
| redo | yes | LIZLEMON; the letter is back |
| open a saved entry that has no theme set, then load a list holding LIZLEMON | yes | LIZLEMON |
| save | no | the saved entry's `theme` equals `{"entries": [{"text": "LIZLEMON"}]}` |

- [ ] **Step 1: Write the failing tests**
- [ ] **Step 2: Run them and confirm they fail for the right reason**

Run: `npx vitest run src/__tests__/App.themeSave.test.jsx src/__tests__/components/gridFileViaCli.test.jsx src/api/__tests__/client.test.js`
Expected: the new cases fail because the theme set is not part of the document; every existing case passes.

- [ ] **Step 3: Implement**
- [ ] **Step 4: Run them, build, then drive the browser**

Run the command of Step 2, then `npx vitest run` and `npm run build`. Expected: all pass, the build is clean.
Then, with `python run.py` and `npm run dev` running, at 15x15: load a theme list; save; reload the page;
open the saved grid; open the theme panel and see the words and their suggestions; export as JSON and see
`theme` in the file; start a new grid; import that file; see the words again.

- [ ] **Step 5: Update the two guide pages and commit**

```bash
git add src/App.jsx src/components/ThemeWordsPanel.jsx src/components/ExportPanel.jsx src/api/client.js \
  src/components/ImportPanel.jsx src/__tests__/components/ImportPanel.test.jsx \
  src/lib/gridEdits.js src/lib/__tests__/gridEdits.test.js src/components/bench/GridPanel.jsx \
  src/__tests__/App.themeSave.test.jsx src/__tests__/components/gridFileViaCli.test.jsx \
  src/api/__tests__/client.test.js src/__tests__/fixtures/apiMocks.js \
  docs/user-guide/how-to/add-theme-words.md docs/user-guide/how-to/import-and-export-grids.md \
  docs/user-guide/reference/file-formats.md
git diff --cached --stat
git commit -m "feat(theme): save the theme set with the grid"
```

---

## After this slice

One line each. A slice's tasks are written only after its section of the spec is written and reviewed.

- **Workbench, CLI.** Normalised form, length, pairs by length, orphans, centre entry, revealer and title, as
  a CLI command, an adapter method and a route. It reads nothing this slice adds, so it can be built beside
  Tasks 2 and 3 once its spec section is reviewed.
- **Profile.** One set of limits per size in the CLI; the standards check and the backend's grid check both
  read it. The owner sees the values and their sources first.
- **Workbench, interface.** Type, paste or load candidates; prune; mark revealer, title and centre entry;
  hand the set to placement.
- **The milestone-1 walk,** at 15x15 and at 21x21: start a grid, see that size's limit in the grid check,
  build a set, save, reload, hand it to placement, export, then run the CLI's `fill` on a filled copy of the
  export with no output file and find the theme set still in it.
- **Theme helpers,** after the owner has used the workbench.

**Stop here.** When the owner has seen this slice work in the browser, the next slice's spec section and
tasks are written.
