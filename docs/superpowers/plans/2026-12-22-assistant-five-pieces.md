# The assistant's five pieces: plan

**Approved 2026-12-22, 21:03**, `worker-session-1`'s tab: "1a 2a 3a", to the three questions of the section "Ruled"; the defaults at the end
were in the same message, to be taken unless he objected.

Closes the milestone 2 item "Know-how for the first steps" of the [roadmap](../../roadmap.md). Comes from the
[assistant-while-building design](../specs/2026-12-21-assistant-while-building-design.md), section 5, slices 2 to 6. Decisions 1 to 5 named below
are that design's.

## Three pull requests, in this order

| | Pieces | Can start |
|---|---|---|
| **A** | The next-step line; the assistant's own place in the rail | The CLI half now (`cli/src/core/grid_report.py`, in no other lane's branch). The page half after `feat/walkback` merges |
| **B** | The thinking shown during the wait; black squares rounded off | After `feat/walkback` (same lines of `AssistantView.jsx`, `useAssistant.js`, `loop.py`) |
| **C** | Trying a place; the list of theme words not on the grid | After `feat/walkback` and `feat/partner-slot` (`theme place`, `gridEdits.js`) |
| **D** | Two tries with the real model, then the roadmap tick | After C |

B holds two small changes to the same view. C holds two tools that share one card. `feat/only-tried-words` blocks none of them.
For A to C: a subagent writes the tests from this page alone, seen to fail; the session writes the code; one review; a subagent writes the guide; his push.

## What `main` covers since the design

