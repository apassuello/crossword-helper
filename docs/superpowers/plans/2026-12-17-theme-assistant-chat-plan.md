# The theme assistant's chat: backend and screen, first version (plan)

**Version 1.1** · Claude · 2026-12-17 · cut from [the theme-assistant spec](../specs/2026-12-13-theme-assistant-design.md)
at 0.1.13 (sections 4 to 6) to the first version of its Decisions 45 and 47. The spec decides; this page gives the order,
the proofs and the waits. Accepted by the owner on 2026-12-17 ("Yes", to "Do you accept this plan");
the theme knowledge was added at 14:30 the same day on his words (Decision 47), after that yes.

**What he gets.** In the theme panel, beside the set, a chat. He types "what could pair with these two?", sees the
reply arrive, sees each proposal as a row with its length and whether it pairs, checked by the command-line tool and
not by the model, and adds one to his set with a click. For advice on building or repairing a theme, the model opens a note
written from the craft sources, and he sees which one.

**Not in this version, built right after it** (Decision 45): the four command buttons and the notes on size and on
freshness, which are step 5 below; the set strip, the panel's width and the guide page, which are not built.

## What it waits for

Nothing. [Task 4](2026-12-14-theme-assistant-stage-2-opening-tasks.md)'s billed turn has run and its record is kept, and the
owner finished his own try of the theme workbench (his "1A" of 18:52), both on 2026-12-17.

**The code slot.** One session writes code at a time. The owner's order ("accept all", 2026-12-17 11:02) puts this first
version before milestone 2's core, so these steps come next. Task 2 of
[stage 1](2026-12-14-theme-assistant-stage-1-tasks.md), which step 2 calls, is built (2026-12-17).

## Build, in this order

One session per step, tests first, one independent review at the end of step 3.

**1. Say something, get an answer.** Built 2026-12-17. The thinnest chat that works from the input to the model's edge and back.
- Backend: `GET /api/assistant/status`, `POST /api/assistant/turns` with its refusals, the loop without tools, the stream. <!-- docs-check: allow (this step creates them) -->
- Screen: the buttons `Set` and `Assistant`; the sentence on what is sent to Anthropic; the conversation, the input, Send; one plain sentence per missing item when the assistant cannot run.
- Also: the README's command that starts the app with the key; `requirements-assistant.txt` installed on the CI jobs for Python 3.10 and later; both routes in `docs/api/openapi.yaml`. The spec places that description in stage 3, but `backend/tests/test_openapi_contract.py` fails while a route has no entry.
- Proved by: a message typed in a real browser, through the dev server, answered piece by piece by the stand-in; the status route with and without the package.

**2. Proposals as checked rows, advice from the notes.** Built 2026-12-17.
- Backend: `theme_report` and `theme_find` as tools, inputs checked before they run, list paths replaced by names, the limit of 12 rounds. `read_note` and the notes index in the basic system prompt, with Expand and Repair, already written and checked.
- Screen: one line per tool run that opens to its result; candidate rows; "Add to set", which calls `addThemeEntries` in `src/App.jsx` with the row's text.
- Proved by: in the browser, a scripted turn proposes two entries, one is added, and the Set view shows it; another opens a note, and the tool line names it.

**3. Stop, and everything that goes wrong.** Built 2026-12-17.
- Stop, "New conversation", a replaced document, a stream cut off, a declined or cut reply, each kind of API failure. A turn that does not end normally is marked "not remembered" and its message goes back in the input.
- Proved by: one test per row of the spec's sections 4.3 to 4.5; in the browser, Stop during a slow scripted turn, with the model's stream seen closed within about 4 seconds.

**4. Real requests.** Done 2026-12-18. The app started with the key, a few real theme requests, the prompt corrected on what they show.
Billed, so the owner runs them himself or says yes to a list of them first. Read for any length or pairing the model
states with no tool result behind it, for whether the right note was opened, and for whether the advice follows it.
- Proved by: the requests sent through the app in Firefox, each in a new conversation, then one conversation of two messages, on the owner's yes to their list; Stop pressed during one. What they showed is under "Found by step 4".

