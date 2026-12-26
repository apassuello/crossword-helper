# The assistant while building the grid: design

**Version 0.1.1** · Claude with Arthur Passuello · 2026-12-23 · status: proposed by Claude, except where the owner's
words are quoted. The owner has ruled on a summary of its choices and has not read this text. It describes an end state
and the slices that lead there. Each slice gets its own plan; what a slice must do in detail goes into the
[theme-assistant specification](2026-12-13-theme-assistant-design.md) when the slice is built.

---

**What this document answers**

- What did the owner ask for, and what did his own grid show?
- What does the assistant know, offer and show once this is built?
- Which choices has he made, and which are still open?
- In what order is it built?

---

## AI READING INSTRUCTION

Read `[SPEC]` blocks for what is settled. Read `[NOTE]` only for context. `[?]` blocks are proposals nobody has ruled
on, or facts nobody has checked. Sentences in quotation marks are the owner's words, with their date; where another
session relayed them, the text says so. Decisions are numbered within this document: cite one as "Decision N
(assistant-while-building design)".

---

## 1. What he asked for

**[SPEC]**

The owner's words of 2026-12-21, as the coordinating session reported them:

- 12:08: "Look at what stage we're in right now in the orssoword building. It's typically a situation where we'd need to
  assistance"
- 12:55: "We need to have a session working on improving the assistant workflow / interactions WHILE building the
  crossword. Including suggesting adding theme words, lack squares, etc. Something more intuitive and better integrated
  (e.g. the state of the grid should always be provided, along with the list of words and their placement)"
- 12:58: "Would be nice if, when suggesting the placement of a word, the assistant would "Look ahead" and see, using ALL
  the available word lists, how many words are compatible at EVERY crossing the suggested placement affects"
- 13:24: "I am more interested in making the app's assistant better rather than just helping me out now for this specific
  problem. Also, using a more powerful model for the assistant might be nice. Making the interface more "flexible" or
  "interactive" would be nice too, wdyt ?"

## 2. What was found

**[NOTE]**

Read in the code and in the record of his own session of that day, on a 15x15 with three theme rows.

**What the assistant knew.** Each message gave the model the grid's size and the theme set (`user_message` in
`backend/assistant/prompt.py`). A set entry holds its text and three marks, and no place. So the place of a theme word
reached the model only when it called `grid_report`, as a finished entry whose letters are those of a set entry. The
marks on theme words, the selected entry, the ticked lists and the minimum score never reached it: the page sends the
grid as letters (`toCliStrings`).

**Where the interface cost him.** An answer advised moving squares and the button could only add them. A sentence of the
model contradicted the app's own check, and what a try had found was shown nowhere. To place a short theme word he had
to leave the chat; the word jammed the row beside it, and the app said so only afterwards. Every press of a button began
with the same look-ups, then a wait with nothing on screen, then the whole answer at once. No cost was shown anywhere.

**What it cost.** Measured from the tally of that session at the prices on Anthropic's pricing page that day. Giving the
grid with every message is not the expensive part: the state of section 3 is a few hundred tokens, and it replaces a
full look that most turns made anyway. Two things cost. Every look stayed in the conversation for good, each describing
a grid that no longer existed, until old looks were more than half of what each request re-read. And the cache lasts
five minutes, while working on the grid between two questions takes longer: three questions asked after such a pause
paid for the whole conversation again, about two fifths of the day's bill.

**A page that edits the conversation is not a way out.** Anthropic's documentation names changing an earlier message as
a change that invalidates the model's stored thinking in every later turn: an error, or the blocks billed as plain
input, depending on the model. The documented ways to the same end are a cache that lasts an hour, and context editing
done by the API.

## 3. The end state

**[SPEC]**

**One rule for every suggestion.** The model proposes, a tool tries the proposal on a copy of the grid, the app shows
what the tool found, the constructor clicks, and one Undo takes it back. It already holds for a theme entry (a row with
"Add to set") and for black squares (the squares of the last try under the answer). This design extends it to a place
for a word and to a word for an entry.

