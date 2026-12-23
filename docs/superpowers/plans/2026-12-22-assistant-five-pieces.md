# The assistant's five pieces: plan

**Approved 2026-12-22, 21:03**, `worker-session-1`'s tab: "1a 2a 3a", to the three questions of the section "Ruled"; the defaults at the end
were in the same message, to be taken unless he objected. Reviewed once after that; what the review changed is listed at the end.

Closes the milestone 2 item "Know-how for the first steps" of the [roadmap](../../roadmap.md). Comes from the
[assistant-while-building design](../specs/2026-12-21-assistant-while-building-design.md), section 5, slices 2 to 6. Decisions 1 to 5 named below
are that design's.

## Three pull requests, in this order

| | Pieces | Can start |
|---|---|---|
| **A** | The next-step line; the assistant's own place in the rail | The CLI half now (`cli/src/core/grid_report.py`, in no other lane's branch). The page half after `feat/walkback` and `feat/partner-slot` merge (`App.jsx`, `ThemeWordsPanel.jsx`) |
| **B** | The thinking shown during the wait; black squares rounded off | After `feat/walkback` (same lines of `AssistantView.jsx` and `useAssistant.js`) |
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
2. `grid-report --state` gives `next`: `{"step", "text"}`, `text` being the whole line, by the first row that applies.

| | `step` | When | `text` | Note |
|---|---|---|---|---|
| 1 | `theme` | No theme word, and no letter and no black square in the grid | `Next: a theme. Add its entries under Theme, or start on the black squares.` | none |
| 2 | `partner` | Pattern not in; a long theme word is an `orphan` and not the middle one | `Next: a partner for SECONDWIND, 10 letters.` | `repair` |
| 3 | `place` | Pattern not in; a long theme word is off the grid | `Next: place the theme. 1 of 3 on the grid.` | `placing-theme` |
| 4 | `squares` | Pattern not in | `Next: black squares. 12 in, 38 is the usual maximum.` For a size with no maximum: `Next: black squares. 12 in.` | `black-squares` |
| 5 | `mend` | Entries under three letters, else a grid not in one piece | `Next: mend the pattern. 2 entries under three letters.` or `Next: mend the pattern. The grid is not in one piece.` | `black-squares` |
| 6 | `dead_end` | A dead end | `Next: a way out of the dead end at 17 Across.` | `fill-dead-end` |
| 7 | `words` | A theme word is off the grid | `Next: 2 theme words still to place: HAIL, FOG.` | `placing-theme` |
| 8 | `fill` | An open entry | `Next: fill. The tightest entry is 35 Down, 44 words left.` | `fill-order` |
| 9 | `review` | None of these | `Next: review the full grid.` and, when there are any, ` 1 word is in none of your lists.` | `full-grid` |

3. The words of the table:
   - **Theme word:** an entry `theme report` calls `orphan`, `paired` or `centre`, as `theme fit` counts them. One set aside, repeated, too short or too long is none.
   - **Long:** 8 letters or more. When the set has no such word, every theme word is long. Row 3 counts the long ones only.
   - **The middle one:** the long `orphan` of odd length, when it is the only such orphan, the grid's side is odd, the set has another long theme word
     and no theme word is marked `Centre`. It needs no partner. Of two such orphans neither is the middle one. A set's only long word is asked for a partner:
     one entry is no theme.
   - **Pattern in:** no open entry runs from edge to edge, or the black squares are at the usual maximum of the size or above it.
   - **On the grid:** a finished entry reads the word, marked or not.
4. Row 2 names the first word it applies to. Rows 2 and 7 name words in the set's order, by their letters on the grid; row 7 names three at most, then `and 2 more`: `Next: 5 theme words still to place: HAIL, FOG, SNOW and 2 more.` One of anything is said in the singular: `1 entry under three letters`, `1 theme word still to place: HAIL.`, `1 word left`. Of several, row 9 says ` 2 words are in none of your lists.`
5. Rows 6 and 8 count words as the box under the grid does (minimum score, short entries). Row 9 counts the finished entries in no ticked list whose letters are no entry of the set, set aside or not.
6. The line follows an edit within about a second and sends nothing to Anthropic. When the state cannot be read there is no line and no error.
7. `Ask` sends the message `The app names this next step: "Next: ...". What should I do? Follow the note <note>.` with that note, as a command does, and whatever the set or the grid holds. Row 1 has no `Ask`: the idea of a theme is his.
   `Ask` is off while an answer or a fill runs. Without a key the line shows and `Ask` does not.

Settled before the page half's tests (Claude's defaults, 2026-12-22):

8. `Assistant` stands between `Theme` and `Review` in the rail. Its panel lies over the tool column as the Theme panel does, with the heading `Assistant` and a `×`.
   The rail marks the tool that is shown. Any other tool in the rail closes it; `×` shows what was there before. The buttons `Set` and `Assistant` at the top of the Theme panel go.
