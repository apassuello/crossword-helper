# The theme assistant: specification

**Version 0.1.33** · Claude with Arthur Passuello · 2026-12-27 · status: proposed by Claude, except where the
owner's words are quoted. Read by agents at 0.1.0, at 0.1.1 for what could be cut, and whole at 0.1.2. The owner has
ruled on summaries of it, the last on 2026-12-19, and has not read this text. Covers the `theme find` command and the chat,
which has its own place in the tool rail. It is built after slices 3 and 4 of milestone 1 (Decision 6).

---

**What this document answers**

- What is settled for the theme assistant, and by whom?
- What must `theme find` do?
- What must the chat's backend and its view do?
- In what order is it built, and what proves each stage?

The milestone-1 spec (`2026-12-11-milestone-1-theme-set-design.md`) has a row "5 Theme helpers". This document replaces what that row describes; section 7 says how. The
outside dependency is decided in
[ADR-0007](../../adr/0007-the-theme-assistant-is-an-optional-part-that-calls-an-outside-service.md).

---

## AI READING INSTRUCTION

Read `[SPEC]` blocks for what the code must do. Read `[NOTE]` only for context. `[?]` blocks are proposals
nobody has ruled on, or facts nobody has checked. Sentences in quotation marks are the owner's words, with
their date. Decisions are numbered once across the document. Code that implements one cites it with its
section, as "Decision N (theme-assistant spec, section 3)". Tasks are not in this document: they are written
after it is reviewed, when the assistant is next to be built.

---

## 1. What is settled

**[SPEC]**

Ruled by the owner on 2026-12-13: Decisions 1 to 4 at 15:20 and 15:27, Decisions 5 to 10 at 17:25, and the decisions
of the second and third tables at 18:37 and 19:48. The fourth table he ruled on 2026-12-14. "What it beat" names the other options he was shown; "not recorded" means the
record of that exchange does not name them.

| # | Matter | The owner's words | What it beat |
|---|---|---|---|
| 1 | The assistant starts from a settled theme idea | "I don't need help to find the idea itself, let's drop that." | Help with finding the idea (`docs/out-of-scope/theme-idea-finding.md`) |
| 2 | The interface is a chat in the app; the provider is Anthropic only; its scope is the theme task | "Why not integrate a chat tab, which would require an API key to work (only support anthropic for now) and implement (or integrate it) commands, KB, skills, tools that would help with the whole task ? (theme related task)" | Not recorded |
| 3 | Letter work is done by tools; knowledge is kept per sub-task and fetched when needed | "we'll implement tools that may help claude with that like you said. Along with skills or commands to access excerpts of the KB that are relevant to each of the different kind of sub-tasks it could help us with." | Not recorded |
| 4 | The conversation loop runs in the Flask backend with the Anthropic Python SDK, as a first try | "2. let's try A first yes" | Managed Agents; the Claude Agent SDK (ADR-0007) |
| 5 | The assistant is an optional install that needs Python 3.10 or later; the core stays on 3.9 | "1. a and install python 3.10 (or later) on this machine" | Raising the whole project to 3.10; pinning an old SDK release (ADR-0007, `docs/out-of-scope/python-3-10-floor-for-the-assistant.md`) |
| 6 | The assistant is specified now and built after slices 3 and 4 | "6. b" | Building it before the workbench (`docs/out-of-scope/theme-assistant-before-the-workbench.md`) |
| 7 | The knowledge base is tracked notes in our own words, each naming its sources | "2. a" | Excerpts kept on one machine (`docs/out-of-scope/knowledge-base-of-source-excerpts.md`) |
| 8 | The chat is a second view in the theme panel, built so it can be mounted elsewhere. Decision 58 replaces the part on the view in the theme panel | "3. a" | Its own entry in the tool rail; a wide drawer over the grid |
| 9 | Build order: the tools, then the harness and the interface, then the knowledge and the real chat | "Build the tools first, then the harness/scaffolding/interface, then the business logic and actual chat." | The chat's first slice before `theme find`; two code writers at once |
| 10 | The Assistant view uses the app's bench look and the Set view is left as it is; the panel's width can be changed in the browser | "5. a, make the window's size editable in the browser too (e.g. widen the column or something)" | Restyling both views; a fixed 450px |

At 18:37 the owner answered a list of Claude's recommendations with "as your recommend". Those three words
are all he said: each row below gives one recommendation in Claude's words, as it was put to him in summary.
A number below 25 is a proposal of version 0.1.1 that he ruled on; the others are new.

| # | Ruled, as recommended | What it beat |
|---|---|---|
| 14 | The API key comes from one environment variable and from nowhere else | The sign-in that `ant auth login` stores, as a second source; a key field in the app (`docs/out-of-scope/assistant-credentials-from-a-sign-in-or-a-key-field.md`) |
| 16 | The assistant's package is installed by a command the README names | `setup.sh` installing it unasked when Python is 3.10 or later (`docs/out-of-scope/assistant-package-installed-by-the-setup-script.md`) |
| 17 | A running turn can be stopped | No Stop, a turn being bounded by its tool rounds alone (`docs/out-of-scope/thinner-assistant-view.md`) |
| 20 | A request Anthropic's safety filter declines ends the turn | Anthropic's beta setting that runs it again on another of its models (`docs/out-of-scope/second-model-run-after-a-declined-request.md`) |
| 25 | A turn is one request: the message goes up and the reply streams back on it. Stop is the browser ending that request | A request to start, a second to listen and a third to stop, with a turn id and a timer for a stream nobody reads, which was proposal 24 (`docs/out-of-scope/assistant-turns-and-conversations-kept-by-the-backend.md`) |
| 26 | The view holds the conversation and sends it with every turn. The backend keeps none | The backend keeping the 20 most recently used, which was part of proposal 23, or keeping one (the same note) |
| 27 | `theme find` searches lists and does not read the set | An option that marked each row as in the set or as a partner for an unpaired entry (`docs/out-of-scope/theme-find-reading-the-set.md`) |
| 28 | `theme find` keeps its own reader of list lines | The fill loader's `WordList.parse_line` (`docs/out-of-scope/theme-find-on-the-fill-loaders-line-reader.md`) |
| 29 | The Assistant view shows the set above the conversation | No strip, the set being seen in the Set view only (`docs/out-of-scope/thinner-assistant-view.md`) |
| 30 | The panel's chosen width is kept across reloads. There is no double-click reset and no resizing from the keyboard | A width that is not kept; the reset and the keyboard path of version 0.1.1 |
| 31 | The command buttons' texts are kept in the backend, beside the notes | Texts held in the view, the backend knowing only the message (`docs/out-of-scope/thinner-assistant-view.md`) |
| 32 | A `theme find` result has no count per label, and a note being read is reported as a tool event | The count per label and the note event of version 0.1.1 |
| 33 | Stage 2 starts with a proof of the stream on the project's own server and with one real turn against the API | The real turn at the end of stage 2 |

At 19:48 the owner answered five questions, each put to him with its options. His words are quoted in full.
The matter and the options are in Claude's words.

| # | Matter | The owner's words | What it beat |
|---|---|---|---|
| 11 | `theme find` gets an HTTP route in its first cut, with its API description and its tests, though nothing in the browser calls it yet | "1. b" | No route until a screen needs one, which Claude had proposed and recommended (`docs/out-of-scope/theme-find-without-a-route.md`) |
| 15 | The model is `claude-opus-5-5`, set in one place in the backend (the default since Decision 62, which lets the constructor choose) | "2. a" | `claude-sonnet-5-5` first, at half the price |
| 18 | Only a turn that ends normally is remembered: the view takes the conversation only from a turn that ends with `end`. A turn that is stopped, fails, is declined or is cut off stays on screen, marked as not remembered, and its typed message returns to the input. Such a turn loses the tool work it did, and asking again pays for it again | "5. a" | Keeping a turn that ended early, cut back to its last finished step (`docs/out-of-scope/remembering-a-turn-that-ended-early.md`) |
| 21 | The chat searches `broda.owl` as well as the lists selected for autofill | "3. a" | `broda.owl` alone (`docs/out-of-scope/assistant-searching-the-phrase-list-alone.md`) |
| 35 | Expand has no stated limit: this document does not rule on whether the model proposes ideas when it expands | "4. c - I don't care if the model ends up doing that, I want us to focus on making sure it does the others things we want it to do. This is a non-issue." | A stated limit, that Expand proposes no ideas, which was proposal 34 of version 0.1.3; no Expand command (`docs/out-of-scope/theme-idea-finding.md`) |

On 2026-12-14 at 11:54 the owner answered a list of thirteen choices Claude had made itself with "Accept
all". Three were put to him with their other option and Claude's recommendation, ten as defaults. Those two
words are all he said on them: each row below is in Claude's words, as it was put to him. Numbers 12 to 23
were proposals of earlier versions. Decision 36 is new in version 0.1.5. Decisions 37 to 43 were already in
the text of versions 0.1.3 and 0.1.4, without a number.

| # | Ruled, as put to him | What it beat |
|---|---|---|
| 12 | `theme find` labels an entry that is exactly the word as `exact` | No other option was put to him. The other choice is two labels and no way to ask "is it in the lists" |
| 13 | `theme find` folds entries with the same grid form into one row | No other option was put to him. The other choice is one row per list line, most phrases then appearing twice: spaced from `broda.owl`, run together from another list |
| 19 | A candidate row has "Add to set" and no Copy action. How the set takes the candidate is fixed with slice 4's section | No other option was put to him |
| 22 | The view has four command buttons: Expand, Repair, Check, Prune, one per sub-task that has a method in the craft sources (section 4.6) | Fewer buttons, or none, the constructor typing every request (`docs/out-of-scope/assistant-with-fewer-command-buttons.md`) |
| 23 | A conversation has no length limit of its own. When the API refuses one for length, the turn fails with a message that says to start a new one | No other option was put to him. The first cut does not summarise or trim |
| 36 | Replacing the document, by New grid, Open saved or an import, stops a running turn and starts a new conversation. Decision 61 amends the new conversation: the one before is put away with its document | The conversation and its candidate rows staying, so that a row could be added to another puzzle's set (`docs/out-of-scope/assistant-conversation-kept-across-a-replaced-document.md`) |
| 37 | The system prompt tells the model to run the report tool on every entry it proposes, so that each proposal is a row with checked facts (section 4.6) | Proposals in plain text, checked only when the constructor asks (`docs/out-of-scope/assistant-proposals-shown-unchecked.md`) |
| 38 | The model may ask for tools 12 times in a turn, and a thirteenth request ends the turn (section 4.5) | No other option was put to him |
| 39 | A tool already running when a turn is stopped is left to finish, and its result is dropped (section 4.3) | No other option was put to him |
| 40 | While a turn runs the command buttons are disabled, and "New conversation" stops the turn first (section 5) | No other option was put to him |
| 41 | The key's variable is the one section 4.2 names, and an empty value counts as absent | No other option was put to him |
| 42 | `broda.owl` is named `broda` in results (section 4.3) | No other option was put to him |
| 43 | The `theme find` route searches the lists the chat's tool searches, `broda.owl` included, through one function (section 3.5) | No other option was put to him |

Put to the owner on 2026-12-14 at 14:57, with the project's rule that the CLI holds the logic, what the spec
said and the gap; he answered at 16:31 "4. b".