**What the assistant always knows.** With every message the app gives it the state of the grid, computed by the CLI:

1. the size, the counts of black squares, words and three-letter words against the usual maximums, whether the grid is
   symmetric and in one piece, and the entries under three letters;
2. the fill check's answer on the ticked lists, never worded as "can be filled", and the open entries with the fewest
   words left;
3. the theme words on the grid, each with its entry's number, its row and columns, and whether it is marked;
4. the theme words of the set that are not on the grid, and those set aside;
5. the finished entries that are in no list and are not theme words;
6. the selected entry, and what changed since its last answer;
7. the rows of the grid.

The table of every entry with its counts stays a tool, asked for when a question needs it.

**What it offers at each stage.**

| Stage | Before this design | End state |
|---|---|---|
| Theme set | Four buttons; a proposal is a row with "Add to set" | The same; a proposed entry also says how many places its length has in the grid as it stands |
| Placing theme words | An answer in text; the constructor goes to "Find placements" or types the word | A card for each proposed place, tried first: every crossing entry with the number of words it keeps, the black squares at the word's ends, the check's answer with the word in; drawn on the grid when pointed at; one click writes and marks the word |
| Black squares | Tries that add squares, then tries that open and move them, with the check's answer beside the button | The same; the answer also names entries under three letters and a grid in two pieces, and the tried squares are drawn on the grid when pointed at |
| Fill | Nothing | It can ask for the words of an entry and propose one as a card; at a dead end it says which entries squeeze and what to take back, from the check and not from itself |

**The look-ahead.** For a place, every crossing entry gets the number of words still possible with the word in. The
fewest of them orders the places and raises the flag. Before the black squares are in, these counts mean nothing: a
crossing entry is then a whole column, and few words are that long. Measured on 2026-12-19, the proof refuted most of the
best places on an empty grid ([why](../../out-of-scope/theme-placements-left-out-by-the-fill-proof.md)). The card then
says that the place is not judged.

**[?]**

A look-ahead that means something before the black squares are in is not designed. Two tests are now built, both
Claude's defaults ([theme-assistant specification](2026-12-13-theme-assistant-design.md), sections 4.5 and 4.6). The
black squares are in when no open entry runs from edge to edge or they are at the usual maximum (`pattern_in` of
`grid-report --state`). A place is judged when no entry that crosses the word is still open and runs from edge to edge.

"Flexible" and "interactive" were not defined by him. This design reads them as: a suggestion is a thing on the grid he
can point at, apply and undo; the assistant knows the selected entry; it is open at every stage; a typed question works
as well as a button, since the state comes with it. Not in this design, and he may have meant them: clicking a square or
an entry to ask about it, dragging a suggested word to another place while the look-ahead follows, and choosing between
cards side by side.

## 4. Decisions

**[SPEC]**

On 2026-12-21 at 13:46 the owner answered nine questions put to him by the coordinating session, each showing one option
as recommended, with: "Default to all, for q9 cost is secondary, performance is more important" (as that session reported
it). Decisions 1 to 5 are the recommended options of those questions.

| # | Matter | What it beat |
|---|---|---|
| 1 | The grid changes only at the constructor's click, and the button does exactly what was tried: opening squares, and later placing words, included. It is Decision 50 of the theme-assistant specification | A button that only adds while a move is said in words; the assistant changing the grid itself while it answers. Both are recorded in `docs/out-of-scope/` with that decision |
| 2 | The look-ahead shows two figures for each crossing entry: the words of the ticked lists at the minimum score, then the words of the same lists at any score | One figure from every list at any score, which can call a place open that is dead at the score he fills with; one figure at the minimum only ([note](../../out-of-scope/look-ahead-with-one-figure.md)) |
| 3 | The model never runs unasked. A line from the app, which costs nothing, names the next thing by a fixed order, with a button that asks the assistant about exactly that | The assistant commenting after every change of the grid ([note](../../out-of-scope/assistant-speaking-unasked.md)) |
| 4 | The assistant gets its own entry in the tool rail, so that it stays open at the black squares and during the fill. It reverses the part of Decision 8 of the theme-assistant specification that made it a view of the theme panel | Staying in the theme panel ([note](../../out-of-scope/assistant-kept-in-the-theme-panel.md)) |
| 5 | The assistant goes on into the fill, as the last slice. It widens Decisions 2 and 48 of the theme-assistant specification once more | Stopping at the black squares ([note](../../out-of-scope/assistant-stopping-at-the-black-squares.md)) |

