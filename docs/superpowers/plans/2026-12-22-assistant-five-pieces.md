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
4. Otherwise the verdict is said once above the cards, in the words of the Theme panel's list (`placeText` in `src/components/ThemeFitList.jsx`): no dead end found, a dead end, or a dead end at the minimum that holds with words of any score.
   When the grid is a dead end at the minimum both without the words and with them: `The grid is a dead end with or without this: the words run out at 17 Across.`
5. `theme_places` gives the model the list of `theme fit`: the best five places of each theme word not on the grid, how many there are, and how many are dead ends. A place that sentence 3 would not judge comes without figure and without dead end.
6. Cards come from the answer's last `try_places` that was not refused. Pointing at a card draws its word and its black squares. The button writes exactly what was tried, marks the words, and is one Undo step: `Place` for one word, `Place all` for several.
7. The button and the drawing work while the grid, the ticked lists and the minimum are those the answer was sent with. After the click the cards read `in your grid`. Otherwise: `These places were tried on another grid, other word lists or another minimum score than now. Ask again to use them.` (the sentence is point 38's since 2026-12-23)
8. A proposed theme entry also says `fits 4 places in the grid`, or `fits no place in the grid`, once the pattern is in (section A). Dead ends are not counted.
9. The model names no place that `try_places` has not tried in that answer, and proposes one place for a word.

Settled before the tests of the CLI and tools half (Claude's defaults, 2026-12-23). The page half is settled before its own tests.

10. **The command** is `theme try GRID --places JSON`, with `-w`, `--min-score`, `--any-score-up-to`, `--index-dir` and `--json-output` as `theme fit` has them. `--places` is a JSON list of
    `[row, col, direction, word]`, counted from 0, the word read as `search-area --keep` reads it. `theme place` does not change. No file is changed.
11. **Writing.** The places are written in the order given, each on the grid that holds the ones before it, by the rules of `theme place` without `--mirror-ends`. The word need not be in the theme set.
12. **Refusals**, as `{"success": false, "code", "error"}` with exit 1:
    - `INVALID_PLACES`: no such list, an empty one, a word under three letters, or a word given twice, compared by its letters.
    - `PLACEMENT_CONFLICT`: with `refused`, one `{"word", "row", "col", "direction", "conflicts"}` for each refused place, the reasons being those of `theme place`. The places after a refused one are tried without it.
      A word that a finished entry at another place reads is refused with `HAIL is in the grid already, at row 5, column 1, across`, after the reasons of `theme place` if there are any; it is, too, when it also stands at the place asked for. `error` holds every reason, places counted from 1:
      `HAIL cannot go down from row 3, column 6: <reason>; <reason>.`, one such sentence for each refused place, a space between two.
    - `INVALID_GRID`, `INVALID_WORDLIST`, `NO_WORDLIST` as `theme fit`.
13. **The answer**: `{"success": true, "places", "dead_end", "dead_end_any", "dead_entry", "before"}`.
    - A place has `word`, `number`, `row`, `col`, `direction`, `length`, `black_squares` (the `[row, col]` its word added; a square two words need is the first one's), `edge_to_edge` and `crossings`.
    - `edge_to_edge` is how many entries that cross the word are still open and run from edge to edge, all the words and their black squares written.
    - `crossings` has the entries of the tried grid that cross the word and held an empty square before the call, but no word of the call itself. Each has `number`, `row`, `col`, `direction`, `length`,
      `count`, `count_any` and `finished`, with the meanings of `theme fit`.
    - `dead_end` and `dead_end_any` are the proof on the tried grid, at the minimum and at any score; at a minimum of 0 the second repeats the first. `dead_entry` is the entry the words run out at, at the minimum, else `null`.
      A proof that refutes gives no figures: `count` or `count_any` is then `null`, and `crossings` is empty when neither gave any.
    - When any place has `edge_to_edge` above 0, nothing is judged: `dead_end`, `dead_end_any` and `dead_entry` are `null` and every `crossings` is empty.
    - `before` is `{"dead_end", "dead_entry"}` at the minimum on the grid as it stands.
    - `number` is the entry's number in the tried grid, in `before` that of the grid as it stands. An entry (`dead_entry`) has `number`, `row`, `col`, `direction`, `length` and `pattern`.
14. **`theme fit`** gives each place `edge_to_edge` too, the word written. Nothing else in it changes: order, counts and dead ends stay as they are, and so does the Theme panel's list.
15. **`grid-report --state`** gives `pattern_in`, true or false, by the rule of section A, point 3, which `next` uses.
16. **`try_places`**: `places` holds `{"word", "row", "col", "direction"}`. An empty list tries nothing, answers `{"places": []}` and takes the cards away, so that an answer that tried a place can end proposing none.
    Otherwise the result is the command's, rows and columns from 1, with `counted` as `grid_report` has it. A row or a column outside the grid is an input error, as for squares.
    The line under the message is `Tried HAIL at 23 Down`, for several `Tried 3 words: HAIL at 23 Down, FOG at 4 Across, SNOW at 31 Across`, for an empty list `Tried no place`. A refusal shows its `error`.
17. **`theme_places`** takes nothing and answers `{"words", "timed_out", "refuted", "dead_entry", "counted"}`. A word has `text`, `length`, `places` (five at most), `total`, `dead_ends` and `not_judged`, the last two among all its places.
    - A place has `row`, `col`, `direction`. When `edge_to_edge` is 0 it also has `dead_end`, `dead_end_any`, `room` and `finishes`: the crossing entries it finishes with a `count` of 0, each with `row`, `col`, `direction` and `in_lists`, true when `count_any` is 1.
      Otherwise it has `not_judged`, that number, and counts in `not_judged` only.
    - The order is that of `theme fit`, with the places not judged moved to just before the dead ends.
    - The line is `Looked for places: 2 theme words not on the grid`, `Looked for places: every theme word is on the grid`, or for a set that counts none `Looked for places: no theme word`.
18. **A proposed entry** gets `places_in_grid` in the result of `theme_report`: its places by `theme fit` at the minimum, dead ends left out. It is asked for only when the message's state has `pattern_in` true and no dead end,
    since on a dead grid nearly every place is a dead end for that one reason. An entry has no such key when the report does not count it (set aside, `duplicate`, too short, too long), when it stands in the grid, or when one of its places was not tried in time or cannot be judged (`edge_to_edge` above 0).
    When this look fails the report is given without it.

Settled before the tests of the page half (Claude's defaults, 2026-12-23).

19. **The cards** are a component of their own, `src/components/PlaceCards.jsx`, shown under the answer once it has ended without a failure, before the tried squares. They come from the last `try_places` of the turn that did not fail;
    when its `places` is empty there is nothing. A list with the label `Places tried`, a card for each place, in the order tried.
20. **A card** says, each part in a line of its own and only when there is something to say:
    - `HAIL · 23 Down`, from the result's `number`.
    - `Adds 2 black squares: row 4, column 10 · row 12, column 6.` (`Adds 1 black square: …`)
    - The words left, for each crossing entry `22 Across 3 (5 at any score)`; `22 Across 3` when both figures are the same; `22 Across 5 at any score` when `count` is `null`. Between two ` · `.
    - For each crossing entry with `finished` and a `count` of 0: `Would finish 5 Across as letters that are in none of the lists.` when `count_any` is 0, else `Would finish 5 Across as a word under the minimum score.` That entry is not among the figures then.
    - Not judged: `Not judged yet: 9 of the entries it crosses still run from edge to edge.` (`1 of the entries it crosses still runs from edge to edge.`) On a card with `edge_to_edge` 0 beside one above 0: `Not judged yet: it was tried together with SECONDWIND, which cannot be judged.`, the first such word.
21. **Above the cards**, the verdict, none when anything is not judged:
    - `The grid is a dead end with or without this: the words run out at 17 Across.`, from `before.dead_entry`, when `dead_end` and `before.dead_end` are both true. For several words `with or without these`.
    - `Dead end: the grid can't be filled with the word here.`, for several `with these words here`, when only `dead_end` is.
    - Either is followed by ` It holds with words of any score.` when `dead_end_any` is false.
    - `No dead end found. Tightest crossing: 12 words.` otherwise, the lowest `count` of an entry still open on any card (`1 word`); without the second sentence when no crossing entry is open.
    - When any card adds a black square, a line more: `The numbers are those the grid has with these words in.`
22. **The button** stands under the cards: `Place` for one word, `Place all` for several. It is there for a dead end too: the choice is his. It is off while the assistant's other buttons that write are.
23. **As sent.** The verdict, the button and the drawing are there only while the grid, the ticked lists, the minimum score and the short-entry cut-off are those the turn was sent with (`isAsSent`). Otherwise, in their place:
    each card whose letters and black squares are all in the grid reads `in your grid`, and unless all do the sentence of point 7 stands above.
24. **Drawing** goes through the view's `onPreviewFill(letters, { blacked })`, no second way in: a card draws its own word and black squares, the button all of them. A card takes the focus, with one Tab stop, and draws then too.
    Leaving, a click on the button, any change of the grid and the cards going away clear it, as on the fills found.
25. **The click** writes every letter with a theme lock, those that stood there already too, and the black squares, as one Undo step, through a pure writer in `gridEdits.js`. It is ignored while editing is paused or `Apply All` runs.
    Each word joins the theme set as a word marked by hand does (`addMarkedWord`), so nothing changes there for one that is in it. The fill check is told of the letters. The message: `Placed HAIL.`, `Placed HAIL and FOG. Added 2 black squares.`, `Placed HAIL, FOG and SNOW.`
26. **A proposed entry** with `places_in_grid` says so beside its status, `fits 4 places in the grid`, `fits 1 place in the grid` or `fits no place in the grid`, while the grid, lists and minimum are as sent.
27. **An opened look-up line** (`ToolResult`) knows both tools: today it reads any it does not know as a list of `entries` and would break. `theme_places`: for each word `HAIL: 12 places, 2 dead ends, 3 not judged.` (parts of 0 left out; `HAIL: no place.`), then `Counted: words of 50 or more.`
    `try_places`: for each place `HAIL at 23 Down`, then the same line; for an empty try `No place was tried.`

Settled after the tests of the page half were written, before its code (Claude's defaults, 2026-12-23).

28. **One black square, one place, one dead end** take the singular everywhere: `Added 1 black square.`, `1 place`, `1 dead end`.
29. **When nothing is judged** the button stays, and so does `The numbers are those the grid has with these words in.` when a card adds a black square: it is said of the entry numbers, not of the figures.
    Once the grid, lists, minimum or cut-off are others, that line goes with the verdict.
30. **`fits 4 places in the grid`** (point 26) goes too when the short-entry cut-off is another: `isAsSent` is the one rule for everything found with a turn.
31. **A theme lock** on an empty square that a place would blacken: the try is not told of locks, so the button is off, with the title `One of its squares has a theme lock`, as on the ways out. The writer itself writes every square it is given and mirrors none.
32. **A part that is neither text nor a tool run** shows nothing until piece B gives it its own rendering.
33. **A refused try** gives the places of its `refused` list counted from 1 too, as its `error` does. The reasons stay as the command words them.

Changed by the review of the branch (one agent, on `dddcd386`, 2026-12-23; Claude's defaults).

34. **A dead end that is the words' own.** `before` has `dead_end_any` too: the proof at any score on the grid as it stands, at a minimum of 0 the same as `dead_end`. A word that kills, at any score, a grid that was a dead end only at the minimum is to blame:
    when `dead_end_any` is true and `before.dead_end_any` is false, the verdict is `Dead end: the grid can't be filled with the word here.` (`with these words here`), not `with or without`, and the prompt tells the model the same.
35. **`in_lists`** of `theme_places` (point 17) is left out when `count_any` is `null`: the time ran out before the words of any score were counted, and nothing is known of it.
36. **A word that cannot be tried** is named in the refusal, with the code `INVALID_PLACES` as before: `HAIL is given twice: a word goes in once.`, `AX has fewer than three letters.` The word is in its grid form; the first such word is named, the short one before the double one. The sentence on the form of `--places` is only for a value that is no such list, or an empty one.
37. **The line on the numbers** reads `The numbers on the cards are those the grid has with these words in.`: the entry the verdict names has the number it has in the grid now.

Changed when the documents were read against the code (owner: "go", 2026-12-23 11:51, to the wording fixes; the exact words are Claude's).

38. **The sentence of cards that are not as sent** (point 7) names the short-entry cut-off, which triggers it too (point 30): `These places were tried on another grid, other word lists, another minimum score or another setting for short entries than now. Ask again to use them.`
39. **A word that is not letters A to Z** is named in the refusal of point 36, with the code `INVALID_PLACES`: `ØRE has a character other than A to Z.` The word is in its grid form, or as it was given when that form is empty: `1984 has a character other than A to Z.` The first such word is named, before a short one and before a double one. A word that is empty or only spaces has no name to give: the sentence on the form of `--places`, as before.

Added after the review of rejecting a word (owner: "I don't care about the order tbh", 2026-12-23 14:13, to the order of the branches; this point itself is Claude's default).

40. **A verdict changed since the turn was sent** makes what the check counted out of date, as another word list does: the CLI counts with `My verdicts`. A turn keeps the number of changes of the verdicts there had been when it was sent (`verdictsEpoch`), and what the check counted is said only while that is still the number:
    - `PlaceCards`: no verdict, line on the numbers, button or drawing, as for another list. The sentence of point 38 reads `These places were tried on another grid, other word lists, other verdicts, another minimum score or another setting for short entries than now. Ask again to use them.`
    - `WaysOut`: no button and no drawing, and the line reads `These were found with another grid, other word lists, other verdicts or another minimum score than now. Ask again to use one.`
    - `TriedSquares`: the button stays, what the check found goes, and the line reads `What the check found in this try is not shown: the click would not give the grid that was tried, with the word lists, verdicts and minimum score it was tried with.`
    - `Candidates`: the count of places goes.
    - The fills found (`FoundFills`) do not follow this number: a fill goes by its own words, so one word rejected leaves the fills without it usable.
    A turn already running when a verdict changes is out of date too: it was sent before the change. Any change counts, a line removed as well as one written, and taking a verdict back does not bring the cards back.

Left as they are: a tried word that already stands whole changes only its locks, so its card keeps the button; after several words go in at once, the partner line shows for one of them.

**Touches:** a new `theme_try.py`, `theme_fit.py`, `grid_report.py`, `cli.py`, the adapter, `tools.py`, `loop.py` (the state for point 18), `prompt.py`, the note `placing-theme`, a new `PlaceCards.jsx`, `AssistantView.jsx`, `gridEdits.js`, `App.jsx`.

## D. Before the tick

A move of black squares with the real model, then one invented 15x15 taken from this advice to a full fill, in the app. An answer cost 27 to 32 cents today, so ten are about $3.
If the grid does not fill, the item stays open and the roadmap says why.

**Done 2026-12-23, 14:17 to 14:31, on the files of `16aa075e`: the grid filled.** Theme COME RAIN OR SHINE, SNOWED UNDER, FAIR WEATHER; Min Score 50; the lists
Comprehensive and Crossword Nexus. 17 answers with Opus 5.5, $3.53 by the page's own figure, none failed.

- **Theme and black squares:** one answer placed the three words with `Place all`; four `Black squares` answers built the pattern.
- **The move:** asked to ease the tightest corner by moving a square, it moved a finger of three with its mirror, six opened and six blacked, tried first and made with one click.
  It also said that one square alone would leave entries under three letters. The app's figures after the click were those of the answer.
- **The fill:** ten requests, one area each. Three searches ran out of time, and it searched a smaller area in the same answer. Three areas were proved to have no fill, one of them with two words left out;
  a word taken back (twice) and a pair of black squares led on. One fill was undone on its advice.
- **The result:** 34 black squares, 76 words, 18 of three letters, symmetric, no word twice. Of the 73 entries that are not theme words none is under 50, and 14 are from 50 to 59.
- **Wrong in one answer:** it said the fill on a black-square card can be written from there. That card only adds the squares.

## Ruled

| | Question | Chosen | What it beat |
|---|---|---|---|
| 1 | When he picks another tool, does the assistant stay? | It gives way, as every tool does, and one click brings it back as it was. So Decision 4's "stays open at the black squares and during the fill" holds while he types or sets black squares, not beside the Search list | A second column beside the other tools ([note](../../out-of-scope/assistant-in-a-second-column.md)) |
| 2 | Where is the next-step line? | At the top of the assistant's panel | Under the grid ([note](../../out-of-scope/next-step-line-under-the-grid.md)) |
| 3 | What shows during the wait? | The model's own summary, as it arrives | One short title at a time ([note](../../out-of-scope/thinking-shown-as-titles.md)) |
| 4 | Several places tried together: one button or one each? ("go A, A", 2026-12-23 00:09, this piece's session) | One, `Place all`: a click writes exactly what was tried, and the figures hold for the words together | A button on each card ([note](../../out-of-scope/assistant-a-button-on-each-place.md)) |

## Defaults (Claude's)

- The order of the steps, and 8 letters as the length from which a theme word goes in before the black squares.
- "Pattern in" as defined in A. It was tried on one grid. A long open entry left on purpose keeps the line at row 4 until it is filled or the black squares are at the maximum.
- The model stays Opus 5.5. On Opus 5.6 the documentation says a summary comes only after each stretch of thinking, so a change of model reopens question 3. "All the available word lists" stays the ticked ones.
- Left out: dragging a word to another place, comparing cards side by side, clicking a square to ask about it.

## Changed by the review, after his yes

One agent, on commit `4b5aa29d`, 2026-12-22. Its claims were checked against the commands before the text changed. Besides names, texts and definitions:

- **The step for a finished word in no list is gone from the middle of the table.** One such word kept on purpose would have hidden every later step. The last line counts them instead, so there are nine steps, not ten.
- **Several places tried together have one button, `Place all`,** not one each: the figures hold for all of them together, and a button does exactly what was tried (Decision 1). Ruled since, as 4 above.
- **A set with short words only** is placed before the black squares, and **a full count of black squares** ends the pattern step.

## Changed by the review of the branch

One agent, on `74c0bf41`, 2026-12-22. Claude's defaults, not ruled on:

- **The middle one** (section A, point 3). A pair and an unmarked entry of 15 letters gave `Next: a partner for` the 15 letters, while the app's own note `repair`
  says that one entry of odd length may stay unpaired, in the centre. The review asked for the same for a set of one word; that is left as it was.
- **A covered Theme panel** shows nothing and takes no keyboard (point 9): it was built so, and no test held it.
