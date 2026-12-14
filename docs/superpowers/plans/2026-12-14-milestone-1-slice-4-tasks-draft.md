# Milestone 1, slice 4: task sections (draft)

**Draft 0.2** · Claude · 2026-12-14 · written from the
[slice-4 draft section](../specs/2026-12-14-milestone-1-slice-4-workbench-draft.md) at its draft 0.3, after
its one review and the sibling sweep; corrected after one cold review against the code on `main` `99e94b2`,
with the draft section moved to 0.4 for the defaults that review found missing, then to 0.5 for the
owner's rulings C to E. The session that coordinates milestone 1 moves these
sections into [the plan](2026-12-11-milestone-1-theme-set.md), gives them its task numbers, and re-measures
every baseline at each task's base commit: slice 3 is built first and may change files named here.

How a task is run, who writes the briefs, the gates and the merge requests are in the plan's "Execution
protocol, from slice 2". A worker reads its task section, the decisions it cites (W1 to W15 of the draft
section, and the milestone-1 spec's Decisions where named) and nothing else.

**Order:** A, B, C, D, E, one worker at a time. A, B and C do not depend on each other. D needs A, B and C.
E needs D.

**Baselines, measured on 2026-12-14 in the main checkout at `3cc9521` (`main` `99e94b2` and one plan
commit), each run alone, return code 0 for each:**

```bash
pytest cli/tests/unit/test_theme_report.py -q
pytest backend/tests/unit/test_theme_report_routes.py backend/tests/unit/test_theme_report_adapter.py \
  backend/tests/integration/test_theme_report_e2e.py backend/tests/test_openapi_contract.py \
  backend/tests/unit/test_theme_placer.py backend/tests/integration/workflows/test_theme_placement_workflow.py -q
npx vitest run src/__tests__/components/ThemeWordsPanel.test.jsx src/__tests__/App.themeSave.test.jsx \
  src/__tests__/App.themeRailClose.test.jsx src/__tests__/App.themeApply.test.jsx \
  src/lib/__tests__/gridEdits.test.js src/api/__tests__/client.test.js src/__tests__/themePanelLayout.test.js
```

They are called "the CLI baseline", "the backend baseline" and "the frontend baseline" below. The frontend
run prints stack traces from tests that provoke errors on purpose; its summary line decides.

---

### Task A: the theme report learns `aside`

**Spec:** W11.

**Files:**
- Modify: `cli/src/core/theme_report.py`. Three places: the check of an entry's marks in the function that
  checks the document (beside the checks of `centre` and `revealer`); `_statuses`, which gains the first row
  and whose `seen` set no longer takes a set-aside entry; the entry object that `build_report` builds
- Test: `cli/tests/unit/test_theme_report.py`: new rows; its helper that builds an expected entry gains the
  field, so every expected entry of the file holds `"aside": false`
- Test: `backend/tests/integration/test_theme_report_e2e.py`: one row through the real CLI process whose
  request has a set-aside entry; its whole-report `EXPECTED`, compared whole against real CLI output, gains
  `"aside": false` in every entry. `backend/tests/unit/test_theme_report_routes.py` and
  `backend/tests/unit/test_theme_report_adapter.py` build their own expected reports: where one is compared
  whole against CLI output it gains the field, and where the CLI is patched it is left alone
- Documents: `docs/api/openapi.yaml` (the request schema's entry gains `aside`; the response schema's entry
  gains `aside` and the status list gains the value); `docs/specs/CLI_SPEC.md` (the section on `theme report`
  and the `theme` paragraph of "Grid File Format"); `docs/user-guide/reference/file-formats.md` (the `theme`
  part), then `python scripts/build_user_guide.py`, which rewrites
  `docs/user-guide/site/reference/file-formats.html`

**Interfaces:**
- Produces: the report of Decision 10 with one more status and one more entry field. Task D reads both.