| # | Matter | The owner's words | What it beat |
|---|---|---|---|
| 44 | The `theme find` route checks only that `lengths` is an array; it hands `at`, each `lengths` value and `max_results` to the command as text, and the command judges them (section 3's `[?]` block) | "4. b" | The route checking the type of every option itself, a second checker beside the CLI's (`docs/out-of-scope/theme-find-route-checking-option-types.md`) |

On 2026-12-17 at 10:49 the owner answered three choices, each put to him with its other option and Claude's
recommendation, with "1a 2b 3a". His second answer keeps Decision 11 as it stands: the `theme find` route is
built with stage 1, where Claude had recommended building it after the first version.

| # | Matter | The owner's words | What it beat |
|---|---|---|---|
| 45 | The first version he uses is the chat with its tools and its basic instructions; the notes, the command buttons, the set strip, the panel's width and the guide page follow right after it (section 6). Decision 47 replaces the part on the notes | "1a" | Everything built before he uses it |
| 46 | The notes are drafted now, beside the code, Expand and Repair first | "3a" | Drafting them later |

On 2026-12-17 at 14:30, told that the plan of the chat put the notes and the buttons right after the first version,
the owner changed that in the window of the session that coordinates the repository's lanes, which passed his words on.

| # | Matter | The owner's words | What it beat |
|---|---|---|---|
| 47 | The first version holds a baseline of theme knowledge | "The whole point of the chat is for it to be "expert" or at least have access to knowledge to help build the theme word list. SO we should have at least a baseline of that in the first version we deliver" | The notes right after the first version, which was part of Decision 45 |

What the baseline holds is Claude's proposal, in section 6: the notes Expand and Repair and the tool that reads them,
with Check and Prune if they are ready.

On 2026-12-19 the owner widened the assistant from the theme to the start of the grid. He had written at 19:26: "no
intuitive guidance on the first steps for filling the grid and start the black square patterns, there's a good start with
the theme work and assistant and stuff. But some know how and advice regarding the best / optimal placement for the first
words (with respect to crosswoard building patterns and best practice in general) would be welcome". Decision 48 is the
first of four choices put to him together at 19:30, which he answered with three words; Decision 49 he answered at 20:05.

| # | Matter | The owner's words | What it beat |
|---|---|---|---|
| 48 | The guidance for placing theme entries and for black squares lives in the chat, which can look at the grid: two notes in our own words, a button for each, and a time limit with a message for a request that goes silent. It widens the scope of Decision 2 and adds two buttons to the four of Decision 22 | "sure let's go" | A static guide beside the grid (`docs/out-of-scope/grid-guidance-as-a-static-guide.md`) |
| 49 | Black squares the assistant has tried go into the grid with one click on `Add these squares`, mirror squares included, as one Undo step | "Sure, go with A" | Text only, the constructor clicking each square (`docs/out-of-scope/assistant-squares-as-text-only.md`) |
| 50 | The assistant can try opening black squares that are in the grid, alone or with new ones (a move), and the view shows beside the button what the check found in the try, from the tool's result. The one button makes the tried move, opening squares included | "sure", 2026-12-21 12:18, to "Should `worker-session-1` start building part 2 now, so the assistant can try opening and moving squares and the app shows its verdict beside the button?"; then "Default to all", 2026-12-21 13:46, to nine questions that each showed one option as recommended, the first being "May the assistant's button open black squares, not only add them?" with "a: always your click, and the button does exactly what was tried, opening squares and later placing words included" (both as the coordinator session reports them) | A try that only adds, the model's sentence being all the constructor has for a move. A button that only adds while a move is said in words (`docs/out-of-scope/assistant-button-that-only-adds.md`). The assistant changing the grid itself while it answers (`docs/out-of-scope/assistant-changing-the-grid-itself.md`) |

On 2026-12-21 the owner asked, in the argument of his handoff command in the coordinator's tab, for work on the assistant
while the crossword is being built. Decision 51 is that argument. Decisions 52 and 53 are two of the rows of a table put
to him in the tab of `worker-session-1`, which he answered with two tokens, "5a 7a", at 19:13.

| # | Matter | The owner's words | What it beat |
|---|---|---|---|
| 51 | The grid's state goes with every message the constructor sends, in words, and stays in the conversation as sent | "the state of the grid should always be provided, along with the list of words and their placement", 2026-12-21 12:55, coordinator tab, part of the argument of his handoff command: "We need to have a session working on improving the assistant workflow / interactions WHILE building the crossword. Including suggesting adding theme words, lack squares, etc. Something more intuitive and better integrated (e.g. the state of the grid should always be provided, along with the list of words and their placement)" | The grid seen only when the assistant looks at it with `grid_report` |
| 52 | The effort is `high` (the default since Decision 62), and a request silent for `SILENCE_SECONDS` (120) ends | "Default to all, for q9 cost is secondary, performance is more important", 2026-12-21 13:46, coordinator tab (as the coordinator session reports them); then "5a 7a", 2026-12-21 19:13, `worker-session-1`'s tab, to a table whose row 7 read "How hard the assistant thinks (effort)", with the options "a. `high`, with the limit at 120 s" and "b. Keep `medium` and 60 s" | Effort `medium` with 60 seconds (the note of section 4.5 as written on 2026-12-13). A more powerful model (Fable 5.2) is not part of it |
| 53 | The conversation is cached for an hour, and a cache write is priced at that rate | "5a 7a", 2026-12-21 19:13, `worker-session-1`'s tab, to row 5 of the same table, "How long the assistant's prompt cache lasts", with the options "a. One hour" and "b. Keep five minutes" | The five-minute cache; and, before that, replacing the old looks by one line (withdrawn: the documentation names editing earlier messages as a case that breaks the model's thinking) and having the API clear the old looks (dropped 2026-12-21 at 14:12: no saving over the one-hour cache) |
| 55 | The grid's state counts the words the box beside the line under the grid counts: with a minimum score ticked, those of that score or more, short entries by the cut-off. The state and every look say which words they counted | "go, A, and post the replies after the fix", 2026-12-22 13:00, `worker-session-3`'s tab, to "A: the summary sent to the assistant follows the minimum-score box (recommended). B: it counts words of any score." | The state at any score, as slice 1 built it (`docs/out-of-scope/assistant-state-at-any-score.md`) |

On 2026-12-21 the owner was asked what the assistant should get for the fill, and answered twice: "I would lean toward A for 1"
at 17:33 and "D1 - 2" at 19:47. Both answers, and the options they chose among, are as the design of the lane
`worker-session-4` for help with the fill records them (2026-12-21); the lane that wrote this row did not see the question of
17:33. That a lean is the ruling is that design's reading, and Claude's here. Decision 54 is both answers.

| # | Matter | The owner's words | What it beat |
|---|---|---|---|
| 54 | The assistant's scope widens, in words, from the theme and the start of the grid (Decisions 2 and 48) to the order and the method of the fill: where to start, how to work an open corner, what to do at a dead end, what to look at on a full grid. The fill's know-how reaches him first as four notes the assistant reads, `fill-order`, `open-corner`, `fill-dead-end` and `full-grid`, written now, and the notes send him to the app's own list of the words that fit the selected entry for the words themselves. The assistant names no word to enter and changes nothing in the grid. No command button for the four notes on the first day | "I would lean toward A for 1", 2026-12-21 17:33; "D1 - 2", 2026-12-21 19:47, which chose option 2 of the design's D1: notes that send him to the app's own word list | Waiting for the seventh slice of the assistant design to write the know-how (the alternative, as that design records it). For D1: notes alone (option 1); option 2 plus a read-only words tool (option 3, which a small paid try is to decide later); two tools, the words for an entry and a pattern search, with more data per message (option 4) |
| 56 | The assistant finds whole fills for an area of the grid: the constructor points at one, a search limited to its entries runs, and the assistant steers it and says which fill it would take. Each fill is a card whose click writes it; the assistant writes nothing itself | "Go with A, start building", 2026-12-22 13:52, `worker-session-3`'s tab, to the plan page's one question, where an area's fills come from: "A", a small search limited to the area which the assistant calls | "B", no search: the assistant thinks of the words and a tool checks them on a copy of the grid (`docs/out-of-scope/assistant-fills-without-a-search.md`) |
| 57 | When a search of an area tried every word and finds no fill, it goes on by itself, in the same answer, and tries what would free the area; the answer names each way that does, and each has a card. A theme word can be offered, not first. Where nothing of a kind frees the area, the answer names only what was tried; the lower minimums end at 0; and the page says that it is searching (sections 4.4, 4.6 and 5) | "By itself", 2026-12-22 17:45, `worker-session-4`'s tab, to the plan's one question, whether the search goes on to the ways out in the same answer. On a theme word as a way out, "disagree. It can be offered but not systematically and not as a first recommendation", 2026-12-22 15:25, `worker-session-4`'s tab. That a theme word is therefore tried only when no other word and no black square frees the area is Claude's reading, not his words. "go", 2026-12-22 19:46, `worker-session-3`'s tab, to the question put to him there: the assistant says only what was tried, with 0 as the last lower minimum, and a line `Searching, up to a minute…` shows while a search runs | A `Look for a way out` button, which costs a click and keeps the ways out of the assistant's first answer. At 19:46: trying words and squares farther out, which takes longer and is cut by the clocks more often; and sentences that say no word, or no black square, frees the area, which is more than was tried |
| 58 | The assistant has its own entry in the tool rail, and a line at the top of its panel names the next step of the construction, with `Ask` to ask about it (sections 4.7 and 5). The assistant gives way to other tools and comes back as it was. This replaces the part of Decision 8 that made the chat a view of the theme panel, as Decisions 3 and 4 of the [assistant-while-building design](2026-12-21-assistant-while-building-design.md) say | "1a 2a 3a", 2026-12-22 21:03, `worker-session-1`'s tab, to the three questions of the [plan](../plans/2026-12-22-assistant-five-pieces.md): 1a, the assistant gives way to other tools and comes back as it was; 2a, the line stands at the top of the assistant's panel; 3a is not part of this decision. Claude's defaults and not his words: the order of the steps, 8 letters as a long theme word and what counts as the pattern being in (the plan's "Defaults (Claude's)"), and points 8 to 14 of the plan's section A, among them the place between `Theme` and `Review`, the panel covering the theme panel, the route, `next` in a turn and when the line is read | A second column beside the other tools (`docs/out-of-scope/assistant-in-a-second-column.md`); the line under the grid (`docs/out-of-scope/next-step-line-under-the-grid.md`); staying a view of the theme panel (`docs/out-of-scope/assistant-kept-in-the-theme-panel.md`) |
| 59 | While an answer is being made, the page shows the model's own summary of its thinking as it arrives, under words that say it is not checked (sections 4.4, 4.5 and 5) | "1a 2a 3a", 2026-12-22 21:03, `worker-session-1`'s tab, of which "3a" answered the third question of the [plan](../plans/2026-12-22-assistant-five-pieces.md), what shows during the wait. Claude's defaults and not his words: how the summary folds, `What it considered` and the other particulars of the plan's section B | One short title at a time (`docs/out-of-scope/thinking-shown-as-titles.md`) |
| 60 | Places for theme words that the assistant tried together are written with one button, `Place`, or `Place all` for several, which writes exactly what was tried as one Undo step (sections 4.6 and 5) | "go A, A", 2026-12-23 00:09, the session that built the cards, to the [plan](../plans/2026-12-22-assistant-five-pieces.md)'s question "Several places tried together: one button or one each?". Claude's defaults and not his words: the two tools, the command `theme try`, what a card and the line above the cards say, when a place is judged and the count beside a proposed entry (section C of the plan) | A button on each card (`docs/out-of-scope/assistant-a-button-on-each-place.md`) |
| 61 | The conversation is kept through a reload until the tab closes. When another save is opened it is put away with its document, and comes back when that one is opened again in the tab. A `Save as text` button downloads it (sections 4.1 and 5). No conversation is shown on another document, as Decision 36 ruled for the reason it gave; its new conversation at each replacement is amended | "go with recommendations", 2026-12-26 14:27, `worker-session-2`'s tab, to a table whose rows 4 to 6 were these three matters. Claude's and not the owner's words: the rest, as the [plan](../plans/2026-12-26-assistant-conversation-kept.md) has it, among it what a new import and a new id do, which conversations are dropped when the tab's storage is full, how the cards of a conversation that came back behave, and what the text file holds | The other options of that table: kept after the browser is closed too, or lost at a reload as before; the old text left readable while the assistant forgets it, or ended at each replacement as before (Decision 36); no button. A conversation staying on another puzzle stays rejected (`docs/out-of-scope/assistant-conversation-kept-across-a-replaced-document.md`) |
| 62 | The constructor chooses the model, Opus 5.5, Opus 5.6, Sonnet 5.6 or Fable 5.2, and the effort, `low`, `medium` or `high`. The assistant starts as before, on Opus 5.5 at `high` (Decisions 15 and 52). Both can change in the middle of a conversation, and the view shows the estimated cost of a change before anything is sent (sections 4.2 to 4.5 and 5) | "would be nice to be able to select model and effort in the assistant tab's parameters", 2026-12-26 11:26, coordinator tab (as the coordinator session reports it); "go with recommendations", 2026-12-26 14:27, `worker-session-2`'s tab, to a table whose rows 1 to 3 were the models, the efforts and the change in mid-conversation. Claude's and not the owner's words: that the choice is kept in the browser for every document, the line under each answer, the words of the estimate, and what is said when the API refuses a model or a conversation | The other options of that table. The efforts `xhigh` and `max`, which the four models also take, are not offered |
| 63 | A conversation that the API refuses because the assistant's prompt or tools changed since it began goes on without the model's old thinking (section 4.5) | "accept both", 2026-12-26 15:56, `worker-session-3`'s tab, to a table whose row 2 offered "a. Carry on without Claude's old thinking, using a beta setting only after a refusal" and "b. Stop with a message telling you to start a new one", with a recommended | Option b: the turn ends, and the constructor starts a new conversation |
| 64 | At a dead end that two theme words changing places might free, the assistant tries the swap itself: `grid_report` takes `swap`, which `grid-report --swap` runs on a copy of the grid by the rules of the app's own swap. The constructor makes the swap by a click of their own in the Grid tool; the try has no card and no button (section 4.6) | "yes to recommendations", 2026-12-26 18:08, `worker-session-4`'s tab, to the two choices of a one-page plan that answered "Couldn't you try and find out yourself ?": who tries, with "The Assistant, as above" recommended, and how the swap is made, with "His click in the Grid tool, which exists" recommended. Claude's and not the owner's words: the rest, among it the command's option, the reasons it gives for a refusal, the line on the page and what the prompt says | Who tries: the Grid tool alone, saying beside each word in `Swap … with:` whether the check finds a dead end after it, free and without the assistant (the plan's ruling leaves it to be offered after this), or both at once. How the swap is made: a card with a button under the answer |

**[NOTE]**

The Python the owner asked for in Decision 5 was already on his machine: `python3` on his path and the
project's `venv` are 3.12 (run 2026-12-13). Nothing was installed.

Decision 9 ends with a question, "What do you think ?". Claude's answer was one addition, a real turn
against the API in stage 2. It is Decision 33.

---

## 2. What exists today

**[NOTE]**

Read on 2026-12-13 at `f11b8a8` of `feat/m1-theme-set-document`. Slices 3 and 4 will change the theme panel
before the assistant is built, so the task writer re-reads every line of this section first.

- **CLI.** The `theme` group holds one command, `report`. `theme report GRID_FILE` prints one JSON object
  and writes nothing: `success`, `size`, `title`, `entries`, `lengths`, `orphans`, `centre`. Each entry has
  `index`, `text`, `normalized`, `length`, `centre`, `revealer`, `status`; `orphans` holds entry indexes. A
  refusal exits 1 and prints `{"success": false, "error": ...}`, with `"code": "INVALID_THEME"` when the
  fault is in the theme. A grid file that does not exist is refused by the option parser instead, with exit
  2 and no JSON. The grid form of an entry comes from `ConventionHelper.normalize`.