**[?]**

Three matters were not ruled when this was written; two have been ruled since, as Decisions 52 and 53 of the
theme-assistant specification ("5a 7a", 2026-12-21 19:13): effort `high`, and the one-hour cache.

- **What the conversation costs to keep.** Ruled since: Decision 53, the one-hour cache. The option he was shown as recommended, the page replacing old looks by one
  line, was withdrawn the same hour for the reason in section 2. Claude's default in its place: the cache that lasts an
  hour. A comparison on the day's tally put it below context editing done by the API, which also needs a beta and
  touches Decision 23 of the theme-assistant specification. What would bring context editing back: long conversations
  seen to make the answers worse.
- **The model and its effort.** Ruled since: Decision 52, effort `high` on the same model. His words: "cost is secondary, performance is more important". Claude's default: more
  effort on the same model first, which is the order Anthropic's documentation gives, and a larger model only if a
  comparison on one grid shows it ahead. Nothing has measured this assistant at another setting.
- **Whether "ALL the available word lists" meant the lists that are not ticked too.** Default: no. The second figure of
  Decision 2 is the ticked lists at any score.

Defaults Claude took, not put to him as choices: the grid's letters go to Anthropic with every message, and the view
says so before the first one; the marks go with the grid; the cost of the conversation so far is shown in the view; the
six buttons stay and one is added for the next thing; a new document still starts a new conversation.
(Amended on 2026-12-26 by Decision 61 of the theme-assistant specification: the conversation before is put away with its
document and comes back with it.)

## 5. Slices

**[NOTE]**

Proposed by Claude. One pull request each; the first is the smallest that works end to end.

1. **The grid with every message.** The state of section 3, without "what changed"; a button's message carries its
   note, since every turn otherwise spends its first step fetching one; the cost so far in the view.
2. **Try a place.** The tool, the card with the look-ahead, the drawing on the grid, the click. It leans on the room
   count that orders the words for an entry, and on the checks honouring the minimum score.
3. **The wait shows something:** the model's summarised thinking streamed while the answer is prepared.
4. **The list of theme words not on the grid as a tool,** and a new entry proposed together with its places.
5. **The next-thing line and the assistant's own place in the rail** (Decisions 3 and 4).
6. **Black squares rounded off** (the stage table of section 3).
7. **The fill** (Decision 5). Naming the entries that squeeze a dead end is a new answer of the CLI: the roadmap's
   guided walkback.

## 6. What this changes elsewhere, and what it leaves out

**[SPEC]**

- Each slice updates the theme-assistant specification where it changes what the turn, the tools or the view do, and
  [ADR-0007](../../adr/0007-the-theme-assistant-is-an-optional-part-that-calls-an-outside-service.md) where the scope
  widens.
- The rule of section 3 keeps the assistant on the "assist" side of
  [ADR-0002](../../adr/0002-automate-where-guaranteed-assist-otherwise.md). The next-thing line is a fixed rule, so it
  may run by itself.
- Left out: whole patterns proposed by the assistant, which belong to milestone 5 of the
  [roadmap](../../roadmap.md); clue help; guidance from the model for a constructor without a key, for whom the
  next-thing line is the only help this design adds.

## 7. Changelog

- 2026-12-23, Claude: 0.1.1, the note under section 3: the tests for the black squares being in and for a place being judged are built.
- 2026-12-21, Claude: 0.1.0, first text, from the sketch put to the owner that day and his answers of 13:46.