**5. The command buttons, the last two notes, the wait after a look-up.** Built 2026-12-18, after the first version (Decision 45).
- Backend: the four commands' texts in `backend/assistant/commands.py`; the status route lists each with its `id`, `label` and `needs`; a turn takes `command`, puts its text before the message, and is refused when what the command needs is missing.
- Screen: the buttons above the input, each off while what it needs is missing and all off while a turn runs; a command's name in its turn; the waiting line after a look-up ("Found by step 4", the ruling). A set whose every entry is set aside counts as empty, as the Set view counts it.
- Text: the notes `size` and `freshness`, drafted as the others were (a writer, a check for copied runs, a second reader), and the row M1-S5 in `docs/resources/SOURCES.md`.
- Proved by: tests seen failing first; in Firefox against the stand-in, each button's off states, a command sent with nothing typed, Expand with text, a plain message on the same set that opens no note, the waiting line, Stop pressed while it showed; with every entry set aside the three set buttons off, and on again once one entry is brought back. The stand-in's reply after a look-up now comes whole after a silence, as the API's did.
- Not shown: the stand-in opens the note `expand` for every command, so no run shows a command reaching the note of its name; its text names that note and a test reads the text. The four command texts and the two notes have not been tried on the real model: no billed request was approved for this step. Tried in part since: "Found by the owner's own try".

**Beside the code, as text:** the notes Check and Prune, drafted as Expand and Repair were: a writer, a check for copied
runs, a second reader. Both are in this version (2026-12-17).

## How it is put together

- `backend/assistant/` holds four modules: whether it can run, the loop, the tools, the prompt. The routes are a blueprint in `backend/api/`.
- **The loop runs in its own thread and hands events to a queue; the route's generator reads the queue.** A generator that waits on the model cannot write the keep-alive every 2 seconds, and without a write the backend never learns that the browser has gone (the spec's section 7, measured). When the generator is closed it sets a flag and closes the model's stream.
- The progress stream's queue is not reused: it has task ids and outlives its reader, and a turn has neither (Decision 25).
- One function opens the model's client. Tests and the browser runs replace that function; the app has no switch for a fake model. A script starts the app with the stand-in.
- The conversation and the running turn live in a hook that `src/App.jsx` calls, since `ThemeWordsPanel` is unmounted when it closes. A change of `docEpoch` ends them: after the page has loaded it changes only on New grid, Open saved and import (Decision 36).
- The stream is read with `fetch` in a new file of `src/api/`: `request` in `src/api/client.js` reads whole JSON answers only.

## Settled by step 1

Claude's choices where the spec and this page left them open; none is the owner's ruling.
- Effort `medium` and at most 16,000 tokens a reply, as in the recorded turn. Prompt caching is on, and marks the last block of each request.
- The stand-in is a local server that speaks the API's stream, so the real SDK and a real connection are part of the tests. `scripts/assistant_stand_in.py` starts the app on it.
- Stopping shuts the connection's socket down. Closing the SDK's stream from another thread was tried: the thread that reads it stays blocked.
- A reply counts as ended only when its stop reason has arrived. A connection that drops raises the SDK's `APIConnectionError` (step 1 had recorded a quiet end, which came from a stand-in that did not chunk its stream as the API does; corrected in step 2).
- Every failure is one `error` event with the code `ASSISTANT_FAILED`.
- A stop before the API has begun to answer takes effect when it begins: until then there is no connection to shut down.

## Settled by step 2

Claude's choices where the spec and this page left them open; none is the owner's ruling.
- An input that fails its check goes back to the model as an error and gives no `tool` event, since nothing ran.
- A candidate is one line of text: "Add to set" adds one entry for each line, so a text of two lines is refused.
- A tool that breaks or takes too long is a failed run, in plain words, and the turn goes on.
- A row reads "in your set" in place of its button once the set holds its exact text. Its length and status stay those of the report.
- A partner is named as in or not in the set by the set on screen now, so the words change when the partner is added.
- "Add to set" is off whenever the workbench's own controls are, so also during Apply All.
- A turn that ends with `limit` shows one line saying so.
- A note opens as it is written, with its Markdown marks and its source marks.
- After a tool round the loop forgets the stream it has read. A stop that cut the idle connection made the SDK send the next request a second time (seen on the stand-in, which keeps its connections as the API does).

## Settled by step 3

Claude's choices where the spec and this page left them open; none is the owner's ruling.
- The kind of a failure is in the event's message, as section 4.5 says; the code stays `ASSISTANT_FAILED` for all. Nothing the API says is repeated on screen or in the log.
- The API has no code for a prompt that is too long, only the words "prompt is too long" in its documentation, so those are looked for. Should they change, the line gives the status and no advice. A reply that fills the model's window, the stop reason `model_context_window_exceeded`, gets the same advice.
- An error in the middle of a reply comes with the status 200, so it is told by its type.
- A spending limit can come as "too many requests", so that line names both. A billing problem has a line of its own.
- The message is put back before whatever was typed meanwhile, on a line of its own, so neither is lost.
- A refusal before the stream does not say "not remembered": nothing was sent to the model.
- "New conversation" shows once something was said, and asks nothing before it clears. It keeps what is typed in the input, as a replaced document does, and does not put a stopped message back.
- Stop and "New conversation" leave the keyboard in the input.
- Not handled: a stop while the SDK waits to send a refused request again (it does so twice, for "overloaded" and the like) does not cancel that request. It is ended when the API begins to answer.

