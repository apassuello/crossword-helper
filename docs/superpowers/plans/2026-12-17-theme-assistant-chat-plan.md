# The theme assistant's chat: backend and screen, first version (plan)

**Version 1.1** · Claude · 2026-12-17 · cut from [the theme-assistant spec](../specs/2026-12-13-theme-assistant-design.md)
at 0.1.13 (sections 4 to 6) to the first version of its Decisions 45 and 47. The spec decides; this page gives the order,
the proofs and the waits. Accepted by the owner on 2026-12-17 ("Yes", to "Do you accept this plan");
the theme knowledge was added at 14:30 the same day on his words (Decision 47), after that yes.

**What he gets.** In the theme panel, beside the set, a chat. He types "what could pair with these two?", sees the
reply arrive, sees each proposal as a row with its length and whether it pairs, checked by the command-line tool and
not by the model, and adds one to his set with a click. For advice on building or repairing a theme, the model opens a note
written from the craft sources, and he sees which one.

**Not in this version, built right after it** (Decision 45): the four command buttons, the notes on size and on freshness,
the set strip, the panel's width, the guide page.

## What it waits for

| Awaited | Blocks |
|---|---|
| Task 2 of [stage 1](2026-12-14-theme-assistant-stage-1-tasks.md), itself after the merge of `fix/red-cells-and-repeats` | Task 4 and step 2, which call `CLIAdapter.theme_find` <!-- docs-check: allow (Task 2 builds it) --> |
| [Task 4](2026-12-14-theme-assistant-stage-2-opening-tasks.md), one billed request, on the owner's yes | The loop, and whatever is tested with the stand-in for the model, since both are built to its record (Decision 33). The status route, the refusals before the stream and the screen for an assistant that cannot run do not depend on it |
| The owner's own try of the theme workbench (his "1A", 2026-12-17) | The screen's code, so the screen half of steps 1 to 3 |

**The code slot.** One session writes code at a time. The owner's order ("accept all", 2026-12-17 11:02) puts this first
version before milestone 2's core, so Task 2, Task 4 and these steps come next once the red-cells fix is merged.

If only the last wait is open, the backend halves of steps 1 to 3 are built first, proved with `curl -N`.

## Build, in this order

One session per step, tests first, one independent review at the end of step 3.

**1. Say something, get an answer.** The thinnest chat that works from the input to the model's edge and back.
- Backend: `GET /api/assistant/status`, `POST /api/assistant/turns` with its refusals, the loop without tools, the stream. <!-- docs-check: allow (this step creates them) -->
- Screen: the buttons `Set` and `Assistant`; the sentence on what is sent to Anthropic; the conversation, the input, Send; one plain sentence per missing item when the assistant cannot run.
- Also: the README's command that starts the app with the key; `requirements-assistant.txt` installed on the CI jobs for Python 3.10 and later; both routes in `docs/api/openapi.yaml`. The spec places that description in stage 3, but `backend/tests/test_openapi_contract.py` fails while a route has no entry. <!-- docs-check: allow (Task 4 creates the requirements file) -->
- Proved by: a message typed in a real browser, through the dev server, answered piece by piece by the stand-in; the status route with and without the package.

**2. Proposals as checked rows, advice from the notes.**
- Backend: `theme_report` and `theme_find` as tools, inputs checked before they run, list paths replaced by names, the limit of 12 rounds. `read_note` and the notes index in the basic system prompt, with Expand and Repair, already written and checked. <!-- docs-check: allow (this step creates the tools) -->
- Screen: one line per tool run that opens to its result; candidate rows; "Add to set", which calls `addThemeEntries` in `src/App.jsx` with the row's text.
- Proved by: in the browser, a scripted turn proposes two entries, one is added, and the Set view shows it; another opens a note, and the tool line names it.

**3. Stop, and everything that goes wrong.**
- Stop, "New conversation", a replaced document, a stream cut off, a declined or cut reply, each kind of API failure. A turn that does not end normally is marked "not remembered" and its message goes back in the input.
- Proved by: one test per row of the spec's sections 4.3 to 4.5; in the browser, Stop during a slow scripted turn, with the model's stream seen closed within about 4 seconds.

**4. Real requests.** The app started with the key, a few real theme requests, the prompt corrected on what they show.
Billed, so the owner runs them himself or says yes to a list of them first. Read for any length or pairing the model
states with no tool result behind it, for whether the right note was opened, and for whether the advice follows it.

**Beside the code, as text:** the notes Check and Prune, drafted as Expand and Repair were: a writer, a check for copied
runs, a second reader. They ship in this version if they are ready; no step waits for them.

## How it is put together

- `backend/assistant/` holds four modules: whether it can run, the loop, the tools, the prompt. The routes are a blueprint in `backend/api/`.
- **The loop runs in its own thread and hands events to a queue; the route's generator reads the queue.** A generator that waits on the model cannot write the keep-alive every 2 seconds, and without a write the backend never learns that the browser has gone (the spec's section 7, measured). When the generator is closed it sets a flag and closes the model's stream.
- The progress stream's queue is not reused: it has task ids and outlives its reader, and a turn has neither (Decision 25).
- One function opens the model's client. Tests and the browser runs replace that function; the app has no switch for a fake model. A script starts the app with the stand-in.
- The conversation and the running turn live in a hook that `src/App.jsx` calls, since `ThemeWordsPanel` is unmounted when it closes. A change of `docEpoch` ends them: after the page has loaded it changes only on New grid, Open saved and import (Decision 36).
- The stream is read with `fetch` in a new file of `src/api/`: `request` in `src/api/client.js` reads whole JSON answers only.

## Open until Task 4's record

The shape of the stand-in; the order and names of the model's stream events; its stop reasons; what `usage` holds,
hence what a turn costs; the effort level and the reply's length limit. No step fixes one of these before the record.

## Defaults on screen, Claude's, shown to the owner with the plan he accepted

The spec settles the rest of the screen, so there is no question for him here.
- The panel opens on `Set`, as today.
- Enter sends; Shift and Enter makes a new line.
- Replies are plain text with their line breaks; the prompt asks the model for no Markdown.
- Tool lines are closed until clicked; candidate rows are always open.
- Nothing on screen says what a turn cost. He gets the figure from Task 4's record.

## Merge requests

Stage 1 after Task 2. Task 4 with steps 1 to 3 as one, after the review. Step 4's corrections on their own.
