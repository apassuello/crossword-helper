# Crossword Helper API Reference

**Version 2.0.0**

> **Base URL**: `http://localhost:5000/api` — this is a local-only tool; no other deployment exists.
> **Authoritative spec**: [`openapi.yaml`](./openapi.yaml) — endpoint list, request/response schemas, status codes.

This document is prose: what the API is for, how the pieces fit together, and the patterns
(errors, SSE, grid format) that recur across endpoints. It intentionally does not re-list
every endpoint — `openapi.yaml` is the single source of truth for that, and a second
hand-maintained list is exactly what drifted out of sync before this rewrite.

## AI READING INSTRUCTION

Read `[SPEC]` and `[BUG]` blocks for authoritative facts. Read `[NOTE]` only if additional
context is needed. `[?]` blocks are unverified — do not treat them as fact.

---

## Overview

**[NOTE]**
The backend is a thin Flask wrapper around the CLI tool (`cli/src/`). A route reaches the CLI in
one of three ways. Most call `CLIAdapter`, which shells out to the CLI via `subprocess`.
`/fill/with-progress`, `/pattern/with-progress` and `/grid/fill-area/with-progress` shell out
themselves, through `run_cli_with_progress` in `backend/api/routes.py`, not through the adapter
(the last takes its argv from the adapter's `fill_area_argv`). The rest do their
work in the Flask process: `/grid/verify-words`, `/grid/clean` and `/wordlists/*` against the
wordlist files on disk (`GET /wordlists` also asks `crossword list-scores`, through `CLIAdapter`, for each list's
`scored`, and the [verdict routes](#my-verdicts) ask `crossword normalize` and `crossword parse-wordlist` through it); `/grid/suggest-black-square`, `/grid/apply-black-squares`,
`/grid/validate` and the edit merge in `/fill/resume` with code in `backend/core/` or the CLI's
own classes (ARCHITECTURE.md lists these as known deviations); and the pause/resume routes
(`/fill/pause`, `/fill/cancel`, `/fill/resume`, `/fill/state/{task_id}`, `/fill/states`,
`/fill/states/cleanup`, `/fill/edit-summary`), which import the CLI's `PauseController` and
`StateManager` to read and write the flag and state files directly; `/fill/resume` then runs the
fill through `CLIAdapter.fill_with_resume`; and the progress-tracker routes (`/progress/{task_id}`,
`/progress/start`, `/progress/{task_id}/update`), which keep one in-memory queue per task
(`progress_queues` in `backend/api/progress_routes.py`) and never reach the CLI. There is no database and no authentication layer —
see [ARCHITECTURE.md](../ARCHITECTURE.md) for the full picture.

**[SPEC]**
Endpoints are grouped into these categories (see `tags` in `openapi.yaml` for the exact
membership of each):
- Core Operations — pattern search, grid numbering, entry normalization, autofill
- Grid Helpers — black square suggestions, grid validation, word verification/cleanup
- Theme Management — placement suggestion, application, the place that faces a word, the short entries it leaves, the
  theme report, the theme search, the places for the entries not yet on the grid and which entries are on it
- Theme Assistant — whether the optional assistant can run, the next step of the construction, a turn of its chat
- Pause/Resume — pause, cancel, resume, and inspect saved autofill state
- Progress Tracking — SSE streaming and manual progress-tracker endpoints
- Wordlist Management — CRUD + search + import for wordlists
- Constraint Analysis — per-cell candidate-count heatmap and placement-impact analysis

To get the current, exact list of routes (method + path) straight from the code rather than
from a document that can drift:
```bash
grep -rn '@.*\.route(' backend/api/*.py
```

---

## Quick Start

**[SPEC]**
```bash
# Install dependencies
pip install -r requirements.txt

# Start the server
python run.py
# → http://localhost:5000

# Health check
curl http://localhost:5000/api/health

# Pattern search
curl -X POST http://localhost:5000/api/pattern \
  -H "Content-Type: application/json" \
  -d '{"pattern": "?A?E"}'
```

**[SPEC]**
No authentication exists on any endpoint. `openapi.yaml`'s `security: []` reflects the code,
not a placeholder for a future scheme.

---

## Grid Data Structure

**[SPEC]**
The frontend and most endpoints exchange grids as a 2D array of cell objects:
```json
{
  "grid": [
    [
      {"letter": "", "isBlack": false},
      {"letter": "A", "isBlack": false}
    ]
  ]
}
```
Cell fields: `letter` (single uppercase char or empty), `isBlack`, `number` (nullable),
`isError`, `isHighlighted`, `isThemeLocked`. Full schema: `Cell` / `Grid` in `openapi.yaml`.

**[NOTE]**
A few endpoints (`/constraints`, `/constraints/impact`) accept either that dict form or the
CLI's plain-string form (`#` black, `.` empty, letter) — both are normalized internally by
`backend/api/validators.py::normalize_grid_to_cli`. Endpoints that build responses directly in
Flask (`/grid/verify-words`, `/grid/clean`) accept both formats too and preserve whichever one
was sent when returning the modified grid.

---

## Error Responses

**[BUG] Two incompatible error shapes are both live**
- Symptom: some endpoints return `{"error": {"code": "...", "message": "...", "details": {...}}}`
  (nested); others return `{"error": "plain string"}` (flat), optionally with a sibling
  `validation` object.
- Cause: most routes go through the shared `handle_error()` helper
  (`backend/api/errors.py`, nested shape). Constraint analysis, wordlist search, and several
  validation branches in the grid/theme routes build `jsonify(...)` directly instead (flat
  shape). Both exist in the code today, verified by reading `backend/api/*.py`.
- Fix: none applied here — this is a documentation pass, not a code change. `openapi.yaml`'s
  `Error` schema now models both shapes (`ErrorEnvelope` / `ErrorFlat`) as a `oneOf` instead of
  asserting one canonical shape. Check the specific endpoint's response schema, or the source,
  before parsing an error body positionally.

**[BUG] Every subprocess timeout returns 504, not per-endpoint codes**
- Symptom: earlier versions of this document (and of `openapi.yaml`) claimed pattern search
  timed out with `505`, normalization with `506`, and grid fill with `507` — each endpoint
  supposedly carrying its own invented status code.
- Cause: those codes were never returned by any handler. Fabricated, not stale.
- Fix: verified every `except subprocess.TimeoutExpired` branch across `backend/api/*.py` —
  every one returns `504`. Both `openapi.yaml` and this document now say `504` everywhere a
  timeout is documented. Re-verify with:
  ```bash
  grep -rn -A1 TimeoutExpired backend/api/*.py
  ```

---

## Server-Sent Events (SSE) Pattern

**[SPEC]**
Long-running operations follow a start/stream split:
1. `POST` the operation's `/with-progress` variant (`/fill/with-progress`,
   `/pattern/with-progress`, `/grid/fill-area/with-progress`) → `202 {"task_id": "...", "progress_url": "/api/progress/<id>"}`
   (`/fill/with-progress` also returns `"ceiling_seconds"`: request `timeout` + the CLI startup budget;
   `/grid/fill-area/with-progress` returns it too, the longest the command may run)
2. `GET /progress/<task_id>` → SSE stream. Each event: `data: {"progress": 0-100, "message":
   "...", "status": "running"|"complete"|"error", "data": {...}}`. The stream closes itself on
   `complete`, `error`, or `paused`; a `: heartbeat` comment keeps idle connections alive.

**[SPEC]**
The `data` of a fill's `complete` event and the `result` of `/fill/resume` are the CLI's `fill`
result. Its `ended` says why the fill is over: `filled`, `paused`, `timed_out`, `gave_up` or
`no_fill`. Only `no_fill` proves that no fill exists, and a resumed run never reports it. A blocked
result has no `ended`, and the answer of `/fill` has none either. Conditions: [CLI_SPEC.md](../specs/CLI_SPEC.md), `fill`.

**[NOTE]**
`/progress/start` and `/progress/{task_id}/update` exist as a lower-level pair for callers that
want to drive their own progress reporting instead of using a `/with-progress` endpoint (the
route docstring says "for testing"). One behavior worth knowing before you rely on it: pushing
an update for a `task_id` that was never created (or already finished) still returns
`200 {"success": true}` — the update is silently dropped rather than rejected. There is no way
to tell "delivered" from "discarded" from the response.

---

## Pause / Resume / Cancel

**[SPEC]**
There are three distinct ways to stop an in-flight autofill, verified against
`backend/api/pause_resume_routes.py`: pausing saves full algorithm state to gzipped JSON and is
resumable; cancelling hard-kills the subprocess immediately and is never resumable (no
checkpoint is written); resuming restarts a paused task, optionally merging user edits first.
A cancel that arrives after the fill's 202 but before its subprocess has registered is recorded
and answered `200` with the same body; the subprocess is killed as soon as it registers
(novice-readiness spec 0.2.5 section 2.4 (C7)). Cancelling an unknown task, or one whose
terminal event is already recorded, is `404`.
Exact paths and request/response shapes: `openapi.yaml`, tag `Pause/Resume`.

Use `/fill/edit-summary` to preview what a set of user edits will change before committing to
`/fill/resume`.

**[SPEC]**
`/fill/resume` accepts its fill options in two shapes. **Top level is canonical** — `timeout`,
`min_score`, `algorithm` and `wordlists` sit beside `task_id`, the same way every other fill route
reads them. The nested `options` object is still accepted for compatibility, and a key supplied in
both places takes its **top-level** value. Unrecognised top-level keys are logged and ignored,
never rejected.

Decided in issue #24, option 2 ("move to top-level, accepting the nested form for compatibility").
The asymmetry was worth removing rather than documenting: `options` was the only nested option
object in the API surface, so a caller writing `{"timeout": 30}` — correct everywhere else — got
the 300-second default with no error, no warning and no 400. Two tests in this repo made exactly
that mistake and spent minutes each resuming an unsatisfiable grid to exhaustion before anyone
measured them.

Rejecting unknown keys with a 400 was considered and declined: accepting both shapes already
closes the silent-default hole, while a 400 would change behaviour for callers this route has
never enumerated. The resolver is `_resolve_resume_options` in
`backend/api/pause_resume_routes.py`; `openapi.yaml`'s `ResumeRequest` schema carries the field
list.

---

## Constraint Analysis

**[?]**
`/constraints` and `/constraints/impact` delegate to `CLIAdapter.analyze_constraints` /
`analyze_placement_impact`, which shell out to the CLI and return whatever JSON it produces.
The route code and docstrings claim the top-level keys are `constraints`/`summary` and
`impacts`/`summary` respectively, but the actual field shapes are defined deep in the CLI, not
re-validated by the backend, and were not traced end-to-end for this rewrite. `openapi.yaml`
documents those two endpoints' response bodies as open objects (`additionalProperties: true`)
rather than asserting a shape that wasn't independently confirmed. If you need the exact
fields, trace `cli_adapter.py::analyze_constraints` into the CLI, or inspect a live response.

---

## Clue Check

**[SPEC]**
`POST /clues/check` takes `{size, grid, clues}` and relays `crossword clues check` (the CLI is the
only clue validator). `clues` is not inspected by the backend. A successful reply gives each clue's status, the
entries with no clue, the clues that contain their answer and the clues whose entry has an empty square. The reply
status codes and bodies are defined by `openapi.yaml`'s `/clues/check` entry.

Content-type, JSON and empty-body failures reply as for `/number`. Errors use the nested
`handle_error()` shape.

---

## My verdicts

**[SPEC]**
`My verdicts` is the user's own list of words rejected for good, approved or rescored, one `WORD;N` a line, in
`data/wordlists/custom/my_verdicts.txt` or in the file `CROSSWORD_VERDICTS_FILE` names. Three routes read and change it:

- `GET /wordlists/verdicts` answers `{success, verdicts}`, one `{word, score}` for each line of the file, in file
  order; `score` is `null` for a line without one, and `verdicts` is empty when there is no file.
- `POST /wordlists/verdicts` takes `{word, score}`: the word normalised as `crossword normalize` does it, 3 to 21
  letters, and a whole number from 0 to 100, 0 meaning "never". It writes `WORD;N`, replacing the word's line, creating
  the file if it is absent, and answers as `GET`.
- `DELETE /wordlists/verdicts/{word}` removes the word's lines and answers as `GET`; none there is a success too.

When the file is there and cannot be read, or is not UTF-8 text, all three answer an error and change nothing.

Every command line the backend builds with word lists has this file first, when it exists, so its score
[beats every named list's](../specs/CLI_SPEC.md#which-score-a-word-takes-from-several-lists). A command run with no
list does not get it. `/grid/verify-words` and `/grid/clean` do not read it. `GET /wordlists` does not list it, and the
routes that write a list refuse a name that leads to it. `/theme/find` names it `my_verdicts` in a row's `list` and
`lists`, not in `searched`. The reply status codes and bodies are defined by `openapi.yaml`'s `/wordlists/verdicts`
entries.

---

## Theme Report

**[SPEC]**
`POST /theme/report` takes a JSON object and relays `crossword theme report` with the body's
`size` and `theme`, each only when the body holds it; any other key is ignored. It replies with
the CLI's report. The reply status codes and bodies are defined by `openapi.yaml`'s
`/theme/report` entry.

---

## Theme Placed

**[SPEC]**
`POST /theme/placed` takes `{grid, size, theme}`, all three required, and relays `crossword theme placed`. The reply is
the CLI's object, `{success, on_grid, places}`: the indexes of the entries of the set that a whole entry of the grid
reads, and for each the `{index, row, col, direction, length}` of where it stands, counted from 0. The editor asks it for
the `on the grid` of the Theme list's rows, and `places` before it empties squares, so that a theme word that is not
marked keeps its letters. The reply status codes and bodies are defined by `openapi.yaml`'s `/theme/placed` entry.

---

## Theme List

**[SPEC]**
`PUT /theme/list` takes `{size, theme, save_name}` (`save_name` optional) and relays `crossword theme list-file`, which
writes the set's words to a list of the `custom` category. The reply is `{list}`, the name of the list written:
`theme.list` when the set has it, else one the route makes from the set's title, else from `save_name`, else from the
size, date and time. When a file the app did not write has that name, `_2` to `_9` are tried. The editor sends it about a
second after the set or the open grid changes, and before `/grid/verify-words` and `/grid/clean`, to whose `wordlists`
it adds the name. The reply status codes and bodies are defined by `openapi.yaml`'s `/theme/list` entry.

---

## Theme Find

**[SPEC]**
`POST /theme/find` takes `{word, wordlists, at, lengths, max_results}`, all but `word` optional, and
relays `crossword theme find` over the named lists and then the phrase list `broda.owl`. The reply is
the CLI's object with each list's path replaced by its name, plus `searched`, the names of the lists
searched. The CLI judges `at`, the values of `lengths` and `max_results`. The reply status codes and
bodies are defined by `openapi.yaml`'s `/theme/find` entry.

---

## Theme Fit

**[SPEC]**
`POST /theme/fit` takes `{grid, size, theme, word, wordlists, min_score, any_score_up_to}` (all but `grid` optional; without `word`, no `theme` lists nothing; the two scores read as for `POST /grid/check-fill`) and relays
`crossword theme fit` over the named lists: each entry of the set that is not on the grid, with every open entry of
its length whose letters agree, the proof's verdict on the grid with the word written in, what each crossing entry
would keep, and `edge_to_edge`, how many of those entries would still be open and run from edge to edge. The CLI judges the grid and the set; nothing is written. The editor asks when `List where they fit` is
clicked, with the minimum score and the short-entry cut-off the checks are asked with, and a change of the grid, the set's entries,
the lists or either score drops the answer. The reply status codes and bodies are
defined by `openapi.yaml`'s `/theme/fit` entry.

With `word` (a string; anything else is a 400 `INVALID_REQUEST`, `'word' must be a string`) the command gets
`--word`: the reply is about that word alone, in the set or not, and `theme` is not read. It adds `pattern_in`,
`corners` and `corners_timed_out`, and each place adds `corners`. A word the command refuses is a 400 `INVALID_WORD`
with its message. A request with `word` ends the one with `word` before it, which answers 409 `SEARCH_REPLACED`,
`A newer search for a word replaced this one`; a request without `word` ends none. The editor asks when `Find places`
of the Search panel's `Where does a word fit?` is clicked, or `Enter` pressed in its box, with the same scores and
lists, and without `theme`.

---

## Fill Check

**[SPEC]**
`POST /grid/check-fill` takes `{grid, size, wordlists, take_back, min_score, any_score_up_to, written, free_squares,
letters_at, corners}` (all but `grid` optional) and relays `crossword check-fill` over the named lists; with `min_score`, a whole number from 0 to 100, only
the words of that score or more count, except in the entries of `any_score_up_to` letters or fewer (0 to 25), which
count every word. The editor sends it while the box beside the line under the grid
is ticked. The CLI decides; the route resolves the list names and
keeps list paths out of the reply. `refuted: false` means no dead end was found, never that the grid can be
filled. The editor asks twice for a dead end: once without `take_back`, to show the entry at once, then with
`take_back: true` for the placed words whose removal would free the grid, a search that takes longer. That second question
also carries `written`, the squares written since the last answer with no dead end as `[row, col, letter before]`, and the
reply names the one whose letter made the dead end (`went_dead_at`); and `free_squares: true`, for the squares of the dead
entry that would free the grid if they were black, each with its mirror. When there is no dead end and an empty square is
selected, the editor sends the same question once more with `letters_at`, that square as `[row, col]`, and shows the
`letters` it can hold. After every answer with no dead end it also asks again with `corners: true`, whether each corner
of the grid has a fill of its own: `corners` names the four and their `state`, and is `null` at a dead end and while the
black squares are not in. A corner with `no_fill` proves that the grid has no fill, although `refuted` is `false`. A newer
such question ends the one before it, which answers 409. The reply
status codes and bodies are defined by `openapi.yaml`'s `/grid/check-fill` entry.

**[SPEC]**
`POST /grid/rank-words` takes `{grid, size, wordlists, row, col, direction, offset, drop_blocking, theme, min_score,
any_score_up_to}` (`wordlists`, `offset`, `drop_blocking`, `theme`, `min_score` and `any_score_up_to` optional) and
relays `crossword rank-words`: the words that fit the entry running `direction` through the cell, best first, forty to
a page; `min_score` and `any_score_up_to` are read as by `/grid/check-fill`. With `theme`, the set's words that fit
and leave no dead end come first, marked `theme: true`; a set the CLI refuses is left out, and `theme_refused`
says why. The editor asks once for each page, with `drop_blocking: true`: only words that were tried and kept
come back, `not_tried` counts the words from `next` on, and `Check more` asks again from `next`. The reply
status codes and bodies are defined by `openapi.yaml`'s `/grid/rank-words` entry.

**[SPEC]**
`POST /grid/fill-area` takes `{grid, size, wordlists, cells, min_score, algorithm}` (`wordlists`, `min_score` and
`algorithm` optional) and relays `crossword fill-area`: up to three fills of the empty cells among `cells`, each
starting from another of the best-ranked words of the area's entry and kept only where a fill of the whole grid
followed, with every letter of the grid held. Only the area's letters come back, and nothing is written. The
reply status codes and bodies are defined by `openapi.yaml`'s `/grid/fill-area` entry.

**[SPEC]**
`POST /grid/fill-area/with-progress` takes the same body and replies `202` with a task id; the editor uses this one.
On the task's stream each alternative is a `running` event with `data: {"alternative": {...}}`, sent as soon as it is
found; `complete` carries the answer of `/grid/fill-area`, and `error` the command's own sentence, without its code.
`POST /fill/cancel/<task_id>` ends the fill.

**[SPEC]**
`POST /fill/search-area` takes `{grid, size, wordlists, cells, differ_in, min_score, any_score_up_to}` (`wordlists`,
`differ_in`, `min_score` and `any_score_up_to` optional) and relays `crossword search-area` for up to forty fills of the
entries through the area, never with `--ways-out`. `differ_in`, as `[row, col, direction]`, names the entry whose words
are asked about; the answer's `differ_in_words`, `differ_in_complete` and `shared_letters` are read as the
[CLI reference](../specs/CLI_SPEC.md) says under `search-area`. The editor's Search tool sends it for the selected
entry in a marked area; it needs no key and no model, and writes nothing. A newer request ends the search of the one
before it, which then answers 409. The reply status codes and bodies are defined by `openapi.yaml`'s
`/fill/search-area` entry.

**[SPEC]**
`POST /grid/review` takes `{grid, size, wordlists, theme}` (all but `grid` optional; `theme` is read only with `size`, and without it the CLI refuses the set as `INVALID_THEME`) and relays `crossword review`:
the grid's finished entries, those in no list first, then by score, lowest first, with the theme set's entries last,
the words it repeats, and `obscure_crossings`, the squares where two obscure entries cross. The route takes no line for
"obscure", so the command's default of 40 holds. Words of any score are listed, each entry with `rejected` (`true` for
a word scored 0 or less), and nothing is written. The editor asks when its `Review` tool
opens and on `Review again`, never on an edit. The reply status codes and bodies are defined by `openapi.yaml`'s
`/grid/review` entry.

---

## Theme Assistant

**[SPEC]**
`POST /assistant/next-step` takes `{grid, size, theme, wordlists, min_score, any_score_up_to}` (all but `grid`
optional, `size` needed with `theme`; the two scores read as for `POST /grid/check-fill`) and relays the `next` and
`steps` of `crossword grid-report --state` over the named lists. It replies `{step, text, note, steps}`: the step's name,
the whole line to show, the note the assistant follows for it, `null` for the step `theme`, and `steps`, the current step
of the construction, the one after it and the theme pool. It refuses and fails as `/grid/check-fill` does. It sends
nothing to Anthropic, so it answers whether or not the assistant can run. The editor asks for the block under the grid
whichever tool is open, and for the line of the assistant's panel while that panel is open.

**[SPEC]**
`POST /assistant/turns` may carry `next`, `{step, text}`, in place of `command`, to ask about that step. `message` is then
optional. The model is given the line, then the message if there is one, then the step's note unless the conversation
holds it. 400 `INVALID_REQUEST` answers `next` beside `command`, a `next` that is not an object with a `step` that has a
note and a `text` that is not blank, and a `message` that is there and is not a text. `GET /assistant/status` says whether
the assistant can run. Bodies, the turn's stream and status codes are defined by `openapi.yaml`'s `/assistant/` entries.

---

## Grid File Import and Export

**[SPEC]**
`POST /grid/import` takes `{text}`, the grid file's contents unparsed, and relays
`crossword import-grid`, and replies with the file's `theme` and `theme_cells` (the theme marks) when it has the keys.
`POST /grid/export` takes `{size, grid, clues, theme, theme_cells}` (`clues`, `theme` and `theme_cells` optional) and
relays `crossword export --format json -o -`, replying `{content}`, the file's text (#114). With `format`
`"html"` it relays `export --format html` instead and replies `{content, warnings}`: the puzzle page, or
the solution page when `solution` is `true`, and the CLI's sentences on entries with no clue,
clues written for other letters, clues that contain their answer and clues whose entry is gone. The CLI owns
both formats; the reply status codes and bodies are defined by `openapi.yaml`'s
`/grid/import` and `/grid/export` entries.

---

## Example Workflows

**[NOTE]**
These are illustrative curl sequences, not a substitute for `openapi.yaml`'s per-endpoint
schemas — field names should be checked there, not copied from memory.

### Pattern search → manual pick → autofill the rest
```bash
curl -X POST http://localhost:5000/api/pattern \
  -H "Content-Type: application/json" \
  -d '{"pattern": "?A?E", "max_results": 20}'

# ...update grid client-side with the chosen word...

curl -X POST http://localhost:5000/api/fill \
  -H "Content-Type: application/json" \
  -d '{"grid": [...], "size": 15, "min_score": 30}'
```

### Theme words → placement suggestion → locked fill
```bash
curl -X POST http://localhost:5000/api/theme/suggest-placements \
  -H "Content-Type: application/json" \
  -d '{"grid": [...], "size": 15, "theme": {"entries": [{"text": "Partner name"}, {"text": "Anniversary"}]}}'

curl -X POST http://localhost:5000/api/theme/apply-placement \
  -H "Content-Type: application/json" \
  -d '{"grid": [...], "placement": {"word": "PARTNERNAME", "row": 0, "col": 0, "direction": "across"}}'

# Fill with the theme entry locked (theme_entries survives the fill — see openapi.yaml AutofillRequest)
curl -X POST http://localhost:5000/api/fill \
  -H "Content-Type: application/json" \
  -d '{"grid": [...], "size": 15, "theme_entries": {"(0,0,across)": "PARTNERNAME"}}'
```

### Pause, edit, resume
```bash
curl -X POST http://localhost:5000/api/fill/with-progress \
  -H "Content-Type: application/json" -d '{"grid": [...], "size": 15}'
# → {"task_id": "abc123", "progress_url": "/api/progress/abc123", "ceiling_seconds": 480}

# Optional "locked_cells": [[0, 0], [4, 4]] fixes those cells' pre-placed letters during the
# fill. Absent = every pre-placed letter locked (an older client), [] = none,
# null = 400 INVALID_REQUEST. Schema: openapi.yaml AutofillRequest.

curl -X POST http://localhost:5000/api/fill/pause/abc123

curl http://localhost:5000/api/fill/state/abc123   # inspect saved state

# ...user edits the grid client-side...

curl -X POST http://localhost:5000/api/fill/edit-summary \
  -H "Content-Type: application/json" \
  -d '{"task_id": "abc123", "edited_grid": [...]}'

curl -X POST http://localhost:5000/api/fill/resume \
  -H "Content-Type: application/json" \
  -d '{"task_id": "abc123", "edited_grid": [...]}'
```

---

## Related Documentation

**[SPEC]**
- [`openapi.yaml`](./openapi.yaml) — authoritative endpoint, schema, and status-code reference
- [ARCHITECTURE.md](../ARCHITECTURE.md) — system architecture
- [CLI_SPEC.md](../specs/CLI_SPEC.md) — CLI command reference (the layer this API wraps)

**[?]**
A `BACKEND_SPEC.md` was referenced by earlier drafts of this document but is no longer part of
the maintained doc set — it was moved to `.archive/docs/BACKEND_SPEC.md` (commit `d3fea26`), and
a second, differently-named copy exists at `docs/archive/legacy-specs/BACKEND_SPECIFICATION.md`.
Both are archival snapshots (see the "frozen point-in-time" rule — their contents were not
re-verified for this rewrite); treat neither as current, and prefer `ARCHITECTURE.md` and this
document for anything still true today.

---

## Changelog

**[NOTE]**
- `POST /theme/placed` answers `places` beside `on_grid`: where each entry that is on the grid stands.
- `POST /assistant/next-step` answers with `steps` too. A theme entry may hold `must`, which `POST /theme/report` gives
  back.
- Added `PUT /theme/list`, which relays `crossword theme list-file`.
- Added `POST /theme/placed`, which relays `crossword theme placed`.
- `POST /grid/import` and `POST /grid/export` carry `theme_cells`, the squares with a theme mark.
- A fill's result, from the `complete` event of `/fill/with-progress` and from `/fill/resume`, has `ended`: why the
  run is over.
- `POST /theme/fit` takes `word`: the places of one word, with the corners searched for each. It can answer 409
  `SEARCH_REPLACED`.
- A place of `POST /theme/fit` has `edge_to_edge`. The stream of `POST /assistant/turns` has `tool` events of
  `theme_places` and `try_places`, and a `theme_report` result can give a candidate `places_in_grid`.
- Added the three `/wordlists/verdicts` routes. Commands run with word lists get `My verdicts` first; `GET /wordlists`
  leaves it out, and the routes that write a list refuse it. `/grid/review` marks each entry `rejected`.
- The stream of `POST /assistant/turns` has a `thinking` event, `{type, text}`: the model's summary of its thinking.
- Added `POST /assistant/next-step`, which relays the `next` of `crossword grid-report --state`. `/assistant/turns` takes
  `next` in place of `command`.
- Added `POST /theme/partner`, which relays `crossword theme partner`. `/theme/apply-placement` takes `mirror_ends`,
  the command's `--mirror-ends`.
- Removed `POST /theme/validate`. `/theme/suggest-placements` takes `grid`, `size` and `theme` in place of
  `theme_words`, `grid_size` and `existing_grid`; it, `/theme/apply-placement` and `/theme/short-entries` relay the
  CLI's `theme suggest`, `theme place` and `theme short-entries`.
- Audit S7 (`docs/dev/audit/ledger.md`): the overview names every route that does work in the
  Flask process, not only the wordlist ones, and the two `with-progress` routes that shell out
  without the adapter; `openapi.yaml`'s `AutofillRequest` and `GridRequest` match the routes.
- Rewrote as a HADS document. Removed the per-route endpoint table — it had independently
  drifted from both the code and from `openapi.yaml`; `openapi.yaml` is now the only place
  endpoints are enumerated.
- Added documentation for 10 endpoints that existed in code but were undocumented in
  `openapi.yaml`: `/constraints`, `/constraints/impact`, `/fill/cancel/{task_id}`,
  `/pattern/with-progress`, `/grid/verify-words`, `/grid/clean`, `/theme/validate`,
  `/wordlists/search`, `/progress/start`, `/progress/{task_id}/update`.
- Corrected the timeout status code for pattern search, normalization, and grid fill: all three
  were documented with distinct fabricated codes (`505`, `506`, `507`); the code returns `504`
  for all of them, and always has.
- Removed the `/fill/cancel/{task_id}` "not yet implemented, planned Phase 3.1" notice — the
  endpoint is implemented and working (`backend/api/pause_resume_routes.py`); the notice was
  false, not stale.
- Removed the fabricated production server URL and the `apiKey` security scheme from
  `openapi.yaml` — neither was ever built; there is no non-local deployment and no auth.
- Replaced the single flat `Error` schema (which matched no endpoint) with a `oneOf` of the two
  shapes actually returned by the code.
- Fixed the dead `BACKEND_SPEC.md` link.