## Found by step 4

The real requests of 2026-12-18, on an invented set (BLACK DIAMOND, QUEEN OF HEARTS; six entries for the request on pruning).
Each is a single run: what one answer showed, not how often it happens.

**Held in every answer read.** No length, pairing or "it is in the lists" without a tool result behind it. The note that
fits was opened (Repair, Expand, Check, Prune) and the advice followed it. No Markdown. A search that was cut was said to be cut.

**Corrected in the prompt.**
- With three entries of one length the model said that every entry had a partner: the report marks an entry `paired` as soon as one other has its length. The prompt now says what the status means.
- Revealers were offered as "not checked yet". The prompt now counts a revealer as an entry that is proposed. The re-run offered no revealer, so this one is not seen again either way.
- With six entries that each end in a card suit, the model would not say which to drop before it was told the idea: it read the notes' "do not suggest one" as "say nothing of what the set shares". The prompt now has it say what it sees, ask, and advise on that reading, saying that the advice rests on it. That is the owner's ruling of 2026-12-18; it beat naming the idea, asking, and holding the advice until his yes. The Prune note's idea test allowed only an idea the constructor already holds and now allows this one too: one line of ours, changed without the notes' own check (writer, copied runs, second reader). The other notes are unchanged.

The re-runs of three requests on the corrected prompt showed the first and the third corrected. The third was sent once more
after the ruling's wording went in: the answer named the four card suits as its guess, asked whether that is the idea, said
that its advice rests on it, and said which entries to drop.

**Seen once, not corrected.** That last answer said that both lengths of the set, 12 and 13, are even, so that no entry could
stand alone in the centre and one entry of each length had to go. The report gave the lengths; the mistake is in what the
model drew from them. The next answer on the same set, to another question, said that a 13 can stand in the centre.
It was the first real use of the prompt's sentence on the centre. The prompt is left as it is: a correction needs one more billed
request to show that it holds, and none is approved.

**Left as it is.** The model repeats the rows' entries and lengths in its text, where the prompt asks for the reasons only.

**A reply that follows a tool round arrives whole, not as it is written.** Seen first in the browser, then measured
outside it with the loop's own client and settings. The request that carries tool results got the start of its thinking
block after about a second, then nothing, then all of its text in one piece with the end of the message, 6 to 10 seconds
later. A first request with no tool round before it streamed its text over 3 to 4 seconds.
- Every late reply answered a request whose last message carries tool results. A second message of a conversation was sent after a first that ran three tool rounds: the API took the history as the browser hands it back, nine messages with the new one, and the reply, which needed no tool, streamed. Its first text came 1.5 seconds after the request went out and the rest over the next 4.6 seconds, on screen as in the backend. So the late text goes with the tool round just before the reply, not with tool results further back in the conversation. One conversation.
- It did not change with: `strict` off, no compression, the thinking summary on, the thinking block taken out of the history, short tool results, a fresh connection, the main thread in place of the turn's own. Effort and `cache_control` were not varied.
- The platform's page on thinking calls grouped delivery expected while thinking is on, and this model's thinking cannot be turned off. The loop holds nothing back.
- So for a request that runs a tool first, as most theme requests do, the constructor sees the tool lines and the rows as they happen, then "Thinking…", then the whole answer at once. "Sees the reply arrive", at the top of this page, holds only for an answer whose own turn runs no tool.
- Stop works against the API: pressed while "Thinking…" showed, the backend shut the open stream's socket down within 4 seconds, the turn ended, and no request was sent again. A stop can hardly land while text is on its way, since the text comes with the end.
- The owner's ruling of 2026-12-18: after a look-up the waiting line says that the answer is being written and arrives in one piece, in place of "Thinking…". It beat leaving the screen as it is with a sentence in the guide, and looking further, which would cost more billed requests where the platform's page calls this delivery expected.
  Built in step 5, in these words: "Working on the answer. It will arrive in one piece." They leave out "is being written": the line stands under the turn's last tool row, more look-ups may follow that row, and the view cannot tell which one is the last. Claude's wording, among the defaults the owner approved with the step's plan on 2026-12-18 ("The rest is approved").

The scripts and what they printed are kept beside the handoff log, under `artifacts/step4-real-requests`, which is not tracked. The last three requests are in `tally-real-2.jsonl` there, their answers as shown on screen in `answer-6c-screen.json` and `answer-two-message-screen.json`.

## Found by the owner's own try

On 2026-12-19 the owner used the chat on a theme of his own, in the app with the key, with the four buttons and the notes
`size` and `freshness` in place. One conversation of five turns. The theme and its entries are left out here on purpose. His
words on it: "Seems to be working pretty well tbh".