- **Adapter and route.** `CLIAdapter.theme_report(document)` writes the document to a temporary file, runs
  the command and returns the parsed object for exit 0 and exit 1 alike. `POST /api/theme/report` reads
  `size` and `theme` and answers 200, or 400 with `INVALID_THEME` or `INVALID_GRID`, 504 `TIMEOUT`, 500
  `INTERNAL_ERROR`. No function in `src/api/` calls it yet.
- **Word lists.** A route takes list names in the field `wordlists`, default `["comprehensive"]`, and
  `resolve_wordlist_paths_strict` turns them into paths or answers 400 `UNKNOWN_WORDLIST`. The resolver
  finds `.txt` files only. `data/wordlists/external/broda.owl` is tracked, has a `word,score` header, and
  keeps spaces, capitals and hyphens in its entries; some entries are in double quotes and hold a comma. No
  name resolves to it today. The fill loader cannot use it: `WordList.parse_line` skips a quoted entry that
  holds a comma, and `WordList.add_words` keeps only entries of 3 to 21 letters A to Z.
- **Streaming.** Autofill posts to `/api/fill/with-progress`, gets a task id, and the browser opens
  `GET /api/progress/<task_id>` through `openProgress` in `src/api/client.js`, an `EventSource` that reads
  unnamed `data: <json>` lines. That stream cannot carry a chat: it forces `progress` upward, its payload is
  a progress bar's (`progress`, `message`, `status`), and it has one live subscriber per task (a later one
  receives only the final event, which the backend keeps for that purpose).
- **Browser.** `scripts/check-guards.sh` bans `fetch(`, `axios` and `new EventSource` in `src/` outside
  `src/api/`. The theme panel is `ThemeWordsPanel`, fixed to the right edge, `width: 450px`, full width
  under 768px, white with a purple header; `App.jsx` holds `themeSet` and `showThemePanel`. The backend's
  theme upload route skips every line that is not letters only. Nothing in `src/` is resized by dragging.
  Settings that outlive a reload go through `usePersistentState`.
- **Dependencies.** `requirements.txt` is the only declaration, and `setup.sh` installs it. Nothing in
  `backend/` or `cli/src/` imports an HTTP client or a model SDK.

---

## 3. `theme find`

**[SPEC]**

`theme find WORD -w LIST [-w LIST ...] [--at start|end|any] [--length N ...] [--max-results N]`

It prints one JSON object and writes nothing, as `theme report` does. All matching is on grid forms, from
`ConventionHelper.normalize`.

### 3.1 Reading a list

Each `-w` is a list file path, as for `fill` and `pattern`. The command has its own reader and the fill
loader is not changed. For each line:

1. A blank line and a line that starts with `#` are skipped.
2. The score is what follows the last `,` or `;` in the line, when that is a number. The text is what comes
   before that separator. A score below 0 is a number too: its line gives no row, and it counts as a score of 0 or
   less under the rule for several lists, so an earlier list can still score the word higher
   ([CLI reference](../../specs/CLI_SPEC.md#a-word-scored-0-or-less-is-never-offered)).
3. A line that holds a `,` or `;` but no score after the last one is skipped, as the fill loader skips it.
   This is what drops the `word,score` header.
4. A line with no `,` and no `;` is the text, with no score.
5. A text wrapped in double quotes loses them, and a doubled quote inside it becomes one quote.
6. The text is otherwise kept as the file has it, without the blanks around it.
7. An entry whose grid form is shorter than 3 letters or longer than 21 is skipped.

A few lines of `broda.owl` have `∆` where the comma should be (`take em out∆75`). By rule 4 each is
text with no score, and a search finds those that rule 7 keeps, so the reader has no rule of its own for them.

| Line in the file | Text | Score | Why |
|---|---|---|---|
| `word,score` | skipped | | Rule 3 |
| `cat nap,80` | `cat nap` | 80 | Rule 2 |
| `CATNAP;50` | `CATNAP` | 50 | Rule 2 |
| `CATNAP` | `CATNAP` | none | Rule 4 |
| `"si, senor",75` | `si, senor` | 75 | Rules 2 and 5: the last comma is the separator |
| `Damn the torpedoes; full speed ahead,75` | skipped | | Rule 7: 30 letters |
| `record scratch; freeze frame,80` | skipped | | Rule 7: 24 letters |
| `"says ""ah""",59` | `says "ah"` | 59 | Rule 5 |
| `café au lait,70` | `café au lait` | 70 | Rule 6: the text keeps its accent; its grid form is `CAFEAULAIT` |
| `oh, hi` | skipped | | Rule 3 |
| `ox,90` | skipped | | Rule 7 |

### 3.2 Matching and labels

`W` is the grid form of WORD. With `--at start` an entry matches when its grid form starts with `W`; with
`end`, when it ends with `W`; with `any`, the default, when it contains `W`. `--length` may be given several
times and keeps entries whose grid form has one of those lengths.

A text is cut into pieces at spaces and hyphens. A piece with an empty grid form is dropped. WORD is cut the
same way. Pieces are compared by their grid forms.

Each match carries one label. The first row that applies decides.

| Label | When |
|---|---|
| `exact` | The entry's grid form is `W` |
| `word` | WORD's pieces appear among the entry's pieces, next to each other and in order; at the start of the entry for `--at start`, at its end for `--at end` |
| `letters` | Any other match |

WORD is `cat` unless the row says otherwise.

| Entry as the list has it | `--at` | WORD | Result | Why |
|---|---|---|---|---|
| `cat` | any | | `exact` | The grid form is `W` |
| `cat nap` | any | | `word` | A whole piece |
| `cat nap` | start | | `word` | The first piece |
| `cat nap` | end | | no match | Its grid form does not end with `W` |
| `copy cat` | start | | no match | Its grid form does not start with `W` |
| `copy cat` | end | | `word` | The last piece |
| `Cat-like` | any | | `word` | Hyphens cut pieces; capitals do not matter |
| `scatter plot` | any | | `letters` | `W` is inside a longer piece |
| `catalog` | start | | `letters` | Starts with `W`, which is not a whole piece |
| `tomcat` | end | | `letters` | Ends with `W`, which is not a whole piece <!-- docs-check: allow (an example entry, not an identifier) --> |
| `fat cat sat` | start | | no match | |
| `fat cat sat` | any | | `word` | A whole piece in the middle |
| `mosaic atlas` | any | | `letters` | `W` runs across two pieces |
| `CATNAP` | any | | `letters` | One piece, longer than `W` |
| `cat's cradle` | any | | `letters` | The first piece is `cat's`, grid form `CATS` |
| `cat & dog show` | any | `cat dog` | `word` | `&` has an empty grid form and is dropped, so `cat` and `dog` are next to each other |
| `dog nap` | any | | no match | |
| `ice cream` | any | `ice cream` | `exact` | |
| `ICECREAM` | any | `ice cream` | `exact` | The grid form is `W` |
| `ice cream cone` | any | `ice cream` | `word` | Both pieces, next to each other |
| `ice cream cone` | start | `ice cream` | `word` | They are the first pieces |
| `ice cream cone` | end | `ice cream` | no match | |
| `vanilla ice cream` | end | `ice cream` | `word` | They are the last pieces |
| `ice-cream cone` | any | `ice cream` | `word` | A hyphen cuts as a space does |
| `ice cream cone` | any | `ice-cream` | `word` | WORD is cut the same way |
| `nice cream` | any | `ice cream` | `letters` | The first piece is not whole |
| `ice cold cream` | any | `ice cream` | no match | Its grid form does not contain `W` |

### 3.3 Folding, order and the other options

Matches with the same grid form become one row. The row kept is the first in this order: label (`exact`,
`word`, `letters`); then the lists in the order given; then score from high to low, an entry with no score
last; then text, compared without regard to capitals, then as written. The row names the list it came from
in `list` and every list that holds that grid form in `lists`, both as the `-w` values were given. Rows are
printed in the same order. Scores are not compared across lists.

WORD is `cat` and the lists are given as `-w one.txt -w two.txt`.

| `one.txt` | `two.txt` | Options | Rows, in order |
|---|---|---|---|
| `CATNAP,50` | `cat nap,80` and `Cat Nap,60` | none | One row: `cat nap`, `word`, score 80, `list` `two.txt`, `lists` both. The label decides before the list order |
| `cat flap` and `Cat flap,70` | empty | none | One row: `Cat flap`, score 70. A score ranks before none |
| `cat nap,80` and `cat,90` | empty | `--length 6` | One row: `cat nap`. `cat` has 3 letters |
| `cat nap,80` and `catalog,70` and `cat,60` | empty | `--max-results 2` | `cat`, then `cat nap`; `total` 3, `truncated` true |

### 3.4 Output and refusals

`success`, `word`, `normalized`, `at`, `lengths`, `total` (rows before the cut), `truncated` and `results`.
Each result has `text`, `normalized`, `length`, `score` (or null), `list`, `lists` and `match`.
`--max-results` defaults to 100.

Every refusal exits 1 and prints `{"success": false, "code": ..., "error": ...}` on standard output. The
command checks its own options, so a bad value never reaches the option parser's own error. The first row
that applies decides.

| Case | Code |
|---|---|
| WORD's grid form has fewer than 2 letters or more than 21 | `INVALID_WORD` |
| `--at` is not `start`, `end` or `any`; a `--length` is not a whole number from 3 to 21; `--max-results` is not a whole number above 0 | `INVALID_OPTION` |
| No `-w` is given, or a list file is missing or cannot be read | `INVALID_WORDLIST` |

### 3.5 Adapter, route and tests

`CLIAdapter.theme_find(word, wordlist_paths, *, at="any", lengths=(), max_results=None)` runs the command
and returns the parsed object for exit 0 and exit 1 alike, as `theme_report` does. Unreadable output raises,
and the 60-second limit applies, both as for `theme_report`.

`POST /api/theme/find` reads `word` and `wordlists`, and `at`, `lengths` and `max_results` when they are
given, and answers 200 with the command's object (Decision 11). `wordlists` is read as the fill routes read
that field. The route searches the lists the chat's tool searches (section 4.3) and names them in its
answer as section 4.6 says: one function serves both. A refusal by the command is answered 400 with the
command's code, an unknown list name 400 `UNKNOWN_WORDLIST`, a run over the limit 504 `TIMEOUT` and
anything else 500 `INTERNAL_ERROR`, as `/api/theme/report` answers. No function in `src/api/` calls the
route in this document's work: it is there for the first screen that needs it.

CLI tests hold every row of the four tables above, on small list files, plus two rows read from
`broda.owl`: one plain entry and one quoted entry that holds a comma. For the adapter, one test of the
arguments the command accepts and one that runs the real subprocess. For the route, one test of each
answer it can give.

**[?]**

Seven things sections 3.1 to 3.5 did not say, found on 2026-12-14 by working their tables through a throwaway
script before the tasks were written, and two more found by the cold review of stage 1's tasks the same day
(the last two bullets). The seventh's last sentence is Decision 44, ruled by the owner. Each is Claude's default and is built as written
unless the owner says otherwise.

- A score is a whole number written in digits, with or without a minus sign before them. A line whose last `,` or `;`
  is followed by anything else is skipped by rule 3.
- A result's `score` is that number, or null.
- A result's `lists` is in the order the `-w` values were given.
- The output's `lengths` is the list of `--length` values as given, and `[]` when there is none.
- The function that section 3.5 says serves the route and the chat's tool is built in stage 1, in the
  backend's core beside the list resolver. It takes list names and gives the files to search with the name
  each has in results: the named lists as the fill routes resolve them, then `broda.owl` when the file is
  there, named `broda`. The route's answer is the command's object with every `list` and `lists` value
  replaced by that name, and `searched` added (section 4.6).
- The command accepts `--json-output` and ignores it, as `theme report` does, and the adapter passes it.
- The route checks its body as `/api/theme/report` checks its own. A `word` that is absent or not a string
  is answered 400 `INVALID_WORD` without running the command. An absent `wordlists` is `["comprehensive"]`,
  as for the fill routes. `at`, each value of `lengths` and `max_results` go to the command as text, so a bad
  value gets the command's `INVALID_OPTION`; a `lengths` that is not an array is answered 400
  `INVALID_OPTION` by the route, without running the command (Decision 44).
- The adapter puts `--` before WORD, so a word that starts with a hyphen (`-ing`) reaches the command as a
  word and not as an option.
- `wordlists` given as `[]` is answered 400 `NO_WORDLIST`, as the pattern route answers it; a `wordlists`
  that is not an array of strings is answered 400 `INVALID_REQUEST`, as other routes answer a malformed
  body, without running the command. A list
  is named in results as it was given in the request; two names that resolve to the same file search it
  once, under the first name.

Six more, asked by Task 1's worker on 2026-12-17 before any test was written, for the command. Each is
Claude's default on the worker's recommendation, not ruled:

- The output's `lengths` holds JSON numbers, in the order given, repeats kept: `--length 6 --length 4` gives
  `[6, 4]`.
- Blanks around a score are ignored, as the fill loader ignores them: `cat nap, 80` has the score 80.
- `lists` holds each `-w` value once, also when the same value is given twice.
- `--length` and `--max-results` are written in the digits 0 to 9 only, as a score is: `06` is 6, and `+6`, `1_0`
  and `6.0` are `INVALID_OPTION`.
- A list file that is not UTF-8 cannot be read: `INVALID_WORDLIST`, as `theme report` refuses such a file.
- A line whose first character after its blanks is `#` is a comment, as for the fill loader.

Five more, asked after the first review of the built command the same day; also Claude's defaults on the
worker's recommendation, not ruled:

- A byte-order mark at the start of a list file is dropped. `fill` is not changed and still loses the first
  entry of such a file.
- A line ends at LF, CRLF or a lone carriage return, as for the fill loader, and at nothing else.
- Blanks just inside the quotes of a quoted text are dropped.
- Only the space and the hyphen cut a text into pieces: an entry of `cat`, a tab and `nap` is `letters` for `cat`.
- A line whose score has more than 4,000 digits is skipped.

---

## 4. The assistant's backend

**[SPEC]**

A new package, `backend/assistant/`, holds the conversation loop, the tools and the notes. It holds no
crossword logic: every length, pairing and list fact reaches it through `CLIAdapter`.

### 4.1 What the assistant holds to

1. Every length, pairing and "is it in the lists" fact the view shows as a fact comes from the CLI: from a
   tool result, from the state of Decision 51 (whose every line is the CLI's, and which says only what the CLI gave), or from `/api/theme/report` for the set strip, or, for the next-step line, from `/api/assistant/next-step`, which gives the CLI's line (Decision 58). The model's own text is shown as ordinary
   text, and the system prompt forbids it from stating such a fact without a tool result behind it. The summary of
   its thinking is shown under `Thinking, not checked:` (Decision 59).
2. Tools only read. The set changes only when the constructor presses "Add to set", or "Place" or "Place all" on the
   places tried (Decision 60), and the grid only when they press "Add these squares" or, for a try that opens squares,
   "Make these changes" (Decision 50), "Place" or "Place all" (Decision 60), "Apply" on a fill (Decision 56), or
   "Take back" or "Add" on a way out (Decision 57).
3. The backend chooses the list files. The model never names a path and never sees one: results name lists
   by the names the constructor knows.
4. The view holds the conversation and sends it with every turn. The backend keeps no conversation. It adds
   the turn to what it was sent and edits nothing that came before, so every block the model returned goes
   back to the model as it came. The view takes the new conversation only from a turn that ends with `end`.
5. A conversation lives in the page and, as each turn ends, in the tab's storage (`sessionStorage`), one for
   each document, under the document's id (Decision 61). A reload that reopens the document brings it back,
   closing the tab forgets it, and restarting the backend does not lose it. Replacing the document puts it
   away and shows the one kept for the new document, or none: a conversation is never shown on another
   document (Decisions 36 and 61). Nothing of it is saved in the grid document or by the backend.
6. A `theme_find` result is capped and says how many rows there were before the cap.
7. Without the package or credentials the rest of the app works unchanged.
8. Credentials stay on the backend. No route returns them and no log or error message holds them.

### 4.2 Whether it can run

`GET /api/assistant/status` answers 200 with `available`, `missing` and `commands`, and with what a turn may choose
(Decision 62), whatever is missing: `models`, each with its `id`, its `label` and its `prices` in dollars per million
tokens (`input`, `output`, `cache_write`, `cache_read`), `efforts`, and `defaults`, the `model` and the `effort` of a turn
that names none.

`missing` lists what stops the assistant: `python` (below 3.10), `package` (the SDK cannot be imported) and
`credentials` (the variable `ANTHROPIC_API_KEY` is absent from the environment or empty). It lists every <!-- docs-check: allow (the Anthropic SDK's variable, not a name of this repo) -->
item that can be told: below Python 3.10 it holds `python` alone, since the others cannot be checked. The check calls no outside service, so a key
that exists but is wrong is found on the first turn. The backend runs no turn without that
variable, whatever else the SDK could find on the machine. `commands` lists the preset commands of
section 4.6 by `id`, `label` and `needs`: `text` for a command that needs text in the message, `set` for
one that needs a set that is not empty, `grid` for one that needs a letter or a black square in the grid.

The SDK is declared in `requirements-assistant.txt`, apart from `requirements.txt`, and the README names the
command that installs it. `setup.sh` does not install it. The backend imports it only inside
`backend/assistant/`, and only when a route of this section is called.

### 4.3 A turn

`POST /api/assistant/turns` runs one turn and answers with the turn's events as they happen. The body holds <!-- docs-check: allow (planned by this spec, not built yet) -->
`conversation` (what the last turn that ended with `end` returned; absent to start a conversation),
`message`, `command` or `next` (not both; `next` is described in section 4.7, and `message` may be absent beside it, or
beside a command that needs no text), `size`, `theme` (the current set, as `/api/theme/report`
takes it; it may be empty), `grid` (its rows, as the fill check takes them; no lock and no clue), `wordlists` (the names selected for autofill, read as the fill routes read
that field, its default included) and, all optional, `min_score` and `any_score_up_to` (the minimum score and the
short-entry cut-off, as the fill check takes them; absent, every word counts), `locked` (the squares the constructor has marked, each as `[row, col]`
counted from 0; a lock on a square without a letter is ignored) and `selected` (the label of the entry the constructor has
selected, `"<number> Across"` or `"<number> Down"`, as the app shows it) and `area` (the rectangle the constructor has chosen on
the grid, `top`, `left`, `bottom` and `right` counted from 0, its edges part of it; the state names it), `model` (the `id`
of one of the status answer's `models`) and `effort` (one of its `efforts`), each its default when absent. A command sent without what section 4.6 says it needs is a body that
is not as described.

A refusal is decided before the stream starts and is an ordinary JSON answer, built by `handle_error` in
`backend/api/errors.py`: an `error` object with a `code` and a `message` for the constructor, and `missing`
in its `details` for a 503. The first row that applies decides.

| Case | Answer |
|---|---|
| The assistant cannot run | 503 `ASSISTANT_UNAVAILABLE`, with `missing` |
| The body is not as described, or the command is not one of `commands` | 400, with the code the body helper gives, or `INVALID_REQUEST` |
| A list name is unknown | 400 `UNKNOWN_WORDLIST` |

Otherwise the answer is 200 and its body is the stream of section 4.4. The turn reads the grid's state first (section
4.5, step 1), so the stream's first event is the `state` event. From then on a failure is an `error` event. The backend checks that `conversation` is a list and nothing more about it: one the API will not
take ends the turn with an `error` event.

Stop is the browser ending the request. A closed tab or a reload ends it the same way. There is no route for
stopping, and a turn has no id. Once the backend finds that the request has ended, it closes its stream from
the model and makes no further call to the model or to a tool. A tool that is already running is left to
finish, and its result is dropped. A turn that is waiting on the model or on a tool writes the keep-alive comment of section 4.4 every 2
seconds while it writes nothing else. The backend learns that the request has ended only by writing, and at
the second write after the end (section 7's note), so a stop is noticed within about 4 seconds. The progress
stream's own comment comes every 30 seconds, which would leave a stopped turn running, and billed, for up to
a minute.

The lists the tools search are the named ones, in the order given, then
`data/wordlists/external/broda.owl`, which the backend addresses itself, since no name resolves to it. If
that file is absent the tools search the named lists alone. `grid_report` reads the named lists only, as a fill
does: no fill places a phrase of `broda.owl`. In results that file is named `broda`, and the
system prompt says what it is.

### 4.4 The stream

The answer's body is unnamed `data: <json>` lines, in the progress stream's format and with the same
keep-alive comment. An `EventSource` cannot send a body, so the view reads the stream with `fetch`, in a
function of `src/api/`. Each object has a `type`.

| `type` | Holds | Means |
|---|---|---|
| `state` | `summary`, `read` | The first event of every turn: the grid's state as it went with the message (Decision 51). `summary` is a line for the page. `read` is false when the state could not be read, and `summary` is then the sentence that went in its place |
| `text` | `text` | A piece of the model's reply, in order |
| `thinking` | `text` | A piece of the model's summary of its thinking, in its place among the other events; never part of the reply's text. A piece with no text sends no event. Blocks of thinking with neither a tool nor text between them are one stretch, and the first piece of a later block starts with an empty line (Decision 59) |
| `searching` | nothing | `search_area` starts its search, which can take up to a minute. It comes before that call's `tool` event. A call the tool refuses before it searches (a rectangle outside the grid) sends none, and no other tool sends it |
| `tool` | `name`, `summary`, `result`, `failed` | A tool ran. `summary` is one line built by the backend from the result. Reading a note is a tool like the others |
| `usage` | `model`, `effort`, `input`, `output`, `cache_write`, `cache_read`, `cost` | After each finished request of the turn: the model and the effort it was asked for, the tokens it used, by the four kinds the API counts, and its cost in dollars. A request that ended in `declined` or `cut` has one; a stopped turn has none for the request it cut off. See section 4.5 |
| `done` | `stop`, and `conversation` when `stop` is `end` | The turn ended: `end`, `declined`, `cut` (the reply hit its length limit) or `limit` (too many tool rounds) |
| `error` | `code`, `message` | The turn failed. `message` is plain words for the constructor |

`done` and `error` are the last event of a turn. A stream that ends with neither was cut off, and the view
treats that turn as failed. A turn the constructor stops gets no last event, since nothing is left to read
one: the view marks it as stopped itself.

### 4.5 The loop

The loop is written by hand on the Messages API, with streaming, and uses no beta loop helper. One turn:

1. The turn first reads the grid's state, with one call of `grid-report --state` on the turn's grid, set, marked squares
   and lists, at the turn's minimum score and short-entry cut-off (`read_state` in `backend/assistant/state.py`), and
   puts it in words. The line on the check names the words it counted (Decision 55). The same read says whether the places
   of a proposed entry can be counted: the black squares are in (the state's `pattern_in`) and no dead end was found
   (section 4.6). Its `state` event is the first of the
   stream. The constructor's message is then appended to the conversation the request carried, in this order: a command's
   text, or that of `next` (section 4.7), when there is one, the typed words when there are any, the note of that command
   or step (below), the current size and set as data, and the state in words. The state stays in the conversation as it was sent (Decision 51): it is the grid at
   that message, so one in an earlier message may no longer be true, and the newest is the grid as it stands. A grid
   that cannot be read, because the CLI refuses it, fails or runs out of time, gives one sentence in place of the state,
   with `read` false in the `state` event, and the turn goes on without it. The model still gets the whole grid, count
   by count for every open entry, from `grid_report`.
   A command's message carries the command's note, after the typed words under a line `The note <name>:`, unless the
   conversation the request carried already holds that note as it reads now, given by a command's message or returned
   by `read_note`. The command texts end "Follow the note <name>." `read_note` stays for a question typed in words. A
   message with `next` carries the step's note in the same way (Decision 58).
2. The conversation, the tool definitions and the system prompt go to the model, with `cache_control` asking for a
   cache that lasts `CACHE_TTL` (`backend/assistant/loop.py`, one hour; Decision 53). The system prompt, the
   tool definitions and the notes index are identical from turn to turn. The request asks for adaptive thinking with a
   summary (`THINKING` in `backend/assistant/loop.py`; Decision 59), which does not change what is billed (Anthropic's
   documentation, "Thinking configuration").
3. Text is passed on as `text` events while it arrives, and the summary of the thinking as `thinking` events. The thinking
   blocks go back to the model as they came (section 4.1, rule 4).
4. When the model stops to use tools, each tool input is checked against the tool's definition, then run.
   An input that fails the check is answered with an error result and not run. All results of one reply go
   back in one message, and step 2 repeats.
5. Any other stop ends the turn with the matching `done` event, and a stop the table of section 4.4 does not
   name ends it with an `error` event. The model may ask for tools 12 times in a turn; a thirteenth request
   is not run and ends the turn with `limit`. A `done` with `end` carries the conversation with this turn
   added.

After each request that finished, whatever its stop, the turn sends a `usage` event. Its `cost` is the tokens times
the prices of the turn's model in `MODELS` (`backend/assistant/loop.py`), in dollars per million tokens; the cache write is
priced at the rate of `CACHE_TTL`. The prices were read from Anthropic's pricing page on 2026-12-26 and are not looked up
while the app runs: a change of price, or of the models offered, is a change of `MODELS`. Every request of a turn asks for
the turn's model and effort (Decision 62). Nothing else in it depends on them.

A conversation may go on with another model. Its blocks go back unchanged (section 4.1, rule 4): the API leaves out,
without an error or a charge, the thinking the new model cannot read, and reads it again after a switch back (Anthropic's
"Preserved thinking", read 2026-12-26). The cache belongs to one model, so the first request after a change writes the
whole conversation to the cache again; a change of effort can do the same.

An API failure ends the turn with an `error` event whose message says which kind: credentials rejected, too
many requests, no connection, the conversation too long (with the advice to start a new one), a request that went
silent, or another failure with its status. Two more came with the choice of model (Decision 62). A model that needs
Anthropic's 30-day data retention, as Opus 5.6 and Fable 5.2 do, refuses an account without it: the message says to choose
another model. And thinking is tied to the system prompt and the tools it was written under, so a conversation begun
before an update of the app that changed either is refused by Opus 5.6, Sonnet 5.6 and Fable 5.2, and may be by Opus 5.5.
The turn then sends the same request again, with the beta setting that has the API leave out the thinking that no longer
holds (`prefix_mismatch_behavior: "drop_block"`), and so do its later requests (Decision 63). The messages, the answers
and the look-ups all stay, and the conversation the view holds is not changed, so the next turn is refused once and sent
again in the same way. A refusal costs nothing. No other request carries the setting: Anthropic advises against it as a
standing one, since it would hide a conversation the app had altered by mistake. If the second request is refused too,
the message says to start a new one.

A request that goes `SILENCE_SECONDS` (`backend/assistant/loop.py`; Decision 52) without a byte ends the turn. The SDK's
own limit on a silent stream is more than twice as long. Before Anthropic accepts a request the SDK sends it again by itself, so that
case takes longer; after it nothing is sent again. The limit began as Claude's default of 60 seconds, kept after the first real runs (the chat
plan, "The grid stage on the real model"), and was doubled with the effort by Decision 52. After a look-up the reply's text
is sent only once it is whole (the chat plan, "Found by step 4"), so the limit also bounds how long a text written with no
thinking in between can be, and a higher effort writes it more slowly.

By rule 4 of section 4.1, a turn that ends any other way than `end` returns no conversation, so the one the
view holds stays as it was before the turn.

**[NOTE]**

What the Anthropic guidance, read 2026-12-13, fixes for this model: reasoning cannot be turned off and its
depth is set by an effort setting whose default is medium, so the request sets effort itself, the constructor's choice since Decision 62 (it was medium when this note was written); a tool call
cannot be forced; replies must be stored and replayed with every block unchanged, and removing the end of a
conversation is allowed where editing its middle is not; a declined request is an ordinary reply with its
own stop reason. The task writer reads the guidance again, since the SDK moves faster than this document.

### 4.6 Tools, notes and commands

**[SPEC]**

| Tool | Input | Does |
|---|---|---|
| `theme_report` | `candidates`: up to 40 texts | Runs `theme report` on the current size and set with the candidates added after it. Returns the report, a candidate with `places_in_grid` when its places can be counted (below) |
| `theme_find` | `word`, `at`, `lengths` | Runs `theme find` on the turn's lists with at most 60 rows |

A third tool, `read_note`, takes `name`, one of the notes, and returns that note. <!-- docs-check: allow (planned by this spec, not built yet) -->

A fourth, `grid_report`, takes `squares`, the black squares to try as `row` and `col` counted from 1; `open`, the
black squares of the grid to try open, in the same form (Decision 50); and `swap`, two theme words to try in each other's
place, each as the `row` and `col` of a square of it, counted from 1, and its `direction` (Decision 64). All three are
empty to look at the grid as it is. It runs `grid-report` on the turn's grid, set and named lists, at the turn's minimum
score and short-entry cut-off, the squares of `squares` as `--add`, those of `open` as `--remove` and the words of `swap`
as `--swap`, and returns the command's answer with every row and column counted from 1, as the app shows
them, and with `counted`, which words the figures count, in the words the state uses (Decision 55). The system prompt
says that under a minimum score an entry with no word left may still have words of a lower score. The squares of `open` are opened before those of
`squares` are blacked, so one call tries a move. The command leaves black the square at the end of a finished entry of
the theme set, and refuses a pair that both lists name. `grid_report` still gives every open entry's counts, where the state names only the fewest, and it is the only way to try
squares. The system prompt describes the state, and says that the one in the newest message is the grid as it stands and
one in an earlier message may no longer be true, since the constructor edits the grid between messages; that a report of
an earlier answer may no longer be true either; to propose no square, and no opening, that the
tool has not tried in the same answer (a black square found in a search's `ways_out` counts as tried, below); to say of a try only what its own result says; and to let its last try hold exactly
the changes it proposes, or none, since those are the ones the view offers.

A swap is tried by itself. One entry, more than two, a square outside the grid, or a swap with a square in `squares` or
`open` is refused to the model as a tool input, and nothing runs. The marked squares go with a swap: `Tools` holds those
the turn was sent, counted from 0, and the document handed to the command has them as `locked` only when a swap is asked;
without one the call is as before. The result's `swap` has `done`, `why`, `words` and `blocked`, as the
[CLI reference](../../specs/CLI_SPEC.md), `grid-report`, defines them, with every place counted from 1. When `done` is
false the report is that of the grid as it stands. The line is `Tried a swap of START and COMET`; for a swap that is
refused, `Tried a swap of START and COMET: the app refuses it`; when one of the two is no entry,
`Tried a swap: the app refuses it`. A try of a swap has no card and no button under the answer: the constructor makes the
swap in the Grid tool, under `Repair moves`.

The system prompt says to try a swap with `grid_report` before proposing it; when `done` is true, to quote `refuted` and
`dead_entry` from that try and to say that no dead end found is no promise of a fill; when it is false, to say that the
app refuses the swap too, with the reason in `why` and the entries in `blocked`, whose other letters are to be cleared, or
the entry unmarked when it is a theme word, but for two words that cross and disagree, which no clearing helps; to correct
a square that names no entry and try again; to say of a swap it did not try that it is not tried; to say nothing of a
swap and black squares together, since no look covers both; and to try black squares it offers as another way last, since
the view offers those of the last look only. The note `fill-dead-end` says the same of the try.

A fifth, `search_area`, takes a rectangle, `top_left` and `bottom_right` as `row` and `col` counted from 1, words to
`keep`, each with the start and direction of its entry, and words to leave out, `without` (Decision 56). It runs
`search-area` on the turn's grid and named lists, at the turn's minimum score and short-entry cut-off, and returns the
command's answer counted from 1, without the cells and the letters, which the words say already, and without
`differ_in_words`, `differ_in_complete` and `shared_letters`, which only the Search tool reads; with `counted`, as
`grid_report` has it; and with `outcome`, a sentence that says how the search ended and what that proves. The page's tool
row shows the same sentence, so the model and the constructor read one text. Only a search that tried every word proves
something: that no fill exists, or that there is no other than those returned. A search that ran out of time proves
nothing, and the sentence says that there may be a fill, or others. When a kept word makes the dead end, or words kept or
left out leave an entry none, the sentence says so and does not put it on the grid. The search first looks for fills with different words
in the longest open entry and then for any other, so three fills can be near copies in an area with few ways to fill it.
The system prompt says to repeat what `outcome` proves and no more, and to name no word for the grid that the tool has
not returned in the same answer. It still sends the constructor to the app's own list for the words of one entry
(Decision 54).

The tool always asks `search-area` with `--ways-out`, and sends the set with the grid, so that a theme word is told from
another (Decision 57). That call gets 90 seconds in the adapter, where a search without ways out gets 60. What `ways_out` holds, when it
is `null` and what a part with nothing found proves are in the [CLI reference](../../specs/CLI_SPEC.md), `search-area`.
The result passes it on with every place counted from 1, the pairs of `cleared` and `squares` included, and without
`cells` and `letters`, as for the rest of the result. After a search that tried every word and found no fill, `outcome`
goes on with what each part says, in the parts' order. The minimum is lowered five at a time and 0, which counts every
word, is tried last.

| The part | Says |
|---|---|
| Found something | `Taking back STORAGE frees it.`; `A black square at row 1, column 12 frees it.`, the place being the area's own square; `It fills at 45.` (`It fills at 0.` for a fill found only at 0); `It fills with any word in entries of up to 4 letters.`; `Taking back the theme word ONCEINABLUEMOON frees it.` Several of one part are one sentence (`Taking back STORAGE or ASTI frees it.`), but the two kinds of lower minimum are two |
| Found nothing, tried to the end | `No word crossing the area, theme words aside, frees it when taken back.`; `No black square inside the area frees it without erasing a letter.`; `No lower minimum frees it.`; `No theme word crossing the area frees it when taken back.` |
| Found nothing, out of time | `No word taken back was found that frees it: not every way was tried.`; `No black square was found that frees it: not every way was tried.`; `No lower minimum was found that frees it: not every way was tried.`; `No theme word taken back was found that frees it: not every way was tried.` |
| Had nothing to try, or is the theme part and was not tried | Nothing |

The sentences of a part that found nothing name what was tried, since that is not every change there is. A word that
does not cross the area, a square outside it, or a square whose mirror holds a letter can each free an area of which
these sentences are true.

The system prompt says that each way was tried alone and that its fill is its proof, for the area and not for the rest
of the grid; that a part with nothing found proves something only when it had something to try and did not run out of
time, and then no more than its sentence in `outcome` says; that words that do not cross the area, black squares outside
it and a square whose mirror holds a letter were not tried, so that it never says that no word or no black square would
help, nor that a way found is the only one; that such a square, tried with `grid_report`, may not free the area, which
only a search with it in the grid would show; that a theme word is never put first; that a black square found there is
proposed without `grid_report`, saying so when its two squares take the grid past the usual number; to say which way it
would take and why; and neither to search again for a way that was tried nor to list the words of a fill.

What a tool tells the model follows three rules, each from a fault seen in real answers or in review (2026-12-22). A
fact the model must not overstate is in the result itself: with one fill found, two wordings that left the question
open both came back as "only one fill", and that ended when the search looked for the others and the sentence said
whether there are any. A count names its noun: "18 were left out" came back as 18 words, where fills were meant. Two
texts about one check take their words from one function (`counted_words`), so that they cannot disagree.

A sixth, `theme_places`, takes nothing (Decision 60). It runs `theme fit` on the turn's grid, set and named lists, at
the turn's minimum score and short-entry cut-off, and returns `words`, `timed_out`, `refuted`, `dead_entry` and
`counted`, with every row and column counted from 1. A word has `text`, `length`, `places`, `total`, `dead_ends` and
`not_judged`, the last two counted among all its places. `places` holds the first `MAX_PLACES`
(`backend/assistant/tools.py`, five). A place has `row`, `col` and `direction`.
While no entry it crosses is open and runs from edge to edge, it also has `dead_end`, `dead_end_any`, `room` and
`finishes`: the crossing entries the word would finish with a `count` of 0, each with its place and `in_lists`, true for
a word under the minimum score and left out when the words of any score were not counted. Otherwise it has
`not_judged`, the number of those entries, and no figure. The order is that of `theme fit`, with the places not judged
moved to just before the dead ends, since `theme fit` calls most of them dead ends, which says nothing before the black
squares are in ([note](../../out-of-scope/theme-placements-left-out-by-the-fill-proof.md)). The line is
`Looked for places: 2 theme words not on the grid`, `Looked for places: every theme word is on the grid`, or, for a set
with no entry that counts, `Looked for places: no theme word`.

A seventh, `try_places`, takes `places`, each a `word` with the `row` and `col` of its first letter, counted from 1, and
`direction` (Decision 60). A row or a column outside the grid is an input error, as for squares. An empty list runs
nothing, answers `{"places": []}` and takes the cards away, so that an answer that tried a place can end proposing
none. Otherwise the tool runs `theme try` with the same grid, lists, minimum and cut-off, and returns the command's
object with every place counted from 1, those of `black_squares` and `refused` included, and with `counted`. The line is
`Tried HAIL at 23 Down`, for several `Tried 3 words: HAIL at 23 Down, FOG at 4 Across, SNOW at 31 Across`, and for an
empty list `Tried no place`. A refusal is a failed tool run whose line is the command's `error`, list paths replaced by
names. The command, its refusals and what each key holds are in the [CLI reference](../../specs/CLI_SPEC.md#theme-try).

The system prompt says to name no place for a theme word that `try_places` has not tried in the same answer, to propose
one place for each word and to try the words proposed together, in one call; to change and try again after a refusal;
when a try is a dead end, not to blame the place for one the grid had without the words, except when the words make a
dead end at any score and the grid had one only at the minimum; to say that a lower minimum would help when the words
of any score still hold; to say that the check cannot judge a place yet when `dead_end` is null; to let the last try
hold exactly the places proposed, or none; and not to repeat the figures, which the cards show.

`theme_report` gives a candidate `places_in_grid`, the number of its places that `theme fit` finds no dead end for,
only when the turn's state says that places can be counted (section 4.5): on a grid that is a dead end already, nearly
every place is one for that reason. The tool runs `theme fit` once, over the candidates alone. A candidate has no such
key when its status is not `orphan`, `paired` or `centre`, when a whole entry of the grid reads it, or when one of its
places was not tried in time or crosses an entry that is still open from edge to edge. When the look fails, the report
is given without it. The system prompt says what the number means, and to say nothing of the places of a candidate that
has none.

The tool definitions are strict: no other field is accepted. Before a `theme_find` result goes to the model
or the view, the backend replaces each list path with the list's name and adds `searched`, the names of
the lists searched. A row from the user's `My verdicts`, which the backend gives the command before the named lists,
is named `my_verdicts`, and `searched` does not hold it. The CLI's `total` and `truncated` are what rule 6 of section
4.1 asks for.

To find a partner for an entry that has none, the model reads the unpaired entries and their lengths from a
`theme_report` result and calls `theme_find` with those lengths. The system prompt says so.

When the CLI refuses, because the set is refused or for any other reason, the tool returns the refusal to
the model as an error result, and the `tool` event has `failed` true and the refusal's message as its
`summary`. The system prompt tells the model to pass the message on and not to guess.

Candidate rows in the view come from `theme_report` tool events: the entries of the report after the
entries of the set that turn sent, by position. A row shows the report's `status`, and offers "Add to set"
unless the status is `duplicate`, `too_short` or `too_long`, or its text has since been added to the set.
A status describes the set together with every candidate of the same call, so a candidate can be `paired`
with another candidate: the row then says that its partner is not in the set. A candidate with `places_in_grid` also says
`fits 4 places in the grid`, `fits 1 place in the grid` or `fits no place in the grid` after its status, while the grid,
the ticked lists, `My verdicts`, the minimum score and the short-entry cut-off are those the turn was sent with. For a turn that
came back from the tab's storage, section 5 says what a row still offers. The system prompt tells the
model to run `theme_report` on every entry it proposes, so that each proposal becomes a row.
The rows of an opened `theme_find` result offer no "Add to set": a
find row has not been checked against the set.

A note is a Markdown file in `backend/assistant/notes/`, written in our own words. Its header gives its
name, one line on when to read it, and the ids of its sources in `docs/resources/SOURCES.md`. No sentence is
copied from a source. The system prompt carries the index: each note's name and line.

| Sub-task | Note covers | Command | The command needs |
|---|---|---|---|
| Expand from a word or a category | Berry's procedure; the pun chain; the theme kinds and their rules | Expand | Text in the input: the word or the category |
| Repair a length | Inflected forms and pronouns; another entry of the missing length; drop, discard | Repair | A set that is not empty |
| Check consistency | The consistency rules; misfit cases; the four faults | Check | A set that is not empty |
| Prune | Sounding natural; whether it can be clued; one unifying idea | Prune | A set that is not empty |
| Place the entries | Rows, edges, the centre; which entry in which place; looking for places and trying them; the steps in the app | Place theme | A set that is not empty |
| Black squares | What each square forces; the orders the authors give; where a square helps; what a dead end means while the pattern is not finished | Black squares | A letter or a black square in the grid |
| Size, revealer, title | What each source advises; where a revealer goes | none | |
| Freshness | Where to look for earlier puzzles | none | |
| Fill order | Where to start the fill and what comes next; Berry's three rules; not corner after corner | none | |
| Open corner | How big is too big; making it smaller first; filling a stack layer by layer | none | |
| Fill dead end | What every author shares, where they differ, and the ways each gives; weak words with no dead end; the score; the app's own swap of two theme words, when it is offered and when it is refused, and trying it on a copy before proposing it | none | |
| Full grid | The last once-over: theme entries, repeated words, the three worst entries | none | |
| Fill an area | Searching an area and steering the search; what to look at in a fill; what to say when there is none | Fill this area | An area chosen on the grid |

A command is a preset message kept beside the notes. The view sends its `id`, with the input's text as
`message` when there is any; the backend puts the command's text, then the message, then the command's note in the
conversation (section 4.5, step 1), unless the conversation already holds that note as it reads now. A command's text ends "Follow the note <name>." The notes
Black squares (step 1) and Place theme (step 2) read the state in the message before they call `grid_report`. The note
`placing-theme` then tries its arrangement with `try_places`, after `theme_places` when the black squares are in.
The view disables a command button while what it needs is missing, and the backend refuses a command sent
without it. An entry that is set aside is not in the set, as the theme panel counts it, so a set whose every
entry is set aside is empty. The Expand command's text sets no limit
on what the model may propose (Decision 35). Decision 1 means that nothing is built for finding the idea.

**[?]**

A source the notes need may be missing from `docs/resources/SOURCES.md`. Whoever writes a note adds the missing
source to the register before citing it, as was done for Expand and Repair, written on 2026-12-17. The Repair
row named "swap" until then: the sources swap two entries of equal length when a grid will not fill, which
changes no length.

### 4.7 The next step

**[SPEC]**

Decision 58. The next step of the construction is the `next` of `grid-report --state`, `step` and `text`, `text` being the
whole line. The [CLI reference](../../specs/CLI_SPEC.md), `grid-report`, says when each step applies and defines its words.

`POST /api/assistant/next-step` takes `grid`, `size`, `wordlists`, `min_score` and `any_score_up_to` as
`/api/grid/check-fill` does, and `theme`, the set, which may be absent. It answers `{"step", "text", "note", "steps"}`:
the CLI's `next`, the name of the step's note, `null` for `theme`, and the CLI's `steps`, passed on. It refuses and fails
as `/api/grid/check-fill` does, calls no outside service, and works when the assistant cannot run.

When entries of the set are marked `must`, the line's `partner`, `place` and `words` steps read those entries only; with
no entry marked they read every theme word. The block under the grid asks this route too, whichever tool is open, and
shows `steps` and the line. It is built by the
[plan of the current step and the next one](../plans/2026-12-26-procedure-visible.md), which says what it shows.

A turn may carry `next`, `{"step", "text"}`, in place of `command`. The model is given `The app names this next step:
"<text>". What should I do? Follow the note <note>.`, then the typed words when there are any, then the note unless the
conversation already holds it (section 4.5, step 1). It needs nothing of the set or the grid. 400 `INVALID_REQUEST`:
`next` beside `command`; a `next` that is not an object with a `step` that has a note and a `text` that is not blank; a
`message` that is there and is not a text.

| `step` | Note |
|---|---|
| `theme` | none: the view offers no `Ask`, and a turn that names it is refused |
| `partner` | `repair` |
| `place`, `words` | `placing-theme` |
| `squares`, `mend` | `black-squares` |
| `dead_end` | `fill-dead-end` |
| `fill` | `fill-order` |
| `review` | `full-grid` |

---

## 5. The view

**[SPEC]**

The assistant has its own entry in the tool rail, `Assistant`, between `Theme` and `Review` (Decision 58). Its panel lies
over the tool column as the theme panel does, with the heading `Assistant` and a `×`, and the rail marks the tool that is
shown. Any other tool in the rail closes it; `×` shows what was there before. Opened while the theme panel is shown, it
covers that panel and does not close it, so that text typed there and a running `Apply All` go on. The theme panel has no
view buttons and shows the set only; where this document says the Set view, it is that panel. The Assistant view, below
the panel's heading, is one component that
takes the size, the grid, the set, the selected lists, an "add to set", an "add squares" and a "place words" function, so it can be mounted
elsewhere.
Its calls live in `src/api/`. The conversation on screen, the typed message and a running turn are held above the panel,
so closing it loses none of them.

**What is kept** (Decision 61). The conversation, what it sends back to the model and its cost are written to
`sessionStorage` under the document's id as each turn ends, a failed or stopped turn as it looked. The model still does
not remember that one. A reload that reopens the document brings the conversation back. The typed message is not kept
over a reload. A replacement of the document, by New grid, Open saved or an import, stops a running turn as Stop stops
it, and the view shows the conversation kept for the document now there, or none (Decisions 36 and 61), also when that
is the document already open; the typed message stays. A turn still running at a replacement is not kept, neither
its message nor its cost. At a reload the browser decides: Firefox fails the request before the page goes, so the turn is kept
as one that was cut off, and Chrome does not, so it is lost. A save under a new name, or as a `(copy)`, is the same document under a new id: the
conversation moves to it, the old id has none, and a running turn goes on. The save made as the page is left moves it too. `New conversation` also forgets what is kept
for the document, and closing the tab forgets all of it. When the storage has no room, the conversations of other
documents are dropped, the one longest unchanged first, until this one fits. If it does not fit alone, the others stay,
nothing of it is kept, an older version included, and the view says
`This conversation is too long to be kept: a reload or opening a grid ends it. Save as text keeps its words.` A browser that refuses storage gives the same sentence. A kept record that cannot
be read counts as none. What is kept is sent back untouched, but its thinking blocks are bound to the system prompt and the tools they were
written with: after an update of the app that changes either, the turn goes on without them (section 4.5, Decision 63).

**The next-step line** stands above everything listed below (Decision 58): the `text` of `/api/assistant/next-step`
(section 4.7), and a button `Ask`. The line shows above whatever the panel says, the reasons the assistant cannot run
included. `Ask` shows only when the assistant can run and the step has a note. It sends a turn with
`next`, takes the typed words along and empties the box, as a command button does; a failure puts them back. In the
conversation the line stands where a command's name does. `Ask` is off while an answer or a fill runs. The line is read
when the panel opens, and again half a second after the last change of the letters, the black squares, the set, the ticked
lists, the minimum score or the short-entry cut-off. Until the new line is in, the old one stays and `Ask` is off; only
the answer to the newest question counts. While a fill runs nothing is asked, and with the panel closed nothing is asked
either. When the state cannot be read there is no line and no error. The block under the grid (section 4.7) asks the
route on its own, so with this panel open the route is called twice after a change.

Top to bottom, the Assistant view then shows:

1. **The set strip.** The current set as chips, each with its length and whether it is paired or an orphan,
   from `/api/theme/report`, read when the view opens and whenever the set changes. It is shown whether or
   not the assistant can run. When the report refuses the
   set, the strip shows the refusal's message in place of the chips. An empty set shows one line saying so.
2. **The conversation.** The constructor's messages, a command's name above what was typed with it; under each, the
   line `Sent with it: ` and the `summary` of its turn's `state` event (Decision 51), or, for a grid the turn could not
   read, only the sentence that went in its place; the
   model's text as it arrives, which after a look-up is all at once (the chat plan, "Found by step 4"), where words between two
   pairs of asterisks on one line show in bold without them, a pair with a letter, a digit or an asterisk against its outer side
   (`S**T`) stays as typed, and no other Markdown is read;
   while a turn runs, the present stretch of thinking under "Thinking, not checked:", when the turn's last part is one
   (Decision 59); it folds away when a tool row or text follows it, and a folded one is not shown until the turn ends.
   While the last part is neither text nor a stretch with words in it, a waiting line: "Thinking…" before the first tool
   row or text, "Working on the answer. It will arrive in one piece." after one. From a `searching` event until the `tool`
   event that follows it, the line is "Searching, up to a minute…", which shows also when the last part is text, and
   under a stretch. Once a turn has ended, well, stopped or failed, a closed line `What it considered`, above its tool rows
   and text, opens to "Thinking, not checked:" and a paragraph for each stretch; a turn without thinking has none, and
   earlier turns keep theirs. A piece of thinking scrolls the conversation to its end only when the end was in sight,
   within 40 pixels, and a screen reader is not read each piece (`aria-live="off"`). A tool
   row per `tool` event, one line (`summary`) that opens to the result; candidate rows as section 4.6 describes them, each
   with the text, the length, the status and what it pairs with.

   Under an answer that ended well, before the tried squares, the places of its last `try_places` that was not refused,
   a card each in the order tried, in a list named `Places tried` (Decision 60). There are none when that try was of no
   place. A card says the word and its entry, as `HAIL · 23 Down`, then, each only when there is something to say: the
   black squares the word adds, as `Adds 2 black squares: row 4, column 10 · row 12, column 6.`; the words left for each
   crossing entry, as `22 Across 3 (5 at any score)`, one figure when the two are the same, and `22 Across 5 at any
   score` when nothing was counted at the minimum; in place of its figure, for an entry the word finishes with a count
   of 0, `Would finish 5 Across as letters that are in none of the lists.` or `… as a word under the minimum score.`;
   and, while a place is not judged, `Not judged yet: 9 of the entries it crosses still run from edge to edge.` or, for
   a place that could be judged alone, `Not judged yet: it was tried together with SECONDWIND, which cannot be judged.`

   Above the cards the verdict is said once, and not at all while a place is not judged. It is `No dead end found.
   Tightest crossing: 12 words.`, the fewest of a crossing entry still open, without the second sentence when none is;
   `Dead end: the grid can't be filled with the word here.` (`with these words here`); or, when the grid was a dead end
   at the minimum without the words too, `The grid is a dead end with or without this: the words run out at 17 Across.`
   (`with or without these`). Words that make a dead end at any score of a grid that had one only at the minimum get the
   first of these two, since they are to blame. A dead end that does not hold at any score adds `It holds with words of
   any score.` When a card adds a black square, a line says `The numbers on the cards are those the grid has with these
   words in.`

   Under the cards one button, `Place`, or `Place all` for several words, also for a dead end. A click writes every
   letter with a theme lock, those that stood there too, and the black squares, whatever the `Symmetry` switch says, as
   one Undo step, adds each word to the set as `Mark as theme word` does, tells the fill check which letters it wrote,
   and says, for example, `Placed HAIL and FOG. Added 2 black squares.` The button is off while a fill or `Apply All`
   runs, and when a square it would black has a theme lock, with the title `One of its squares has a theme lock`.
   Pointing at a card, or reaching it with the keyboard, draws its word and black squares; the button draws them all.
   The verdict, the line on the numbers, the button and the drawing are there only while the grid, the ticked lists,
   `My verdicts`, the minimum score and the short-entry cut-off are those the turn was sent with. Otherwise a card whose letters and
   black squares are all in the grid reads "in your grid", and unless all do, a line reads `These places were tried on
   another grid, other word lists, other verdicts, another minimum score or another setting for short entries than now.
   Ask again to use them.`

   An opened `theme_places` line lists for each word, for example, `HAIL: 12 places, 2 dead ends, 3 not judged.`
   (`HAIL: no place.`); an opened `try_places` line names each place, `HAIL at 23 Down`, or says `No place was tried.`
   Both then say what was counted, except the empty try.

   Under an answer that ended well, the squares of its
   last `grid_report`, if it blacked or opened any, by row and column, with `Add these squares` (Decision 49), or "in
   your grid" once all are black. When that try opened squares, those are listed apart from the ones it blacked, the
   button reads `Make these changes` with the count of each beside it, and "in your grid" also needs the opened squares
   open (Decision 50). Beside either button, "With these changes:" and what the check found in the try; the entry it
   names has the number of the tried grid. Pointing at the block of the proposed squares, or reaching its button with the
   keyboard, draws them on the grid: the squares to black as those of a theme placement are, the squares to open as empty
   ones. Only squares the click would change are drawn; leaving clears the drawing, and so does the click or an edit,
   after which nothing is drawn until the block is pointed at again. When the button is off the block takes the focus in
   its place, and with no button nothing is drawn. Nothing is written by pointing. Under an answer that searched an area, the fills of its last search that found
   any, a card each (Decision 56): every word the fill finishes with its entry and score, a `never` beside it
   ([milestone-3 design](2026-12-22-milestone-3-fill-with-help-design.md), section 6), and `Apply`. Pointing at a card,
   or reaching its button, draws its letters on the grid; `Apply` writes them in one step. Both work only while the
   grid, the ticked lists and the minimum are those the turn was sent with; otherwise a line says to ask again. A card
   whose letters are all in the grid reads "in your grid".

   Under an answer whose search found ways out, after those cards, a list named `Ways out` holds the ways of its last
   search that found any, a card each, in the order of the parts (Decision 57): `Take back STORAGE`, `A black square at
   row 1, column 12`, `It fills at 45` (`It fills at 0` for a fill found only at 0), `It fills with any word in
   entries of up to 4 letters`. A theme word's card comes last and says `theme word`. Pointing at a card, or
   reaching it with the keyboard, draws its fill in grey; the focus goes to the card's button, or to the card itself when
   it has none that can be pressed. A square the way
   empties shows the fill's letter or nothing, and the squares it blackens are drawn as those of a theme placement are.
   `Take back` empties the `cleared` squares and `Add` blackens the `squares`, each in one Undo step that writes no
   letter. A lower minimum has no button, the minimum being the constructor's setting, nor has a theme word, which stays
   protected until the constructor unmarks it. Once the grid, the ticked lists or the minimum differ from those the
   turn was sent with, the buttons are off, pointing draws nothing and no card takes the focus. The buttons are off, too,
   while a fill or `Apply All` runs. `Take back` and `Add` are off too when one of the
   squares they change has a theme lock, the mirror square of `Add` included.

   A turn that came back from the storage may be out of date in a way the view cannot tell, a verdict having changed
   perhaps, so every card of it counts as out of date (Decision 61). The fills and the ways out cannot be applied and draw
   nothing, and their line reads `From before the page was reloaded or another grid was opened. Ask again to use one.`;
   the lines on a rejected word and on a fill already in the grid stay and come first. The places tried behave as after a
   change of the grid, with that line in place of theirs. The tried squares keep their button and their drawing, and in
   place of what the check found a line reads `What the check found in this try is not shown: it is from before the page
   was reloaded or another grid was opened.` A proposed entry does not say how many places the grid has for it, and keeps
   `Add to set` while every entry of the set its turn was sent with is still in the set; once one is gone, the row has no
   button. Turns sent after that are ordinary ones.

   Above the conversation, once the first `usage` event of the conversation has come, a line `This conversation so far: `
   and the sum of the `cost` of every `usage` event of the conversation, as `about $` and the sum with two decimals, or
   `under $0.01` when the sum is under half a cent. It is hidden before the first `usage` event. It goes with the
   conversation: `New conversation` resets it, and each document's conversation has its own (Decision 61). It is the
   app's own sum of the prices of section 4.5, an estimate of what Anthropic bills and not Anthropic's figure.

   Under each answer that has ended, well, stopped or failed, a line `Opus 5.5 · high · about $0.21`: the model and the
   effort its `usage` events name, and the sum of their `cost` in the same words (Decision 62). A turn without a `usage`
   event has none, nor has one kept from before there was a choice.
3. **The command buttons**, from `commands`, and above them the area: `Choose an area`, after which a drag on the
   grid marks a rectangle, then its rows and columns with `Choose another` and `Clear` (Decision 56). It is sent as `area`
   with each message until it is cleared.
4. **The model and the effort**, two lists, `Model` and `Effort`, from the status answer (Decision 62). They show the
   constructor's choice, kept in `localStorage` for every document, or the default. A choice the backend no longer offers
   is dropped. They stay on while a turn runs, and count from the next message. When what they show differs from what the
   last remembered answer ran on, and no turn runs, a sentence says what the change can cost before anything is sent:
   `Changed since the last answer it remembers. The next message reads the whole conversation anew, which can cost about
   $0.41 on top of its answer, once.`
   The amount is the tokens of that answer's last request, sent and written, at the new model's price of a cache write.
5. **The input**, with Send. While a turn runs Send is replaced by Stop, which ends the request, and the
   command buttons are disabled. "New conversation" clears the view and starts one; while a turn runs it
   stops the turn first. Once the conversation has a turn, `Save as text` stands beside it, off while a turn runs
   (Decision 61). It downloads `assistant-conversation.txt`: a heading, the cost as the view words it when one is known,
   then for each turn the message with a command's name in brackets, its texts and the summary of each look-up in the
   order they came, and why it was not finished. The thinking, the `Sent with it` line and the cards are left out, and
   the file cannot be loaded back.

Before the first message the view says, in one sentence, that the constructor's messages, theme set and grid, with every
message, are sent to Anthropic: "Your messages, your theme set and your grid, with every message, are sent to Anthropic."
With each turn the view sends `locked`, every square with a theme lock as `[row, col]` from 0, and `selected`, the label
of the selected entry, only when it has a number and two squares or more (section 4.3).

When the assistant cannot run, the conversation, the command buttons and the input are replaced by one
plain sentence for each item of `missing`, saying what to do. When the status call itself fails, the view
says the backend could not be reached and offers Retry. In both, `Save as text` stands under the reason when there is a
conversation, since the download needs no backend.

A turn that ends with anything but `end`, a turn that is stopped and a turn whose stream is cut off stay on
screen with a line saying why and that the turn is not remembered, and the typed message is put back in the
input. A refusal before the stream is shown as a line with its message, and the typed message is put back in the
input. After a 503 the view reads the status again.

"Add these squares" writes to the grid as it is at the click. A square that holds a letter or a lock by then, or whose
mirror square does, is left out with its partner, and a message says how many went in and how many did not. It writes
nothing while a fill runs. It does not use `/api/grid/apply-black-squares`, which removes letters and locks.

"Make these changes" (Decision 50) opens and blacks in one step, and writes all of the try or none of it: half a move
is another pattern than the one tried. When a square to black holds a letter or a lock, or its mirror square does, or
a square to open is a black square where a marked word ends (every square of a word of three letters or more locked,
on any of its four sides), the view shows a line that says so in place of the button: opened, the word would be longer
(#206). A try made before the word was marked can name such a square. The app reads theme words by their locks here, not
by the theme set, which is the CLI's to read (owner's ruling, 2026-12-21). The tool's grid carries no theme locks, so a try can black an
empty square that is locked: a move that does so has no button from the start, while a try that only adds keeps
`Add these squares`, which leaves the locked square out and says so. An opened square is empty; opening takes no letter
away.

The line "With these changes:" about a dead end is the try's `refuted` and `dead_entry`, not the model's text: "No dead end found.", or
"a dead end. Once every crossing is counted, no word of your lists is left for" the entry. It says what the check
proves: the entry is the first one the proof empties, and words may still match that entry's own letters. The line under
the grid says the same in a sentence of its own ("This grid can't be filled as it stands: the words run out at ...").
Two more lines that start the same way follow it, each in a paragraph of its own and only when
true of the whole tried grid: the number of the try's `short` entries ("2 entries under three letters.", "1 entry under
three letters.") and, when its `connected` is false, "the grid is not in one piece.". The view shows these lines only while
writing the try onto the grid as it is would give the rows the tool returned, and the lists ticked are those the turn
was sent with: the verdict and the entry's number belong to that grid and those lists. Otherwise a line says that what
the check found is not shown.

**Width.** The panel's left edge can be dragged to widen it, for both panels. The width stays between 450px
and the smaller of 900px and 70% of the window. The chosen width is kept across reloads through
`usePersistentState`; a kept width the window cannot give is narrowed for display and not overwritten. In a
window too narrow for that range the panel behaves as it does today, full width under 768px, and the edge
cannot be dragged.

**Look.** The Assistant view uses the tokens of `src/styles/bench/tokens.css`. The theme panel is not restyled
by this work.

**[SPEC]**

"Add to set" calls the function that the workbench's Add calls, with the candidate's text as one line
(milestone-1 spec, Decision 20 and section 6.5). A text that holds spaces is one entry: the blanks at its ends
are removed and it is otherwise kept as written, so `Tina Fey` is added as `Tina Fey` and the report gives its
grid form. Nothing is upper-cased, cleaned or compared in the browser, and the set asks for a report as after
any change (Decision 25 there). While a fill or `Apply All` runs, "Add to set" is disabled, as the workbench's Add is
(Decision 33 there).

Claude's default, read from section 6 of the milestone-1 spec at 0.4.0, itself Claude's default outside the
owner's rulings A to F; not ruled by the owner.

---

## 6. Stages

**[SPEC]**

The owner's order (Decision 9), one code writer at a time.

| Stage | Built | Proved by |
|---|---|---|
| 1 Tools | `theme find` in the CLI; `CLIAdapter.theme_find`; the `theme find` route and its API description | The tests of section 3.5 |
| 2 Harness and interface | `requirements-assistant.txt` and the README's install command; the status route; the turn route and its stream; the loop with `theme_report`, `theme_find` and `read_note`; the notes index in the system prompt; the Assistant view; the panel's width | The two first tasks below; backend tests with a scripted stand-in for the model at the SDK's edge, for each case of sections 4.3 to 4.6; the status route with and without the package; view tests; a run in a real browser against the stand-in <!-- docs-check: allow (planned by this spec, not built yet) --> |
| 3 Knowledge and the real chat | The notes not yet written, of the six; the full system prompt; the four commands; sample theme tasks run with real credentials; the user-guide page; the API description | Each note's claims checked against its sources by a second reader; the sample transcripts read for any letter fact with no tool result behind it <!-- docs-check: allow (planned by this spec, not built yet) --> |

The assistant's tests are skipped where the SDK is not installed, and the test workflow installs it on its
Python 3.10 and later jobs.

**The first version the owner uses** (Decisions 45 and 47) is stage 1, then stage 2 without the set strip and the
panel's width, with the system prompt of stage 3 in its basic form (the three tools, the notes index and the rules of
section 4.1), then a few real theme requests and what they show to correct. Its knowledge is the notes Expand and Repair,
which the model opens with `read_note`; Check and Prune ship with it if they are written and checked by then, and the <!-- docs-check: allow (planned by this spec, not built yet) -->
code does not wait for them. `commands` is empty, so the view shows no command button. What the first version leaves
out is built right after it, the command buttons and the remaining notes first. Nothing of it is dropped.
The four command buttons and the notes Size and Freshness followed on 2026-12-18 (the chat plan's step 5); the
set strip, the panel's width and the guide page are still to build.

Stage 2 starts with two tasks, and nothing is built on what they check before they are done (Decision 33).

1. (Run on 2026-12-14, ahead of stage 1; it holds, with one finding. Section 7's note has the result.) A
   proof on the server `run.py` starts, reached through the dev server's proxy as the browser reaches it:
   a `POST` answer arrives piece by piece; the backend finds out that the browser ended the request, and how
   soon; another request is answered while a stream is open.
2. One real turn against the API, run as a script, with `theme_report` and `theme_find` as its tools. It
   needs the package and a key, it is one billed turn (a request to the API for each round of tools), and
   it needs the owner's yes at the time. The
   stand-in is then built to the shape this turn showed.

If the proof fails, the question goes back to the owner before stage 2 goes on. The design to return to is
in `docs/out-of-scope/assistant-turns-and-conversations-kept-by-the-backend.md`; rules 4 and 5 of section
4.1, sections 4.3 to 4.5 and section 5 would change with it.

The notes are text, not code. They are drafted beside stages 1 and 2, Expand and Repair first (Decision 46).

---

## 7. What this changes elsewhere, and what it leaves out

**[SPEC]**

The milestone-1 spec's row "5 Theme helpers" reads "Candidates by pattern, alternates of a needed length,
theme size against the profile". When the assistant is built that row is rewritten to name this document,
and its three items stand as follows.

| The row's item | Here |
|---|---|
| Candidates by pattern | `theme find` searches around a word. Fixed-length patterns stay with the `pattern` command, which exists |
| Alternates of a needed length | `theme find --length`, and the Repair command |
| Theme size against the profile | Not in this document. Decision 34 of the milestone-1 spec (section 4): `theme report` gives the count and the guides' figures side by side, with no check that compares them |

Also changed when the stage that needs it is built: `docs/api/openapi.yaml` and `docs/api/API_REFERENCE.md`
(the `theme find` route with stage 1, the assistant's routes as section 6 places them); the README's
install section (the optional part and the command that installs it); the milestone-1 spec's row
"Theme helpers are specified after the workbench is in use"; the roadmap's "Theme helpers" item.

Left out of this document:

- Letter checks per theme kind (hidden word, added or dropped letter, anagram). Added if the sample tasks
  show the need.
- Sound-alike search. It needs pronunciation data the project does not hold.
- Conversations that can be loaded back or are kept after the tab closes, and summarising or trimming a long one.
  Decision 61 keeps them for the tab and saves one as text.
- The same chat for the clue stage.
- A second provider.
- What the owner ruled out on 2026-12-13. Each has a note in `docs/out-of-scope/`, named in section 1.

**[NOTE]**

Costs and unknowns the owner should have in view. Each turn costs tokens on his account, and nothing has
been measured. Chat answers vary, so the chat is judged on sample tasks while the tools are tested exactly.
`broda.owl` states no licence, like the lists already shipped.

**[NOTE]**

Checked on 2026-12-14, one run of each case, with no file of the repository changed: the real Flask app,
started by the call `run.py` makes with debug off, given one throwaway streaming route; the project's Vite
dev server in front of it; Firefox reading a `POST` answer with `fetch` on a page of that dev server.

- Five pieces written one second apart were read 4, 1011, 2021, 3026 and 4032 ms after the request.
- A `GET /api/health` sent 2.2 seconds into the open stream was answered in 89 ms.
- After the browser ended the request, the backend's next write still succeeded and the one after it
  failed: with a piece every second the generator was closed 1.5 seconds after the end, with a keep-alive
  comment every 5 seconds 8.5 seconds after, with one every 2 seconds 2.5 seconds after. A generator that
  wrote nothing never learned of it and ran to its end.
- A closed tab ended the stream as an ended request does; the moment of the close was not timed.

Not measured: another browser; `FLASK_DEBUG=1`; the backend reached without the proxy; a second stream open
at the same time.

**[?]**

The 2 seconds between keep-alive comments (section 4.3) are Claude's default from this result, not ruled.

---

## 8. Changelog

- 2026-12-27, Claude: 0.1.33. The answer of `/api/assistant/next-step` has `steps`; the line's theme steps read the
  entries marked `must` when there are any; the block under the grid asks the same route (sections 4.7 and 5). The design
  is the [plan](../plans/2026-12-26-procedure-visible.md), which the owner approved on 2026-12-27.
- 2026-12-27, Claude: 0.1.32. Section 5: words between two pairs of asterisks in an answer show in bold. The system prompt still
  asks for no Markdown, which the model does not always follow, and `Save as text` keeps the asterisks. His, on 2026-12-26
  at 18:08: the bold, and no more of Markdown than that. Claude's and not the owner's words: which asterisks count, and that the
  saved text keeps them. No decision is changed.
- 2026-12-26, Claude: 0.1.31, Decision 64. `grid_report` takes `swap`, run by `grid-report --swap` with the turn's marked
  squares; the system prompt and the note `fill-dead-end` say to try a swap before proposing it, and no longer that no
  tool tries one (section 4.6, and the row of the notes table). His: who tries, the assistant, and how the swap is made,
  a click in the Grid tool, both taken as recommended. Claude's and not the owner's words: the rest, as section 4.6 has
  it.
- 2026-12-26, Claude: 0.1.30, Decision 62, which makes the model of Decision 15 and the effort of Decision 52 the defaults
  of a choice. `models`, `efforts` and `defaults` in the status answer, `model` and `effort` in a turn and in its `usage`
  events, two API refusals worded (sections 4.2 to 4.5); the two lists, the line under an answer and the cost of a change
  (section 5). His: the wish, and the models, the efforts and the change in mid-conversation, taken as recommended.
  Claude's and not the owner's words: the rest. With it Decision 63, his: a conversation refused after an update goes on
  without the old thinking (section 4.5).
- 2026-12-26, Claude: 0.1.29, Decision 61, which amends Decision 36. The conversation is kept in the tab's storage for
  each document: back after a reload, put away with its document at a replacement, moved with a new id (sections 4.1 and
  5). `Save as text`, and what the cards of a conversation that came back offer (sections 4.6 and 5); section 7's line on
  saved conversations follows. His: the three matters, taken as recommended. Claude's and not the owner's words: the
  rest, as the plan of 2026-12-26 has it.
- 2026-12-26, Claude: 0.1.28. Section 4.6: the system prompt and the note `fill-dead-end` name the Grid tool's
  `Swap … with:`, with its conditions and its refusals, and say that no tool tries a swap, the one exception to trying
  a place first; the note `repair` points there. The assistant had sent the owner to clear the two words by hand. No
  decision is changed.
- 2026-12-23, Claude: 0.1.27, Decision 60. The tools `theme_places` and `try_places`, `places_in_grid` in the result of
  `theme_report`, and the command `theme try` behind a try (sections 4.5 and 4.6); the places tried as cards with one
  button, and the count beside a proposed entry (section 5). Section 4.1, rule 2: the two buttons that write places.
  His: one button for places tried together. Claude's and not the owner's words: the rest, as section C of the plan has
  it.
- 2026-12-23, Claude: 0.1.26, word verdicts (the milestone-3 design, section 6). Section 3.1: a score below 0 is read.
  Section 4.6: a row from `My verdicts` is named `my_verdicts`. Section 5: a `never` beside each word of a fill's card.
  No decision is changed.
- 2026-12-23, Claude: 0.1.25, `search-area` answers three keys about the words of one entry for the Search tool's marked
  area ([milestone-3 design](2026-12-22-milestone-3-fill-with-help-design.md), section 7 (b) and (c)). The tool
  `search_area` leaves them out of its result (section 4.6).
- 2026-12-23, Claude: 0.1.24, Decision 59. The request asks for a summary of the thinking, the stream has a `thinking`
  event and the view shows it (sections 4.1, 4.4, 4.5 and 5). With it, section 5: the proposed black squares drawn on the
  grid, and the two lines on short entries and a grid in pieces. His, on 2026-12-22 at 21:03: the summary, as it arrives.
  Claude's and not the owner's words: the rest, as the plan's section B has it.
- 2026-12-22, Claude: 0.1.23, Decision 58. The chat leaves the theme panel for its own place in the tool rail (section 5),
  and the next step of the construction comes with it: the route, `next` in a turn and the steps' notes (section 4.7),
  and the line with `Ask` (section 5); sections 4.1, 4.3, 4.5 and 4.6 follow. It replaces the part of Decision 8 that made
  the chat a view of the theme panel. His, on 2026-12-22 at 21:03: the assistant gives way to other tools and comes back
  as it was, and the line stands at the top of its panel. Its own entry in the rail is Decisions 3 and 4 of the
  assistant-while-building design, ruled before. Claude's and not the owner's: the order of the steps, the 8 letters, what
  counts as the pattern being in, and points 8 to 14 of the plan's section A.
- 2026-12-22, Claude: 0.1.22, Decision 57. The tool `search_area` asks for the ways out, sends the theme set, and its
  `outcome` names them (section 4.6); the cards of the ways out and their buttons (section 5); section 4.1 rule 2 and the
  sentence on untried squares (section 4.6) follow. With it, the `searching` event and the waiting line while a search
  runs (sections 4.4 and 5). His, on 2026-12-22 at 19:46 ("go"): the sentences of a part that frees nothing name what was
  tried, the lower minimums end at 0, and the line while a search runs. Put to him then as defaults: the card at 0, and
  that a theme lock puts `Add` off as it does `Take back`. Claude's and not the owner's: that a theme word is tried only
  when no other word and no black square frees the area, the other sentences, and the cards' wording. The four kinds,
  their order and their time limits are the plan he approved on 2026-12-22 at 17:45, or a default of its builder.
- 2026-12-22, Claude: 0.1.21. Section 4.6: three rules for what a tool tells the model, each from a fault seen in real
  answers or in review. No decision changes.
- 2026-12-22, Claude: 0.1.20, Decision 56. The tool `search_area`, the turn's `area`, the note `fill-area` and the command
  Fill this area (sections 4.1, 4.3 and 4.6), the area above the buttons and the fills as cards (section 5). Decision 54's
  "names no word to enter" holds for one entry, and no longer for an area. Claude's and not the owner's: at most three
  fills and ten seconds, which fills come first, the sentence `outcome`, that the cards are those of the last search that
  found any, and the note's contents.
- 2026-12-22, Claude: 0.1.19, Decision 55. The state is read at the turn's minimum score and short-entry cut-off, and
  the state, its line on the page and the result of `grid_report` name the words they counted (sections 4.3, 4.5 and
  4.6). Claude's and not the owner's: `counted` in the result, the system prompt's sentences on it, and the minimum
  named in the page's line. 0.1.18 and Decision 54 are the notes on filling, on a branch of their own at this date.
- 2026-12-21, Claude: 0.1.18, Decision 54. Section 4.6: the notes `fill-order`, `open-corner`, `fill-dead-end` and
  `full-grid`, a row each in the table of notes; `black-squares` keeps the early dead end only and sends the later one to
  `fill-dead-end`. The system prompt's first sentence now names the fill, and one sentence says that the assistant cannot
  list the words that fit an entry; the notes read which words a count goes by from `counted` (Decision 55). Claude's and not the owner's:
  the four notes' contents and headers, the two prompt sentences, no command button on the first day, and that his lean of
  17:33 is the ruling.
- 2026-12-21, Claude: 0.1.17, at the build of slice 1 of the assistant's work with the grid. Decisions 51 to 53. Sections
  4.3 to 4.6: the turn takes `locked` and `selected`, reads the grid's state first and sends it with every message, the
  stream opens with a `state` event and gives a `usage` event after each finished request, a command's message carries
  its note unless the conversation holds it, the effort is `high`, a silent request ends at 120 seconds and the
  conversation is cached for an hour. Section 5: the state's line under each message, the cost line and the sentence
  before the first message. Claude's and not the owner's: the note carried with a button, the `usage` event and the cost
  line, the two notes that read the state first, and the order of the parts of a message. The prices are Anthropic's, read
  on 2026-12-21.
- 2026-12-21, Claude: 0.1.16, Decision 50. `grid_report` takes `open`; the view's button makes a tried move and shows
  the check's verdict on the try (sections 4.1, 4.6 and 5). That the button may open squares rested on the
  coordinator's reading of the owner's "sure" until 13:46, when he took the recommended option of the question put to him.
  The line under the grid now says what the check proves in its own sentence, so section 5 no longer sets the two apart.
- 2026-12-13, Claude: 0.1.0, first text, from the design draft of the same day and the owner's rulings.
- 2026-12-13, Claude: 0.1.1, after one review. A turn is remembered only when it ends normally; `theme find`
  has its own reader rules and fuller fixtures; refusals, the stream's end, the width's range and the
  proposals table are made definite; the milestone row's three items are placed.
- 2026-12-13, Claude: 0.1.2, after a second reading by five agents, for what could be cut, and the owner's
  "as your recommend" of 18:37. A turn is one request and the view holds the conversation; `theme find` no
  longer reads the set or counts rows per label; a declined request is not run again; the key comes from the
  environment only and the README names the install command; the width has no reset and no keyboard path;
  stage 2 starts with the stream proof and the real turn. Proposal 34 is new.
- 2026-12-13, Claude: 0.1.3, after one cold reading of 0.1.2, which found no ruling misrecorded. Decided
  where 0.1.2 was silent: the model runs `theme_report` on every entry it proposes; a status covers the
  candidates of one call; rows are cut against the set their turn sent; `broda.owl` has a name in results;
  the key's variable is named; a running tool is left to finish when a turn is stopped; the other controls
  while a turn runs; refusals before the stream; unnamed stop reasons; the thirteenth tool request.
- 2026-12-13, Claude: 0.1.4, on the owner's five answers of 19:48. `theme find` gets a route in stage 1;
  the model, the lists the chat searches and the rule on a turn that ends early stand as they were
  proposed; Expand has no stated limit, and proposal 34 is withdrawn.
- 2026-12-14, Claude: 0.1.5, on the owner's "Accept all" of 11:54. Proposals 12, 13, 19, 22 and 23 are
  ruled. A replaced document starts a new conversation (Decision 36). Seven choices of 0.1.3 and 0.1.4 get
  the numbers 37 to 43, their text unchanged.
- 2026-12-14, Claude: 0.1.6, before stage 1's tasks. Section 3 gains a block of seven defaults where its
  text was silent; all 42 rows of its tables agree with a script written from its words.
- 2026-12-14, Claude: 0.1.7, after the stream proof of stage 2 was run early. It holds. One finding: the
  backend notices an ended request at its second write after the end, so the keep-alive comment comes every 2
  seconds and not as often as the progress stream's. The real turn is one billed turn, not one request.
- 2026-12-14, Claude: 0.1.8, after one cold review of stage 1's tasks. Section 3's `[?]` block gains three
  defaults: `--` before WORD, the shapes of `wordlists` the route refuses, and the route's type check of the
  options, which narrows "as they came".
- 2026-12-14, Claude: 0.1.9, on the owner's "4. b" of 16:31. Decision 44: the route checks only that
  `lengths` is an array and hands the other option values to the command as text; 0.1.8's type check by the
  route goes. A malformed `wordlists` is answered `INVALID_REQUEST`, as other routes answer a malformed body.
- 2026-12-14, Claude: 0.1.10. Section 5's `[?]` on "Add to set" is settled from the milestone-1 spec's section 6
  (0.4.0): it calls the function the workbench's Add calls, with one line, so a text with spaces is one entry
  kept as written; it is disabled while a fill runs. Claude's default, not ruled.
- 2026-12-17, Claude: 0.1.11, on the owner's "1a 2b 3a" of 10:49 and six questions of Task 1's worker. A first
  version is named in section 6 (Decision 45); the notes are drafted beside the code (Decision 46); the route of
  Decision 11 stays in stage 1. Section 3's `[?]` block gains six defaults for the command.
- 2026-12-17, Claude: 0.1.12, at the take-in of stage 1's Task 1. Section 3's `[?]` block gains five defaults on
  unusual list files; section 4.6's Repair row loses "swap"; the notes Expand and Repair are written.
- 2026-12-17, Claude: 0.1.13, on the owner's words of 14:30. Decision 47: the first version holds a baseline of theme
  knowledge, so `read_note` and the notes index move from stage 3 to stage 2 (section 6). <!-- docs-check: allow (planned by this spec, not built yet) -->
- 2026-12-18, Claude: 0.1.14, at the build of the command buttons (the chat plan's step 5). Section 4.2: `commands`
  also gives `needs`. Sections 4.3 and 4.6: a command sent without what it needs is refused, and an entry that is set
  aside is not in the set. Section 5, item 2: a command's name in its turn, and the waiting line; after a look-up the
  text comes all at once (the owner's ruling of 2026-12-18 in the chat plan, "Found by step 4", which also says why the
  built wording differs from the ruling's). Section 6: what followed the first version. `needs` and the wait's wording
  are Claude's defaults, among those the owner approved with the step's plan on 2026-12-18 ("The rest is approved").
  The name in the turn and the set-aside rule are Claude's too and were not in that list: the chat plan's "Defaults on
  screen" gives what each rests on.
- 2026-12-19, Claude: 0.1.15, at the build of the guidance for the grid stage. Decisions 48 and 49. Section 4.2: the need
  `grid`. Sections 4.3 and 4.5: the turn carries the grid, which the model gets from `grid_report` alone; a limit on a
  silent request. Section 4.6: the tool, two notes and their buttons. Section 5: the squares under an answer and the
  sentence on what is sent. Claude's defaults, on the plan page the owner approved at 20:05: the two buttons' names, place
  and needs, mirror squares whatever the Symmetry switch says, and the limit's first value. Claude's and not on that page:
  a pair is left out whole, an answer that failed offers no squares, and neither does one whose last look tried none.
