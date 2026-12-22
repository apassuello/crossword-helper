# Milestone 1, a theme set: Implementation Plan

> **For agentic workers:** slice 1 (Tasks 1 to 3) was run with superpowers:subagent-driven-development,
> task by task. From slice 2 on, read the section "Execution protocol, from slice 2" first: a
> worker session runs one task and is that skill's controller for it. Steps use checkbox (`- [ ]`) syntax.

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

**How this plan is run.** Slice 1 (Tasks 1 to 3 below) was run under the owner's ruling of 2026-12-11 ("accept
both", to the option quoted here): "Agents dispatched from this session, each unit on its own branch, three
agents per unit, at most two units at a time." The three agents of a task are one that writes the failing
tests, one that writes the code, one that reviews. From slice 2 on, the owner's ruling of 2026-12-12 replaces
it: a coordinating session per slice, a worker session per task, one worker writing code at a time. The rules
are in the section "Execution protocol, from slice 2".

## Where the milestone stands

Written by the coordinating session only, at a task boundary. Commit ids in this plan are the work branch's.
The owner rebase-merged slices 1 and 2 as PR #166 on 2026-12-14, which gave each commit a new id on `main`.
The ids below stay as written: a measurement or a re-run names the tree it ran on, and an id after `@` names
a frozen branch on `buildbox`. Each cited commit's id on `main`, matched by its subject:

| Cited here | On `main` | Subject |
|---|---|---|
| `a238ba0` | `aff05a0` | docs(user-guide): the app's Import already refuses a theme that is not an object |
| `92eabe9` | `7587beb` | feat(backend): pass the theme set through grid import and export |
| `c803baa` | `3b8661a` | docs(theme): record slice 1's three unruled rules in the spec; the replace confirm counts theme words |
| `9a6b0e5` | `16df106` | docs(spec): record the owner's ruling on sections 3 and 4 |
| `b11a4e5` | `a8923bc` | docs(plan): Tasks 4 and 5 name their loader, their shared messages and the checkout they test |
| `237eb53` | `72b093f` | test(cli): failing tests for Task 4 |
| `cf2b302` | `cec52a9` | feat(cli): report on a theme set with theme report |
| `f02f3b1` | `51eb8a9` | test(cli): pin the order of lengths, orphans and refusal rows |
| `1dd6330` | `bcb70a8` | test(cli): pin the size and title checks before the entry checks |
| `2add744` | `7a39154` | docs(spec,plan): row 8 refuses a null title; what Task 4's worker learned, for Task 5 |
| `5179e78` | `b18fbff` | docs: distill the 2026-10-29 to 2026-12-13 handoff decisions |
| `0bc1fc6` | `c4e227c` | test(backend): failing tests for Task 5, the theme report route |
| `f9d878a` | `9c119ca` | feat(backend): pass the theme report through an adapter method and a route |
| `d6e2299` | `5dacf32` | docs(plan): Task 5 taken in; its Step 5 corrected to RED and GREEN commits; its held Minor |
| `deab138` | `af0e63b` | docs(api,plan): /theme/report's 400 no longer files a non-object theme under INVALID_GRID; slice 2's design check |
| `948e766` | `2c591ff` | docs(plan): Task 6, the Theme panel shows the document's set and remounts with the document |

The owner rebase-merged slice 4 as PR #176 on 2026-12-16. Its cited commits, matched the same way:

| Cited here | On `main` | Subject |
|---|---|---|
| `bd334e2` | `8311316` | docs(plan): Task 7 cites the slice-2 decisions that Decision 29 changes or keeps |
| `7682ebd` | `b8ed9da` | test(cli): failing tests for Task 7, the theme report learns aside |
| `18a1cfb` | `d577267` | feat(cli): the theme report learns aside, a set-aside entry |
| `86cb9ec` | `9b22ace` | docs(plan): Task 7 taken in; its ledger cells, !23, and two sentences its worker found false |
| `9cde64b` | `17a2840` | test(theme): failing tests for Task 8, the theme set operations and the report's client function |
| `ccece33` | `8fba914` | feat(theme): the theme set operations and the report's client function |
| `e247e5f` | `0fc8b62` | docs(plan): Task 9 defers one test's placement reply past the host's commit; the race it shows goes with Task 10's upload removal |
| `5eeffbb` | `0143ff6` | test(theme): the panel's tests hold the set in a host, for Task 9 |
| `e86b570` | `02d48be` | refactor(theme): the panel takes the set from App only |
| `81dd46c` | `3e7bcf0` | docs(spec,plan): the owner's rulings G to J on the workbench; Task 10 takes the upload's client code and drops two repeated runs |
| `312d1ee` | `4724c80` | test(theme): failing tests for Task 10, the workbench |
| `e3de8d0` | `73390eb` | test(app): the save prompt test finds the prompt by its label, for Task 10 |
| `f6cc72a` | `f9974f6` | feat(theme): the workbench, the theme set edited in the panel and reported as it changes |
| `4a4c179` | `fd835cc` | fix(theme): a pressed Revealer or Centre button stays readable under the mouse |
| `9efddd8` | `2769364` | docs(plan,spec): Task 10 taken in; a placement answer during an awaited report is dropped, as a default; two leftovers go to Task 11 |
| `d25ff55` | `0f22da5` | test(theme): the placement workflow starts from a list of words, and the upload's tests go |
| `bd829f9` | `dce3792` | refactor(theme): the upload route goes, with its API description |
| `0ee04ec` | `d4b4ed4` | docs(theme): the guide, the README, the claims and the roadmap describe the workbench |
| `fbd0644` | `db39ae8` | docs(theme): the placement button gives way to the suggestions, and claims rows say what was run |
| `efdeac5` | `185ee9b` | docs(theme): the title is the puzzle's, an entry is corrected by removing and adding it, the set is written as read until changed |
| `14053a7` | `ef28ae9` | docs(roadmap): the status paragraph no longer says nothing is started |
| `f9fccf1` | `93206cb` | docs(theme): suggestions without a click, the grid form of letters with no plain form, the Add button, and what a re-added entry lacks |
| `2a4f1a5` | `01a8b3c` | test(theme): a word near the grid's length is valid and warned about |
| `9511b25` | `38f832f` | docs(plan,guide): Task 11 taken in, slice 4's tasks are done; the theme pictures retaken; the roadmap's venue profile line ticked |
| `9b89da4` | `d502b0c` | docs(spec): the set is held still while Apply All runs, and a refused list gives its reason (0.4.4) |
| `93c63f4` | `3a61ea6` | test(theme): Apply All holds the set still, a refused list gives its reason, no-ops return the set |
| `fab9afb` | `cf2aa9d` | fix(theme): Apply All holds the set still, and a refused list gives its reason |
| `8dfc9a7` | `2900075` | docs(theme): the refused list's reason, the set held during Apply All, claims cite names instead of moved lines |
| `a00dc3f` | `805c0f7` | fix(theme): readable heading and disabled Find placements; the owner's rulings K to M (spec 0.4.5) |