**Seen.** Four turns ended normally, each in under 35 seconds. One of them outlived a failed request: the SDK sent it again by itself.
The first, from Expand, is the only answer that was checked: its lengths and pairings were right, and so was what it said of the centre.
- It proposed five entries of 65 letters in all and did not say that this is more than the note `size` gives as usual for a grid 15 wide. It had not opened that note, and he had not asked about size.
- It widened a remark in a note, on a word that every entry repeats, to a word that two of its five entries shared.

**A request that got no answer.** The fifth turn was Check. The model asked for the note `check`, so the button reaches the note of its name.
The next request was accepted (status 200) and then nothing came. After 300 seconds the turn ended with "There is no connection to
Anthropic, or it was lost."
- The 300 seconds are the SDK's own limit on a silent stream, which holds while the client is opened without a `timeout`, as `open_client` does.
- The sentence is wrong for this case. The SDK's timeout error is a kind of connection error, and `_what_failed` has one sentence for both.
- Nothing on screen suggested pressing Stop during the wait. Whether the request was billed is not known.
- Seen once. No shorter limit and no other sentence is decided.

**Not established that day.** The second and third turns each opened a note too, and the record does not say which; their
answers were not read for this page. So no answer from the buttons Check, Repair and Prune has been checked, nor one that rests on `size` or on `freshness`.

## The grid stage on the real model

On 2026-12-19 seven requests went through the turn route to the real model, approved by the owner from a list with its cost
("sure"), on invented themes and grids: Place theme; Black squares on three full-width entries and no black square; "Look at
the grid now, what would be the next steps ?" with those squares added; Black squares on a finished pattern that one placed
word had made a dead end; then Check, Repair and Prune. All seven ended normally. Together they cost under a dollar.

**Seen.**
- Each opened the note of its name, and the typed question looked at the grid again before it answered.
- In the second and third answers every number checked against `grid-report` was right: the columns without a word before and
  after, the words left, the counts.
- Black squares tried sets that did not help, said so, and ended on the set it proposed. On the dead end it named the placed
  word as the cause, tried one pair, rejected it and proposed none.
- Check found the entry whose key word stands at the other end; Repair gave an inflected form for the centre and partners of the
  missing length, each checked; Prune grouped the set by length and said which entry to drop first.

**Corrected from it.**
- The first answer had headings in Markdown bold. The prompt's rule now names the long answer in parts; none of the six after
  it had any.
- The view offered the last squares that went in, so it would have offered the pair the assistant had rejected. The last look of
  the turn now decides.

**The limit on a silence.** The longest silence was 20 seconds, before a reply of 2,320 tokens. At that pace 60 seconds hold a
reply about three times as long, so the limit stays.

**Not established.** Nobody has followed the advice to a filled grid. An answer that rests on `size` or `freshness`, a 21x21 grid
and the correction to the view on the real model are not tried.

## Settled by Task 4's record

The record, `backend/tests/fixtures/assistant_turn.json`, gives the stand-in its shape: the events and their order, the two
stop reasons seen, and what `usage` holds. The model answered with a Markdown table, so the prompt has a line against Markdown.

## Defaults on screen, Claude's, shown to the owner with the plan he accepted

The spec settles the rest of the screen, so there is no question for him here.
- The panel opens on `Set`, as today.
- Enter sends; Shift and Enter makes a new line.
- Replies are plain text with their line breaks; the prompt asks the model for no Markdown.
- Tool lines are closed until clicked; candidate rows are always open.
- Nothing on screen says what a turn cost. He gets the figure from Task 4's result.

Step 5's, Claude's, each with what it rests on:
- The status route says what each command needs, so the view holds no list of its own. Among the defaults the owner approved with the step's plan on 2026-12-18 ("The rest is approved").
- A command's name is shown in its turn, above what was typed with it. A default of the build plan of 2026-12-18 12:46; the lane's handoff notes, which are not tracked, record his "go" to that plan. It was not in the list he approved at 14:24.
- A button that is off says why when the pointer rests on it. Shown to nobody before it was built.
- A set whose every entry is set aside counts as empty for Repair, Check and Prune. Decided while building, after the browser showed the three buttons on beside "0 in the set". Put to the owner on 2026-12-18 with his review's two findings, against taking the rule out of the view and the route: his "go" took the recommendation, that it stands. The hook's guard has had the same rule since.
- The note `size` is longer than its brief's 600 words (`wc -w backend/assistant/notes/size.md`). Shown to the owner on 2026-12-18 as a default; not overruled.

## Merge requests

Stage 1 after Task 2. Task 4 on its own, since it was done before the steps began. Steps 1 to 3 as one, after the review. Step 4's corrections on their own. Step 5 on its own.
