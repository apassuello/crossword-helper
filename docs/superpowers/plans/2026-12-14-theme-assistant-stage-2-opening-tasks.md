# The theme assistant, stage 2: its two opening tasks (draft)

**Draft 0.2** · Claude · 2026-12-14 · written from
[the theme-assistant spec](../specs/2026-12-13-theme-assistant-design.md) at 0.1.7, section 6; corrected
after one cold review the same day.
The spec's Decision 33: nothing of stage 2 is built on what these two tasks check before they are done. The
other tasks of stage 2 are written after Task 4 below, since the stand-in for the model is built to the shape
that task records. Their order and proofs are in [the chat's page of plan](2026-12-17-theme-assistant-chat-plan.md).

---

### Task 3: the stream proof (done)

Run on 2026-12-14 by the design session, ahead of stage 1, with a throwaway route and no file of the
repository changed. The result is the `[NOTE]` of the spec's section 7, and its one finding is in section
4.3: the keep-alive comment comes every 2 seconds. Nothing is left to do, unless the owner wants one of the four things
section 7's note lists as not measured run: another browser, `FLASK_DEBUG=1`, the backend reached without
the proxy, and a second stream open at the same time.

---

### Task 4: one real turn against the API (done)

Run on 2026-12-17 on the owner's "Paid requests or any paid tests and approved" (19:19), given before he had seen the script. The record is
`backend/tests/fixtures/assistant_turn.json`; `scripts/assistant_probe.py` wrote it. It shows:
- Every reply starts with a thinking block whose text is empty and whose signature is not. A sentence of text
  comes before the tool requests, as an ordinary text block.
- One reply can ask for several tools. A request's block starts with an empty input, which then arrives in
  pieces; the SDK's stream helper gives it parsed when the block stops.
- A reply that asks for tools stops with `tool_use`, the last one with `end_turn`. The stops of a declined
  and of a cut reply were not seen.
- The helper adds events of its own between the API's: `text`, `thinking`, `signature` and `input_json`.
  It also adds the finished block to `content_block_stop` and the whole reply to `message_stop`, so those two are
  recorded as the helper gives them, not as the API sends them.
- Replies sent back as plain JSON, as the view will send them, were accepted.
- `usage` holds the input, output, thinking and cache tokens of each request. The turn cost about $0.16, about four
  fifths of it input: the two long search results went out with each of the three requests after them. The
  script sets no prompt caching.

Nothing in the record contradicts sections 4.4 to 4.6 of the spec. After the run one phrase of the script was
corrected and the turn was not run again: the description of `theme_report` promised each entry's partner,
which the report does not name.

**Spec:** section 6, the second opening task; sections 4.5 and 4.6 for what a turn is and which tools it
has; Decisions 14, 15, 33 and 41; rule 8 of section 4.1 (credentials).

**Needs first:** stage 1's two tasks, since the turn's tools run `theme report` and `theme find` through the
adapter (`CLIAdapter.theme_report`, on `main` since slice 2, and `CLIAdapter.theme_find` with the shared
list function, from Task 2). Python 3.10 or later. The owner's yes at the time: it is one billed turn.

**This is a probe with one kept result, not a feature.** No route, no loop module and no view is built here.

**Files:**
- Create: `requirements-assistant.txt` with the SDK, pinned to the release the worker installs
- Create: a script under `scripts/` that runs one turn and writes what it saw: for each request, the list of stream event types in order, and for each content block its type and the names of its fields, with every value of free text replaced by its length. No key, no header and no request id is written
- Create: that record as a fixture under `backend/tests/fixtures/`, which the stand-in of the next tasks is built to; the one file this task adds under `backend/`
- Modify: `README.md`: the command that installs the assistant's package (Decision 16)

**How it is run:**
- The worker reads the SDK's current documentation for streaming, tool use and stop reasons before writing the script, and does not write it from memory. The model is the one Decision 15 names. The loop is written by hand on the Messages API with streaming and no beta loop helper (section 4.5)
- The key is read from the environment variable of section 4.2 and from nowhere else. An absent or empty variable ends the script before any request, with one line saying so
- The turn: the system prompt is one sentence; the tools are `theme_report` and `theme_find`, defined with a name, a description and the inputs of section 4.6's table (`candidates`; `word`, `at`, `lengths`), strict as that section says; the request sets effort itself and each next request replays the model's blocks unchanged, as section 4.5's note says; `theme_find` searches the lists Task 2's shared function gives and its result names them, so no path reaches the model (rule 3 of section 4.1); the message asks for two entries that could pair with a set of two given entries at size 15, each checked with the report tool. The script answers each tool request by running the adapter, and stops at the model's end of turn or after four rounds
- Before the first request the worker stops and reports the exact script and the model. The coordinating session asks the owner. The worker sends the request only on his yes

**Done when:**
- The record exists and names, for a turn with at least one tool round: the event types of a streamed reply, in order; how a tool request and its input arrive; the stop reason of a reply that asks for tools and of one that ends the turn; what the reply's usage holds
- A sentence in the worker's report for each place where sections 4.4 to 4.6 of the spec say something the record contradicts. The worker changes neither the spec nor the script to make them agree
- If the fourth round still ends with a tool request, the record is kept and the report says the stop reason of a reply that ends the turn was not seen; a second turn needs the owner's yes again
- `git grep -n "sk[-]ant" -- .` returns no line
- No free text in the record: `python3 -c "import json,re,sys;o=[];w=lambda x:[w(v) for v in (x.values() if isinstance(x,dict) else x)] if isinstance(x,(dict,list)) else o.append(x);w(json.load(open(sys.argv[1])));print([v for v in o if isinstance(v,str) and not re.fullmatch(r'[a-z0-9_.-]+',v)])" <record>` prints `[]`
- `scripts/docs-check.sh` and `scripts/check-guards.sh`: return code 0 for each

**Leaves alone:** `backend/` apart from the fixture, `cli/` and `src/`. `requirements.txt` and `setup.sh` (Decision 16).