- **Places:** `theme fit` lists every open entry a missing theme word fits, with both figures per crossing and dead ends last (#208); the Theme panel draws
  a place and writes it in one click. `theme suggest` and `theme place` are in the CLI (#223). The assistant can use none of it yet.
- **List of missing theme words:** their names go with every message (#209). Their places do not.
- **Black squares:** adding, opening and moving are tried and applied in one click with the check's verdict (#205). The CLI's answer to a try already names
  entries under three letters and a grid in two pieces; the page shows neither.
- **The wait and the rail:** nothing.

## Measured for this plan (2026-12-22, one invented 15x15)

- **The wait.** Three real `Black squares` answers at today's settings took 58 to 67 seconds, and the first word of the answer came after 56 to 65. With the summary
  on, its text began 3 to 4 seconds into every request, after a look-up too. One run per setting; 89 cents in all. Anthropic's documentation says showing it does not change the bill.
- **When a place can be judged.** With no black squares, 9 of a 10-letter word's 10 crossing entries ran from edge to edge and the check called every place tried a dead end.
  With the finished pattern none did, and the fewest words left at a crossing was 44 to 85. Three theme words, one grid.
- **The state command** took 0.13 s and `theme fit` 1.0 s, so the next-step line can follow each edit.

## A. The next step, and the assistant's own place

**He sees:** `Assistant` in the rail, below `Theme`. At the top of its panel: `Next: black squares. 12 in, 38 is the usual maximum.` and a button `Ask`.

1. The Theme panel shows the set only. `Assistant` opens the assistant. Its conversation, typed text and running answer survive closing it.
2. `grid-report --state` gives `next`: a step and its facts, by the first row that applies. "Pattern in" means that no open entry runs from edge to edge.

| | When | The line |
|---|---|---|
| 1 | No theme entry, and an empty grid | `Next: a theme. Add its entries under Theme.` |
| 2 | Pattern not in; an entry has no partner of its length and is not `Centre` | `Next: a partner for SECONDWIND, 10 letters.` |
| 3 | Pattern not in; a theme word of 8 letters or more is off the grid | `Next: place the theme. 1 of 3 on the grid.` |
| 4 | Pattern not in | `Next: black squares. 12 in, 38 is the usual maximum.` |
| 5 | Entries under three letters, or a grid in pieces | `Next: mend the pattern. 2 entries under three letters.` |
| 6 | A dead end | `Next: a way out of the dead end at 17 Across.` |
| 7 | A finished entry in no ticked list that is not a theme word | `Next: check 26 Down. It is in none of your lists.` |
| 8 | A theme word is off the grid | `Next: 2 theme words still to place: HAIL, FOG.` |
| 9 | An open entry | `Next: fill. The tightest entry is 35 Down, 44 words left.` |
| 10 | None of these | `Next: review the full grid.` |

3. An entry set aside counts in no row. Rows 6 and 9 count words as the box under the grid does (minimum score, short entries).
4. The line follows an edit within about a second and sends nothing to Anthropic. When the state cannot be read there is no line and no error.
5. `Ask` sends one message about that step, with the note that fits it. It is off while an answer or a fill runs. Without a key the line shows and `Ask` does not.

**Touches:** `grid_report.py`, a new route with its `openapi.yaml` entry, `backend/assistant/commands.py`, `ToolRail.jsx`, `ThemeWordsPanel.jsx`, `App.jsx`, a new component.

## B. The wait, and black squares

**He sees:** grey text under the last look-up while it thinks. Pointing at the proposed squares draws them on the grid.

1. The summary of each stretch of thinking appears as it arrives, under the words `Thinking, not checked:`. The next stretch replaces it.
2. When the answer's text begins, the thinking folds into one line that opens. After Stop or a failure it stays folded, and the turn is not remembered, as today.
3. With no summary, today's waiting line shows. `Searching, up to a minute…` still shows while a search runs.
4. The thinking goes back to the model exactly as received, and never counts as the answer's text.
5. Pointing at the proposed squares, or reaching their button by Tab, draws them: squares to black in dark grey, squares to open as empty. Leaving clears it, and so does any edit. Nothing is written.
6. Beside the check's verdict, only when true: `With these changes: 2 entries under three letters.` and `With these changes: the grid is in two pieces.`
   Both follow the verdict's rule: shown only while a click would give the grid that was tried.

**Touches:** `loop.py` (one request setting, one event), `useAssistant.js`, `AssistantView.jsx` with its styles, `App.jsx`. No CLI change.

## C. Places

**He sees:** under an answer, one card for each place, such as `HAIL · 23 Down · No dead end found. Tightest crossing: 191 words.` with the figures of each crossing and `Place`.

1. `try_places` takes one or more words with row, column and direction, and writes them together on a copy, with the black squares `theme place` would add. A conflict is refused with the CLI's reason.
2. Each card gives the black squares it adds and, for each crossing entry, the words left at the minimum score, then at any score (Decision 2).
3. A place is not judged while an open entry it crosses runs from edge to edge. The card then says `Not judged yet: 9 of the entries it crosses still run from edge to edge.` with no figure and no dead end.
4. When the grid was a dead end before the word, the card says that instead of blaming the place.
5. `theme_places` gives the model the list of `theme fit`: the best five places of each missing word, how many there are, and how many are dead ends.
6. Cards come from the answer's last `try_places`. Pointing at one draws it. `Place` writes and marks the word in one Undo step; with several cards, `Place all` does it in one step.
7. Cards work while the grid is the one sent plus any of these places, with the same lists and minimum. Otherwise a line says to ask again.
8. A proposed theme entry also says `fits 4 places in the grid`, once the pattern is in.
9. The model names no place that `try_places` has not tried in that answer.

**Touches:** `theme_place.py` and `cli.py` (figures for a place), the adapter, `tools.py`, `prompt.py`, the note `placing-theme`, `AssistantView.jsx`, `App.jsx`.

## D. Before the tick

A move of black squares with the real model, then one invented 15x15 taken from this advice to a full fill, in the app. An answer cost 27 to 32 cents today, so ten are about $3.
If the grid does not fill, the item stays open and the roadmap says why.

## Ruled

| | Question | Chosen | What it beat |
|---|---|---|---|
| 1 | When he picks another tool, does the assistant stay? | It gives way, as every tool does, and one click brings it back as it was. So Decision 4's "stays open at the black squares and during the fill" holds while he types or sets black squares, not beside the Search list | A second column beside the other tools ([note](../../out-of-scope/assistant-in-a-second-column.md)) |
| 2 | Where is the next-step line? | At the top of the assistant's panel | Under the grid ([note](../../out-of-scope/next-step-line-under-the-grid.md)) |
| 3 | What shows during the wait? | The model's own summary, as it arrives | One short title at a time ([note](../../out-of-scope/thinking-shown-as-titles.md)) |

## Defaults (Claude's)

- The order of the ten steps, and 8 letters as the length from which a theme word goes in before the black squares.
- "Pattern in" as defined in A. It was tried on one grid. A long open entry left on purpose keeps the line at step 4 until it is filled.
- The model stays Opus 5.5. On Opus 5.6 the documentation says a summary comes only after each stretch of thinking, so a change of model reopens question 3. "All the available word lists" stays the ticked ones.
- Left out: dragging a word to another place, comparing cards side by side, clicking a square to ask about it.