9. Opened from the Theme panel, it covers that panel and does not close it: text typed there and a running `Apply All` go on, and `Theme` in the rail or the `×` shows it again.
   While it is covered, none of its controls is shown or can be reached with the keyboard.
   While `Apply All` or a fill runs, the assistant's buttons that write are off, as today.
10. `POST /api/assistant/next-step` takes `grid`, `size`, `wordlists`, `min_score` and `any_score_up_to` as `/api/grid/check-fill` does, and `theme`, the set, which may be absent. It answers
    `{"step", "text", "note"}`: the CLI's `next`, and the name of the table's note, `null` for `theme`. It refuses and fails as `/api/grid/check-fill` does, and works when the assistant cannot run.
11. A turn may carry `next`, `{"step", "text"}`, in place of `command`. The model is given the sentence of point 7, then the typed words if there are any, then the note unless the conversation already holds it.
    400 `INVALID_REQUEST`: `next` beside `command`; `next` that is not an object with a `step` that has a note and a `text` that is not empty; a `message` that is there and not a text.
12. `Ask` sends the typed words along and empties the box, as a command button does; a failure puts them back. In the conversation the line stands where a command's name does.
13. The line is read when the panel opens, and again half a second after the last change of the letters, the black squares, the set, the ticked lists, the minimum score or the short entries.
    Until the new line is in, the old one stays and `Ask` is off. Only the answer to the newest question counts. While a fill runs nothing is asked. With the panel closed nothing is asked either.
14. The line shows above whatever the panel says, the reasons the assistant cannot run included; `Ask` shows only when it can run.

**Touches:** `grid_report.py`, a new route with its `openapi.yaml` entry, `backend/assistant/commands.py`, `ToolRail.jsx`, `ThemeWordsPanel.jsx`, `App.jsx`, a new component.

## B. The wait, and black squares

**He sees:** grey text under the last look-up while it thinks. Pointing at the proposed squares draws them on the grid.

1. The turn sends `{"type": "thinking", "text"}` for each piece of the summary. The page shows the present stretch as it arrives, under the words `Thinking, not checked:`.
2. A stretch folds away as soon as a look-up or the answer's text follows it. The next stretch shows open in its turn. Once the answer has ended, one line, `What it considered`, opens to every stretch in order.
3. Stop or a failure folds it the same way, before any text too. The turn is not remembered, as today.
4. While a stretch has no text yet, today's waiting line shows. `Searching, up to a minute…` still shows while a search runs.
5. The thinking goes back to the model exactly as received, and never counts as the answer's text.
6. Pointing at the proposed squares, or reaching their button by Tab, draws them: squares to black in the grey of a theme placement, squares to open as empty. Leaving clears it, and so does any edit. Nothing is written, and nothing is drawn when there is no button.
7. Beside the check's verdict, only when true: `With these changes: 2 entries under three letters.` and `With these changes: the grid is not in one piece.` They speak of the whole tried grid, whatever was there before.
   Both follow the verdict's rule: shown only while a click would give the grid that was tried.