**Leaves alone:** `backend/api/theme_routes.py` and the adapter, its docstring included (it lists the
report's top-level keys, and `aside` is a key of an entry);
`src/`; rows 1 to 9 and 11 of Decision 13; Decision 12; `cli/src/core/grid_file.py` and `CARRIED_KEYS`.

**Normative cases.** This file, at size 15, and its report, worked out from W11's words before any code:

```json
{"size": 15,
 "theme": {"entries": [
   {"text": "Tina Fey"},
   {"text": "AMYPOEHLER"},
   {"text": "Seth Meyers", "aside": true},
   {"text": "tinafey", "aside": true},
   {"text": "TINA FEY"},
   {"text": "seth meyers"}
 ]}}
```

| Index | `normalized` | `length` | `aside` | `status` | Why |
|---|---|---|---|---|---|
| 0 | `TINAFEY` | 7 | false | `orphan` | The other two with its form are set aside or a repeat |
| 1 | `AMYPOEHLER` | 10 | false | `paired` | With index 5 |
| 2 | `SETHMEYERS` | 10 | true | `aside` | |
| 3 | `TINAFEY` | 7 | true | `aside` | The first row decides before `duplicate` |
| 4 | `TINAFEY` | 7 | false | `duplicate` | Index 0 is earlier and not set aside |
| 5 | `SETHMEYERS` | 10 | false | `paired` | Index 2 is set aside, so this is not a repeat |

`lengths` is `[{"length": 7, "indexes": [0]}, {"length": 10, "indexes": [1, 5]}]`, `orphans` is `[0]`,
`centre` is `null`. Further rows:

| File | Result |
|---|---|
| An entry with `"aside": 1`, `0`, `null`, `"true"` or `[]` | Refused, `INVALID_THEME`, `Invalid theme: "aside" must be true or false` |
| An entry with a faulty `revealer` and a faulty `aside` | The `revealer` message: it is checked first |
| A set-aside entry too short, too long, or a repeat of an earlier one | `aside` |
| A set-aside entry with `"centre": true`, no other entry marked | A report; that entry `aside`; `centre` is `{"index": i, "fits": false}` |
| A set-aside entry and another entry both with `"centre": true` | Refused as today: more than one entry is marked `centre` |
| No entry has the key | The report of today plus `"aside": false` in every entry |
| The example above without index 5 | Index 1 is `orphan`: the set-aside index 2 is no partner |

- [ ] **Step 1: Write the failing tests**
- [ ] **Step 2: Run them and confirm they fail for the right reason**

Run the CLI baseline command and `pytest backend/tests/integration/test_theme_report_e2e.py -q`. Expected:
the new rows fail because the report has no `aside` field and no such status, and every row that compares a
whole entry or report fails on the missing field; no row fails for another reason.

- [ ] **Step 3: Implement**
- [ ] **Step 4: Run, then prove three rows**

Run the CLI baseline and the backend baseline. Expected: return code 0 for each. Then introduce each defect,
confirm the named row fails at its own assertion, and restore:

| Defect | The row that must fail |
|---|---|
| `aside` is tried after `duplicate` | Index 3 of the example |
| A set-aside entry still enters the `seen` set | Index 5 of the example |
| A set-aside entry is counted for pairs | The row of the example without index 5 |

Then `python scripts/build_user_guide.py --check` and `scripts/docs-check.sh`: return code 0 for each.

- [ ] **Step 5: Commit** (RED's tests, then GREEN's code with the documents)

---

### Task B: the theme set in the interface, and the report's client function

**Spec:** W9, W10, W12; the first sentence of W7 for the client function.

**Files:**
- Modify: `src/lib/gridEdits.js`. `themeSetOf` follows W10: it answers the set for a well-formed `theme` that
  holds one and `null` otherwise. New pure functions beside it, each taking a set (or `null`) and returning
  the next set (or `null` when it is empty, W9: `null` is the interface's value for no set, and `App.jsx`
  writes no `theme` key for it, as on `main`): add lines; remove an entry; set aside and bring back; put on
  and take off the revealer mark; put on and take off the centre mark; set the title. A change keeps every
  entry it does not touch, and the order of keys, as read (draft section 3's `[?]` block). `themeWordsOf`
  reads a missing `entries` as none, since `App.jsx` calls it on every render and a title-only set is a set
  after this task. `themeWordsOf` and `themeSetFromWords` stay until Task D stops calling them
- `documentHasContent` in the same file follows W10 through `themeSetOf` with no change of its own
- Modify: `src/api/client.js`: one function that posts `size` and `theme` to `/api/theme/report`, beside the
  other theme functions
- Modify: `src/__tests__/fixtures/apiMocks.js`: a default handler for that route, answering a report in which
  each entry of the request has `normalized` (its text upper-cased, letters only), `length`, `aside` (as sent,
  else `false`) and the status `aside` or `orphan`, with `lengths`, `orphans` and `centre` to match; a test that
  needs another status overrides it
- Test: `src/lib/__tests__/gridEdits.test.js` (its `themeSetOf` rows change with W10: a title with no entry
  is a set, a faulty mark is none, an empty object is none; its describe 'documentHasContent with a theme
  set' gains the title rows below), `src/api/__tests__/client.test.js`
- Not modified, and must pass: `src/__tests__/App.themeSave.test.jsx`, whose row "a `theme` with no entries
  is no set" still holds for an object with neither entry nor title

**Interfaces:**
- Consumes: `POST /api/theme/report` as it is on `main`.
- Produces: the functions above and the client function. Tasks C and D call them. `App.jsx` is not wired in
  this task.

**Leaves alone:** `src/App.jsx`, `src/components/`, `backend/`, `cli/`.

**Normative cases:**

| Start | Operation | Result |
|---|---|---|
| no set | add `"Tina Fey\n\n  Amy Poehler  \n30 Rock\ntina fey\n   "` | `{"entries": [{"text": "Tina Fey"}, {"text": "Amy Poehler"}, {"text": "30 Rock"}, {"text": "tina fey"}]}` |
| that set | set index 1 aside | index 1 is `{"text": "Amy Poehler", "aside": true}`; the others unchanged |
| index 0 marked centre and revealer | set index 0 aside | index 0 holds `text` and `aside` only |
| index 1 aside | bring index 1 back | index 1 is `{"text": "Amy Poehler"}`, in the same place |
| index 0 marked centre | mark index 2 centre | index 2 holds the mark, index 0 does not |
| index 2 marked centre | mark index 2 centre again | no entry holds the mark, and no `"centre": false` is written |
| a set-aside entry read with `"centre": true` | mark another entry centre | the set-aside entry loses the mark |
| any set | set the title to `"  "` | no `title` key |
| one entry, no title | remove it | `null` |
| one entry and a title | remove the entry | `{"title": ..., "entries": []}` |
| `{"entries": [{"text": "A", "source": "x"}], "note": 1}` | add `"B"` | `note` and `source` are still there |
| an entry read with `"revealer": false` | any change | the key is gone from that entry (W9) |
| a set read with an `entries` key and no `false` mark | add `"X"`, then remove that entry | `JSON.stringify` of the result equals that of the start (W12) |
| `{"title": "T"}` | add `"X"`, then remove that entry | `{"title": "T", "entries": []}` (draft section 3's `[?]` block) |

`themeSetOf`, by value: `{"title": "X"}` and `{"title": "X", "entries": []}` are sets; `{}`,
`{"entries": []}` and `{"title": " "}` are `null`; an entry with `"aside": "yes"` or `"centre": 1` makes the
whole value `null`; `{"entries": [{"text": "TINAFEY"}]}` and `{"title": "X"}` are returned as they are.
`themeWordsOf({"title": "X"})` is `[]`. `documentHasContent` is true for an empty grid whose theme is
`{"title": "X"}`, and false for one whose theme is `{"title": " "}`.

- [ ] **Step 1: Write the failing tests**
- [ ] **Step 2: Run them and confirm they fail for the right reason**

Run: `npx vitest run src/lib/__tests__/gridEdits.test.js src/api/__tests__/client.test.js`
Expected: the new rows fail because the functions do not exist and `themeSetOf` refuses a title with no
entry; the rows that are not new pass.

- [ ] **Step 3: Implement**
- [ ] **Step 4: Run, then prove two rows**

Run the frontend baseline. Expected: return code 0. Then:

| Defect | The row that must fail |
|---|---|
| Marking centre leaves the mark on a set-aside entry | The row on a set-aside entry read with `"centre": true` |
| An unknown key of `theme` is dropped by an operation | The `note` and `source` row |
| An operation rebuilds the entries it does not touch with their keys in another order | The add-then-remove row |
| `themeWordsOf` reads `entries` without a guard | `themeWordsOf({"title": "X"})` |

Then `scripts/check-guards.sh`: return code 0.

- [ ] **Step 5: Commit**

---

### Task C: the panel takes the set from `App` only

**Spec:** W14, first three sentences. No behaviour a user sees changes in this task.

**Files:**
- Modify: `src/components/ThemeWordsPanel.jsx`: `themeWords` and `onThemeLoad` become required; `ownWords`,
  `setOwnWords`, `fromDocument` and their branches go, and the comment that describes the mode with a list of
  its own
- Test: `src/__tests__/components/ThemeWordsPanel.test.jsx`. Every render in it runs the panel on its own
  list today: none passes `themeWords`. Each gets a small host that holds the words in state and passes
  `themeWords` and `onThemeLoad`, so a load in a test still ends with the words in the panel. Its expectations
  do not change
- Not modified, and must pass: `src/__tests__/App.themeSave.test.jsx`, `src/__tests__/App.themeRailClose.test.jsx`,
  `src/__tests__/App.themeApply.test.jsx`, `src/__tests__/App.gate.test.jsx`, `src/__tests__/undoWiring.test.jsx`,
  `src/__tests__/App.cluesWiring.test.jsx`, `src/__tests__/App.cluesNotAnEntry.test.jsx` (the last five
  replace the panel with a stub that records its props)

**Interfaces:**
- Produces: a panel with no list of its own. Task D rebuilds its upper half.

**Leaves alone:** the four guards against a late answer (`wordsKeyRef`, `requestedKeyRef`, the request
counter, the keyed suggestion state) and every effect that uses them; `src/App.jsx`; the upload; `backend/`.
The plan's section "Before the merge: Task 6, written and withdrawn" says why the guards stay: the set can
change under a mounted panel.

No failing test is written first: the task changes no behaviour. Its RED is Step 1, run green on the
unchanged panel, and its proof that the tests do not pass vacuously is Step 3.

- [ ] **Step 1: Change the tests' renders to the host.** Run the panel's test file. Expected: return code 0
  on the unchanged panel, since it accepts a passed set today.
- [ ] **Step 2: Remove the own list.** Run the frontend baseline, then `npx vitest run
  src/__tests__/App.gate.test.jsx src/__tests__/undoWiring.test.jsx src/__tests__/App.cluesWiring.test.jsx
  src/__tests__/App.cluesNotAnEntry.test.jsx`. Expected: return code 0 for each.
- [ ] **Step 3: Prove the tests no longer lean on the own list.** Make the panel ignore `themeWords` (show an
  empty list): the test "shows placement suggestions after upload" must fail. Restore.
- [ ] **Step 4: Commit.** One commit is enough: the task removes code and adds no behaviour.

---

### Task D: the workbench

**Spec:** W1 to W8, W13's first paragraph, W14's last sentence, W15.

**Files:**
- Modify: `src/components/ThemeWordsPanel.jsx` and `src/components/ThemeWordsPanel.scss`: the upper half
  becomes the workbench of W1. The placement block below it keeps its code
- Modify: `src/App.jsx`: the panel is given the set and one function per operation of Task B, each applied
  to `themeSet`; the function that adds lines keeps `loadThemeWords`' check of the document id for a file read
  (W13) and its message. The panel takes that id when the file is chosen, in `handleFileSelect`, and not when
  the read ends as `handleFileContent` does today; it clears the file control after each choice, so the same
  file can be chosen again in a browser (W2)
- Modify: `src/lib/gridEdits.js`: `themeWordsOf` and `themeSetFromWords` go once nothing calls them (Step 4's
  `git grep`), with their rows in `src/lib/__tests__/gridEdits.test.js`
- Not modified: `src/__tests__/fixtures/apiMocks.js`; its upload handler goes in Task E
- Test: `src/__tests__/components/ThemeWordsPanel.test.jsx` (the tests that reach a word list through an
  upload now pass the set to the host; the tests of the upload's own messages are deleted, so no test in the
  file reaches `/theme/upload` or spies on `themeUpload`),
  `src/__tests__/App.themeSave.test.jsx` (its rows on a loaded list follow W13: a file adds),
  `src/__tests__/App.themeRailClose.test.jsx` (it spies on the upload today)
- Not modified, and must pass: `src/__tests__/components/App.test.jsx`, whose test "Save grid still opens
  the name prompt with the panel open" mounts the real panel: the workbench keeps the classes
  `.theme-words-panel` and `.close-btn`
- Documents: none in this task; Task E rewrites the user guide

**Interfaces:**
- Consumes: Task A's status and field; Task B's functions and client function; Task C's panel.
- Produces: the workbench. The function that adds lines is the one the theme assistant's "Add to set" will
  call with one line.

**Leaves alone:** "Apply This Placement", "Apply All Best Placements" and everything under them; the lock on
placed cells; the short-entries warning; the refetch on a grid change; the panel's place and width; `backend/`
and `cli/`; `api.themeUpload` and its route, which Task E removes once nothing calls them.

**Normative cases.** Each is a test at the panel or at `App`, with the report route mocked to answer what
Task A's command would.

| The constructor | What shows, and what is sent |
|---|---|
| pastes the six lines of Task B's first row and presses Add | four rows; the box is empty; one report request, 400 ms after, holding the four texts and the size |
| before the answer | rows with their texts alone; the summary reads `Checking…`; "Find placements" is disabled |
| after the answer | each row's grid form, length and status as W3 words them; the summary as W7 gives it |
| types a title | `theme.title` changes; no report request |
| sets a row aside | it moves under "Set aside" with Bring back and Remove; its marks are gone; a report request |
| marks a second entry centre | the first loses the mark; one report request |
| removes a row | the row is gone at once; a report request for the rest; with no entry left, no request and no summary |
| changes the set while a report is out | the late answer changes nothing on screen |
| gets a refused, failed or timed-out report | one line with the message above the list; texts alone; the button disabled; the next change asks again |
| presses "Find placements" | one placement request holding the placeable list of W8, in order |
| then sets a placeable entry aside | the suggestions go and the button is offered |
| then sets a `too_long` entry aside | the suggestions stay |
| opens a saved document that holds a set, panel open | one report request, then one placement request unasked, with no toast |
| saves under a new id with the panel open | no new placement request |
| gets a refusal from the placement route | its message as a line in the placement block, for the asked and the unasked fetch |
| chooses a file of three lines with one entry in the list | four entries; `Added 3 entries`; choosing the same file again adds three more |
| chooses a file of one line; a file of blank lines only | `Added 1 entry`; nothing added and `No entries in the file` |
| has a box holding only blanks | Add is disabled |
| sets every entry aside | the summary reads `0 in the set` |
| has entries of lengths 7, 10 and 10, one without a partner | the summary reads `3 in the set · 1×7, 2×10 · 1 without a partner` |
| types two entries into a new, empty grid with the panel open | reports, and no placement request until "Find placements" is pressed (ruling D) |
| gets a failed report or placement request with an empty message | `The theme report failed` or `Placement suggestions failed`; no toast for a placement failure (ruling E) |
| chooses a file, then New grid before the read ends | nothing added; today's message that the grid changed |
| chooses a file larger than 1,048,576 bytes | nothing added; `File too large (max 1MB)` |
| has a fill running | every workbench control is disabled, as the apply buttons are |

- [ ] **Step 1: Write the failing tests**
- [ ] **Step 2: Run them and confirm they fail for the right reason**

Run the frontend baseline. Expected: the new tests fail because the panel has no add box, no rows and sends
no report request; the tests of the placement block pass.

- [ ] **Step 3: Implement**
- [ ] **Step 4: Run, then prove four rows**

Run the frontend baseline, `npx vitest run` whole, and `npm run build`. Expected: return code 0 for each.
Then:

| Defect | The row that must fail |
|---|---|
| A late report answer is shown | "changes the set while a report is out" |
| A title change asks for a report | "types a title" |
| The suggestions are kept when the placeable list changes | "then sets a placeable entry aside" |
| A file's lines are added after the document was replaced | "chooses a file, then New grid" |

Then `git grep -n "themeWordsOf\|themeSetFromWords" -- src`: no line. `git grep -n "themeUpload\|theme/upload"
-- src`: only `src/api/client.js` and `src/__tests__/fixtures/apiMocks.js` (the mock at
`src/__tests__/App.themeSave.test.jsx`'s upload is gone with its rows). `scripts/check-guards.sh`: return code
0 (no request outside `src/api/`).

- [ ] **Step 5: Drive it in a browser.** With `python run.py` and `npm run dev`: add entries by typing and by
  file at 15x15, see statuses, set one aside, mark a centre entry and a revealer, set a title, find
  placements, apply one, save, reload, and find the set, its marks, the title and the set-aside entry back.
  Choose the same file twice in a row: its lines are added twice. Report what was seen against each of these,
  with one screenshot of the panel.
- [ ] **Step 6: Commit**

---

### Task E: the upload route goes, and the documents describe the workbench

**Spec:** W13's second paragraph.

**Files:**
- Modify: `backend/api/theme_routes.py`: `upload_theme_words` and `_skipped_line_warning` go. Nothing else
  in the module used only by them stays, and the module docstring no longer names uploads
- Modify: `src/api/client.js` (the upload function), `src/__tests__/fixtures/apiMocks.js` (its handler)
- Test, removed or rewritten: in `backend/tests/unit/test_theme_placer.py`, the test of the upload's cap
  error, the upload helper and the class of tests on skipped lines; in
  `backend/tests/integration/workflows/test_theme_placement_workflow.py`, the workflow starts from a list of
  words instead of an upload (the file is marked `slow`, so the backend baseline deselects it)
- Modify: `scripts/capture_guide_screenshots.py`: it fills the panel through the workbench's file control
  with `scripts/guide_fixtures/theme-words.txt`, and waits for the workbench's controls. The images it takes
  are retaken after this task, by the coordinating session
- Documents: `docs/api/openapi.yaml` (the path `/theme/upload` and its response schema go);
  `docs/api/API_REFERENCE.md` (the example that calls the upload, in "Theme words → placement suggestion →
  locked fill"); `docs/user-guide/how-to/add-theme-words.md`, `docs/user-guide/reference/web-app.md` (the
  Theme tool), `docs/user-guide/reference/file-formats.md` (the theme word file, and what the app writes in
  `theme`), `docs/user-guide/how-to/troubleshoot.md`, then `python scripts/build_user_guide.py`;
  `README.md` (the line on loading theme words); `docs/diataxis/claims.md` (rows H-01 to H-06, R-11, W-10,
  W-11, Z-07, V-03 and V-05, each rewritten for the workbench or removed); `docs/roadmap.md` (Milestone 1's workbench and marks lines, ticked, and "Today the app only
  loads a finished list from a file" removed)
- Not modified, and must pass: `backend/tests/test_openapi_contract.py`, whose
  `test_openapi_documents_no_dead_routes` fails while the path is documented without its route

**Leaves alone:** `validate_theme_words` and `MAX_THEME_WORDS` in `backend/core/theme_placer.py`, and the
routes `/theme/suggest-placements`, `/theme/validate`, `/theme/apply-placement`, `/theme/short-entries` and
`/theme/report`; the dated records under `docs/dev/qa/` and `docs/archive/`, which describe the upload as it
was.

- [ ] **Step 1: Show nothing calls the upload.** `git grep -n "themeUpload\|theme/upload" -- src` returns
  only `src/api/client.js` and the mock. If another caller shows, stop and report.
- [ ] **Step 2: Remove the route with its path and response schema in `docs/api/openapi.yaml`, the client
  function, the mock and their tests; rewrite the workflow test.** The API description changes in this step
  because the backend baseline's contract test fails while it documents a path with no route. Run the backend
  baseline, the frontend baseline and `pytest -m slow
  backend/tests/integration/workflows/test_theme_placement_workflow.py -q`. Expected: return code 0 for each.
- [ ] **Step 3: Rewrite the other documents and the screenshot script.** Run
  `python scripts/build_user_guide.py --check`, `scripts/docs-check.sh` and `scripts/check-guards.sh`.
  Expected: return code 0 for each. Run `git grep -n "Upload Theme Words\|theme/upload\|Choose File\|Loaded Words\|Analyze Placements" -- .
  ':!docs/dev/qa' ':!docs/archive' ':!.archive' ':!docs/superpowers' ':!docs/out-of-scope'`. Expected: no
  line.
- [ ] **Step 4: Commit**

---

## After Task E, for the coordinating session

Not a worker's task. The slice's end gates are in the plan: the owner's look in the browser, and whether the
remaining slices' lines still hold. The design check is dropped from slice 3 on, and the walk at 15x15 and
21x21 is the plan's closing check, after the last slice.

Before the owner's look, the coordinating session retakes `docs/user-guide/images/theme-suggestions.png` and
`theme-applied.png` with `python3 scripts/capture_guide_screenshots.py --only theme-suggestions
theme-applied`, set up as the script's header says (`npm run build`, then `PORT=5077 python3 run.py`).
Playwright is installed for the system `python3` and not in the project's `venv` (checked 2026-12-14); the two
names are the script's own, and one `--only` takes both (`nargs="*"`). It looks at both images and commits them. The draft section's W-letters get the milestone spec's numbers
when it is merged there, and the code's docstrings cite those numbers.