| Slice | Spec section | Tasks | Built | Review on `buildbox` | Seen by the owner | Rulings open |
|---|---|---|---|---|---|---|
| 1. The theme set in the document | Section 3, three choices ruled 2026-12-11 | Tasks 1 to 3, below | `a238ba0`, `92eabe9`, `c803baa` | !17, !18, !19, and !20 for the commits after Task 3: all four runs incomplete, see below | 2026-12-12, after the walk of Task 3's Step 4: "all worked perfectly" | None: the three rules of spec section 3 were ruled on 2026-12-12 ("go with defaults") |
| 2. Workbench, CLI | Section 4, written and reviewed once on 2026-12-12; the findings were applied and not reviewed again | Tasks 4 and 5, under "Slice 2: the theme report in the CLI"; not reviewed | Task 4: `237eb53` (RED), `cf2b302` (GREEN), `f02f3b1` and `1dd6330` (tests, after two full reviews); Steps 2 and 4's commands, the example and the three document gates re-run by the coordinating session at `1dd6330`, each return code 0; Step 4's three mutation proofs are the worker's, not re-run. Task 5: `0bc1fc6` (RED), `f9d878a` (GREEN), REVIEW accepted with no fix wave and one Minor held (below); rebased from `2add744` onto `5179e78` without conflict, the content diff unchanged; Steps 2 and 4's commands, the adapter-at-import files, `docs-check.sh` and `check-guards.sh` re-run alone by the coordinating session at `f9d878a`, each return code 0, both checkout paths inside the worktree; Step 4's three mutation proofs are the worker's, not re-run | Task 4: !21 (`m1/s2-t4` into `m1/s2-base` @ `b11a4e5`): run incomplete, no findings; unread `cli/src/cli.py`, `cli/src/core/grid_file.py`, `cli/README.md` and the generated `file-formats.html`. Task 5: !22 (`m1/s2-t5` into `m1/s2-t5-base` @ `5179e78`), opened by the owner in the browser because `glab` was refused a connection to `buildbox` on port 80 while `curl` answered; pipeline #55 success, run incomplete, one finding (the held Minor, already fixed in `deab138`); unread `backend/api/theme_routes.py` and `docs/api/openapi.yaml` | 2026-12-13: no interface in this slice, so the owner ran `theme report` on the grid saved in slice 1's walk and pasted its report | None: section 4's choices were ruled on 2026-12-12 ("go with defaults") |
| 3. Profile | Section 5, Decisions 15 to 18 (`77595e3`, 0.3.0); the two books as `SOURCES.md` rows (0.3.1); Decision 17 amended by the owner's option A (0.3.2); Decisions 16 and 18's warning-only rules ruled, no change (0.3.3) | No task sections: built from section 5 by RED, GREEN and REVIEW agents, on the owner's "Just don't overdo it" (2026-12-14), with no worker session and no separate review of the section (Claude's reading of those words) | Ids on `main`, PR #168 rebase-merged 2026-12-14: `2c9751d` (RED), `722e76c` (GREEN), `3468c02` (review fixes), `78a3db7` and `a6b726e` (tutorial, skill, claims); after the Opus review, `0134d9d` (tests), `6214daa` (docs), `93857cb` (nits); option A, `d6cd206` and `ed86632` (spec), `c685e4a` (RED), `e2257b0` (GREEN), `2a6f699` (review fixes). At the branch head `f0651ba` (`2a6f699` here), each run alone by the coordinating session: `pytest` 3514 passed, `npx vitest run` 1441 passed, `npm run build`, `check-guards.sh --full-tree` and `docs-check.sh`, each return code 0; CI on #168 green, the slow job included | None: left out on "Just don't overdo it". Reviews instead: one Sonnet reviewer at `722e76c` with 14 mutation proofs; Opus, at the owner's word ("Use opus at high for the reviewer(s)"), on the whole branch, on its fix diff, and on option A with the nits: no blocker in any, each finding fixed or listed in #168 | 2026-12-14, the owner in the browser (dev server from the `m1-s3-prep` worktree, code as `main` `2a6f699`), on steps the slices-4/5 session gave him: import a 15x15 at 40 black squares, which shows "40 black squares: the usual maximum for 15x15 is 38."; remove two pairs, and the line goes; optionally import `example_15x15.json` (36), which shows none. Which steps he ran, he did not say. His words: "Everything went just as expected otherwise", the "otherwise" being his remark that the import panel's "upload file" does nothing and "choose json file" works, a mode toggle older than slice 3, not filed. Before that, Claude's look in the browser, at `3468c02` or later: a 15x15 at 40 black squares shows the one line; a 21x21 at 116 words and an 11x11 at 20 black squares show none | None. The numbers: "sure" (2026-12-14). Option A ("About the decision : A", 2026-12-14): a size with no set never meets the standards; its banner `VALID - no errors` is Claude's default. Limits only warn, and the backend's 16% warning and three suggestions go: "7. A" (2026-12-14). "No 3 letters is ok to keep, symmetry you can drop" read as: the three-letter guideline in, symmetry untouched (Claude's reading, not ruled) |
| 4. Workbench, interface | Section 6, Decisions 19 to 33 (0.4.0), from draft 0.6; the owner's rulings A to M (0.4.5) | Tasks 7 to 11, under "Slice 4: the theme workbench on screen", moved from the task drafts (reviewed once on 2026-12-14) after the owner's look at slice 3; not reviewed since the move. Task 7's Step 2 and its test file line corrected after its worker's report; Task 8's Step 2 and Step 4 heading likewise; Task 9's Files, Step 1 and Step 3 after its worker stopped before RED on a race in the upload path (its option A, the coordinating session's default, not ruled); Task 10's rows and Step 2 after its worker stopped before RED on four open points, answered as spec 0.4.1 defaults; the owner ruled all but the first on 2026-12-16 (section 6.6, G to J). Task 10 also takes the client's and the mock's upload code from Task 11, and its Step 4 drops two repeated runs; its `App.test.jsx` line corrected after its worker's report. Task 11 takes two small leftovers of Task 10's; its file list completed after its worker's report | Task 7: `7682ebd` (RED), `18a1cfb` (GREEN); REVIEW accepted with no fix wave, its three named mutation proofs killed (described in words, not as diffs). The coordinating session re-ran alone at the task tip: the CLI and backend baselines, the slow workflow test, `build_user_guide.py --check`, `docs-check.sh` and `check-guards.sh`, each return code 0; and reproduced one named mutation, "a set-aside entry is counted for pairs", which fails its target test at its comparison. Two Minors held for the slice end: ragged wrapping in `CLI_SPEC.md` and `file-formats.md`, and a wordy `seen.add` comment in `_statuses`. Task 8: `9cde64b` (RED), `ccece33` (GREEN); REVIEW accepted with no fix wave, its four named mutation proofs killed, each at its target row. The coordinating session re-ran at the task tip the task's two test files, the frontend baseline and `check-guards.sh`, each return code 0, while Task 9's worker ran beside it (owner, 2026-12-14); and reproduced one named mutation, "an unknown key of `theme` is dropped by an operation", which fails its target row (the `note` and `source` row) at its own line. Held for the slice end, from its REVIEW: exact duplicate lines are kept by no row; the mock's `size`, `title` and `revealer` are unasserted; three no-op choices of GREEN's are untested; `addThemeLines` cites Decision 27 for the contract's split-and-trim; `App.jsx` still cites Decision 7, for Task 10. Written into Task 10's section on 2026-12-14: the words guard, the duplicate line, the Decision 7 comments, Task 8's names. Held for Task 10: a placement reply that lands before the host commits an uploaded set is dropped and not asked again; Task 10 removes the upload path, its one route. Task 9: `5eeffbb` (RED, its Step 1: the host and the one deferred reply), `e86b570` (GREEN); REVIEW accepted with no fix wave, both Step 3 proofs failing at their target lines. The coordinating session re-ran alone at the task tip the panel's test file, the frontend baseline and Step 2's four `App` files, each return code 0; and reproduced Step 3's second proof, the grid-change refetch not run, which fails the deferred test at its call-count `expect`. Held for Task 10, from its REVIEW: no test fails when the panel's guard on the words (`requestKey !== wordsKeyRef.current`) is removed, on `e247e5f` as on the tip; it is the guard behind the held race. The reset of the suggestion state in the set-from-outside effect survives deletion, near-equivalent since suggestions are shown by key. Task 10: `312d1ee` (RED), `e3de8d0` (one query of `App.test.jsx`), `f6cc72a` (GREEN), `4a4c179` (a pressed mark unreadable under the mouse, found in the worker's browser drive); REVIEW accepted, its six named proofs killed. The coordinating session re-ran alone at the task tip the whole frontend suite and the build, each return code 0, and the final grep, no line; and reproduced one named proof, the guard against a placement answer for another list removed, which fails its target row at its toast assertion. The words guard Task 9 left unpinned is pinned by that row, and the held upload race went with the upload. Held for the owner's look: "Find placements" when disabled is white on a faded gradient, about 2:1 by the worker's computation. Held for the slice end: no row covers a document opened with entries, then emptied and refilled within the first 400 ms. Task 11: `d25ff55` (the upload's tests go), `bd829f9` (the route, its API description, Task 10's two leftovers), `0ee04ec`, `fbd0644`, `efdeac5`, `14053a7`, `f9fccf1` (documents), `2a4f1a5` (a test for the long-word warning, whose only test went with the upload's); REVIEW accepted. The coordinating session re-ran alone at the task tip the backend baseline, the slow workflow test, the whole frontend suite, the guide check and the guards, each return code 0, and Step 3's grep, no line; reproduced the proof of the new warning test; and retook the two pictures. The roadmap's venue profile line is ticked: the validator and the grid route both read `cli/src/core/profile.py` since slice 3. Held for the owner: more than 50 entries sent to placement show only `Invalid theme words`, with the reason left in the answer. Held for the slice end: `openapi.yaml` gives the wrong error text for that refusal; the placement workflow test checks letters only for a word placed across; three rows of `claims.md` (H-09, V-06, W-19) cite moved lines. Branch review, 2026-12-16: `/code-review` at xhigh on `origin/main...9511b25`, no important finding, eight smaller ones, each checked against the code. Two needed code: the set could be changed while Apply All ran, and a refused list gave no reason. Fixed by `9b89da4` (spec 0.4.4), `93c63f4` (RED, with rows for two held gaps: the late placement answer, and GREEN's no-ops in `gridEdits.js`), `fab9afb` (GREEN), `8dfc9a7` (documents, with the `openapi.yaml` text, the three claims rows and the `addThemeLines` citation held above); REVIEW accepted, thirteen of fourteen mutations killed, the survivor (the set left disabled after a dropped reply) closed by a check in `a00dc3f`, which also makes the panel's heading and the disabled "Find placements" readable. Both fixes and the two styles driven in Chrome by the coordinating session. Not taken: a limit on the entries of a file (spec section 6.5 leaves it out), and a toast that names the old button and cannot be reached. Left as they are: the workflow test's letters for a word placed down; the report mock's three unasserted fields; the document emptied and refilled within 400 ms | Task 7: !23 (`m1/s4-t7` into `m1/s4-t7-base` @ `bd334e2`), run incomplete, 0 confirmed, three files unread: `docs/user-guide/site/reference/file-formats.html`, `backend/tests/integration/test_theme_report_e2e.py`, `cli/tests/unit/test_theme_report.py`, so it says nothing of the tests. Task 8: !24 (`m1/s4-t8` into `m1/s4-t8-base` @ `86cb9ec`), run incomplete, 0 confirmed, four files unread: `src/api/client.js`, `src/__tests__/fixtures/apiMocks.js`, `src/api/__tests__/client.test.js`, `src/lib/__tests__/gridEdits.test.js`, so it read only `gridEdits.js`. Task 9: !25 (`m1/s4-t9` into `m1/s4-t9-base` @ `e247e5f`), run complete, 1 confirmed: the placement reply lost while an upload was out, the race held for Task 10, which removed it with the upload. Tasks 10 and 11 have no merge request of their own. The whole slice: !30, on the head of PR #176 (`9bc9119`), run incomplete, 29 files unread, 2 confirmed, both true and fixed after the merge: the default report mock gave a centre entry the status `orphan`, and two guide sentences left out that a repeat of a set-aside entry is not a repeat | 2026-12-16, from three screenshots of the running panel, not at the keyboard: "it's all good." | Sections 6.2 to 6.4 are Claude's defaults, not ruled, apart from section 6.6's A to M |
| 5. Theme helpers | [The theme assistant's spec](../specs/2026-12-13-theme-assistant-design.md) at 0.1.13, which takes this slice's place except for the theme's size (its section 7) | Stage 1, `theme find`: Tasks 1 and 2 of [its own plan](2026-12-14-theme-assistant-stage-1-tasks.md), numbered there, reviewed once on 2026-12-14. Stage 2: its [two opening tasks](2026-12-14-theme-assistant-stage-2-opening-tasks.md), and [one page of plan](2026-12-17-theme-assistant-chat-plan.md) for the chat's first version, accepted 2026-12-17 | Stage 1, Task 1: `2d98c73` (RED), `925c16b` (GREEN), then one fix wave, `4bfb492` and `1e3ab37` (tests) and `e9f28d9` (a byte-order mark, a lone carriage return); the second REVIEW accepted, Minor findings only. The coordinating session re-ran alone at `e9f28d9` the task's three test files, the example, `docs-check.sh` and `check-guards.sh`, each return code 0, and reproduced the third named proof, which fails `ice-nice-cream` alone. Held: no row says that nothing else ends a line; two survivors on numbers padded with zeros past 30 or 4,000 digits; a ragged paragraph in `CLI_SPEC.md`. The notes Expand and Repair: `0ae653c`, each claim read against its source by a second reader. These ids are the commits on `main`; the checks named above ran before they were rebased onto it, and Task 1's test files again after the rebase, return code 0. Task 2: `556c562` (RED), `845dcb9` (GREEN); one session wrote both, and one independent review of the two found nothing Important. Held, both Minor: a word with a null character or a lone surrogate is answered 500, not `INVALID_WORD`; list names that differ only in case are searched twice on a disk that ignores case, as the fill routes do. Not run: the slow tests. Task 4, one billed turn and its record: `a849c41`, with documents in `9cd805e`, `9375b05` and `a0e9881`; what it cost and showed is under Task 4 in the opening tasks | Task 1: none opened. Task 2: !34, no findings; it saw `backend/core/cli_adapter.py` and `docs/api/openapi.yaml` only as changes. The reply's fields in `openapi.yaml` were then compared with a real reply: the same. Task 4: !36, nothing confirmed; one of its two unverified points was right and is fixed in `a0e9881` | | Eleven defaults of Claude's in section 3's `[?]` block of the assistant's spec, not ruled. The theme's size against the limits: no section specifies it and no task builds it; how far the check goes and its number are the owner's |
| The milestone-1 walk | Not a slice of the spec: this plan's closing check | Not written | | | | |

The slice numbers and names are the spec's (its table in section 2).

**Slice 1's review on `buildbox`, 2026-12-12.** Each run ended "incomplete". Each finding was checked against
the source before anything was changed.

| Merge request | Files unread by the reviewer | Findings | What was done |
|---|---|---|---|
| !17, Task 1 | 6 of 12, among them `cli/src/core/clues.py` and `cli/src/fill/autofill.py` | 1: the project instructions said a new field is carried by adding it to `CARRIED_KEYS`, but `import-grid` and `export` name each field | True. The instructions' sentence is corrected |
| !18, Task 2 | 1 of 8, `backend/core/cli_adapter.py` | None | |
| !19, Task 3 | 11 of 24, among them `src/lib/gridEdits.js`, `src/hooks/useSaveMachine.js` and `src/components/bench/GridPanel.jsx` | 2: the Export row of `docs/user-guide/reference/web-app.md` still said the JSON export carries only clues; the `importGrid` pass-through test in `src/api/__tests__/client.test.js` passes with or without this slice | Both true. The row is corrected. The test is left: it pins that the client returns the reply untouched, which this slice relies on and did not add. Mutation run 2026-12-12: with `theme` dropped from `importGrid`'s return, the test fails at its `toHaveProperty('theme')` assertion |
| !20, the five commits after Task 3 (the protocol, the ledger, the two fixes above); base `m1/s1-t3`, head `m1/s1-followup` | 2 of 4, `.claude/CLAUDE.md` and `docs/user-guide/reference/web-app.md` | None | |

The files the reviewer did not read have had this slice's own review agents only; the two of !20 have had none.

**Task 5's held Minor, 2026-12-13.** REVIEW's one Minor, confirmed by the coordinating session: the `400`
description of `/theme/report` in `docs/api/openapi.yaml` names "a `theme` that is not an object" among the
`INVALID_GRID` refusals, while the CLI answers it `INVALID_THEME` (Decision 13, row 7) and
`test_null_theme_is_a_400_invalid_theme` pins that. Held for the slice-end design check, under the protocol, and
fixed there: the phrase is deleted.

**Slice 2's design check, 2026-12-13.** One fresh reviewer read `b11a4e5..f9d878a` (the plan excluded) against
spec sections 1 and 4 at `d6e2299`, ran the slice's tests and drove the CLI by hand. No Critical or Important
divergence. It matched each row of Decisions 8 to 14 to a line of code; for row 7 it did not read the message,
and the coordinating session did: `check_theme` raises Decision 3's message word for word. Two Minor findings,
each run by the coordinating session on `theme report`, on `import-grid` and through `POST /api/theme/report`
with the Flask test client:

| Input | `theme report` and `import-grid` | `POST /api/theme/report` |
|---|---|---|
| `size` an integer of 5000 digits | a traceback, return code 1, no JSON; row 3 wants `Invalid JSON: <reason>` | 400, `INVALID_JSON`, from the body check |
| a `theme` of arrays nested 100,000 deep | `theme report`: a traceback, return code 1 (`import-grid` not run) | 400, `INVALID_JSON`, from the body check |
| `{"size": NaN}` (Python reads `NaN`; JSON has no such value) | row 6's `Invalid grid size: nan. Must be between 3 and 25.`, where row 3 would say `Invalid JSON` | 400, `INVALID_GRID`, the same message |

Accepted by the owner on 2026-12-13 ("a, keep track of that bug somewhere. Filing an issue is also good on
top of that"), over fixing both commands now: `theme report` answers as `import-grid` does, whose messages rows
2 to 6 follow, and the route answers every case with a 400. Tracked as issue #165.

The gate found nothing to fix in slice 2's code, and is dropped from slice 3 on: the owner's "a" on
2026-12-13, over keeping it one more slice. Its row stays in "Gates" above as the record of what it was.

**Do the remaining slices' lines hold, 2026-12-13.** Yes, and in the same order: slice 2 touched nothing in
`src/`, and the lines for slices 3 to 5 name no file. Three things for what follows. The sibling sweeps of
slice 3 onward run after slices 1 and 2 are on `main`, which gained `cli/src/cli.py`, `docs/api/openapi.yaml`,
`docs/api/API_REFERENCE.md` and backend test changes on 2026-12-13; the merge trial covers each of these files.
Slice 4's spec section takes three inputs from slices 1 and 2: the backend's list load cleans theme words under another
rule (section 4's note); a title-only `theme` gets a report from the CLI while the interface does not take
it as a set; and, from the withdrawn Task 6 below, the Theme panel takes the set only from App,
its standalone mode goes, and its stale-answer guards stay. Slice 3's next step is its values and their
sources, shown to the owner before any task.

**Slice 2 before its tasks, 2026-12-12.** The sibling sweep covered the commands `normalize` and `import-grid`
and where theme words are cleaned today. It did not cover `clues check`, the command the theme report is
modelled on (spec section 4, Decisions 8, 13 and 14); a second sweep the same day covered it, the lists a new
command or route joins, and the `/theme/*` routes, before Tasks 4 and 5 were written. The sweep's one finding for the spec is in section 4's note: the list load cleans theme words in the
backend under another rule.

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
  a CLI command, an adapter method and a route. It reads the `theme` field this slice adds and writes
  nothing (spec section 4; ruled by the owner on 2026-12-12, replacing "It reads nothing this slice adds").
- **Profile.** Built and merged as #168 on 2026-12-14 and seen by the owner in the browser the same day;
  its row is in the ledger above.
- **Workbench, interface.** Type, paste or load candidates; prune; mark revealer, title and centre entry;
  hand the set to placement.
- **The milestone-1 walk,** at 15x15 and at 21x21: start a grid, see that size's limit in the grid check,
  build a set, save, reload, hand it to placement, export, then run the CLI's `fill` on a filled copy of the
  export with no output file and find the theme set still in it.
- **Theme helpers,** after the owner has used the workbench.

**Stop here for tasks and code.** The next slice's spec section may be drafted and reviewed now; its tasks are
written, and its code is built, when the owner has seen this slice work in the browser. Owner ruling,
2026-12-12, to the option "The next slice's spec section may be drafted and reviewed; its tasks and code still
wait for you (changes the plan's "Stop here")". It beat "Nothing moves, as the plan says now", which was this
paragraph until then: "When the owner has seen this slice work in the browser, the next slice's spec section
and tasks are written."

**Slice 5's code, owner ruling, 2026-12-17.** Asked whether slice 5's code can start before he has used the
workbench himself, having seen slice 4 in three screenshots: "1A". The option: `theme find` starts once the fix
to Resume (pull request #178) is merged, since it touches no screen, and he tries the workbench before the assistant's screen is built. It beat "1B", he tries it
first. His use of the workbench is therefore still a gate, for the assistant's view.

---

## Execution protocol, from slice 2

**Replaced in part on 2026-12-17, from slice 5's Task 2 on.** The owner accepted a lighter way of working in the
coordinating session of the repository's lanes ("accept all", 11:02), put to him as: "One session writes the tests
and the code, with one independent review at the end". Tests still come first, and one session writes code at a
time. With it: one page of plan per milestone, and questions to him only about what he would see on screen, all in
one go. The rest of this section stands where it does not contradict that.

Owner ruling, 2026-12-12: "accept all", to three choices and the defaults listed with them. The options as he
saw them, the chosen one first:

1. What a worker is. Chosen: "A session per task that runs its own three agents; replaces "accept both"; cost
   per task unmeasured." It beat "As slice 1: three agents per task from the coordinator, which hands off
   about every slice" and "A session per slice: fewer sessions, but it inherits slice 1's load."
2. How much runs at once. Chosen: "One code-writing worker, with spec drafting, sweeps and reviews beside it."
   It beat "Two code-writing workers on separate slices in separate worktrees: faster on paper, but shared
   files need one owner and cited test runs must queue." This also replaces "at most two units at a time".
3. Whether anything moves before the owner's browser look: recorded under "After this slice".

Defaults accepted with them: one merge request per task; Claude pushes to `buildbox`, the owner pushes to
GitHub; the ledger at the top of this plan; the three fixes and the gates below; slice 2 as a smoke test;
sessions on Opus 5.5 at high, their agents on Sonnet at high, extraction on Haiku.

### Who does what

- **The coordinating session,** one per slice, in the main checkout on the slice's branch. It writes each task
  section of this plan, hands a task to a worker, reads the worker's report, re-runs the task's done-when
  commands itself, takes the task branch in by fast-forward, opens the merge request, writes the ledger, and
  puts design choices to the owner. It writes no code and no agent briefs. The slice's branch does not move
  while a worker is out.
- **A worker session,** one per task, in its own worktree on a task branch cut from the slice's tip. It reads
  its task section and the spec decisions the section cites. It writes the three briefs together (until
  2026-12-22 the advisor read them once before the failing tests were written, owner, 2026-10-24; since then no
  advisor reads a task's briefs: one review agent reviews a plan or spec before building and a branch before its
  pull request, small jobs none, and the advisor is for plan time, a large spend or being stuck), and runs the three agents
  as the "Execution protocol" of `docs/superpowers/plans/2026-10-31-clue-authoring.md` sets out, items 1 to 5;
  the worker is that section's controller. It runs the task's tests alone.
- **A worker does not choose.** Where its task section, the spec and the code disagree, or the spec leaves
  open something the user would see, it stops and reports the options. The coordinating session takes a
  default, writes it into the spec's `[?]` block at once, and shows it to the owner at the next task boundary.
  Work continues on the default.
- **A worker's report** carries: its commits; where each gate's output is; every choice it needed made; every
  sentence of the spec or of this plan it found false.
- **Starting and watching a worker.** Started from inside its worktree with
  `claude --bg --model opus --effort high -n <name> "<prompt>"`; `claude logs <id>` prints raw terminal output,
  so its reply is what follows the prompt's last sentence (Task 4's worker, 2026-12-12). Watch it by listing the
  task branch's new commits (`git log <last seen>..<task branch>`), not by comparing the branch tip: a tip check
  missed Task 4's GREEN commit between two polls. A worker launched with `!` from a session runs as that
  session's background task, and stays alive, idle, after it has reported (2026-12-13).

### What a task section holds

A worker starts with no other context, and its worktree holds tracked files only: no `.handoff/`, no
`data/research/`. So a task section names, in itself or by a path to a tracked file:

- the spec decisions it implements, and every other decision whose rows its tests exercise: the worker reads
  only what is cited. When task sections are moved or renumbered, each Spec line is checked against the rows
  its tests use; a count of single cites misses ranges such as "Decisions 19 to 26" (slice 4's Task 8 tested
  Decisions 22 and 23 without citing them, 2026-12-14);
- its files, taken from the sibling sweep below and not from reading;
- each done-when as a command or a browser observation with its expected result, measured before it is
  written here;
- what the task leaves alone.

### The three fixes from slice 1

Each answers one way slice 1 went wrong (one slice, counted by the coordinating session from
`git log e0469d2..c803baa`).

- **Sibling sweep.** Before a slice's tasks are written, one extraction agent lists every place that reads or
  writes the nearest field or command that already exists. The tasks' file lists come from that list. Slice
  1's lists missed five places that already handled `clues`.
- **Choices reach the owner when they are made.** See "A worker does not choose". Slice 1's three unruled
  rules reached him at the end.
- **A done-when is measured.** Slice 1 carried "beside the grid panel" into a criterion until a browser probe
  showed the panel covers it.

### Gates

Each names the decision it can change. One agent per gate.

| When | Gate | By | Decides |
|---|---|---|---|
| Before a slice's tasks | Sibling sweep | one extraction agent | the tasks' file lists |
| Before a slice's tasks | Review of its spec section, one cycle | one reviewer | whether tasks are written from it |
| Each task, before the tests | None since 2026-12-22 (the advisor read the three briefs until then) | – | – |
| Each task | Failing tests, code, review | the worker's three agents | accept, or a fix wave |
| Each task | Done-when commands re-run | the coordinating session | whether the report is accepted |
| Each task | Merge request on `buildbox` | its reviewer | fix-wave items, each checked against the source first |
| Slice end | Design check: the slice's diff against its spec section and the decision records | one fresh reviewer | fix the code, put a spec change to the owner, or accept |
| Slice end | Do the remaining slices' lines in this plan still hold | the coordinating session and the advisor | the next slice's size and order |
| Slice end | The owner's look in the browser | the owner | the next slice's tasks and code |
| Milestone end | Whole-branch review; the roadmap read against what was built | one reviewer | what the next milestone is |

The slice-end design check answers no failure of slice 1. It is there on the owner's words, "without drifting
from the design", and is dropped if it finds nothing in slice 2.

### Merge requests on `buildbox`

- One per task. The base is a branch frozen at the task's parent commit, the head a branch at the task's tip;
  neither moves afterwards. Slice 1's are `m1/s1-base`, `m1/s1-t1`, `m1/s1-t2`, `m1/s1-t3`.
- Opening one starts the reviewer: the project's CI configuration is `ci/reviewer.yml` in the `reviewer`
  project, so a branch needs no CI file.
- The reviewer is a second reader, not a gate. Its notes say "Experimental output; check each finding before
  acting on it". A run that ends "incomplete" is recorded as incomplete with its unread files, never as a pass.
- The pre-push guard passes only the checked-out commit: a branch is pushed from a checkout of its commit, one
  branch per command, with no agent running.

### Slice 2 is a smoke test

One slice against a different slice, with several things changed at once: it shows whether this way of
working holds, not whether it is better. Counted at the end of slice 2, beside slice 1's:

| Count | Slice 1 |
|---|---|
| Plan amendments after the tasks were written | `git log --format=%s e0469d2..c803baa \| grep -c '^docs(plan)'` |
| Places found after planning | five during the slice, named in the sibling-sweep fix above; a sixth by the `buildbox` reviewer afterwards (the Export row of `web-app.md`) |
| Design choices that reached the owner late | the three `[?]` rules of spec section 3 |
| Coordinating session's context at slice end | 46 percent, read once on 2026-12-12 |
| Tokens per task, worker session and its agents | not recorded |

Not tried when this was written: starting a worker session from the coordinating session, and what a fresh
worktree needs before the interface tests run. Slice 2's first task is the probe.

---

## Slice 2: the theme report in the CLI

Spec section 4, ruled by the owner on 2026-12-12. Two tasks, in this order, one worker at a time. A worker
reads "Execution protocol, from slice 2" above, then its task, then the decisions the task names.

- **Branches.** A task branch is cut from the tip of `feat/m1-theme-set-document`: `m1/s2-t4`, then `m1/s2-t5`
  from the tip after Task 4 is taken in. The first merge request's base is `m1/s2-base`, frozen at Task 4's
  parent commit.
- **Task 4 is also the probe** the protocol asks for: its worker's report says how the session was started
  and what the fresh worktree needed before `pytest` ran.
- **Which checkout was tested.** A worktree is where a pass against the wrong checkout would hide. Task 4's
  report prints the resolved path of the CLI module its tests imported
  (`python -c "import cli.src.cli as m, os; print(os.path.realpath(m.__file__))"`, run where the tests ran;
  `cli` has no `__init__.py`, so `cli.__file__` is `None`, as Task 4's worker found); Task 5's
  prints the adapter's `cli_path` as well. Both must lie inside the worker's worktree.
- **File lists** come from two sweeps of 2026-12-12: `normalize` and `import-grid`; then `clues check`, the
  lists a new command or route joins, and the `/theme/*` routes. Slice 2 touches nothing in `src/`.
- **Docstrings** cite a decision as "Decision N (milestone-1 spec, section 4)", or with its row:
  "Decision 13, row 6 (milestone-1 spec, section 4)". Task 4 left one as "(Decision 13, row 4, milestone-1
  spec, section 4)"; `git grep -E 'Decision [0-9]+'` finds both forms.
- **What Task 4's worker learned**, for the next worker:
  - Mutation runs need `PYTHONDONTWRITEBYTECODE=1` and a fresh `PYTHONPYCACHEPREFIX`: two mutants that change
    a file by the same size within one second can reuse a stale `.pyc`, so one reports the other's result.
  - `scripts/docs-check.sh` reports a new module a document cites as a dead path until the module is staged:
    it enumerates tracked files.
  - The `review` agent type has no Edit tool, so a review that runs mutations is dispatched as
    `general-purpose`.
  - The fresh worktree needed nothing before `pytest`; the tests imported the worktree's code.
- **Names after Task 4.** Task 4 made `_check_theme` public as `check_theme` and took `check_document_object`
  and `check_size` out of `read_grid_document`, all in `cli/src/core/grid_file.py`; later tasks use these.

### Task 4: The CLI's `theme report`

**Spec:** section 4, Decisions 8 to 13, and "Value classes".

**Files:**
- Create: `cli/src/core/theme_report.py`, the checks of Decision 13's rows 5 to 11 and the report of Decisions 10 to 12, with no Click in it, as `cli/src/core/clues.py` and `cli/src/core/grid_file.py` are built <!-- docs-check: allow (this task creates it) -->
- Modify: `cli/src/cli.py`: a `theme` group after the `clues` group, and its `report` command. Its argument
  and option are declared as `clues_check`'s are (`click.Path(exists=True)`; `--json-output` accepted and
  unused). It does not load the file as `clues_check` does: `_load_grid_or_exit` builds a `Grid`, which a file
  holding only `size` and `theme` cannot give, and prints other messages. Rows 2 to 4 of Decision 13 are
  handled as `import_grid` handles them
- Modify, to share and not to change behaviour: `cli/src/core/grid_file.py`. The size rule
  (`IMPORT_MIN_SIZE`, `IMPORT_MAX_SIZE`) and its message, the message for a file that is not a JSON object
  (both inside `read_grid_document`), and the message of `_check_theme` each exist once; the report uses them
  and retypes none
- Test: create `cli/tests/unit/test_theme_report.py`, which drives the command through `CliRunner` with and without `--json-output`, as `cli/tests/unit/test_clues_command.py` does <!-- docs-check: allow (this task creates it) -->
- Documents: `docs/specs/CLI_SPEC.md` (a row in the "Command Reference" table; a section for the command
  beside the one for `clues check`; in "Grid File Format", the `theme` paragraph gains the three keys of
  Decision 9 and names the command); `cli/README.md` (one line beside the `clues check` line);
  `docs/user-guide/reference/file-formats.md` (the `theme` part gains the three keys and what the app does
  with them today: it writes none of them; it keeps them when it opens, imports, saves or exports a set that
  has them, because `themeSetOf` in `src/lib/gridEdits.js` returns a well-formed object unchanged; loading a
  list replaces the set through `themeSetFromWords`, which builds texts only, so they are lost then. Read from
  the code on 2026-12-12, not driven in a browser), then `python scripts/build_user_guide.py`, which rewrites
  `docs/user-guide/site/reference/file-formats.html`

**Interfaces:**
- Consumes: `ConventionHelper.normalize` (`cli/src/core/conventions.py`), unchanged.
- Produces: `crossword theme report FILE [--json-output]`, which prints the object of Decision 10 or a refusal
  of Decision 13. Task 5 runs it.

**Leaves alone:** `backend/` and `src/`; `ConventionHelper` and the `normalize` command; every writer
(`fill`, the pause states, `CARRIED_KEYS`, `import-grid`, `export`); `upload_theme_words`.

**Normative cases:** one test row for each line of the spec's value-class table and for each item of the list
under it. Where a row names `normalized`, the test takes the value from a run of the normaliser. And this
file, whose report was worked out from the spec's words with a throwaway script before any implementation
existed. The test compares parsed JSON, not text. If the built command prints something else, stop and report;
change neither side.

```json
{"size": 15,
 "theme": {"title": "Thirty Rock", "entries": [
   {"text": "Tina Fey"},
   {"text": "AMYPOEHLER"},
   {"text": "café au lait"},
   {"text": "Kenneth", "centre": true},
   {"text": "tinafey"},
   {"text": "Hi"},
   {"text": "It's a Wonderful Life", "revealer": true}
 ]}}
```

```json
{"success": true, "size": 15, "title": "Thirty Rock",
 "entries": [
   {"index": 0, "text": "Tina Fey", "normalized": "TINAFEY", "length": 7, "centre": false, "revealer": false, "status": "orphan"},
   {"index": 1, "text": "AMYPOEHLER", "normalized": "AMYPOEHLER", "length": 10, "centre": false, "revealer": false, "status": "paired"},
   {"index": 2, "text": "café au lait", "normalized": "CAFEAULAIT", "length": 10, "centre": false, "revealer": false, "status": "paired"},
   {"index": 3, "text": "Kenneth", "normalized": "KENNETH", "length": 7, "centre": true, "revealer": false, "status": "centre"},
   {"index": 4, "text": "tinafey", "normalized": "TINAFEY", "length": 7, "centre": false, "revealer": false, "status": "duplicate"},
   {"index": 5, "text": "Hi", "normalized": "HI", "length": 2, "centre": false, "revealer": false, "status": "too_short"},
   {"index": 6, "text": "It's a Wonderful Life", "normalized": "ITSAWONDERFULLIFE", "length": 17, "centre": false, "revealer": true, "status": "too_long"}
 ],
 "lengths": [{"length": 7, "indexes": [0]}, {"length": 10, "indexes": [1, 2]}],
 "orphans": [0],
 "centre": {"index": 3, "fits": true}}
```

- [x] **Step 1: Write the failing tests**
- [x] **Step 2: Run them and confirm they fail for the right reason**

Run: `pytest cli/tests/unit/test_theme_report.py -q` <!-- docs-check: allow (this task creates it) -->
Expected: every test fails because there is no `theme` command. Row 1 (exit 2) holds this only by asserting
Click's "does not exist" text: Click's "No such command" also exits 2, so a bare exit-code test passes here.
Measured on 2026-12-12 at `9a6b0e5`:
`python -m cli.src.cli theme report x.json` exits 2 with `Error: No such command 'theme'.`

Run: `pytest cli/tests/unit/test_clues_command.py cli/tests/unit/test_grid_file.py cli/tests/unit/test_conventions.py -q`
Expected: return code 0, as measured on 2026-12-12 at `9a6b0e5` before this task.

- [x] **Step 3: Implement**
- [x] **Step 4: Run them, prove three tests, run the example**

Run both commands of Step 2. Expected: return code 0 for each. Then introduce each defect below, confirm the
named row fails at its own assertion, and restore:

| Defect | The row that must fail |
|---|---|
| The `duplicate` row of the status table is skipped | Three copies of one entry: one counted and two `duplicate` |
| `fits` ignores whether `size` is odd | A `centre` entry of odd length at an even size |
| The `title` check runs after the check for two marked entries | Two marked entries with a `title` that is not a string |

Then save the example above to a file and run `python -m cli.src.cli theme report <that file>`. Expected: exit
0 and, once parsed, the object above. Then `scripts/docs-check.sh`: return code 0.

- [x] **Step 5: Commit**

At least two commits under the protocol: RED's tests, then GREEN's code with the documents. GREEN's:

```bash
git add cli/src/core/theme_report.py cli/src/cli.py cli/src/core/grid_file.py cli/tests/unit/test_theme_report.py \
  docs/specs/CLI_SPEC.md cli/README.md docs/user-guide/reference/file-formats.md \
  docs/user-guide/site/reference/file-formats.html
git diff --cached --stat
git commit -m "feat(cli): report on a theme set with theme report"
```

---

### Task 5: The backend passes the theme report through

**Spec:** section 4, Decision 14.

**Files:**
- Modify: `backend/core/cli_adapter.py`: one method beside `clues_check`, built as it is (a temporary JSON
  file removed in `finally`, `timeout=60`, `check_success=False`), with the arguments
  `["theme", "report", <file>, "--json-output"]` and an output-error class of its own beside
  `ClueCheckOutputError` and `GridFileOutputError`
- Modify: `backend/api/theme_routes.py`: the route on `theme_api`, which `backend/app.py` already registers,
  so no blueprint is added. This module imports no adapter today; the route brings `get_adapter` in. Its five
  existing routes do not change
- The body check gives the four answers of `_json_body` (`backend/api/grid_file_routes.py`). Importing it,
  moving it to a shared module or writing the same lines is the worker's choice; if it moves,
  `backend/tests/unit/test_grid_file_routes.py` passes unchanged
- Modify: `docs/api/openapi.yaml`: the path `/theme/report` after `/theme/short-entries`, tag
  `Theme Management`, a request and a response schema under `components/schemas`, and the 400, 504 and 500
  answers of Decision 14
- Modify: `docs/api/API_REFERENCE.md`: a section beside "Clue Check"
- Test: create `backend/tests/unit/test_theme_report_adapter.py`, as `TestCluesCheck` in `backend/tests/unit/test_cli_adapter.py` with `_run_command` patched <!-- docs-check: allow (this task creates it) -->
- Test: create `backend/tests/unit/test_theme_report_routes.py`, as `backend/tests/unit/test_clue_routes.py` with `_run_command` patched, so that the real adapter's JSON handling runs <!-- docs-check: allow (this task creates it) -->
- Test: create `backend/tests/integration/test_theme_report_e2e.py`, as `backend/tests/integration/test_clues_check_e2e.py`: one test that hands the adapter's arguments to the real Click parser, and tests through the Flask client with a real CLI process and nothing mocked <!-- docs-check: allow (this task creates it) -->
- Not modified, and must pass: `backend/tests/test_openapi_contract.py`. Its
  `test_openapi_documents_every_live_route` fails while the route exists without its `openapi.yaml` entry

**Interfaces:**
- Consumes: Task 4's command, by running it.
- Produces: `POST /api/theme/report`, which takes a JSON object and reads its `size` and `theme`.

**Leaves alone:** `cli/` and `src/` (`src/api/client.js` gets its function in slice 4); the five existing
routes of `backend/api/theme_routes.py`; `backend/app.py`.

**Normative cases:**

| Request | Response |
|---|---|
| `size` 15 and the `theme` of Task 4's example | 200; the body equals Task 4's expected object |
| A whole document: `size`, `grid`, `clues` and that `theme` | 200; the same body; the file handed to the CLI holds `size` and `theme` and no other key |
| `{"size": 15}` | 200; a report on an empty set; the file handed to the CLI has no `theme` key |
| That `theme` and no `size` | 400; `INVALID_GRID`; `Invalid grid data: missing "size"` |
| `{"size": 15, "theme": null}` | 400; `INVALID_THEME`; `Invalid grid data: "theme" must be an object`; the file handed to the CLI holds `"theme": null` |
| `size` 15 and a `theme` whose first entry has `"centre": 1` | 400; `INVALID_THEME`; `Invalid theme: "centre" must be true or false` |
| A content type that is not JSON; malformed JSON; a body of `null`; a body of `[]` | 400 with the codes `_json_body` gives: `INVALID_CONTENT_TYPE`; `INVALID_JSON`; `EMPTY_BODY`; `INVALID_JSON` |
| The CLI's output is not one JSON object | 500; `INTERNAL_ERROR`; `Theme report returned unreadable output`; none of the output in the body |
| The CLI times out | 504; `TIMEOUT`; `Theme report timed out` |
| Any other failure | 500; `INTERNAL_ERROR`; `Theme report failed` |

- [x] **Step 1: Write the failing tests**
- [x] **Step 2: Run them and confirm they fail for the right reason**

Run: `pytest backend/tests/unit/test_theme_report_adapter.py backend/tests/unit/test_theme_report_routes.py backend/tests/integration/test_theme_report_e2e.py -q` <!-- docs-check: allow (this task creates it) -->
Expected: every test fails because the adapter has no such method and the route answers 404.

Run: `pytest backend/tests/test_openapi_contract.py backend/tests/unit/test_clue_routes.py backend/tests/unit/test_theme_placer.py backend/tests/integration/test_clues_check_e2e.py -q`
Expected: return code 0, as measured on 2026-12-12 at `9a6b0e5` before this task.

- [x] **Step 3: Implement**
- [x] **Step 4: Run them, then prove the real-process tests**

Run both commands of Step 2 and `pytest backend/tests/unit/test_grid_file_routes.py -q`. Expected: return code
0 for each. Then introduce each defect below, confirm the named test fails at its own assertion, and restore:

| Defect | The test that must fail |
|---|---|
| The route does not write `theme` into the file | The real-process test of the first normative case |
| The adapter's arguments lose `report` | The test that hands the arguments to the real Click parser |
| Every refusal is answered `INVALID_GRID` | The real-process test of the `"theme": null` case |

Then `scripts/docs-check.sh`: return code 0.

- [x] **Step 5: Commit**

At least two commits under the protocol: RED's tests, then GREEN's code with the documents. GREEN's:

```bash
git add backend/core/cli_adapter.py backend/api/theme_routes.py docs/api/openapi.yaml docs/api/API_REFERENCE.md
git diff --cached --stat
git commit -m "feat(backend): pass the theme report through an adapter method and a route"
```

---

## Before the merge: Task 6, written and withdrawn

**Proposed, 2026-12-13.** The simplification pass over the branch found the Theme panel holding the word list
twice (its own `ownWords` beside the document's set) and guarding against stale answers four ways (a keyed
suggestion state, `wordsKeyRef`, `requestedKeyRef`, a request counter). The owner asked for it fixed before the
merge ("Let's fix 1. in this branch. Then we can merge"). Task 6, written by the coordinating session
(`948e766`), keyed the panel on `docEpoch` and removed the four guards, on the premise that within one mount
the words change only through the panel's own load.

**Withdrawn, 2026-12-14** (owner: "yes sure"). Task 6's worker stopped before any code and showed the premise
false; the coordinating session confirmed it in the source. A load that answers after its panel closed still
hands its list to App (`handleFileContent` checks nothing before `onThemeLoad`), and the ruled rule of section 3
accepts a load across an Open of the entry already open, with the same id. So the set can change under a
mounted panel, and the guards are what keep the old set's suggestions from showing under new words. The pass's
item 3, which called them patched on, was wrong too.

**What stays true, for slice 4's spec section:** the panel's standalone mode (`ownWords`, `fromDocument` and
their branches) serves only its own tests; no production caller mounts the panel without `themeWords`. Slice
4 reworks this panel, so it makes the panel take the set only from App, and keeps the guards.

Not fixed here, the same pass's other root: a grid document has no single representation in the CLI, so a new
top-level field is added by hand to `CARRIED_KEYS`, `read_grid_document` and `write_grid_document`, and "key
absent" against "key holds null" is solved twice, by `NULL_CLUES` in `clues.py` and `NO_THEME` in
`grid_file.py`. Milestone 1's later slices add keys inside `theme`, not new top-level fields, so it is debt
until the first proposal of another top-level field; that proposal starts here. Not filed as an issue.

---

## Slice 4: the theme workbench on screen

Spec section 6 (0.4.0), Decisions 19 to 33. Written beside the plan on 2026-12-14 as a draft (0.2, after one
cold review against the code on `main` `99e94b2`), and moved here after the owner's look at slice 3 in the
browser. The draft's Tasks A to E are Tasks 7 to 11.


How a task is run, who writes the briefs, the gates and the merge requests are in the plan's "Execution
protocol, from slice 2". A worker reads its task section, the decisions it cites (Decisions 19 to 33 are
slice 4's, in spec section 6; others are named where cited) and nothing else.

**Order:** 7, 8, 9, 10, 11, one worker at a time. Tasks 7, 8 and 9 do not depend on each other. Task 10 needs
7, 8 and 9. Task 11 needs 10.

**Baselines, measured again on 2026-12-14 on code identical to `main` `2a6f699` (only documents differ),
each run alone, return code 0 for each:**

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

### Task 7: the theme report learns `aside`

**Spec:** Decision 29, and what it changes or keeps: Decision 10 (the report and its status table), Decision
12, and rows 10 and 11 of Decision 13.

**Files:**
- Modify: `cli/src/core/theme_report.py`. Three places: the check of an entry's marks in the function that
  checks the document (beside the checks of `centre` and `revealer`); `_statuses`, which gains the first row
  and whose `seen` set no longer takes a set-aside entry; the entry object that `build_report` builds
- Test: `cli/tests/unit/test_theme_report.py`: new rows; its helper that builds an expected entry gains the
  field, and every expected entry of the file holds `"aside": false`, the literal entries of
  `test_worked_example_of_the_plan` included (they do not go through the helper)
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
- Produces: the report of Decision 10 with one more status and one more entry field. Task 10 reads both.

**Leaves alone:** `backend/api/theme_routes.py` and the adapter, its docstring included (it lists the
report's top-level keys, and `aside` is a key of an entry);
`src/`; rows 1 to 9 and 11 of Decision 13; Decision 12; `cli/src/core/grid_file.py` and `CARRIED_KEYS`.

**Normative cases.** This file, at size 15, and its report, worked out from Decision 29's words before any code:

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
whole entry or report fails on the missing field; no row fails for another reason. A new refusal row that
today's code already refuses passes, and gets a mutation proof instead (corrected after Task 7's worker found
four such rows at RED, 2026-12-14).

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

### Task 8: the theme set in the interface, and the report's client function

**Spec:** Decisions 22 (setting aside and bringing back), 23 (the marks and the title), 27, 28 and 30; the first sentence of Decision 25 for
the client function.

**Files:**
- Modify: `src/lib/gridEdits.js`. `themeSetOf` follows Decision 28: it answers the set for a well-formed `theme` that
  holds one and `null` otherwise. New pure functions beside it, each taking a set (or `null`) and returning
  the next set (or `null` when it is empty, Decision 27: `null` is the interface's value for no set, and `App.jsx`
  writes no `theme` key for it, as on `main`): add lines; remove an entry; set aside and bring back; put on
  and take off the revealer mark; put on and take off the centre mark; set the title. A change keeps every
  entry it does not touch, and the order of keys, as read (spec section 6.3's `[?]` block). `themeWordsOf`
  reads a missing `entries` as none, since `App.jsx` calls it on every render and a title-only set is a set
  after this task. `themeWordsOf` and `themeSetFromWords` stay until Task 10 stops calling them
- `documentHasContent` in the same file follows Decision 28 through `themeSetOf` with no change of its own
- Modify: `src/api/client.js`: one function that posts `size` and `theme` to `/api/theme/report`, beside the
  other theme functions
- Modify: `src/__tests__/fixtures/apiMocks.js`: a default handler for that route, answering a report in which
  each entry of the request has `normalized` (its text upper-cased, letters only), `length`, `aside` (as sent,
  else `false`) and the status `aside` or `orphan`, with `lengths`, `orphans` and `centre` to match; a test that
  needs another status overrides it
- Test: `src/lib/__tests__/gridEdits.test.js` (its `themeSetOf` rows change with Decision 28: a title with no entry
  is a set, a faulty mark is none, an empty object is none; its describe 'documentHasContent with a theme
  set' gains the title rows below), `src/api/__tests__/client.test.js`
- Not modified, and must pass: `src/__tests__/App.themeSave.test.jsx`, whose row "a `theme` with no entries
  is no set" still holds for an object with neither entry nor title

**Interfaces:**
- Consumes: `POST /api/theme/report` as it is on `main`.
- Produces: the functions above and the client function. Tasks 9 and 10 call them. `App.jsx` is not wired in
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
| an entry read with `"revealer": false` | any change | the key is gone from that entry (Decision 27) |
| a set read with an `entries` key and no `false` mark | add `"X"`, then remove that entry | `JSON.stringify` of the result equals that of the start (Decision 30) |
| `{"title": "T"}` | add `"X"`, then remove that entry | `{"title": "T", "entries": []}` (spec section 6.3's `[?]` block) |

`themeSetOf`, by value: `{"title": "X"}` and `{"title": "X", "entries": []}` are sets; `{}`,
`{"entries": []}` and `{"title": " "}` are `null`; an entry with `"aside": "yes"` or `"centre": 1` makes the
whole value `null`; `{"entries": [{"text": "TINAFEY"}]}` and `{"title": "X"}` are returned as they are.
`themeWordsOf({"title": "X"})` is `[]`. `documentHasContent` is true for an empty grid whose theme is
`{"title": "X"}`, and false for one whose theme is `{"title": " "}`.

- [ ] **Step 1: Write the failing tests**
- [ ] **Step 2: Run them and confirm they fail for the right reason**

Run: `npx vitest run src/lib/__tests__/gridEdits.test.js src/api/__tests__/client.test.js`
Expected: the new rows fail because the functions do not exist, `themeSetOf` refuses a title with no entry or
accepts a faulty mark, or `themeWordsOf` throws on a title-only set; the rows that are not new pass. A new row
that today's stricter `themeSetOf` already satisfies (a `null` for a blank or non-string title, a value
returned as it is) passes, and the mutation proofs cover it instead (corrected after Task 8's worker found
such rows at RED, 2026-12-14).

- [ ] **Step 3: Implement**
- [ ] **Step 4: Run, then prove four rows**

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

### Task 9: the panel takes the set from `App` only

**Spec:** Decision 32, first three sentences. No behaviour a user sees changes in this task.

**Files:**
- Modify: `src/components/ThemeWordsPanel.jsx`: `themeWords` and `onThemeLoad` become required; `ownWords`,
  `setOwnWords`, `fromDocument` and their branches go, and the comment that describes the mode with a list of
  its own
- Test: `src/__tests__/components/ThemeWordsPanel.test.jsx`. Every render in it runs the panel on its own
  list today: none passes `themeWords`. Each gets a small host that holds the words in state and passes
  `themeWords` and `onThemeLoad`, so a load in a test still ends with the words in the panel. Its expectations
  do not change. One test's mock timing does: in "a grid edit while themeUpload is pending: the list lands
  superseded and one refetch runs", the first placement reply is deferred and resolved in its own `act` after
  the upload's, so the host commits the words before the reply lands; no `expect` in it changes. Without that,
  the test fails on the unchanged panel: a reply that lands before the host's commit is dropped by the guard on
  the words, and the effect does not ask again because those words were already asked for. That race is in the
  upload path only (the one call of `onThemeLoad`), which Task 10 removes; it stays unfixed here (corrected
  after Task 9's worker found it, 2026-12-14; option A of its report, the coordinating session's default, not
  the owner's ruling)
- Not modified, and must pass: `src/__tests__/App.themeSave.test.jsx`, `src/__tests__/App.themeRailClose.test.jsx`,
  `src/__tests__/App.themeApply.test.jsx`, `src/__tests__/App.gate.test.jsx`, `src/__tests__/undoWiring.test.jsx`,
  `src/__tests__/App.cluesWiring.test.jsx`, `src/__tests__/App.cluesNotAnEntry.test.jsx` (the last three
  replace the panel with a stub that records its props; `App.gate` and `undoWiring` wrap the real panel and
  record its props, so they render it inside `App`)

**Interfaces:**
- Produces: a panel with no list of its own. Task 10 rebuilds its upper half.

**Leaves alone:** the four guards against a late answer (`wordsKeyRef`, `requestedKeyRef`, the request
counter, the keyed suggestion state) and every effect that uses them; `src/App.jsx`; the upload; `backend/`.
The plan's section "Before the merge: Task 6, written and withdrawn" says why the guards stay: the set can
change under a mounted panel.

No failing test is written first: the task changes no behaviour. Its RED is Step 1, run green on the
unchanged panel, and its proof that the tests do not pass vacuously is Step 3.

- [ ] **Step 1: Change the tests' renders to the host,** and defer the one reply named under Files. Run the
  panel's test file. Expected: return code 0 on the unchanged panel, since it accepts a passed set today.
  Without the deferral that one test fails at its wait for one Apply button.
- [ ] **Step 2: Remove the own list.** Run the frontend baseline, then `npx vitest run
  src/__tests__/App.gate.test.jsx src/__tests__/undoWiring.test.jsx src/__tests__/App.cluesWiring.test.jsx
  src/__tests__/App.cluesNotAnEntry.test.jsx`. Expected: return code 0 for each.
- [ ] **Step 3: Prove the tests no longer lean on the own list.** Make the panel ignore `themeWords` (show an
  empty list): the test "shows placement suggestions after upload" must fail. Restore. Then prove the deferred
  test is not vacuous: make the grid-change refetch not run, and that test must fail at one of its own
  `expect` lines. Restore.
- [ ] **Step 4: Commit.** One commit is enough: the task removes code and adds no behaviour.

---

### Task 10: the workbench

**Spec:** Decisions 19 to 26, Decision 31's first paragraph, Decision 32's last sentence, Decision 33, and section
6.2's `[?]` block, whose 0.4.1 defaults answer what Task 10's worker found open (2026-12-14); section 6.6's rulings
G to J settle all of them but the first.

**Files:**
- Modify: `src/components/ThemeWordsPanel.jsx` and `src/components/ThemeWordsPanel.scss`: the upper half
  becomes the workbench of Decision 19. The placement block below it keeps its code
- Modify: `src/App.jsx`: the panel is given the set and one function per operation of Task 8, each applied
  to `themeSet`; the function that adds lines keeps `loadThemeWords`' check of the document id for a file read
  (Decision 31) and its message. The panel takes that id when the file is chosen, in `handleFileSelect`, and not when
  the read ends as `handleFileContent` does today; it clears the file control after each choice, so the same
  file can be chosen again in a browser (Decision 20). Its two comments that cite Decision 7 of the milestone spec for
  "a malformed `theme` is no set" (the entry restored from history, and the file read) cite Decision 28, which
  replaces it; the clue-authoring spec's Decision 7, in the comment just above, stays
- Modify: `src/lib/gridEdits.js`: `themeWordsOf` and `themeSetFromWords` go once nothing calls them (Step 4's
  `git grep`), with their rows in `src/lib/__tests__/gridEdits.test.js`
- Modify: `src/api/client.js` and `src/__tests__/fixtures/apiMocks.js`: `themeUpload` and the mock's upload handler go
  with their last caller, in this task
- Test: `src/__tests__/components/ThemeWordsPanel.test.jsx` (the tests that reach a word list through an
  upload now pass the set to the host; the tests of the upload's own messages are deleted, so no test in the
  file reaches `/theme/upload` or spies on `themeUpload`),
  `src/__tests__/App.themeSave.test.jsx` (its rows on a loaded list follow Decision 31: a file adds),
  `src/__tests__/App.themeRailClose.test.jsx` (it spies on the upload today)
- Modify, one line, and must pass: `src/__tests__/components/App.test.jsx`, whose test "Save grid still opens
  the name prompt with the panel open, and x closes the panel" mounts the real panel: the workbench keeps the classes
  `.theme-words-panel` and `.close-btn`. Its query for the page's only text field names the prompt's label, since
  Decision 19 puts two more on the page (corrected after Task 10's worker found it, 2026-12-16)
- Documents: none in this task; Task 11 rewrites the user guide

**Interfaces:**
- Consumes: Task 7's status and field; Task 8's functions in `src/lib/gridEdits.js` (`themeSetOf`,
  `addThemeLines(themeSet, text)`, `removeThemeEntry(themeSet, index)`, `setThemeEntryAside(themeSet, index)`,
  `bringThemeEntryBack(themeSet, index)`, `toggleThemeRevealer(themeSet, index)`, `toggleThemeCentre(themeSet, index)`,
  `setThemeTitle(themeSet, title)`) and its client function `api.themeReport({ size, theme })`; Task 9's panel.
- Produces: the workbench. The function that adds lines is the one the theme assistant's "Add to set" will
  call with one line.

**Leaves alone:** "Apply This Placement", "Apply All Best Placements" and everything under them; the lock on
placed cells; the short-entries warning; the refetch on a grid change, except that its failure shows as ruling E says
(section 6.2's `[?]` block); the panel's place and width; `backend/`
and `cli/`, the route `/api/theme/upload` included, which Task 11 removes.

**Normative cases.** Each is a test at the panel or at `App`, with the report route mocked to answer what
Task 7's command would.

| The constructor | What shows, and what is sent |
|---|---|
| pastes the six lines of Task 8's first row and presses Add | four rows; the box is empty; one report request, `SUGGESTION_REFETCH_DEBOUNCE_MS` after (the panel's existing constant; no second one), holding the four texts and the size |
| before the answer | rows with their texts alone; the summary reads `Checking…`; "Find placements" is disabled |
| after the answer | each row's grid form, length and status as Decision 21 words them; the summary as Decision 25 gives it |
| types a title | `theme.title` changes; no report request |
| sets a row aside | it moves under "Set aside" with Bring back and Remove; its marks are gone; a report request |
| marks a second entry centre | the first loses the mark; one report request |
| removes a row | the row is gone at once; a report request for the rest; with no entry left, no request and no summary |
| changes the set while a report is out | the late answer changes nothing on screen |
| gets a refused, failed or timed-out report | one line with the message above the list and no summary line; texts alone; the button disabled; the next change asks again |
| presses "Find placements" | one placement request holding the placeable list of Decision 26, in order |
| then sets a placeable entry aside | the suggestions are hidden while the report is awaited; when it answers, they are dropped and the button is offered |
| then sets a `too_long` entry aside | the suggestions are hidden while the report is awaited, and show again when it answers |
| opens a saved document that holds a set, panel open | one report request, then one placement request unasked, with no toast |
| saves under a new id with the panel open | no new placement request |
| gets a refusal from the placement route | its message as a line in the placement block, for the asked fetch, the unasked fetch and the refetch on a grid change; no toast |
| opens a document whose first report gives no placeable entry, then adds one | no placement request until "Find placements" is pressed |
| chooses a file, then closes the panel before the read ends, on the same document | the lines are added (Decision 31) |
| chooses a file of three lines with one entry in the list | four entries; `Added 3 entries`; choosing the same file again adds three more |
| chooses a file of one line; a file of blank lines only | `Added 1 entry`; nothing added and `No entries in the file` |
| has a box holding only blanks | Add is disabled |
| adds a line equal to the text of an entry already in the set | a second row with that text; the report calls it `duplicate` (Decision 20) |
| changes the placeable list while a placement request is out | the late placement answer is not shown, and no success toast shows for it (Decision 32's last sentence) |
| sets every entry aside | the summary reads `0 in the set` |
| has entries of lengths 7, 10 and 10, one without a partner | the summary reads `3 in the set · 1×7, 2×10 · 1 without a partner` |
| types two entries into a new, empty grid with the panel open | reports, and no placement request until "Find placements" is pressed (ruling D) |
| gets a failed report or placement request with an empty message | `The theme report failed` or `Placement suggestions failed`; no toast for a placement failure (ruling E) |
| chooses a file, then New grid before the read ends | nothing added; today's message that the grid changed |
| chooses a file larger than 1,048,576 bytes | nothing added; `File too large (max 1MB)` |
| has a fill running | every control Decision 33 names is disabled, as the apply buttons are; "Find placements" is not, as "Analyze Placements" is not today |

- [ ] **Step 1: Write the failing tests**
- [ ] **Step 2: Run them and confirm they fail for the right reason**

Run the frontend baseline. Expected: every test that renders the panel through the new host fails, the placement
block's included, on a `TypeError` at render: the unchanged panel reads `themeWords`, which the host no longer
passes. The new rows in the `App` tests fail because the workbench's controls are not there yet or a value is still
today's (corrected twice after Task 10's worker ran it, 2026-12-14).

- [ ] **Step 3: Implement**
- [ ] **Step 4: Run, then prove six rows**

Run `npx vitest run` whole, which holds the frontend baseline, and `npm run build`. Expected: return code 0 for each.
Then:

| Defect | The row that must fail |
|---|---|
| A late report answer is shown (two guards hold it: one drops the answer, one hides it; both go for this proof) | "changes the set while a report is out" |
| A title change asks for a report | "types a title" |
| The suggestions are kept when the placeable list changes | "then sets a placeable entry aside" |
| A file's lines are added after the document was replaced | "chooses a file, then New grid" |
| A line equal to an entry already in the set is dropped on add | "adds a line equal to the text of an entry already in the set" |
| The panel's guard that drops a placement answer for another list is removed | "changes the placeable list while a placement request is out", at its toast assertion (the keyed suggestion state alone already hides the late list) |

Then `git grep -n "themeWordsOf\|themeSetFromWords\|themeUpload\|theme/upload" -- src`: no line. The commit hook
runs `scripts/check-guards.sh` (no request outside `src/api/`).

- [ ] **Step 5: Drive it in a browser.** With `python run.py` and `npm run dev`: add entries by typing and by
  file at 15x15, see statuses, set one aside, mark a centre entry and a revealer, set a title, find
  placements, apply one, save, reload, and find the set, its marks, the title and the set-aside entry back.
  Choose the same file twice in a row: its lines are added twice. Report what was seen against each of these,
  with one screenshot of the panel.
- [ ] **Step 6: Commit**

---

### Task 11: the upload route goes, and the documents describe the workbench

**Spec:** Decision 31's second paragraph.

**Files:**
- Modify: `backend/api/theme_routes.py`: `upload_theme_words` and `_skipped_line_warning` go. Nothing else
  in the module used only by them stays, and the module docstring no longer names uploads
- Test, removed or rewritten: in `backend/tests/unit/test_theme_placer.py`, the test of the upload's cap
  error, the upload helper and the class of tests on skipped lines; in
  `backend/tests/integration/workflows/test_theme_placement_workflow.py`, the workflow starts from a list of
  words instead of an upload (the file is marked `slow`, so the backend baseline deselects it)
- Modify, left over from Task 10: `src/components/ImportPanel.jsx`, whose comment on `theme` cites the milestone
  spec's Decision 7 where Decision 28 replaced it (its other Decision 7 comments cite the clue-authoring spec and
  stay); `src/__tests__/themeWorkbench.js`, whose `refusedPlacement` says it answers as the route does: its error
  text becomes the route's own, from `validate_theme_words`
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
- Documents found while building (2026-12-16): `docs/user-guide/how-to/import-and-export-grids.md` and two rows of
  `web-app.md` outside the Theme tool, which named "loaded theme words"; the header of `docs/roadmap.md`; four lines
  of the milestone spec, where an allow comment marks the removed functions' names as history for `docs-check.sh`
- Not modified, and must pass: `backend/tests/test_openapi_contract.py`, whose
  `test_openapi_documents_no_dead_routes` fails while the path is documented without its route

**Leaves alone:** `validate_theme_words` and `MAX_THEME_WORDS` in `backend/core/theme_placer.py`, and the
routes `/theme/suggest-placements`, `/theme/validate`, `/theme/apply-placement`, `/theme/short-entries` and
`/theme/report`; the dated records under `docs/dev/qa/` and `docs/archive/`, which describe the upload as it
was.

- [ ] **Step 1: Show nothing calls the upload.** `git grep -n "themeUpload\|theme/upload" -- src` returns
  no line, since Task 10 removed the client function and the mock. If a caller shows, stop and report.
- [ ] **Step 2: Remove the route with its path and response schema in `docs/api/openapi.yaml`, and
  its backend tests; rewrite the workflow test.** The API description changes in this step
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

### After Task 11, for the coordinating session

Not a worker's task. The slice's end gates are in the plan: the owner's look in the browser, and whether the
remaining slices' lines still hold. The design check is dropped from slice 3 on, and the walk at 15x15 and
21x21 is the plan's closing check, after the last slice.

Before the owner's look, the coordinating session retakes `docs/user-guide/images/theme-suggestions.png` and
`theme-applied.png` with `python3 scripts/capture_guide_screenshots.py --only theme-suggestions
theme-applied`, set up as the script's header says (`npm run build`, then `PORT=5077 python3 run.py`).
Playwright is installed for the system `python3` and not in the project's `venv` (checked 2026-12-14); the two
names are the script's own, and one `--only` takes both (`nargs="*"`). It looks at both images and commits them.
The code's docstrings cite the spec's Decision numbers.