Settled before the tests (Claude's defaults, 2026-12-22):

8. **The request** carries `thinking={"type": "adaptive", "display": "summarized"}`; nothing else in it changes. A piece with no text sends no event.
   Several blocks of thinking with neither a look-up nor text between them are one stretch, with an empty line between two blocks: the first piece of the later block starts with `\n\n`.
9. **In `turns`** a stretch is a part `{"type": "thinking", "text"}`, in its place among the texts and the look-ups. Pieces that follow one another are one part.
10. **While the answer runs** only the present stretch is shown, the last part of the turn. It folds when the look-up's line or the answer's text arrives, and a folded one is not shown until the answer ends.
    With a stretch on screen the waiting line is gone, except `Searching, up to a minute…`, which stands under it. A stretch of blanks only is no stretch: the waiting line shows.
    `Working on the answer. It will arrive in one piece.` still means that a look-up or a text has come; thinking alone leaves `Thinking…`.
11. **Once it has ended**, well, stopped or failed, `What it considered` stands closed above the turn's look-ups and text, and opens to `Thinking, not checked:` and a paragraph for each stretch. A turn without thinking has no such line. Earlier turns keep theirs.
12. **A piece of thinking scrolls the conversation** (`.assistant-conversation`) to its end only when the end was in sight, within 40 pixels, so that an earlier answer can be read during the wait. So does the waiting line of a search under it. The rest scrolls as today.
    Opening or closing a line of the conversation counts as scrolling: when it puts the end out of sight, the next piece leaves him where he is. When the answer ends, the conversation goes to its end if that was in sight, since `What it considered` and the proposals come in then. So it does when it is stopped or fails, whatever came last.
    A screen reader is not read each piece: the stretch is `aria-live="off"`.
13. **Drawing** uses the view's `onPreviewFill(letters, { emptied, blacked })`, as the ways out do: no letters, the squares to open as `emptied`, those to black as `blacked`, as `[row, col]` from 0. `onPreviewFill(null)` clears.
    Only squares the click would change are drawn. The whole block of the proposal answers to the pointer. When its button is there but off, the block takes the focus in its place, with one Tab stop. The click clears the drawing too.
    After an edit nothing is drawn until the proposal is pointed at again. An answer without a proposal never touches what another card draws.
14. **On the grid** (`CrosswordGrid`), a black square named in `previewEmptied` is drawn as an open, empty one. The cell itself is not changed.
15. **The two lines** come from the look's `short` (its number of items) and `connected` (false), each in a paragraph of its own under the verdict, the short entries first. One is `1 entry under three letters.` They show for added squares as for moved ones, and never without the verdict.

**Touches:** `loop.py` (one request setting, one event), `useAssistant.js`, `AssistantView.jsx` with its styles, `CrosswordGrid.jsx` (one line). No CLI change.

## C. Places

**He sees:** under an answer, one card for each place the assistant proposes, such as `HAIL · 23 Down`, with the words left at each crossing, the check's verdict above the cards, and one button.

1. `try_places` takes `places`, one or more of `{"word", "row", "col", "direction"}` counted from 1, each word once. It writes all of them on one copy, each with the black squares `theme place` adds by default. If one is refused, the whole call is, with the CLI's reasons.
2. Every figure is taken with all the call's words written. A card gives the black squares its word adds and, for each crossing entry, the words left at the minimum score, then at any score (Decision 2).
3. A place is not judged while an open entry it crosses runs from edge to edge, the words written. Its card then says `Not judged yet: 9 of the entries it crosses still run from edge to edge.` and gives no figure. With one such card there is no verdict above.
4. Otherwise the verdict is said once above the cards, in the words of the Theme panel's list (`placeText` in `src/components/ThemeFitList.jsx`): no dead end found, a dead end, or a dead end that holds at any score.
   When the grid is a dead end at the minimum both without the words and with them: `The grid is a dead end with or without this: the words run out at 17 Across.`
5. `theme_places` gives the model the list of `theme fit`: the best five places of each theme word not on the grid, how many there are, and how many are dead ends. A place that sentence 3 would not judge comes without figure and without dead end.
6. Cards come from the answer's last `try_places` that was not refused. Pointing at a card draws its word and its black squares. The button writes exactly what was tried, marks the words, and is one Undo step: `Place` for one word, `Place all` for several.
7. The button and the drawing work while the grid, the ticked lists and the minimum are those the answer was sent with. After the click the cards read `in your grid`. Otherwise: `These places were tried on another grid, other word lists or another minimum score than now. Ask again to use them.`
8. A proposed theme entry also says `fits 4 places in the grid`, or `fits no place in the grid`, once the pattern is in (section A). Dead ends are not counted.
9. The model names no place that `try_places` has not tried in that answer, and proposes one place for a word.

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

- The order of the steps, and 8 letters as the length from which a theme word goes in before the black squares.
- "Pattern in" as defined in A. It was tried on one grid. A long open entry left on purpose keeps the line at row 4 until it is filled or the black squares are at the maximum.
- The model stays Opus 5.5. On Opus 5.6 the documentation says a summary comes only after each stretch of thinking, so a change of model reopens question 3. "All the available word lists" stays the ticked ones.
- Left out: dragging a word to another place, comparing cards side by side, clicking a square to ask about it.

## Changed by the review, after his yes

One agent, on commit `4b5aa29d`, 2026-12-22. Its claims were checked against the commands before the text changed. Besides names, texts and definitions:

- **The step for a finished word in no list is gone from the middle of the table.** One such word kept on purpose would have hidden every later step. The last line counts them instead, so there are nine steps, not ten.
- **Several places tried together have one button, `Place all`,** not one each: the figures hold for all of them together, and a button does exactly what was tried (Decision 1).
- **A set with short words only** is placed before the black squares, and **a full count of black squares** ends the pattern step.

## Changed by the review of the branch

One agent, on `74c0bf41`, 2026-12-22. Claude's defaults, not ruled on:

- **The middle one** (section A, point 3). A pair and an unmarked entry of 15 letters gave `Next: a partner for` the 15 letters, while the app's own note `repair`
  says that one entry of odd length may stay unpaired, in the centre. The review asked for the same for a set of one word; that is left as it was.
- **A covered Theme panel** shows nothing and takes no keyboard (point 9): it was built so, and no test held it.
